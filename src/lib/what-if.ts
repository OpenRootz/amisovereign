// What-if scenarios (/what-if/): which tools an event would affect, as far as the records say. Works on the same data and
// with the same code as the rest of the site (graph.ts, evaluate.ts); the verdicts elsewhere are not touched.
//
// Every tool ends up in exactly one group. A missing fact never counts as "not affected": without a recorded link, a
// tool is listed as "none" only if its operator, hosting provider and data location are documented and no owner is merely
// presumed. A company without a recorded owner counts as having none, as everywhere on the site.
import type { DirectoryEntry } from './card.ts';
import { PRODUCT_ROLES, ROLES, rolesText } from './concentration.ts';
import {
  DIMENSION_LABELS,
  DIMENSIONS,
  evaluate,
  type Dimension,
  type Light,
  type Trust,
  type Verdict,
} from './evaluate.ts';
import { buildView, controlGraph, presumedLink, reachesByLaw, type ControlNode } from './graph.ts';
import { youHost } from './kind.ts';
import { article } from './text.ts';
import { toolsDataset, unknownFacts, type UnknownFact } from './tools-report.ts';
import type { Bloc, Code, Dataset, Dependency, Law, Org, Product, Reach, SanctionRegime } from './types.ts';
import type { WhatIfData } from './what-if-data.ts';

export type Scenario =
  /** The provider stops providing its services. Companies it owns keep running: a shared owner is no shared server. */
  | { event: 'provider'; org: string }
  /** Organisations based in or controlled from the country stop serving you; data stored there is out of reach. */
  | { event: 'country'; country: Code }
  /** A buyer based in the country takes full control of the organisation. */
  | { event: 'takeover'; org: string; country: Code };

type Role = Dependency['role'];

/** One recorded way from a tool to the event. */
export type Link = {
  /** False if it rests on a presumed owner, on a choice only the customer knows or on a provider's own providers. */
  certain: boolean;
} & (
  | { via: 'operator'; path: Org[] }
  | { via: 'provider'; path: Org[]; roles: Role[] }
  /** `code`: the country, or a bloc it belongs to. `choice`: one of the regions the customer can pick. */
  | { via: 'location'; code: Code; others: Code[]; choice: boolean }
  /** The tool's provider runs a listed service (`service`) that is itself recorded on the affected company. */
  | { via: 'beyond'; provider: Org; roles: Role[]; service: string; path: Org[]; serviceRoles: Role[] }
);

/** The closest link decides, in this order. */
export const GROUPS = [
  'direct',
  'hosting',
  'location',
  'provider',
  'software',
  'service',
  'possible',
  'unknown',
  'self',
  'none',
] as const;
export type Group = (typeof GROUPS)[number];
/** Groups with a confirmed link. */
export const AFFECTED: ReadonlySet<Group> = new Set([
  'direct',
  'hosting',
  'location',
  'provider',
  'software',
  'service',
]);

export type Gap = Exclude<UnknownFact, 'export' | 'providers'> | 'hosting-provider' | 'provider-country';

export interface Affected {
  id: string;
  group: Group;
  /** Closest first. Empty for `unknown`, `self` and `none`. */
  links: Link[];
  /** Undocumented facts that could hide a (further) link. */
  gaps: Gap[];
}

// ---------- Data ----------

/** The dataset as far as the engine reads it, put together from /directory.json and the page's own data. */
export function whatIfDataset(
  entries: DirectoryEntry[],
  data: WhatIfData,
  { blocs, countries }: { blocs: Record<string, Bloc>; countries: Record<Code, string> },
): Dataset {
  const { orgs, products } = toolsDataset(entries);
  const listing = (regime: string) => ({ regime, sources: [] });
  const encrypted = new Set(data.encrypted);
  const names = new Map(entries.map((e) => [e.card.id, e.card.name]));
  for (const o of data.orgs) orgs[o.id] = o;
  return {
    orgs: Object.fromEntries(
      Object.values(orgs).map((o): [string, Org] => {
        const { s, r } = data.listings[o.id] ?? {};
        return [
          o.id,
          {
            ...o,
            sources: [],
            ...(s ? { sanctions: s.map(listing) } : {}),
            ...(r ? { restrictions: r.map(listing) } : {}),
          },
        ];
      }),
    ),
    products: Object.fromEntries(
      Object.values(products).map((p): [string, Product] => [
        p.id,
        { ...p, name: names.get(p.id) ?? p.id, encryption: encrypted.has(p.id) ? 'e2e' : 'unknown', sources: [] },
      ]),
    ),
    laws: Object.fromEntries(data.laws.map((l) => [l.id, l as Law])),
    sanctionRegimes: Object.fromEntries(data.regimes.map((r) => [r.id, { name: r.id, ...r } as SanctionRegime])),
    blocs,
    countries,
  } as unknown as Dataset;
}

// ---------- Who is affected ----------

const includes = (code: Code, country: Code, blocs: Dataset['blocs']) =>
  code !== country && !!blocs[code]?.members.includes(country);

const groupOf = (link: Link, product: Product, event: Scenario['event']): Group => {
  if (!link.certain) return 'possible';
  if (link.via === 'operator') return youHost(product) ? 'software' : 'direct';
  if (link.via !== 'provider') return link.via === 'location' ? 'location' : 'possible';
  // Without its hosting the whole tool is down. A new owner of the host stops nothing, so a takeover needs no such group.
  if (event !== 'takeover' && link.roles.includes('hosting')) return 'hosting';
  return link.roles.some((r) => PRODUCT_ROLES.has(r)) ? 'provider' : 'service';
};

/** The organisation the event starts from, or a test for all of them. */
const isHit = (s: Scenario) =>
  s.event === 'country' ? (o: Org) => o.country === s.country : (o: Org) => o.id === s.org;

/** The tools (all, or only `ids`) with their group and links. Ids that are not in the directory are left out. */
export function simulate(ds: Dataset, scenario: Scenario, ids: string[] = Object.keys(ds.products)): Affected[] {
  const hit = isHit(scenario);
  const graphs = new Map<string, ControlNode[]>();
  const graph = (id: string | undefined) => {
    if (id === undefined) return [];
    let g = graphs.get(id);
    if (!g) graphs.set(id, (g = controlGraph(id, ds.orgs)));
    return g;
  };
  /** The nearest affected company above an organisation, itself included; a confirmed one if there is any. */
  const hitAbove = (id: string | undefined) =>
    // An outage does not spread through ownership: only the organisation itself counts.
    (scenario.event === 'provider' ? graph(id).slice(0, 1) : graph(id)).find((n) => hit(n.org));

  const providerLinks = (p: Product): Array<Extract<Link, { via: 'provider' }>> =>
    [...Map.groupBy(p.dependencies, (d) => d.org)].flatMap(([id, deps]) => {
      const node = hitAbove(id);
      if (!node) return [];
      const roles = new Set(deps.map((d) => d.role));
      return [{ via: 'provider', certain: !node.presumed, path: node.path, roles: ROLES.filter((r) => roles.has(r)) }];
    });

  /** Listed services per organisation that run on an affected company themselves. */
  let services: Map<string, Array<{ product: Product; path: Org[]; roles: Role[] }>> | undefined;
  const servicesOf = (id: string) => {
    if (!services) {
      services = new Map();
      for (const product of Object.values(ds.products)) {
        if (!product.operator || youHost(product)) continue;
        const link = providerLinks(product).find((l) => l.certain && l.roles.some((r) => PRODUCT_ROLES.has(r)));
        if (!link) continue;
        const roles = link.roles.filter((r) => PRODUCT_ROLES.has(r));
        services.set(product.operator, [
          ...(services.get(product.operator) ?? []),
          { product, path: link.path, roles },
        ]);
      }
    }
    return services.get(id) ?? [];
  };
  /** One step further: what the tool's own providers run on. Only the first service per provider is named. */
  const beyondLinks = (p: Product): Link[] =>
    [...Map.groupBy(p.dependencies, (d) => d.org)].flatMap(([id, deps]): Link[] => {
      const roles = ROLES.filter((r) => PRODUCT_ROLES.has(r) && deps.some((d) => d.role === r));
      const service = roles.length > 0 && servicesOf(id).find((s) => s.product.id !== p.id);
      const provider = ds.orgs[id];
      if (!service || !provider) return [];
      return [
        {
          via: 'beyond',
          certain: false,
          provider,
          roles,
          service: service.product.name,
          path: service.path,
          serviceRoles: service.roles,
        },
      ];
    });

  const locationLinks = (p: Product, country: Code): Link[] => {
    if (youHost(p)) return [];
    const code = p.hosting.includes(country) ? country : p.hosting.find((c) => includes(c, country, ds.blocs));
    if (!code) return [];
    const choice = p.hosting_mode === 'customer-choice';
    const others = p.hosting.filter((c) => c !== code);
    return [{ via: 'location', certain: code === country && !choice, code, others, choice }];
  };

  const gapsOf = (p: Product): Gap[] => {
    const chain = graph(p.operator);
    const facts = unknownFacts({
      product: p,
      chain: chain.map((n) => n.org),
      presumed: chain.flatMap((n) => (n.presumed ? [n.org.id] : [])),
      roles: p.dependencies.map((d) => d.role),
    });
    const has = (f: UnknownFact) => facts.includes(f);
    const country = scenario.event === 'country';
    const checks: Array<[Gap, boolean]> = [
      ['operator', has('operator')],
      ['owner', scenario.event !== 'provider' && has('owner')],
      ['country', country && has('country')],
      // Stricter than the report on /check/: a known payment provider says nothing about where a tool runs.
      ['hosting-provider', !youHost(p) && !p.dependencies.some((d) => d.role === 'hosting')],
      ['location', has('location')],
      [
        'provider-country',
        country && p.dependencies.some((d) => graph(d.org).some((n) => !n.presumed && n.org.country === undefined)),
      ],
    ];
    return checks.flatMap(([gap, missing]) => (missing ? [gap] : []));
  };

  return ids.flatMap((id): Affected[] => {
    const p = Object.hasOwn(ds.products, id) ? ds.products[id] : undefined;
    if (!p) return [];
    const own = hitAbove(p.operator);
    const links: Link[] = [
      ...(own ? [{ via: 'operator' as const, certain: !own.presumed, path: own.path }] : []),
      ...(scenario.event === 'country' ? locationLinks(p, scenario.country) : []),
      ...providerLinks(p),
    ];
    // A new owner changes nothing for the customers of a customer, so a takeover does not go that far.
    if (scenario.event !== 'takeover' && !links.some((l) => l.certain)) links.push(...beyondLinks(p));
    const rank = (l: Link) => GROUPS.indexOf(groupOf(l, p, scenario.event));
    links.sort((a, b) => rank(a) - rank(b));
    const gaps = gapsOf(p);
    const [first] = links;
    const group = first
      ? groupOf(first, p, scenario.event)
      : gaps.length > 0
        ? 'unknown'
        : youHost(p)
          ? 'self'
          : 'none';
    return [{ id, group, links, gaps }];
  });
}

/**
 * For each country, how many tools a cut-off affects through a confirmed link: the tools simulate() puts in the groups of
 * AFFECTED, in one go for all countries.
 */
export function countryCounts(ds: Dataset, ids: string[] = Object.keys(ds.products)): Map<Code, number> {
  const above = new Map<string, Code[]>();
  const countriesAbove = (id: string) => {
    let c = above.get(id);
    if (!c) above.set(id, (c = controlGraph(id, ds.orgs).flatMap((n) => (n.presumed ? [] : (n.org.country ?? [])))));
    return c;
  };
  const counts = new Map<Code, number>();
  for (const id of ids) {
    const p = Object.hasOwn(ds.products, id) ? ds.products[id] : undefined;
    if (!p) continue;
    const fixed = !youHost(p) && p.hosting_mode !== 'customer-choice';
    const reached = [
      ...(p.operator ? countriesAbove(p.operator) : []),
      ...p.dependencies.flatMap((d) => countriesAbove(d.org)),
      ...(fixed ? p.hosting : []),
    ];
    for (const c of new Set(reached)) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return counts;
}

/** Tools per group. */
export const groupCounts = (tools: Affected[]): Record<Group, number> =>
  Object.fromEntries(GROUPS.map((g) => [g, tools.filter((t) => t.group === g).length])) as Record<Group, number>;

// ---------- Takeover ----------

/** Not a possible organisation id, so it can never stand for a real one. */
const BUYER = '#buyer';

/** The dataset after the takeover: one new controlling owner instead of all recorded ones. `ds` stays as it is. */
export function afterTakeover(ds: Dataset, { org, country }: Extract<Scenario, { event: 'takeover' }>): Dataset {
  const bought = ds.orgs[org];
  if (!bought) return ds;
  return {
    ...ds,
    orgs: {
      ...ds.orgs,
      [org]: { ...bought, owners: [{ org: BUYER }] },
      [BUYER]: { id: BUYER, name: 'the buyer', country, sources: [] },
    },
  };
}

export interface Reached {
  exposes: Reach['exposes'];
  presumed: boolean;
}
export interface LawChange {
  law: string;
  short: string;
  jurisdiction: Code;
  before?: Reached;
  after?: Reached;
}
export interface Changes {
  /** Laws that newly reach the tool, no longer do, or reach something else. */
  laws: LawChange[];
  /** Verdicts whose light changes; empty without a perspective. */
  verdicts: Array<{ dimension: Dimension; before: Verdict; after: Verdict }>;
}

/** What the takeover changes for one tool, judged with the site's own rules before and after. */
export function takeoverChanges(product: Product, before: Dataset, after: Dataset, trust: Trust | null): Changes {
  const [old, now] = [buildView(product, before), buildView(product, after)];
  const [oldLaws, newLaws] = [reachesByLaw(old.reaches), reachesByLaw(now.reaches)];
  const reached = (laws: typeof oldLaws, law: string): Reached | undefined => {
    const l = laws.find((x) => x.law === law);
    return l && { exposes: l.exposes, presumed: l.presumed };
  };
  const laws = [...new Map([...newLaws, ...oldLaws].map((l) => [l.law, l])).values()].flatMap((l): LawChange[] => {
    const [was, is] = [reached(oldLaws, l.law), reached(newLaws, l.law)];
    if (was?.exposes === is?.exposes && was?.presumed === is?.presumed) return [];
    return [
      {
        law: l.law,
        short: l.lawShort,
        jurisdiction: l.jurisdiction,
        ...(was ? { before: was } : {}),
        ...(is ? { after: is } : {}),
      },
    ];
  });
  if (!trust) return { laws, verdicts: [] };
  const [was, is] = [evaluate(old, trust), evaluate(now, trust)];
  return {
    laws,
    verdicts: DIMENSIONS.filter((d) => was[d].light !== is[d].light).map((dimension) => ({
      dimension,
      before: was[dimension],
      after: is[dimension],
    })),
  };
}

// ---------- In words ----------

const and = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** "Slack Technologies (US), owned by Salesforce (US)" */
const pathText = (path: Org[]) =>
  path
    .map((o, i) => {
      const owned = path[i - 1];
      const rel = owned ? (presumedLink(owned, o.id) ? 'presumably owned by ' : 'owned by ') : '';
      return `${rel}${o.name} (${o.country ?? 'country unknown'})`;
    })
    .join(', ');

export function linkText(link: Link, product: Pick<Product, 'kind'>, place: (code: Code) => string): string {
  switch (link.via) {
    case 'operator':
      return `${product.kind === 'software' ? 'Developed' : 'Run'} by ${pathText(link.path)}`;
    case 'provider':
      return `${rolesText(link.roles)}: ${pathText(link.path)}`;
    case 'location': {
      const others = link.others.length > 0 ? and.format(link.others.map((c) => article(place(c)))) : '';
      if (link.choice)
        return `Affected if you chose to store your data in ${article(place(link.code))}${others ? ` (also offered: ${others})` : ''}`;
      return `Stores data in ${article(place(link.code))}${others ? `, and in ${others}` : ''}${link.certain ? '' : '; the country is not documented'}`;
    }
    case 'beyond':
      return `${rolesText(link.roles)}: ${link.provider.name}, whose service ${link.service} itself uses ${pathText(link.path)} (${rolesText(link.serviceRoles)})`;
  }
}

export const GAP_TEXT: Record<Gap, string> = {
  operator: 'operator or developer',
  owner: 'owner (only presumed)',
  country: 'country of the operator or an owner',
  'hosting-provider': 'hosting provider',
  location: 'where data is stored',
  'provider-country': 'country of a provider',
};

const EXPOSED: Record<Reach['exposes'], string> = {
  content: 'content',
  metadata: 'metadata only',
  'software-supply': 'the developer only, not your data',
};
const reachText = (r: Reached) => `${EXPOSED[r.exposes]}${r.presumed ? ', through an unconfirmed owner' : ''}`;

/** The change without the name of the law: "newly in reach (content)". */
export function lawChangeText({ before, after }: LawChange): string {
  if (!before) return `newly in reach (${reachText(after!)})`;
  if (!after) return `no longer in reach (before: ${reachText(before)})`;
  return `${reachText(after)} (before: ${reachText(before)})`;
}

export interface Effect {
  /** What breaks or changes, in a few words. */
  text: string;
  /** bad: the tool stops. partial: a part or a rule changes. unknown: open. self: nothing recorded changes. */
  light: Extract<Light, 'bad' | 'partial' | 'unknown' | 'self'>;
}

const LOST: Record<Role, string> = {
  hosting: 'hosting',
  cdn: 'CDN',
  dns: 'DNS',
  'email-delivery': 'email delivery',
  payments: 'payments',
  ai: 'AI',
  sync: 'sync',
  support: 'support',
  analytics: 'analytics',
  development: 'development',
  other: 'other services',
};
const lost = (roles: Role[]) => and.format(ROLES.filter((r) => roles.includes(r)).map((r) => LOST[r]));

/** What fails for one tool in an outage or a cut-off; undefined for the groups without a link. */
export function failure({ group, links }: Affected, product: Product, scenario: Scenario): Effect | undefined {
  const certain = links.filter((l) => l.certain);
  const providers = certain.filter((l) => l.via === 'provider');
  const roles = providers.flatMap((l) => l.roles);
  const runsOn = lost(roles.filter((r) => PRODUCT_ROLES.has(r)));
  switch (group) {
    case 'direct':
      return { text: scenario.event === 'country' ? 'Service cut off' : 'Service stops', light: 'bad' };
    case 'hosting': {
      const gone = new Set(providers.map((l) => l.path[0]?.id));
      const another = product.dependencies.some((d) => d.role === 'hosting' && !gone.has(d.org));
      return another
        ? { text: `Loses ${runsOn}; another host is recorded`, light: 'partial' }
        : { text: `Loses ${runsOn}`, light: 'bad' };
    }
    case 'location': {
      const others = certain.some((l) => l.via === 'location' && l.others.length > 0);
      return {
        text: `Data stored there out of reach${runsOn ? `, loses ${runsOn}` : ''}`,
        light: others ? 'partial' : 'bad',
      };
    }
    case 'provider':
      return { text: `Loses ${runsOn}`, light: 'partial' };
    case 'software':
      return { text: `Runs on, without updates${runsOn ? ` and ${runsOn}` : ''}`, light: 'partial' };
    case 'service':
      return { text: `Runs on; vendor loses ${lost(roles)}`, light: 'partial' };
    case 'possible': {
      const [first] = links;
      if (first?.via === 'beyond') return { text: `May lose ${lost(first.roles)}`, light: 'unknown' };
      if (first?.via === 'provider') return { text: `May lose ${lost(first.roles)}`, light: 'unknown' };
      if (first?.via === 'location') return { text: 'Data may be out of reach', light: 'unknown' };
      return { text: youHost(product) ? 'May lose updates' : 'May stop', light: 'unknown' };
    }
    default:
      return undefined;
  }
}

/** The same for a takeover: the laws that come or go, then the verdicts. */
export function takeoverEffect({ laws, verdicts }: Changes): Effect {
  const named = (list: LawChange[]) => and.format(list.map((l) => l.short));
  const gained = laws.filter((l) => !l.before);
  const lostLaws = laws.filter((l) => !l.after);
  const worse = verdicts.some((v) => v.after.light === 'bad');
  if (gained.length > 0) {
    const certain = gained.filter((l) => !l.after!.presumed);
    return certain.length > 0
      ? { text: `Newly under ${named(certain)}`, light: worse ? 'bad' : 'partial' }
      : { text: `Possibly under ${named(gained)}`, light: 'unknown' };
  }
  if (lostLaws.length > 0) return { text: `No longer under ${named(lostLaws)}`, light: 'partial' };
  if (laws.length > 0) return { text: `${named(laws)}: different reach`, light: 'partial' };
  if (verdicts.length > 0)
    return {
      text: `Verdict changes: ${and.format(verdicts.map((v) => DIMENSION_LABELS[v.dimension]))}`,
      light: worse ? 'bad' : 'partial',
    };
  return { text: 'Nothing changes', light: 'self' };
}

export interface ScenarioText {
  /** Follows "What if", so it can start in lower case. */
  title: string;
  /** What the scenario takes as given. */
  assumed: string;
  groups: Record<Group, { heading: string; intro: string }>;
}

export function scenarioText(s: Scenario, ds: Dataset): ScenarioText {
  const name = s.event === 'country' ? '' : (ds.orgs[s.org]?.name ?? s.org);
  const where = s.event === 'provider' ? '' : article(ds.countries[s.country] ?? s.country);
  const rest = {
    unknown: {
      heading: 'Unknown: facts are missing',
      intro:
        'No link is recorded, but the facts that could rule one out are not documented. Do not read this as unaffected: ask the vendor.',
    },
    self: {
      heading: 'Depends on where you run it',
      intro: 'Software you run yourself, with no recorded link. Check the servers and services you run it on.',
    },
    none: {
      heading: 'No link recorded',
      intro:
        'Operator, hosting provider and data location are documented, and nothing recorded leads to this event. That is no all-clear: vendors often publish incomplete lists of their providers, and an owner may not be known.',
    },
  };
  if (s.event === 'provider')
    return {
      title: `${name} becomes unavailable`,
      assumed: `Assumed: ${name} stops providing its services. Companies it owns, or that own it, keep running.`,
      groups: {
        direct: {
          heading: 'Stop directly: it runs them',
          intro: `${name} runs these tools itself.`,
        },
        hosting: {
          heading: 'Lose their hosting: it is their provider',
          intro: 'Without hosting, usually the whole tool is down. Tools with another recorded host are marked.',
        },
        location: { heading: '', intro: '' },
        provider: {
          heading: 'Lose a function: it is their provider',
          intro: 'The tool uses it for one part of what it does, such as payments, email delivery or AI.',
        },
        software: {
          heading: 'Keep running, but lose updates: software you run yourself',
          intro: 'What you have installed is yours to run. Updates and support come from the affected developer.',
        },
        service: {
          heading: 'Keep running: only the vendor loses a service',
          intro:
            'The vendor uses it for support, analytics, development or other services. The tool is not recorded as running on it.',
        },
        possible: {
          heading: 'Possibly affected',
          intro:
            "The tool's own provider is recorded as using the unavailable one. Whether that affects the tool is not known.",
        },
        ...rest,
        none: {
          ...rest.none,
          intro: `${rest.none.intro} Tools that only share an owner with ${name} are listed here too.`,
        },
      },
    };
  if (s.event === 'country')
    return {
      title: `${where} cuts off access`,
      assumed: `Assumed: organisations based in ${where}, or controlled from there, stop serving you, and data stored there is out of reach.`,
      groups: {
        direct: {
          heading: 'Cut off directly: operator or owner there',
          intro: `The operator, or a company that controls it, is based in ${where}.`,
        },
        hosting: {
          heading: 'Lose their hosting: provider there',
          intro: `The tool is hosted by a provider based in ${where} or controlled from there. Without hosting, usually the whole tool is down. Tools with another recorded host are marked.`,
        },
        location: {
          heading: 'Lose access to data stored there',
          intro: `Operator and owners are not recorded there, but the tool stores data in ${where}.`,
        },
        provider: {
          heading: 'Lose a function: provider there',
          intro: `The tool uses a provider based in ${where}, or controlled from there, for one part of what it does, such as payments, email delivery or AI.`,
        },
        software: {
          heading: 'Keep running, but lose updates: software you run yourself',
          intro: 'What you have installed is yours to run. Updates and support come from the affected developer.',
        },
        service: {
          heading: 'Keep running: only the vendor loses a service',
          intro:
            'The vendor uses a provider from there for support, analytics, development or other services. The tool is not recorded as running on it.',
        },
        possible: {
          heading: 'Possibly affected',
          intro:
            "The link rests on an owner that the sources do not confirm, on the storage region you chose, on a location given only as a group of countries such as the EU, or on what the tool's provider itself runs on.",
        },
        ...rest,
      },
    };
  return {
    title: `${name} is bought by a company from ${where}`,
    assumed: `Assumed: a buyer based in ${where} takes full control of ${name}. Its recorded owners drop out, and the companies it controls go with it. Everything else stays as recorded.`,
    groups: {
      direct: {
        heading: 'Directly: the new owner controls the operator',
        intro: `${name}, or a company it controls, runs these tools.`,
      },
      hosting: { heading: '', intro: '' },
      location: { heading: '', intro: '' },
      provider: {
        heading: 'Through a provider they run on',
        intro: 'The operator keeps its owner, but a provider the tool runs on gets a new one.',
      },
      software: {
        heading: 'Software you run yourself: its developer',
        intro: 'The new owner controls the developer, and with it the updates, but not the data you store in it.',
      },
      service: {
        heading: 'Only through a service the vendor uses',
        intro: 'A provider the vendor uses for support, analytics, development or other services gets a new owner.',
      },
      possible: { heading: 'Possibly affected', intro: 'The link rests on an owner that the sources do not confirm.' },
      ...rest,
    },
  };
}

/** For tools that share their name with another one, the operator that tells them apart. */
export function sameNames(ds: Dataset): Map<string, string> {
  const byName = Map.groupBy(Object.values(ds.products), (p) => p.name.toLowerCase());
  return new Map(
    [...byName.values()]
      .filter((list) => list.length > 1)
      .flat()
      .map((p) => [p.id, (p.operator && ds.orgs[p.operator]?.name) || p.id]),
  );
}

// ---------- Address ----------

/**
 * The scenario in the part of the address after the "#", which browsers do not send to the server. The tools of a list
 * are never part of it; a visitor can add them to a link they copy (toolsToHash in tool-list.ts).
 */
export function scenarioToHash(s: Scenario): string {
  const p = new URLSearchParams({ event: s.event });
  if (s.event !== 'country') p.set('org', s.org);
  if (s.event !== 'provider') p.set('country', s.country);
  return `#${p.toString()}`;
}

/** The scenario of an address, or null if it holds none that the data knows. */
export function scenarioFromHash(hash: string, ds: Dataset): Scenario | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const [event, org, country] = [p.get('event'), p.get('org') ?? '', (p.get('country') ?? '').toUpperCase()];
  const [hasOrg, hasCountry] = [Object.hasOwn(ds.orgs, org), Object.hasOwn(ds.countries, country)];
  if (event === 'provider' && hasOrg) return { event, org };
  if (event === 'country' && hasCountry) return { event, country };
  if (event === 'takeover' && hasOrg && hasCountry) return { event, org, country };
  return null;
}

// ---------- Organisations to pick ----------

/** Large hosting and network providers offered as buttons, with the names they are known by; every other company can be found by search. */
export const MAJOR_HOSTS = new Map([
  ['aws', 'AWS'],
  ['google', 'Google'],
  ['microsoft', 'Microsoft'],
  ['cloudflare', 'Cloudflare'],
  ['hetzner', 'Hetzner'],
  ['ovhcloud', 'OVHcloud'],
  ['scaleway', 'Scaleway'],
  ['digitalocean', 'DigitalOcean'],
  ['oracle', 'Oracle'],
  ['ionos', 'IONOS'],
  ['leaseweb', 'Leaseweb'],
  ['upcloud', 'UpCloud'],
  ['ibm', 'IBM'],
  ['linode', 'Linode (Akamai)'],
  ['vercel', 'Vercel'],
  ['deutsche-telekom', 'Deutsche Telekom'],
]);

export interface OrgOption {
  org: Org;
  /** Tools it runs, owns or serves as a provider, itself or through companies it controls. */
  tools: Set<string>;
  /** Some tool names it as operator or provider: without that, it can only be an owner and an outage reaches nothing. */
  named: boolean;
  /** Tools it runs itself, by name. */
  runs: string[];
  /** Tools that run on it (PRODUCT_ROLES), as they name it. */
  hosts: number;
}

/** Every organisation with a recorded role for a tool, most tools first. */
export function orgOptions(ds: Dataset): OrgOption[] {
  const options = new Map<string, OrgOption>();
  const option = (org: Org) => {
    let o = options.get(org.id);
    if (!o) options.set(org.id, (o = { org, tools: new Set(), named: false, runs: [], hosts: 0 }));
    return o;
  };
  const graphs = new Map<string, ControlNode[]>();
  const graph = (id: string) => {
    let g = graphs.get(id);
    if (!g) graphs.set(id, (g = controlGraph(id, ds.orgs)));
    return g;
  };
  for (const p of Object.values(ds.products)) {
    for (const id of new Set([...(p.operator ? [p.operator] : []), ...p.dependencies.map((d) => d.org)]))
      graph(id).forEach(({ org }, i) => {
        const o = option(org);
        o.tools.add(p.id);
        o.named ||= i === 0;
      });
    const operator = p.operator && ds.orgs[p.operator];
    if (operator) option(operator).runs.push(p.name);
    for (const id of new Set(p.dependencies.filter((d) => PRODUCT_ROLES.has(d.role)).map((d) => d.org))) {
      const org = ds.orgs[id];
      if (org) option(org).hosts += 1;
    }
  }
  return [...options.values()].sort(
    (a, b) => b.tools.size - a.tools.size || a.org.name.localeCompare(b.org.name, 'en'),
  );
}
