// The report on a list of tools: what the directory records about them, taken together. Judges each tool with the same
// code as the rest of the site (evaluate.ts, concentration.ts, freshness.ts) and only adds up the results.
import type { DirectoryEntry, RegisterSummary } from './card.ts';
import { BACK_OFFICE_ROLES, owners, PRODUCT_ROLES, providers } from './concentration.ts';
import { evaluate, isBinding, isOwnAuthority, type Evaluation, type Trust } from './evaluate.ts';
import { isStale, STALE_MONTHS } from './freshness.ts';
import { reachesByLaw } from './graph.ts';
import { youHost } from './kind.ts';
import { formatPartial, markOn } from './maintenance.ts';
import type { AssuranceScheme, Code, Dataset, Org, ProductView, SanctionHit } from './types.ts';

/** Ids of tools in the list. */
type Tools = string[];

export interface LawRow {
  lawShort: string;
  jurisdiction: Code;
  /** Outside the trust list; null without a perspective. */
  foreign: boolean | null;
  content: Tools;
  metadata: Tools;
  /** Reaches the developer of software you run, not your data. */
  vendor: Tools;
  /** Only through a presumed owner. */
  possible: Tools;
}

export interface ListedTool {
  id: string;
  hits: Array<{
    org: string;
    role: SanctionHit['role'];
    kind: SanctionHit['kind'];
    /** Jurisdiction of the list, or "UN". */
    where: string;
    presumed: boolean;
    /** Binding on you; null without a perspective. */
    binding: boolean | null;
  }>;
}

export interface Shared {
  name: string;
  country?: Code;
  tools: Tools;
}

export type UnknownFact = 'operator' | 'country' | 'owner' | 'location' | 'providers' | 'export';

export interface ReportedTool {
  entry: DirectoryEntry;
  result: Evaluation | null;
  /** Providers the product runs on, and services its vendor uses behind the scenes. */
  runsOn: string[];
  uses: string[];
  missing: UnknownFact[];
  stale: boolean;
}

export interface Report {
  tools: ReportedTool[];
  laws: LawRow[];
  /** Tools whose content a foreign law is confirmed to reach; null without a perspective. */
  contentExposed: Tools | null;
  listed: ListedTool[];
  /** Providers, vendors' own services and owners that at least two of the tools have in common. */
  builtOn: Shared[];
  backOffice: Shared[];
  owners: Shared[];
  /** Only the vendor can run it, it is not open source, and the sources say there is no open export. */
  hardToLeave: Tools;
  /** As above, but the sources say nothing about export. */
  leavingUnknown: Tools;
  unknown: Array<{ fact: UnknownFact; tools: Tools }>;
  stale: Tools;
  /** Discontinued, or with an announced end. */
  ending: Array<{ id: string; name: string; ended: boolean; date?: string }>;
}

const NO_TRUST: Trust = { codes: new Set(), partial: new Set() };

/** The list as the small dataset concentration.ts counts in. */
export function toolsDataset(entries: DirectoryEntry[]): Dataset {
  const orgs: Record<string, Org> = {};
  // Owner links are only part of the operators' chains, so those go last and win.
  for (const { view } of entries) for (const o of view.dependencyChains.flat()) orgs[o.id] = o;
  for (const { view } of entries) for (const o of view.chain) orgs[o.id] = o;
  const products = Object.fromEntries(
    entries.map(({ view, roles = [] }) => [
      view.product.id,
      {
        ...view.product,
        operator: view.chain[0]?.id,
        dependencies: view.product.dependencies.flatMap((d, i) => {
          const org = view.dependencyChains[i]?.[0]?.id;
          const role = roles[i];
          return org && role ? [{ ...d, org, role }] : [];
        }),
      },
    ]),
  );
  return { orgs, products } as unknown as Dataset;
}

/** Names of the providers a tool names for one of these roles, each once. */
const providersOf = ({ view, roles = [] }: DirectoryEntry, wanted: ReadonlySet<string>) => [
  ...new Set(view.dependencyChains.flatMap((chain, i) => (chain[0] && wanted.has(roles[i]!) ? [chain[0].name] : []))),
];

const shared = (list: Array<{ org: Org; tools: Set<string> }>): Shared[] =>
  list
    .filter((x) => x.tools.size > 1)
    .map((x) => ({
      name: x.org.name,
      ...(x.org.country ? { country: x.org.country } : {}),
      tools: [...x.tools],
    }));

/** The facts about a tool that no source states. `roles`: those of its dependencies. */
export function unknownFacts({
  product,
  chain,
  presumed,
  roles = [],
}: Pick<ProductView, 'product' | 'chain' | 'presumed'> & Pick<DirectoryEntry, 'roles'>): UnknownFact[] {
  // Installed software that is not self-hostable depends on its vendor like a service.
  const service = !youHost(product);
  const checks: Array<[UnknownFact, boolean]> = [
    ['operator', chain.length === 0],
    ['country', chain.some((o) => o.country === undefined)],
    ['owner', presumed.length > 0],
    ['location', service && product.hosting.length === 0],
    ['providers', service && !roles.some((r) => PRODUCT_ROLES.has(r))],
    ['export', product.data_export === 'unknown'],
  ];
  return checks.flatMap(([fact, missing]) => (missing ? [fact] : []));
}

export function toolsReport(entries: DirectoryEntry[], trust: Trust | null, now = new Date()): Report {
  const tools = entries.map((entry) => ({
    entry,
    result: trust ? evaluate(entry.view, trust) : null,
    runsOn: providersOf(entry, PRODUCT_ROLES),
    uses: providersOf(entry, BACK_OFFICE_ROLES),
    missing: unknownFacts({ ...entry.view, roles: entry.roles }),
    stale: isStale(entry.card.checked, now),
  }));
  const ids = (list: DirectoryEntry[]) => list.map((e) => e.card.id);

  const laws = new Map<string, LawRow>();
  for (const { card, view } of entries)
    // The directory data names laws by their short name only.
    for (const r of reachesByLaw(view.reaches.map((x) => ({ ...x, law: x.lawShort })))) {
      let row = laws.get(r.lawShort);
      if (!row) {
        const foreign = trust ? !trust.codes.has(r.jurisdiction) : null;
        row = {
          lawShort: r.lawShort,
          jurisdiction: r.jurisdiction,
          foreign,
          content: [],
          metadata: [],
          vendor: [],
          possible: [],
        };
        laws.set(r.lawShort, row);
      }
      const group = r.presumed ? 'possible' : r.exposes === 'software-supply' ? 'vendor' : r.exposes;
      row[group].push(card.id);
    }

  const listed = entries.flatMap(({ card, view }): ListedTool[] => {
    // One organisation can be on several lists of one jurisdiction.
    const hits = new Map<string, ListedTool['hits'][number]>();
    for (const h of view.sanctions) {
      const where = h.global ? 'UN' : (h.jurisdiction ?? '');
      hits.set([h.org.name, h.kind, where].join('|'), {
        org: h.org.name,
        role: h.role,
        kind: h.kind,
        where,
        presumed: h.presumed ?? false,
        binding: trust ? isBinding(h, trust) : null,
      });
    }
    return hits.size > 0 ? [{ id: card.id, hits: [...hits.values()] }] : [];
  });
  const severity = (t: ListedTool) =>
    Math.max(...t.hits.map((h) => (h.kind === 'sanctions' ? 2 : 0) + (h.binding && !h.presumed ? 1 : 0)));

  const ds = toolsDataset(entries);
  // The exit verdict is the same for everyone, so it needs no perspective.
  const exit = (light: Evaluation['exit']['light']) =>
    ids(entries.filter((e) => evaluate(e.view, trust ?? NO_TRUST).exit.light === light));

  return {
    tools,
    laws: [...laws.values()].sort(
      (a, b) =>
        Number(b.foreign) - Number(a.foreign) ||
        b.content.length - a.content.length ||
        b.metadata.length - a.metadata.length ||
        b.vendor.length - a.vendor.length ||
        a.lawShort.localeCompare(b.lawShort),
    ),
    contentExposed: trust ? tools.filter((t) => t.result?.legal.light === 'bad').map((t) => t.entry.card.id) : null,
    listed: listed.sort((a, b) => severity(b) - severity(a)),
    builtOn: shared(providers(ds)),
    backOffice: shared(providers(ds, BACK_OFFICE_ROLES)),
    owners: shared(owners(ds)),
    hardToLeave: exit('bad'),
    leavingUnknown: exit('unknown'),
    unknown: (['operator', 'country', 'owner', 'location', 'providers', 'export'] as const)
      .map((fact) => ({ fact, tools: tools.filter((t) => t.missing.includes(fact)).map((t) => t.entry.card.id) }))
      .filter((u) => u.tools.length > 0),
    stale: tools.filter((t) => t.stale).map((t) => t.entry.card.id),
    ending: entries
      .flatMap(({ card }) => {
        const mark = card.mark && markOn(card.mark, now);
        if (!mark || mark.state === 'quiet') return [];
        const { date } = mark;
        return { id: card.id, name: card.name, ended: mark.state === 'ended', ...(date ? { date } : {}) };
      })
      .sort((a, b) => Number(b.ended) - Number(a.ended) || (a.date ?? '').localeCompare(b.date ?? '')),
  };
}

/** A scheme as the report needs it. */
export type RegisterScheme = Pick<
  AssuranceScheme,
  'name' | 'jurisdiction' | 'means' | 'levels' | 'status' | 'ranked' | 'no_register'
>;

export interface RegisterTool extends RegisterSummary {
  id: string;
  /** The soonest end date lies within EXPIRY_MONTHS, or has passed. */
  ends?: 'soon' | 'passed';
}

export const EXPIRY_MONTHS = 6;

/**
 * Tools with entries in official registers, by scheme, most tools first: those run by authorities within your trust, or
 * all without a perspective. Facts only: an entry changes no verdict, and tools without one are not mentioned.
 */
export function toolRegisters(
  entries: DirectoryEntry[],
  schemes: Record<string, RegisterScheme>,
  trust: Trust | null,
  now = new Date(),
): Array<RegisterScheme & { tools: RegisterTool[] }> {
  const today = now.toISOString().slice(0, 10);
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() + EXPIRY_MONTHS);
  const soon = limit.toISOString().slice(0, 10);
  const ends = (first: string | undefined) => {
    if (!first || first > soon) return {};
    return { ends: first < today ? ('passed' as const) : ('soon' as const) };
  };
  return Object.entries(schemes)
    .filter(([, s]) => !trust || isOwnAuthority(s.jurisdiction, trust))
    .map(([id, s]) => ({
      ...s,
      tools: entries
        .flatMap(({ card, registers = [] }) =>
          registers.filter((r) => r.scheme === id).map((r) => ({ ...r, id: card.id, ...ends(r.until?.[0]) })),
        )
        .sort(
          (a, b) =>
            Number(!!b.ends) - Number(!!a.ends) || (a.ends && b.ends ? a.until![0]!.localeCompare(b.until![0]!) : 0),
        ),
    }))
    .filter((s) => s.tools.length > 0)
    .sort((a, b) => b.tools.length - a.tools.length || a.name.localeCompare(b.name, 'en'));
}

export interface Finding {
  id: 'binding' | 'content' | 'ending' | 'provider' | 'hard' | 'listed' | 'gap' | 'stale';
  light: 'bad' | 'partial' | 'unknown';
  title: string;
  detail: string;
  tools: Tools;
}

const GAP: Record<UnknownFact, string> = {
  operator: 'who runs or develops them',
  country: 'the country of the operator or an owner',
  owner: 'who owns them (only presumed)',
  location: 'where data is stored',
  providers: 'which providers they run on',
  export: 'how you get your data out',
};

const MAX_NAMED = 3;
const names = (list: string[]) =>
  list.length > MAX_NAMED
    ? `${list.slice(0, MAX_NAMED).join(', ')} and ${list.length - MAX_NAMED} more`
    : list.join(', ');

/** What matters most in a report, worst first, and what was looked at without anything to report. */
export function findings(r: Report): { findings: Finding[]; quiet: string[] } {
  const total = r.tools.length;
  const of = (tools: Tools) => (total === 1 ? 'Your tool' : `${tools.length} of ${total} tools`);
  const found: Finding[] = [];
  const quiet: string[] = [];
  const add = (f: Finding, nothing?: string) => {
    if (f.tools.length > 0) found.push(f);
    else if (nothing) quiet.push(nothing);
  };

  const binding = r.listed.filter((t) => t.hits.some((h) => h.kind === 'sanctions' && h.binding && !h.presumed));
  const otherwise = r.listed.filter((t) => !binding.includes(t));
  const hits = otherwise.flatMap((t) => t.hits);
  const kinds = [...new Set(hits.map((h) => (h.kind === 'sanctions' ? 'sanctions' : 'restriction')))]
    .sort()
    .reverse()
    .join(' or ');
  add({
    id: 'binding',
    light: 'bad',
    title: `${of(binding.map((t) => t.id))}: sanctions that bind you`,
    detail: 'Paying for or using them can be unlawful for you.',
    tools: binding.map((t) => t.id),
  });
  if (r.contentExposed)
    add(
      {
        id: 'content',
        light: 'bad',
        title: `${of(r.contentExposed)}: a foreign law can reach your content`,
        detail: names(r.laws.filter((l) => l.foreign && l.content.length > 0).map((l) => l.lawShort)),
        tools: r.contentExposed,
      },
      'foreign laws known to reach your content',
    );
  add({
    id: 'ending',
    light: r.ending.some((t) => t.ended) ? 'bad' : 'partial',
    title: `${of(r.ending.map((t) => t.id))}: discontinued or about to end`,
    detail: names(
      r.ending.map((t) => `${t.name} (${t.ended ? 'discontinued' : `ends ${t.date ? formatPartial(t.date) : ''}`})`),
    ),
    tools: r.ending.map((t) => t.id),
  });
  const top = r.builtOn[0];
  add(
    {
      id: 'provider',
      light: 'partial',
      title: top ? `At least ${of(top.tools)} run on ${top.name}` : '',
      detail: 'One outage, price change or legal order there affects them all.',
      tools: top?.tools ?? [],
    },
    'providers that several tools run on',
  );
  add(
    {
      id: 'hard',
      light: 'partial',
      title: `${of(r.hardToLeave)}: hard to leave`,
      detail: 'Only the vendor can run them, and there is no export in an open format.',
      tools: r.hardToLeave,
    },
    'tools documented as hard to leave',
  );
  add({
    id: 'listed',
    light: 'partial',
    title: `${of(otherwise.map((t) => t.id))}: linked to a ${binding.length > 0 ? 'further ' : ''}${kinds} listing`,
    detail: names([...new Set(hits.map((h) => h.org))]),
    tools: otherwise.map((t) => t.id),
  });
  if (r.listed.length === 0) quiet.push('sanctions or restriction listings');
  const gap = r.unknown.toSorted((a, b) => b.tools.length - a.tools.length)[0];
  add(
    {
      id: 'gap',
      light: 'unknown',
      title: gap ? `${of(gap.tools)}: ${GAP[gap.fact]} is not documented` : '',
      detail:
        r.unknown.length > 1
          ? 'The most common gap. A gap is no all-clear: ask the vendor.'
          : 'A gap is no all-clear: ask the vendor.',
      tools: gap?.tools ?? [],
    },
    'missing facts',
  );
  add(
    {
      id: 'stale',
      light: 'unknown',
      title: `${of(r.stale)}: record may be out of date`,
      detail: `Last checked more than ${STALE_MONTHS} months ago.`,
      tools: r.stale,
    },
    `records older than ${STALE_MONTHS} months`,
  );
  return { findings: found, quiet };
}
