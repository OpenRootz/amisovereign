// Screens every org in data/ (name + aliases) against every list in data/sanctions.yaml that has a
// machine-readable download and prints candidate matches for a person to review: the official UN, US OFAC SDN,
// EU, UK and Swiss files, and for the other lists (`screening: opensanctions`) the OpenSanctions export of the
// official list. OpenSanctions entries also match on registry numbers (INN, OGRN, …) found in an org's notes.
// If the official EU address fails, the copy of the EU file kept by OpenSanctions is used, with a warning.
// Downloads stay in .cache/sanctions/ (git-ignored). It never edits data: confirmed listings are added by hand to
// `sanctions:` or `restrictions:` in data/orgs, citing the official source.
//
// Usage: pnpm screen-sanctions [--offline] [--strict] [--partial]
//   --offline  use the cached downloads in .cache/sanctions/ instead of fetching
//   --strict   exit with 1 if an exact name match is not recorded or cleared in the data, or a list could not be read
//   --partial  also list partial name matches (noisy)
// Reviewed false positives go into `screening_cleared:` on the org so they stop showing up.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDataset } from '../src/lib/load.ts';
import type { SanctionRegime } from '../src/lib/types.ts';
import { candidatesIn, match, type Entry, type Source } from './match-names.ts';
import { ch, complete, eu, ofac, opensanctions, uk, un } from './sanctions-lists.ts';

const CACHE = join(process.cwd(), '.cache', 'sanctions');
const OFFLINE = process.argv.includes('--offline');
const STRICT = process.argv.includes('--strict');
const PARTIAL = process.argv.includes('--partial');

/** Where to get each file. Several addresses are tried in order, so a copy steps in if the official one fails. */
const DOWNLOADS: Record<string, string | string[]> = {
  'ofac-sdn.csv': 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV',
  'ofac-alt.csv': 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/ALT.CSV',
  'eu.xml': [
    'https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw',
    // the same file as published by the EU, kept by OpenSanctions; the official address can ask for an EU Login
    'https://data.opensanctions.org/datasets/latest/eu_fsf/source.xml',
  ],
  'uk.csv': 'https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.csv',
  'un.xml': 'https://scsanctions.un.org/resources/xml/en/consolidated.xml',
  'ch.xml':
    'https://www.sesam.search.admin.ch/sesam-search-web/pages/downloadXmlGesamtliste.xhtml?lang=en&action=downloadXmlGesamtlisteAction',
};

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { 'user-agent': 'amisovereign sanctions screening' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  // a login or error page sent with status 200
  if (/^\s*<(!doctype )?html/i.test(body.toString('utf8', 0, 200))) throw new Error('got a web page, not the list');
  return body;
}

async function file(name: string): Promise<string> {
  const path = join(CACHE, name);
  if (!OFFLINE) {
    mkdirSync(CACHE, { recursive: true });
    const errors: string[] = [];
    for (const url of [DOWNLOADS[name] ?? osUrl(name)].flat()) {
      try {
        writeFileSync(path, await download(url));
        if (errors.length > 0) console.warn(`! ${name}: ${errors.join('; ')}. Using ${url}`);
        errors.length = 0;
        break;
      } catch (e) {
        errors.push(`${new URL(url).host}: ${(e as Error).message}`);
      }
    }
    if (errors.length > 0) throw new Error(`${name}: ${errors.join('; ')}`);
  }
  if (!existsSync(path)) throw new Error(`${name}: not cached, run without --offline`);
  return readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
}

/** OpenSanctions "targets.simple.csv" export of one dataset, cached as os-<dataset>.csv. */
const osUrl = (name: string) =>
  `https://data.opensanctions.org/datasets/latest/${name.replace(/^os-|\.csv$/g, '')}/targets.simple.csv`;

// ---------- run ----------

const ds = loadDataset();
const regimeBySource = new Map(
  Object.values(ds.sanctionRegimes)
    .filter((r) => r.screening && r.screening !== 'opensanctions')
    .map((r) => [r.screening!, r]),
);
const regimeOf = (e: Entry) => (e.regime ? ds.sanctionRegimes[e.regime] : regimeBySource.get(e.source));

const OFFICIAL: Partial<Record<Source, () => Promise<Entry[]>>> = {
  'un-xml': async () => un(await file('un.xml')),
  'ofac-sdn': async () => ofac(await file('ofac-sdn.csv'), await file('ofac-alt.csv')),
  'eu-fsf': async () => eu(await file('eu.xml')),
  uk: async () => uk(await file('uk.csv')),
  'ch-seco': async () => ch(await file('ch.xml')),
};
const loaders: Array<[SanctionRegime, () => Promise<Entry[]>]> = Object.values(ds.sanctionRegimes)
  .filter((r) => r.screening)
  .map((r) => [
    r,
    r.screening === 'opensanctions'
      ? async () => opensanctions(await file(`os-${r.dataset}.csv`), r)
      : OFFICIAL[r.screening!]!,
  ]);
const entries: Entry[] = [];
const failed = new Map<string, string>(); // regime id -> name
for (const [{ id, name, screening }, load] of loaders) {
  try {
    const list = complete(screening!, await load());
    entries.push(...list);
    console.log(`${name}: ${list.length} entities`);
  } catch (e) {
    failed.set(id, name);
    console.error(`! ${name}: ${(e as Error).message}`);
  }
}

const candidates = candidatesIn(entries);
let unrecordedExact = 0;
let partials = 0;
let cleared = 0;
const found = new Map<string, Set<string>>(); // org id -> regime ids matched
console.log('');
for (const org of Object.values(ds.orgs)) {
  const listings = [...(org.sanctions ?? []), ...(org.restrictions ?? [])];
  const recorded = new Set(listings.map((s) => s.regime));
  const hits = candidates(org).flatMap((e) => {
    const m = match(org, e);
    return m ? [{ e, m }] : [];
  });
  for (const { e, m } of hits) {
    const regime = regimeOf(e);
    if (!regime) continue;
    if ((org.screening_cleared ?? []).some((c) => c.regime === regime.id && c.reference === e.reference)) {
      cleared++;
      continue;
    }
    if (m === 'partial' && !PARTIAL) {
      partials++;
      continue;
    }
    if (m !== 'partial') found.set(org.id, (found.get(org.id) ?? new Set()).add(regime.id));
    const status = recorded.has(regime.id) ? 'recorded' : m !== 'partial' ? 'NEW' : 'check';
    if (status === 'NEW') unrecordedExact++;
    console.log(
      `${status.padEnd(8)} ${m.padEnd(7)} orgs/${org.id} (${org.name}) ~ ${regime.id}: "${e.name}" ref ${e.reference}` +
        `${e.program ? ` [${e.program}]` : ''}${e.since ? ` since ${e.since}` : ''}`,
    );
  }
  for (const l of listings) {
    const regime = ds.sanctionRegimes[l.regime];
    if (regime?.screening && !failed.has(regime.id) && !found.get(org.id)?.has(regime.id))
      console.log(
        `GONE?    orgs/${org.id}: recorded under ${regime.id} but no exact match on the current list (delisted or renamed?)`,
      );
  }
}

console.log(
  `\n${unrecordedExact} unrecorded exact match(es), ${cleared} cleared after review, ${partials} partial match(es) hidden (--partial to list).` +
    '\nReview every line: a name match is not proof of identity.',
);
if (failed.size > 0) console.error(`\n! Not screened, the list could not be read: ${[...failed.values()].join(', ')}`);
if (STRICT && (unrecordedExact > 0 || failed.size > 0)) process.exit(1);
