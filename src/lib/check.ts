import { youHost } from './kind.ts';
import { isOver } from './maintenance.ts';
import type { Dataset, Source } from './types.ts';

export interface Issue {
  level: 'error' | 'warning';
  where: string;
  message: string;
}

const STALE_DAYS = 365;
/** C5 reports are usually repeated every year; warn when the audited period ended longer ago than this. */
const AUDIT_MONTHS = 18;

/** Values that occur more than once, each named once. */
export const duplicates = (values: string[]) => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];

/** Addresses of the sources without a date, anywhere in a record: its page says "Date unknown" for them. */
export function undated(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(undated);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, v]) =>
    key === 'sources' ? (v as Source[]).filter((s) => !s.updated_at).map((s) => s.url) : undated(v),
  );
}

/** Referential and semantic checks that JSON Schema cannot express. */
export function checkDataset(ds: Dataset, today = new Date()): Issue[] {
  const issues: Issue[] = [];
  const err = (where: string, message: string) => issues.push({ level: 'error', where, message });
  const warn = (where: string, message: string) => issues.push({ level: 'warning', where, message });

  const monthsAgo = (months: number) => {
    const d = new Date(today);
    d.setUTCMonth(d.getUTCMonth() - months);
    return d.toISOString().slice(0, 10);
  };
  const isCountry = (c: string) => Object.hasOwn(ds.countries, c);
  const isCode = (c: string) => isCountry(c) || Object.hasOwn(ds.blocs, c);
  // Own entries only: an id such as "constructor" must not find what every object has.
  const get = <T>(all: Record<string, T>, id: string): T | undefined => (Object.hasOwn(all, id) ? all[id] : undefined);
  const categories = new Set(ds.categories.map((c) => c.id));
  const groups = new Set(ds.categoryGroups.map((g) => g.id));
  for (const c of ds.categories)
    if (!groups.has(c.group)) err(`categories/${c.id}`, `unknown category group "${c.group}"`);

  const types = new Map(ds.toolTypes.map((t) => [t.id, t]));
  for (const t of ds.toolTypes) {
    if (!categories.has(t.category)) err(`types/${t.id}`, `unknown category "${t.category}"`);
  }

  // updated_at is a calendar date without a timezone. It is only "in the future" once no timezone
  // (the latest is UTC+14) has reached that date yet, so the check does not depend on where it runs.
  const latestToday = new Date(today.getTime() + 14 * 3_600_000).toISOString().slice(0, 10);
  const checkSources = (where: string, sources: Source[] | undefined) => {
    for (const s of sources ?? []) {
      if (!s.updated_at) continue;
      const age = (today.getTime() - new Date(s.updated_at).getTime()) / 86_400_000;
      if (Number.isNaN(age)) err(where, `invalid updated_at date "${s.updated_at}"`);
      else if (String(s.updated_at).slice(0, 10) > latestToday)
        err(where, `updated_at date ${s.updated_at} is in the future`);
      else if (age > STALE_DAYS)
        warn(where, `source ${s.url} last updated ${s.updated_at} (older than ${STALE_DAYS} days)`);
    }
  };

  const notFuture = (where: string, what: string, date: string | undefined) => {
    if (date && date > latestToday) err(where, `${what} date ${date} is in the future`);
  };

  for (const bloc of Object.values(ds.blocs)) {
    for (const m of bloc.members) if (!isCountry(m)) err(`bloc ${bloc.id}`, `unknown country code "${m}"`);
  }

  for (const p of ds.perspectives) {
    for (const c of [...p.trust, ...(p.default_for ?? [])])
      if (!isCode(c)) err(`perspective ${p.id}`, `unknown code "${c}"`);
  }

  for (const org of Object.values(ds.orgs)) {
    const where = `orgs/${org.id}`;
    if (org.country !== undefined && !isCountry(org.country)) err(where, `unknown country "${org.country}"`);
    for (const id of duplicates((org.owners ?? []).map((o) => o.org))) err(where, `owner "${id}" is recorded twice`);
    for (const l of [...(org.sanctions ?? []), ...(org.restrictions ?? [])])
      notFuture(where, `${l.regime} since`, l.since);
    for (const id of duplicates([...(org.sanctions ?? []), ...(org.restrictions ?? [])].map((l) => l.regime)))
      err(where, `a listing under "${id}" is recorded twice`);
    for (const c of org.screening_cleared ?? [])
      if (!get(ds.sanctionRegimes, c.regime)) err(where, `screening_cleared names an unknown list "${c.regime}"`);
    for (const o of org.owners ?? []) {
      if (!get(ds.orgs, o.org)) err(where, `owner "${o.org}" does not exist`);
      if (o.org === org.id) err(where, 'an org cannot own itself');
      const share = o.share ?? '';
      if (o.certainty === 'presumed' && !(o.sources ?? []).length)
        err(where, `presumed owner "${o.org}" needs its own sources that make the claim`);
      if (/\bunclear\b/i.test(share))
        err(
          where,
          `owner "${o.org}" is marked unclear: without a source claiming ownership, drop it and explain in notes`,
        );
      if (/\bpresum/i.test(share) && o.certainty !== 'presumed')
        err(where, `owner "${o.org}" share says presumed: set certainty: presumed`);
      checkSources(where, o.sources);
    }
    for (const l of org.sanctions ?? []) {
      const r = get(ds.sanctionRegimes, l.regime);
      if (!r) err(where, `unknown sanctions regime "${l.regime}"`);
      else if (r.kind === 'restriction')
        err(where, `"${l.regime}" is a restriction list: record it under restrictions`);
      checkSources(where, l.sources);
    }
    for (const l of org.restrictions ?? []) {
      const r = get(ds.sanctionRegimes, l.regime);
      if (!r) err(where, `unknown restriction list "${l.regime}"`);
      else if (r.kind !== 'restriction') err(where, `"${l.regime}" is a sanctions regime: record it under sanctions`);
      checkSources(where, l.sources);
    }
    if (org.country === undefined && !org.notes)
      err(where, 'an org without a country needs notes saying what is documented');
    checkSources(where, org.sources);
  }

  for (const r of Object.values(ds.sanctionRegimes)) {
    if (!r.global && !r.jurisdiction) err(`sanctions ${r.id}`, 'needs a jurisdiction or global: true');
    if (r.jurisdiction && !isCode(r.jurisdiction)) err(`sanctions ${r.id}`, `unknown jurisdiction "${r.jurisdiction}"`);
    if ((r.screening === 'opensanctions') !== Boolean(r.dataset))
      err(`sanctions ${r.id}`, 'screening: opensanctions needs a dataset, and dataset needs screening: opensanctions');
  }

  for (const s of Object.values(ds.assuranceSchemes)) {
    if (!s.levels === !s.status) err(`assurance ${s.id}`, 'needs either levels or a status');
    if (s.ranked === false && !s.levels) err(`assurance ${s.id}`, 'ranked: false needs levels');
    if (!isCode(s.jurisdiction)) err(`assurance ${s.id}`, `unknown jurisdiction "${s.jurisdiction}"`);
    checkSources(`assurance ${s.id}`, [s]);
  }

  // Ownership cycles along controlling links.
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, stack: string[]) => {
    const org = get(ds.orgs, id);
    if (state.get(id) === 'done' || !org) return;
    if (state.get(id) === 'visiting') {
      err(`orgs/${id}`, `ownership cycle: ${[...stack.slice(stack.indexOf(id)), id].join(' -> ')}`);
      return;
    }
    state.set(id, 'visiting');
    for (const o of org.owners ?? []) if (o.control !== false) visit(o.org, [...stack, id]);
    state.set(id, 'done');
  };
  for (const id of Object.keys(ds.orgs)) visit(id, []);

  for (const law of Object.values(ds.laws)) {
    if (!isCode(law.jurisdiction)) err(`laws/${law.id}`, `unknown jurisdiction "${law.jurisdiction}"`);
    checkSources(`laws/${law.id}`, law.sources);
  }

  for (const p of Object.values(ds.products)) {
    const where = `products/${p.id}`;
    if (p.operator !== undefined && !get(ds.orgs, p.operator)) err(where, `operator "${p.operator}" does not exist`);
    for (const c of p.categories) if (!categories.has(c)) err(where, `unknown category "${c}"`);
    for (const t of p.types ?? []) if (!types.has(t)) err(where, `unknown type "${t}"`);
    // The types decide the categories, so that a tool is never filed where its page offers no alternatives.
    if (p.types?.every((t) => types.has(t))) {
      const expected = [...new Set(p.types.map((t) => types.get(t)!.category))].join(', ');
      if (p.categories.join(', ') !== expected)
        err(where, `categories must be those of its types, in the same order: [${expected}]`);
    }
    for (const r of p.related ?? []) {
      const other = get(ds.products, r);
      if (!other) err(where, `related product "${r}" does not exist`);
      else if (r === p.id) err(where, 'a product cannot be related to itself');
      else if (!(other.related ?? []).includes(p.id)) warn(where, `related product "${r}" does not link back`);
    }
    for (const e of p.extends ?? []) {
      const platform = get(ds.products, e);
      if (!platform) err(where, `extended product "${e}" does not exist`);
      else if (e === p.id) err(where, 'a product cannot extend itself');
      else if (platform.extends?.length) err(where, `"${e}" is itself an add-on: extend the platform instead`);
    }
    if (p.hosting_mode === 'customer-choice' && p.hosting.length === 0)
      warn(where, 'customer-choice hosting should list the countries on offer');
    // A bloc (e.g. EU) is allowed when the vendor names only the region, not the country.
    for (const h of p.hosting) if (!isCode(h)) err(where, `unknown hosting country or bloc "${h}"`);
    if (youHost(p) && p.hosting.length > 0)
      warn(where, 'self-hosted software entries usually have no hosting (users host it)');
    for (const d of duplicates(p.dependencies.map((d) => `${d.org}" as "${d.role}`)))
      err(where, `dependency "${d}" is recorded twice`);
    for (const d of p.dependencies) {
      if (!get(ds.orgs, d.org)) err(where, `dependency "${d.org}" does not exist`);
      checkSources(where, d.sources);
    }
    const entries = new Set<string>();
    for (const a of p.assurance ?? []) {
      const scheme = get(ds.assuranceSchemes, a.scheme);
      if (!scheme) err(where, `unknown assurance scheme "${a.scheme}"`);
      // A scheme without a register (C5) may leave the type out when the provider's page does not state it.
      else if (scheme.levels && !a.level && !scheme.no_register)
        err(where, `${a.scheme} entry "${a.service}" needs a level`);
      else if (a.level && !scheme.levels?.includes(a.level))
        err(where, `"${a.level}" is not a level of assurance scheme "${a.scheme}"`);
      const key = [a.scheme, a.service, a.reference].join('|');
      if (entries.has(key)) err(where, `${a.scheme} entry "${a.service}" is recorded twice`);
      entries.add(key);
      // Without a register (C5), the provider's own page must state at least the type or the audited period.
      if (scheme?.no_register && !a.audited && !a.level)
        err(where, `${a.scheme} entry "${a.service}" needs a type or the audited period: the scheme has no register`);
      if (a.audited && !scheme?.no_register)
        err(where, `${a.scheme} entry "${a.service}": audited is only for schemes without a register`);
      if (a.audited?.from && a.audited.from > a.audited.to)
        err(where, `${a.scheme} entry "${a.service}" has an audited period that ends before it starts`);
      if (a.audited && a.audited.to < monthsAgo(AUDIT_MONTHS))
        warn(
          where,
          `${a.scheme} entry "${a.service}" covers a period that ended on ${a.audited.to}: look for a newer report`,
        );
      notFuture(where, `${a.scheme} entry "${a.service}": since`, a.since);
      notFuture(where, `${a.scheme} entry "${a.service}": audited`, a.audited?.to);
      if (a.since && a.until && a.until < a.since) err(where, `${a.scheme} entry "${a.service}" ends before it starts`);
      if (a.until && a.until < today.toISOString().slice(0, 10) && !a.renewal_pending)
        warn(where, `${a.scheme} entry "${a.service}" ended on ${a.until}: look it up again`);
      checkSources(where, a.sources);
    }
    const m = p.maintenance;
    if (m) {
      if (m.status === 'active' && !m.last_update) err(where, 'maintenance: active needs last_update');
      if (m.status === 'active' && m.end_date) err(where, 'maintenance: active cannot have an end_date');
      if (m.status === 'ending' && !m.end_date) err(where, 'maintenance: ending needs end_date');
      if (m.status === 'ending' && m.end_date && isOver(m.end_date, today))
        warn(where, `maintenance: the announced end ${m.end_date} has passed: look it up again`);
      const soonest = (date: string) => latestToday.slice(0, date.length);
      if (m.last_update && m.last_update > soonest(m.last_update))
        err(where, `maintenance: last_update ${m.last_update} is in the future`);
      if (m.status === 'discontinued' && m.end_date && m.end_date > soonest(m.end_date))
        err(where, `maintenance: end_date ${m.end_date} is in the future: use ending`);
      if (m.successor === p.id) err(where, 'maintenance: a product cannot be its own successor');
      else if (m.successor && !get(ds.products, m.successor))
        err(where, `maintenance: successor "${m.successor}" does not exist`);
      checkSources(where, m.sources);
    }
    if (p.operator === undefined && !p.notes)
      err(where, 'a product without an operator needs notes saying what is documented');
    checkSources(where, p.sources);
  }

  return issues;
}
