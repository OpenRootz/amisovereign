// What changed between two versions of a record in data/, in plain sentences. It compares parsed values, never lines of
// text, so formatting, key order and comments make no difference.
//
// What counts is a fact that a verdict, a law's reach or a listing can depend on:
// - tools: name, service or software, operator or developer, storage locations and whether the customer picks them,
//   providers with their role and access, encryption, open source and licence, self-hosting, data export,
//   an announced or past end
// - organisations: name, country, owners with control and certainty, sanctions and restriction listings
// - laws: name, jurisdiction, what triggers them, what they cover
// Left out: entries in official registers (they never change a verdict), sources and their dates, notes, descriptions,
// websites and brands, how the directory sorts its tools (categories, types, related tools, add-ons), owner shares
// (free text), and what only the sanctions screening reads.
import { formatPartial } from './maintenance.ts';
import type { Dependency, Law, Org, Ownership, Product, SanctionListing } from './types.ts';

export type RecordKind = 'product' | 'org' | 'law';

/** A part of a record. Changes to the same part of many records at once are folded by it (changes.ts). */
export type Field =
  | 'added'
  | 'removed'
  | 'name'
  | 'kind'
  | 'operator'
  | 'hosting'
  | 'dependencies'
  | 'encryption'
  | 'licence'
  | 'self-hosting'
  | 'export'
  | 'maintenance'
  | 'country'
  | 'owners'
  | 'listings'
  | 'law';

export interface Change {
  field: Field;
  text: string;
}

/** Names for the ids and codes in a record. */
export interface Names {
  org: (id: string) => string;
  place: (code: string) => string;
  regime: (id: string) => string;
}

const ROLE: Record<Dependency['role'], string> = {
  hosting: 'Hosting',
  cdn: 'CDN',
  dns: 'DNS',
  'email-delivery': 'Email delivery',
  payments: 'Payments',
  analytics: 'Analytics',
  support: 'Support',
  ai: 'AI',
  sync: 'Sync',
  development: 'Development',
  other: 'Other',
};
const ACCESS: Record<Dependency['data'], string> = {
  content: 'content',
  metadata: 'metadata only',
  none: 'no user data',
};
const ENCRYPTION: Record<Product['encryption'], string> = {
  e2e: 'end-to-end',
  'zero-access': 'zero-access',
  'at-rest': 'at rest',
  transport: 'in transit only',
  unknown: 'not documented',
};
const OPEN: Record<Product['open_source'], string> = {
  full: 'open source',
  'open-core': 'open core',
  clients: 'only the apps are open source',
  none: 'proprietary',
};
const EXPORT: Record<Product['data_export'], string> = {
  'open-format': 'open formats',
  proprietary: 'proprietary format',
  none: 'none',
  unknown: 'not documented',
};
const KIND: Record<Product['kind'], string> = { service: 'service', software: 'self-hosted software' };
const COVERS: Record<Law['covers'], string> = {
  content: 'content',
  metadata: 'metadata',
  both: 'content and metadata',
};
const TRIGGER: Record<Law['triggers'][number], string> = {
  control: 'organisations based in or owned from the jurisdiction',
  location: 'data stored in the jurisdiction',
};

/** A list in one line; a long one, such as every country of the EEA, is cut short. */
export const enumerate = (items: string[], max = 8) =>
  items.length <= max ? items.join(', ') : `${items.slice(0, max - 2).join(', ')} and ${items.length - max + 2} more`;

/** "X added: …" and "X removed: …" for what is only in one of two lists. */
function listChange(what: string, before: string[], after: string[]): string[] {
  const added = after.filter((x) => !before.includes(x));
  const removed = before.filter((x) => !after.includes(x));
  const line = (items: string[], verb: string) =>
    items.length > 0 ? [`${what}${items.length > 1 ? 's' : ''} ${verb}: ${enumerate(items)}`] : [];
  return [...line(added, 'added'), ...line(removed, 'removed')];
}

/** "X changed: a → b", or "X added: b" and "X removed: a" if there was or is none. */
function valueChange(what: string, before: string | undefined, after: string | undefined): string[] {
  if (before === after) return [];
  if (before === undefined) return [`${what} added: ${after}`];
  if (after === undefined) return [`${what} removed: ${before}`];
  return [`${what} changed: ${before} → ${after}`];
}

/** For fields that always have a value in words. */
const wordChange = <K extends string>(what: string, words: Record<K, string>, before: K, after: K) =>
  valueChange(what, words[before] ?? before, words[after] ?? after);

function dependencyChanges(before: Dependency[], after: Dependency[], names: Names): string[] {
  const key = (d: Dependency) => `${d.role}|${names.org(d.org)}`;
  // A provider may be listed twice in one role; it counts with the most it can access.
  const rank = ['none', 'metadata', 'content'];
  const index = (deps: Dependency[]) => {
    const map = new Map<string, Dependency>();
    for (const d of deps) {
      const known = map.get(key(d));
      if (!known || rank.indexOf(d.data) > rank.indexOf(known.data)) map.set(key(d), d);
    }
    return map;
  };
  const [old, now] = [index(before), index(after)];
  const lines: string[] = [];
  for (const role of Object.keys(ROLE) as Dependency['role'][]) {
    const providers = (map: Map<string, Dependency>) =>
      [...map.values()].filter((d) => d.role === role).map((d) => names.org(d.org));
    lines.push(
      ...listChange(`${ROLE[role]} provider`, providers(old), providers(now)).map((l) =>
        // "Other provider" reads as "another provider".
        l.replace(/^Other provider/, 'Provider'),
      ),
    );
  }
  for (const [k, d] of now) {
    const was = old.get(k);
    if (was && was.data !== d.data)
      lines.push(
        `Data access of ${names.org(d.org)} (${d.role === 'other' ? 'other services' : ROLE[d.role]}) changed: ` +
          `${ACCESS[was.data]} → ${ACCESS[d.data]}`,
      );
  }
  return lines;
}

function ownerChanges(before: Ownership[], after: Ownership[], names: Names): string[] {
  const lines: string[] = [];
  const controls = (o: Ownership) => o.control !== false;
  const named = (o: Ownership) => names.org(o.org) + (o.certainty === 'presumed' ? ' (presumed)' : '');
  const inBoth = (o: Ownership, list: Ownership[]) => list.find((x) => names.org(x.org) === names.org(o.org));
  const gone = before.filter((o) => !inBoth(o, after));
  const come = after.filter((o) => !inBoth(o, before));
  const [goneOwners, comeOwners] = [gone.filter(controls), come.filter(controls)];
  if (goneOwners.length > 0 && comeOwners.length > 0)
    lines.push(`Owner changed: ${goneOwners.map(named).join(', ')} → ${comeOwners.map(named).join(', ')}`);
  else lines.push(...listChange('Owner', goneOwners.map(named), comeOwners.map(named)));
  const minority = (list: Ownership[]) => list.filter((o) => !controls(o)).map(named);
  lines.push(...listChange('Minority owner', minority(gone), minority(come)));
  for (const o of after) {
    const was = inBoth(o, before);
    if (!was) continue;
    if (controls(was) !== controls(o))
      lines.push(
        `Owner ${names.org(o.org)} now recorded as ${controls(o) ? 'controlling' : 'a minority owner'}, ` +
          `before as ${controls(was) ? 'controlling' : 'a minority owner'}`,
      );
    if ((was.certainty === 'presumed') !== (o.certainty === 'presumed'))
      lines.push(
        o.certainty === 'presumed'
          ? `Owner ${names.org(o.org)} now recorded as presumed, before as confirmed`
          : `Owner ${names.org(o.org)} now recorded as confirmed, before as presumed`,
      );
  }
  return lines;
}

const listings = (list: SanctionListing[] | undefined, names: Names) => [
  ...new Set((list ?? []).map((l) => names.regime(l.regime))),
];

const places = (codes: string[], names: Names) => codes.map(names.place);

/** Only an end counts: a newer date of the last update is no news. */
function endChange(a: Product, b: Product): string[] {
  const end = (p: Product) => {
    const m = p.maintenance;
    if (!m || m.status === 'active') return undefined;
    const date = m.end_date && formatPartial(m.end_date);
    return m.status === 'ending' ? `announced for ${date}` : `discontinued${date ? ` (${date})` : ''}`;
  };
  return valueChange('End of the tool', end(a), end(b));
}

function productChanges(a: Product, b: Product, names: Names): Array<[Field, string[]]> {
  const role = (p: Product) => (p.kind === 'software' ? 'Developer' : 'Operator');
  const org = (p: Product) => (p.operator === undefined ? undefined : names.org(p.operator));
  const choice = (p: Product) => p.hosting_mode === 'customer-choice';
  return [
    ['name', valueChange('Name', a.name, b.name)],
    ['kind', wordChange('Type of offer', KIND, a.kind, b.kind)],
    ['operator', valueChange(role(b), org(a), org(b))],
    [
      'hosting',
      [
        ...listChange('Storage location', places(a.hosting ?? [], names), places(b.hosting ?? [], names)),
        ...(choice(a) === choice(b)
          ? []
          : [
              choice(b)
                ? 'Storage location now recorded as chosen by the customer'
                : 'Storage location no longer recorded as chosen by the customer',
            ]),
      ],
    ],
    ['dependencies', dependencyChanges(a.dependencies ?? [], b.dependencies ?? [], names)],
    ['encryption', wordChange('Encryption', ENCRYPTION, a.encryption, b.encryption)],
    [
      'licence',
      [
        ...wordChange('Open source status', OPEN, a.open_source, b.open_source),
        ...valueChange('Licence', a.license, b.license),
      ],
    ],
    [
      'self-hosting',
      a.self_hostable === b.self_hostable
        ? []
        : [b.self_hostable ? 'Now recorded as self-hostable' : 'No longer recorded as self-hostable'],
    ],
    ['maintenance', endChange(a, b)],
    ['export', wordChange('Data export', EXPORT, a.data_export, b.data_export)],
  ];
}

function orgChanges(a: Org, b: Org, names: Names): Array<[Field, string[]]> {
  const country = (o: Org) => (o.country === undefined ? undefined : names.place(o.country));
  return [
    ['name', valueChange('Name', a.name, b.name)],
    ['country', valueChange('Country', country(a), country(b))],
    ['owners', ownerChanges(a.owners ?? [], b.owners ?? [], names)],
    [
      'listings',
      [
        ...listChange('Sanctions listing', listings(a.sanctions, names), listings(b.sanctions, names)),
        ...listChange('Restriction listing', listings(a.restrictions, names), listings(b.restrictions, names)),
      ],
    ],
  ];
}

function lawChanges(a: Law, b: Law, names: Names): Array<[Field, string[]]> {
  const triggers = (l: Law) => l.triggers.map((t) => TRIGGER[t] ?? t);
  return [
    [
      'law',
      [
        ...valueChange('Name', a.name, b.name),
        ...valueChange('Jurisdiction', names.place(a.jurisdiction), names.place(b.jurisdiction)),
        ...listChange('Trigger', triggers(a), triggers(b)),
        ...wordChange('Data covered', COVERS, a.covers, b.covers),
      ],
    ],
  ];
}

/** The changes from one version of a record to the next; undefined stands for "no such record". */
export function diffRecord(kind: RecordKind, before: unknown, after: unknown, names: Names): Change[] {
  const what = { product: 'Tool', org: 'Organisation', law: 'Law' }[kind];
  if (before === undefined && after === undefined) return [];
  if (before === undefined) return [{ field: 'added', text: `${what} added to the directory` }];
  if (after === undefined) return [{ field: 'removed', text: `${what} removed from the directory` }];
  const parts =
    kind === 'product'
      ? productChanges(before as Product, after as Product, names)
      : kind === 'org'
        ? orgChanges(before as Org, after as Org, names)
        : lawChanges(before as Law, after as Law, names);
  return parts.flatMap(([field, lines]) => lines.map((text) => ({ field, text })));
}
