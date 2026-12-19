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
import { XMLParser } from 'fast-xml-parser';
import { loadDataset } from '../src/lib/load.ts';
import type { SanctionRegime } from '../src/lib/types.ts';
import { match, type Entry, type Source } from './match-names.ts';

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

/** RFC 4180 CSV (quoted fields may contain delimiters and newlines). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Rows as objects with the given keys, read from the columns with the given titles. Fails if a title is missing:
 * a renamed column would otherwise look like a list without matches.
 */
function records<K extends string>([header = [], ...rows]: string[][], columns: Record<K, string>) {
  const index = (Object.entries(columns) as [K, string][]).map(([key, title]) => {
    const i = header.indexOf(title);
    if (i < 0) throw new Error(`Column "${title}" not found; has the format of the list changed?`);
    return [key, i] as const;
  });
  return rows.map((r) => Object.fromEntries(index.map(([key, i]) => [key, r[i] ?? ''])) as Record<K, string>);
}

/** OpenSanctions "targets.simple.csv" export of one dataset, cached as os-<dataset>.csv. */
const osUrl = (name: string) =>
  `https://data.opensanctions.org/datasets/latest/${name.replace(/^os-|\.csv$/g, '')}/targets.simple.csv`;

const clean = (s: string | undefined) => (s ?? '').trim().replace(/^-0-$/, '');
const asArray = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

async function ofac(): Promise<Entry[]> {
  const aliases = new Map<string, string[]>();
  for (const [id, , , alias] of parseCsv(await file('ofac-alt.csv'))) {
    if (id === undefined || alias === undefined) continue;
    aliases.set(id, [...(aliases.get(id) ?? []), clean(alias)]);
  }
  return parseCsv(await file('ofac-sdn.csv')).flatMap(([id, name, type, program]) =>
    // empty type = entity (not individual, vessel, aircraft)
    id === undefined || program === undefined || clean(type) !== ''
      ? []
      : [
          {
            source: 'ofac-sdn' as const,
            name: clean(name),
            aliases: aliases.get(id) ?? [],
            reference: id,
            program: clean(program),
          },
        ],
  );
}

async function uk(): Promise<Entry[]> {
  // first line is "Report Date: …"
  const rows = records(parseCsv(await file('uk.csv')).slice(1), {
    id: 'Unique ID',
    name: 'Name 6',
    nonLatin: 'Name non-latin script',
    type: 'Designation Type',
    program: 'Regime Name',
    since: 'Date Designated',
  });
  const byId = new Map<string, Entry>();
  for (const { id, name, nonLatin, type, program, since } of rows) {
    if (type !== 'Entity' || !name) continue;
    const others = nonLatin ? [nonLatin] : [];
    const e = byId.get(id);
    if (e) e.aliases.push(name, ...others);
    else byId.set(id, { source: 'uk', name, aliases: others, reference: id, program, since });
  }
  return [...byId.values()];
}

async function opensanctions(regime: SanctionRegime): Promise<Entry[]> {
  const rows = records(parseCsv(await file(`os-${regime.dataset}.csv`)), {
    id: 'id',
    schema: 'schema',
    name: 'name',
    aliases: 'aliases',
    ids: 'identifiers',
    sanctions: 'sanctions',
    first: 'first_seen',
  });
  return rows
    .filter((r) => r.schema !== 'Person' && r.name)
    .filter((r) => !regime.filter || r.sanctions.includes(regime.filter))
    .map((r) => ({
      source: 'opensanctions' as const,
      regime: regime.id,
      name: r.name,
      aliases: r.aliases ? r.aliases.split(';') : [],
      ids: r.ids.split(/[;\s]+/).filter((x) => /\d{6,}/.test(x)),
      reference: r.id,
      program: r.sanctions.split(';')[0]?.slice(0, 120),
      since: r.first.slice(0, 10),
    }));
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the parsed XML has no types */
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text' });

async function un(): Promise<Entry[]> {
  const doc = xml.parse(await file('un.xml'));
  return asArray(doc.CONSOLIDATED_LIST?.ENTITIES?.ENTITY).map((e: any) => ({
    source: 'un-xml' as const,
    name: String(e.FIRST_NAME ?? ''),
    aliases: asArray(e.ENTITY_ALIAS)
      .map((a: any) => String(a.ALIAS_NAME ?? ''))
      .filter(Boolean),
    reference: String(e.REFERENCE_NUMBER ?? ''),
    program: String(e.UN_LIST_TYPE ?? ''),
    since: String(e.LISTED_ON ?? ''),
  }));
}

async function eu(): Promise<Entry[]> {
  const doc = xml.parse(await file('eu.xml'));
  const entities = asArray(doc.export?.sanctionEntity);
  if (entities.length === 0) throw new Error('eu.xml: no entries found; has the format of the list changed?');
  console.log(`EU list of ${String(doc.export['@generationDate']).slice(0, 10)}`);
  return entities.flatMap((e: any) => {
    const [name, ...aliases] = asArray(e.nameAlias)
      .map((n: any) => String(n['@wholeName'] ?? ''))
      .filter(Boolean);
    if (e.subjectType?.['@code'] !== 'enterprise' || name === undefined) return [];
    const [regulation] = asArray(e.regulation) as any[];
    return [
      {
        source: 'eu-fsf' as const,
        name,
        aliases,
        reference: String(e['@euReferenceNumber']),
        program: regulation?.['@programme'],
        since: regulation?.['@publicationDate'],
      },
    ];
  });
}

async function ch(): Promise<Entry[]> {
  const doc = xml.parse(await file('ch.xml'));
  const text = (v: any): string[] =>
    asArray(v).flatMap((x: any) => (typeof x === 'object' ? [x['#text']].filter(Boolean) : [String(x)]));
  const entries: Entry[] = [];
  for (const t of asArray(doc['swiss-sanctions-list']?.target)) {
    const target = t as any;
    if (!target.entity) continue;
    if (asArray(target.modification).some((m: any) => m['@modification-type'] === 'de-listed')) continue;
    const [name, ...aliases] = asArray(target.entity.identity).flatMap((id: any) =>
      asArray(id.name).flatMap((n: any) =>
        asArray(n['name-part']).flatMap((p: any) => [...text(p.value), ...text(p['spelling-variant'])]),
      ),
    );
    if (name !== undefined) entries.push({ source: 'ch-seco', name, aliases, reference: String(target['@ssid']) });
  }
  return entries;
}

/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------- run ----------

const ds = loadDataset();
const regimeBySource = new Map(
  Object.values(ds.sanctionRegimes)
    .filter((r) => r.screening && r.screening !== 'opensanctions')
    .map((r) => [r.screening!, r]),
);
const regimeOf = (e: Entry) => (e.regime ? ds.sanctionRegimes[e.regime] : regimeBySource.get(e.source));

const OFFICIAL: Partial<Record<Source, () => Promise<Entry[]>>> = {
  'un-xml': un,
  'ofac-sdn': ofac,
  'eu-fsf': eu,
  uk,
  'ch-seco': ch,
};
const loaders: Array<[SanctionRegime, () => Promise<Entry[]>]> = Object.values(ds.sanctionRegimes)
  .filter((r) => r.screening)
  .map((r) => [r, r.screening === 'opensanctions' ? () => opensanctions(r) : OFFICIAL[r.screening!]!]);
const entries: Entry[] = [];
const failed = new Map<string, string>(); // regime id -> name
for (const [{ id, name }, load] of loaders) {
  try {
    const list = await load();
    entries.push(...list);
    console.log(`${name}: ${list.length} entities`);
  } catch (e) {
    failed.set(id, name);
    console.error(`! ${name}: ${(e as Error).message}`);
  }
}

let unrecordedExact = 0;
let partials = 0;
let cleared = 0;
const found = new Map<string, Set<string>>(); // org id -> regime ids matched
console.log('');
for (const org of Object.values(ds.orgs)) {
  const listings = [...(org.sanctions ?? []), ...(org.restrictions ?? [])];
  const recorded = new Set(listings.map((s) => s.regime));
  const hits = entries.flatMap((e) => {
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
