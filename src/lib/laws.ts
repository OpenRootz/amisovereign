// The tools each law can reach, for the law pages (/laws/<id>/). Which laws reach a tool, and how, comes from graph.ts;
// this only sorts the result by law and by the way that leads to the tool.
import { reachesByLaw } from './graph.ts';
import { loadDataset } from './load.ts';
import { markdownFooter, markdownPath } from './markdown.ts';
import type { Dataset, Law, ProductView, Reach } from './types.ts';
import { allViews } from './views.ts';
import { SITE } from '../site.ts';

/** How a law gets to a tool, in the order of the page's sections. */
export const ROUTES = ['operator', 'owner', 'location', 'provider', 'software', 'possible'] as const;
export type Route = (typeof ROUTES)[number];

export const ROUTE_TEXT: Record<Route, { heading: string; intro: string }> = {
  operator: {
    heading: 'Through the operator',
    intro: 'The organisation that runs the tool is based in the jurisdiction of this law.',
  },
  owner: {
    heading: 'Through an owner',
    intro:
      'A company that controls the operator is based in the jurisdiction of this law. The operator itself is based elsewhere, or its country is not documented.',
  },
  location: {
    heading: 'Through the data location',
    intro:
      'The tool stores data in the jurisdiction of this law. No confirmed path leads through its operator or their owners.',
  },
  provider: {
    heading: 'Through a provider',
    intro:
      'A provider that the tool depends on, or an owner of that provider, is based in the jurisdiction of this law and can access data.',
  },
  software: {
    heading: "Only through the software's developer",
    intro:
      'You run this software yourself. The law reaches an organisation that develops it and could affect its updates, but not the data you store in it.',
  },
  possible: {
    heading: 'Possible, through an unconfirmed owner',
    intro:
      'These paths rely on a presumed owner that the sources do not confirm. They are not part of the totals above.',
  },
};

export const EXPOSES: Record<Reach['exposes'], string> = {
  content: 'Content',
  metadata: 'Metadata only',
  'software-supply': 'Software updates',
};

export interface LawTool {
  id: string;
  name: string;
  categories: string[];
  route: Route;
  exposes: Reach['exposes'];
  /** The organisations or the country on the main path, e.g. "Slack Technologies (US), owned by Salesforce (US)". */
  path: string;
  /** Further paths by which the same law reaches the tool. */
  more: number;
}

function routeOf(way: Reach): Route {
  if (way.presumed) return 'possible';
  if (way.exposes === 'software-supply') return 'software';
  if (way.via === 'hosting') return 'location';
  if (way.via === 'dependency') return 'provider';
  return way.path.filter((s) => s.kind === 'org').length > 1 ? 'owner' : 'operator';
}

/** The path in words. The section heading already says how the first step relates to the tool for operators and places. */
function pathText(way: Reach, route: Route): string {
  const implied = route === 'operator' || route === 'owner' || route === 'location';
  return way.path
    .filter((s) => s.kind === 'org' || s.kind === 'country')
    .map((s, i) => {
      if (!s.rel || (i === 0 && implied)) return s.label;
      const rel = s.rel.replace(/^(cdn|dns|ai)\b/, (m) => m.toUpperCase()).replace(/^other by/, 'other service by');
      return `${rel} ${s.label}`;
    })
    .join(', ');
}

/** Every tool the law reaches, A–Z, each with the path that exposes the most (a confirmed one if there is any). */
export function toolsUnder(law: string, views: Iterable<ProductView>): LawTool[] {
  const tools: LawTool[] = [];
  for (const { product, reaches } of views) {
    const reach = reachesByLaw(reaches).find((l) => l.law === law);
    const way = reach?.ways.find((w) => w.exposes === reach.exposes && !!w.presumed === reach.presumed);
    if (!reach || !way) continue;
    const route = routeOf(way);
    tools.push({
      id: product.id,
      name: product.name,
      categories: product.categories,
      route,
      exposes: way.exposes,
      path: pathText(way, route),
      more: reach.ways.length - 1,
    });
  }
  return tools.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** The tools per route, without empty routes. */
export const byRoute = (tools: LawTool[]) =>
  ROUTES.map((route) => ({ route, ...ROUTE_TEXT[route], tools: tools.filter((t) => t.route === route) })).filter(
    (s) => s.tools.length > 0,
  );

/** Totals by what a confirmed path exposes; `possible` counts the tools with only unconfirmed paths. */
export function lawCounts(tools: LawTool[]) {
  const confirmed = tools.filter((t) => t.route !== 'possible');
  const of = (e: Reach['exposes']) => confirmed.filter((t) => t.exposes === e).length;
  return {
    confirmed: confirmed.length,
    content: of('content'),
    metadata: of('metadata'),
    software: of('software-supply'),
    possible: tools.length - confirmed.length,
  };
}

/** Address of a law page, with a category to list only its tools. */
export const lawPath = (id: string, category?: string) => `/laws/${id}/${category ? `?cat=${category}` : ''}`;

/** Does a confirmed path reach the tool's data? The figures on the category pages count these tools. */
export const reachesData = (t: LawTool) => t.route !== 'software' && t.route !== 'possible';

export const TRIGGER_TEXT: Record<Law['triggers'][number], string> = {
  control: 'organisations based in or owned from this jurisdiction, wherever the data is',
  location: 'data stored in this jurisdiction, whoever operates it',
};

export const jurisdictionName = (law: Law, ds: Dataset) =>
  ds.blocs[law.jurisdiction]?.name ?? ds.countries[law.jurisdiction] ?? law.jurisdiction;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const lawTitle = (law: Law) => `${law.short}: which tools it can reach`;

/** Meta description of a law page: the totals first, as search results cut it off after about 160 characters. */
export function lawSummary(law: Law, tools: LawTool[], ds: Dataset): string {
  const n = lawCounts(tools);
  return (
    `${plural(n.confirmed, 'listed tool')} can be reached under ${law.short} (${jurisdictionName(law, ds)}), ` +
    `${n.content} of them with user content. Each with the path: operator, owner, provider or data location.`
  );
}

/** What the lists leave out, on the page and in its markdown. */
export const LAW_LIMITS = [
  'A tool is listed once, with the path that exposes the most. Its own page shows every path, with sources.',
  'Content means that a provider on the path can read what users store or send. End-to-end and zero-access encryption ' +
    'leave metadata only.',
  'Tools whose operator, owners, providers or data locations are not documented may be missing, so the totals are ' +
    'minimums. Where customers pick the storage region themselves, the region does not count as a path.',
  'A listed tool is within the reach of the law as described here. That does not mean that an order was ever issued.',
];

/** JSON-LD of a law page: the page and its breadcrumb. */
export function lawJsonLd(law: Law, summary: string) {
  const url = new URL(lawPath(law.id), SITE.url).href;
  const crumbs = [
    { name: 'Directory', item: `${SITE.url}/` },
    { name: 'Laws', item: new URL('/laws/', SITE.url).href },
    { name: law.short, item: url },
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: lawTitle(law),
        description: summary,
        inLanguage: 'en',
        isPartOf: { '@id': `${SITE.url}/#website` },
        about: { '@type': 'Legislation', name: law.name, url: law.url },
        breadcrumb: { '@id': `${url}#breadcrumb` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
      },
    ],
  };
}

const md = (s: string) => s.replace(/([\\`*_[\]<>|])/g, '\\$1');

/**
 * /laws/<id>.md. Not made from the HTML like most pages: the longest lists would not fit one page (MARKDOWN_LIMIT), so
 * tools with the same path share a line and are given as name and id.
 */
export function lawMarkdown(law: Law): string {
  const ds = loadDataset();
  const tools = toolsUnder(law.id, Object.values(allViews()));
  const n = lawCounts(tools);
  const url = new URL(lawPath(law.id), SITE.url).href;
  const lines = [
    `# ${md(law.short)}`,
    '',
    md([law.name, jurisdictionName(law, ds), law.year, law.citation].filter(Boolean).join(' · ')),
    '',
    md(law.summary),
    '',
    `**Applies to:** ${law.triggers.map((t) => TRIGGER_TEXT[t]).join('; ')}.`,
    '',
    ...(law.notes ? [md(law.notes), ''] : []),
    `[Text of the law](${law.url}) · [All laws](${new URL(markdownPath('/laws/'), SITE.url).href})`,
    '',
    '## Tools it can reach',
    '',
    `${plural(n.confirmed, 'tool')} of ${Object.keys(ds.products).length} in the directory: ${n.content} with content, ` +
      `${n.metadata} with metadata only, ${n.software} only through the software's developer.` +
      (n.possible > 0 ? ` ${n.possible} more possibly, through an unconfirmed owner.` : ''),
    '',
    `Each line is a path, followed by the tools it leads to as name and id. A tool's page is at ` +
      `\`${SITE.url}/products/<id>.md\`. The path exposes content unless the tool is marked otherwise.`,
  ];
  for (const s of byRoute(tools)) {
    lines.push('', `### ${s.heading} (${s.tools.length})`, '', s.intro, '');
    // The software section says what is exposed for all of its tools.
    const mark = (t: LawTool) =>
      t.exposes === 'content' || s.route === 'software' ? '' : ` (${EXPOSES[t.exposes].toLowerCase()})`;
    for (const [path, group] of Map.groupBy(s.tools, (t) => t.path))
      lines.push(`- ${md(path)}: ${group.map((t) => `${md(t.name)} \`${t.id}\`${mark(t)}`).join(', ')}`);
  }
  lines.push('', '## How to read this', '', ...LAW_LIMITS.map((l) => `- ${l}`), '', markdownFooter(url));
  return lines.join('\n');
}
