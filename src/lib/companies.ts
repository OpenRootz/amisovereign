// The organisations behind several tools, for the company pages (/companies/<id>/) and their markdown versions: what
// they run, what they own through other companies and which tools name them as a provider. Facts only, the same for
// every visitor. Owners that sources do not confirm are named as such and never counted.
import { pageGraph } from './agents.ts';
import { citation } from './cite.ts';
import { article } from './faq.ts';
import { newestCheck, checkedDate } from './freshness.ts';
import { controlGraph, inJurisdiction } from './graph.ts';
import { jurisdictionName } from './laws.ts';
import { loadDataset } from './load.ts';
import { markdownFooter, markdownPath } from './markdown.ts';
import { PAGES } from './page-meta.ts';
import type { Dataset, Dependency, Law, Org, ProductView, Source } from './types.ts';
import { allViews } from './views.ts';
import { SITE } from '../site.ts';

/** An organisation behind fewer tools gets no page: it would only repeat the tool pages. */
export const COMPANY_MIN_TOOLS = 3;

export const companyUrl = (id: string) => `/companies/${id}/`;

export interface UsedBy {
  view: ProductView;
  roles: Dependency['role'][];
  /** The most user data it can access in this tool, before end-to-end encryption. */
  data: Dependency['data'];
}

export interface Company {
  org: Org;
  /** Tools it operates or develops itself. */
  runs: ProductView[];
  /** Tools run by companies it controls, through confirmed owners only. */
  owns: ProductView[];
  /** Tools that name it among their providers. */
  usedBy: UsedBy[];
  /** Distinct tools over the three lists. */
  total: number;
  /** Newest check among its own sources and those of the tools listed. */
  checked?: string;
}

const ROLE_TEXT: Record<Dependency['role'], string> = {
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
  other: 'Other services',
};
const ROLES = Object.keys(ROLE_TEXT) as Dependency['role'][];
const ACCESS: Dependency['data'][] = ['content', 'metadata', 'none'];
export const ACCESS_TEXT: Record<Dependency['data'], string> = {
  content: 'Content',
  metadata: 'Metadata',
  none: 'No data access',
};
export const rolesText = (roles: Dependency['role'][]) => roles.map((r) => ROLE_TEXT[r]).join(', ');

/** Every organisation behind COMPANY_MIN_TOOLS tools or more, most tools first. Natural persons get no page. */
export function findCompanies(ds: Dataset, views: ProductView[]): Company[] {
  const found = new Map<string, Company>();
  const entry = (org: Org) => {
    let c = found.get(org.id);
    if (!c) found.set(org.id, (c = { org, runs: [], owns: [], usedBy: [], total: 0 }));
    return c;
  };
  for (const view of views.toSorted((a, b) => a.product.name.localeCompare(b.product.name, 'en'))) {
    view.chain.forEach((org, i) => {
      if (i === 0) entry(org).runs.push(view);
      else if (!view.presumed.includes(org.id)) entry(org).owns.push(view);
    });
    for (const [id, deps] of Map.groupBy(view.product.dependencies, (d) => d.org)) {
      const org = ds.orgs[id];
      if (!org) continue;
      const roles = new Set(deps.map((d) => d.role));
      entry(org).usedBy.push({
        view,
        roles: ROLES.filter((r) => roles.has(r)),
        data: ACCESS.find((a) => deps.some((d) => d.data === a))!,
      });
    }
  }
  return [...found.values()]
    .map((c) => {
      const tools = [...c.runs, ...c.owns, ...c.usedBy.map((u) => u.view)];
      const own = checkedDate(companySources(c.org));
      const checked = newestCheck([...tools, ...(own ? [{ checked: own }] : [])]);
      return { ...c, total: new Set(tools.map((v) => v.product.id)).size, ...(checked ? { checked } : {}) };
    })
    .filter((c) => c.total >= COMPANY_MIN_TOOLS && c.org.kind !== 'individual')
    .sort((a, b) => b.total - a.total || a.org.name.localeCompare(b.org.name, 'en'));
}

let cache: Map<string, Company> | undefined;
const byId = () =>
  (cache ??= new Map(findCompanies(loadDataset(), Object.values(allViews())).map((c) => [c.org.id, c])));
export const companies = () => [...byId().values()];
/** The company page of an organisation, if it has one. */
export const companyPath = (id: string) => (byId().has(id) ? companyUrl(id) : undefined);

/** The sources of the organisation, its owner links and its listings, each once. */
export const companySources = (org: Org): Source[] =>
  [
    ...org.sources,
    ...(org.owners ?? []).flatMap((l) => l.sources ?? []),
    ...[...(org.sanctions ?? []), ...(org.restrictions ?? [])].flatMap((l) => l.sources),
  ].filter((s, i, a) => a.findIndex((x) => x.url === s.url) === i);

/** Companies it controls directly, as far as confirmed. */
export const controlledBy = (id: string, ds: Dataset) =>
  Object.values(ds.orgs)
    .filter((o) => o.owners?.some((l) => l.org === id && l.control !== false && l.certainty !== 'presumed'))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));

/** The recorded laws that apply through its own seat or that of a confirmed owner, each once with the nearest one. */
export function lawsFor(org: Org, ds: Dataset): Array<{ law: Law; through: Org }> {
  const chain = controlGraph(org.id, ds.orgs).filter((n) => !n.presumed);
  return Object.values(ds.laws).flatMap((law) => {
    if (!law.triggers.includes('control')) return [];
    const node = chain.find((n) => inJurisdiction(n.org.country, law.jurisdiction, ds.blocs));
    return node ? [{ law, through: node.org }] : [];
  });
}

/** Its own sanctions and restriction listings. Those of its owners are on their pages and on the sanctions page. */
export const listingsOf = (org: Org, ds: Dataset) =>
  [...(org.sanctions ?? []), ...(org.restrictions ?? [])].map((l) => ({
    ...l,
    name: ds.sanctionRegimes[l.regime]?.name ?? l.regime,
  }));

const tools = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'tool' : 'tools'}`;
/** Joins sentences; a name ending in a full stop ("Inc.") does not get a second one. */
const tidy = (s: string) => s.replace(/\.\.(?= |$)/g, '.');
const country = (org: Org, ds: Dataset) => (org.country ? (ds.countries[org.country] ?? org.country) : undefined);

export const companyTitle = ({ org, usedBy, runs, owns }: Company) =>
  usedBy.length === 0
    ? `${org.name}: owner and the tools behind it`
    : runs.length + owns.length === 0
      ? `${org.name}: owner and the tools that use it`
      : `${org.name}: owner, own tools and tools that use it`;

/** "used by 709 listed tools, runs 23" in the order of what the organisation is best known for here. */
export const companyCounts = ({ runs, owns, usedBy }: Company) =>
  [
    ...(usedBy.length > 0
      ? [`${tools(usedBy.length)} in the directory ${usedBy.length === 1 ? 'names' : 'name'} it as a provider`]
      : []),
    ...(runs.length > 0 ? [`it runs or develops ${tools(runs.length)} itself`] : []),
    ...(owns.length > 0
      ? [`${tools(owns.length)} ${owns.length === 1 ? 'belongs' : 'belong'} to it through companies it controls`]
      : []),
  ].join('; ');

/** The record in a few sentences that read on their own; also the meta description, so the facts come first. */
export function companySummary(c: Company, ds: Dataset): string {
  const { org } = c;
  const seat = country(org, ds);
  const named = (o: Org) => (country(o, ds) ? `${o.name} (${country(o, ds)})` : o.name);
  const links = (org.owners ?? []).filter((l) => l.control !== false && ds.orgs[l.org]);
  const list = (presumed: boolean) =>
    links
      .filter((l) => (l.certainty === 'presumed') === presumed)
      .map((l) => named(ds.orgs[l.org]!))
      .join(' and ');
  return tidy(
    [
      `${org.name} is ${seat ? `based in ${article(seat)}` : 'recorded without a country'}` +
        `${list(false) ? `, controlled by ${list(false)}` : ''}.`,
      ...(list(true) ? [`Sources point to ${list(true)} as owner but do not confirm it.`] : []),
      `${companyCounts(c).replace(/^i/, 'I')}.`,
    ].join(' '),
  );
}

/** JSON-LD of a company page: the page, its breadcrumb and the organisation. */
export function companyJsonLd(c: Company, ds: Dataset) {
  const { org } = c;
  const owner = (org.owners ?? []).find((l) => l.control !== false && l.certainty !== 'presumed');
  const parent = owner && ds.orgs[owner.org];
  return pageGraph({
    path: companyUrl(org.id),
    title: companyTitle(c),
    description: companySummary(c, ds),
    checked: c.checked,
    crumbs: [
      { name: PAGES.companies.crumb, path: '/companies/' },
      { name: org.name, path: companyUrl(org.id) },
    ],
    about: {
      '@type': 'Organization',
      name: org.name,
      ...(org.website && { url: org.website }),
      ...(org.country && { address: { '@type': 'PostalAddress', addressCountry: org.country } }),
      ...(parent && { parentOrganization: { '@type': 'Organization', name: parent.name } }),
    },
  });
}

const md = (s: string) => s.replace(/([\\`*_[\]<>|])/g, '\\$1');

/** /companies/<id>.md. Written here and not from the HTML: the longest lists would not fit one page (MARKDOWN_LIMIT). */
export function companyMarkdown(c: Company): string {
  const ds = loadDataset();
  const { org } = c;
  const page = (path: string) => new URL(path, SITE.url).href;
  const ref = (o: Org) => {
    const path = companyPath(o.id);
    const name = path && o.id !== org.id ? `[${md(o.name)}](${page(markdownPath(path))})` : md(o.name);
    return `${name} (${country(o, ds) ?? 'country not documented'})`;
  };
  const items = (views: ProductView[]) => views.map((v) => `${md(v.product.name)} \`${v.product.id}\``).join(', ');
  const lines = [`# ${md(org.name)}`, '', md(companySummary(c, ds)), '', '## Owner', ''];
  const links = (org.owners ?? []).filter((l) => ds.orgs[l.org]);
  if (links.length === 0) lines.push('- No controlling owner is documented.');
  for (const l of links) {
    const how =
      l.control === false
        ? 'Minority stake'
        : l.certainty === 'presumed'
          ? 'Presumably controlled by (not confirmed)'
          : 'Controlled by';
    lines.push(`- ${how}: ${ref(ds.orgs[l.org]!)}${l.share ? `, ${md(l.share)}` : ''}`);
  }
  if (org.notes) lines.push('', md(org.notes));
  const controls = controlledBy(org.id, ds);
  if (controls.length > 0) lines.push('', '## Companies it controls', '', ...controls.map((o) => `- ${ref(o)}`));
  const laws = lawsFor(org, ds);
  if (laws.length > 0) {
    lines.push('', '## Laws that apply to it', '');
    for (const { law, through } of laws)
      lines.push(
        `- [${md(law.short)}](${page(markdownPath(`/laws/${law.id}/`))}) (${md(jurisdictionName(law, ds))}), through ` +
          (through.id === org.id ? 'its own seat' : `its owner ${md(through.name)}`),
      );
  }
  const listings = listingsOf(org, ds);
  if (listings.length > 0) {
    lines.push('', '## Sanctions and restriction lists', '');
    for (const l of listings)
      lines.push(`- [${md(l.name)}](${page('/sanctions.md')})${l.since ? `, since ${l.since}` : ''}`);
  }
  lines.push('', `Tools are given as name and id. A tool's page is at \`${SITE.url}/products/<id>.md\`.`);
  if (c.runs.length > 0) lines.push('', `## Tools it runs or develops (${c.runs.length})`, '', items(c.runs));
  if (c.owns.length > 0) lines.push('', `## Tools of companies it controls (${c.owns.length})`, '', items(c.owns));
  if (c.usedBy.length > 0) {
    lines.push('', `## Tools that use it (${c.usedBy.length})`, '');
    const groups = Map.groupBy(c.usedBy, (u) => `${rolesText(u.roles)}, ${ACCESS_TEXT[u.data].toLowerCase()}`);
    for (const [how, used] of groups) lines.push(`- ${how}: ${items(used.map((u) => u.view))}`);
    lines.push('', COMPANY_LIMITS);
  }
  const sources = companySources(org);
  lines.push(
    '',
    '## Sources',
    '',
    ...sources.map((s) => `- <${s.url}>${s.updated_at ? `, checked ${s.updated_at}` : ''}`),
  );
  lines.push('', `**Cite this page:** ${md(citation(companyTitle(c), companyUrl(org.id), c.checked))}`);
  lines.push('', markdownFooter(page(companyUrl(org.id))));
  return lines.join('\n');
}

export const COMPANY_LIMITS =
  'Only documented providers count, so the real number is likely higher. “Content” means that the provider handles user ' +
  'content; with end-to-end encryption it sees only the encrypted form. The page of each tool names the sources.';
