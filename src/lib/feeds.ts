// The Atom feeds of changes to the records (changes.ts): one for the site, one per tool and one per law with the tools
// it can reach.
import { changesOf, FOLD_FROM, foldBulk, siteChanges, type BulkChange, type RecordChange } from './changes.ts';
import { DATA_LICENSE } from './cite.ts';
import { companyPath } from './companies.ts';
import { lawPath, lawViews } from './laws.ts';
import { loadDataset } from './load.ts';
import type { Field, RecordKind } from './record-diff.ts';
import type { Law, ProductView } from './types.ts';
import { allViews } from './views.ts';
import { SITE } from '../site.ts';

export const SITE_FEED = '/feed.xml';
export const toolFeed = (id: string) => `/products/${id}/feed.xml`;
export const lawFeed = (id: string) => `${lawPath(id)}feed.xml`;

/** Most entries in one feed; older ones drop out. */
const MAX_ENTRIES = 50;
/** Records named in an entry about many of them. */
const MAX_NAMED = 50;

/** Said in every feed and entry, and next to the lists of changes on the pages. */
export const CHANGES_NOTE =
  `Changes to the records of ${SITE.name}, dated when the record changed. They can be corrections or additions and do ` +
  'not mean that something happened at the company or its service on that day.';

export interface FeedEntry {
  /** Unique in the site and the same in every build. */
  key: string;
  time: string;
  title: string;
  /** Page the entry is about. */
  path: string;
  lines: string[];
  /** Tools the change concerns, with their pages. */
  tools?: Array<{ name: string; path: string }>;
}

export interface Feed {
  title: string;
  /** Address of the feed, and of the page it belongs to. */
  path: string;
  page: string;
  entries: FeedEntry[];
}

const xml = (s: string) =>
  s
    // Characters that XML does not allow even when escaped.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const url = (path: string) => new URL(path, SITE.url).href;

function content({ lines, tools = [] }: FeedEntry): string {
  const links = tools.slice(0, MAX_NAMED).map((t) => `<a href="${xml(url(t.path))}">${xml(t.name)}</a>`);
  const more = tools.length > MAX_NAMED ? ` and ${tools.length - MAX_NAMED} more` : '';
  return (
    `<ul>${lines.map((l) => `<li>${xml(l)}</li>`).join('')}</ul>` +
    (links.length > 0 ? `<p>Tools: ${links.join(', ')}${more}</p>` : '') +
    `<p><small>${xml(CHANGES_NOTE)}</small></p>`
  );
}

/** The feed as Atom (RFC 4287). Ids are tag URIs (RFC 4151): they stay the same if an address changes. */
export function atom(feed: Feed): string {
  const id = (key: string) => `tag:${SITE.domain},2026:${key}`;
  const entries = feed.entries.map(
    (e) =>
      `  <entry>\n    <id>${xml(id(e.key))}</id>\n    <title>${xml(e.title)}</title>\n` +
      `    <updated>${e.time}</updated>\n    <link rel="alternate" type="text/html" href="${xml(url(e.path))}"/>\n` +
      `    <content type="html">${xml(content(e))}</content>\n  </entry>\n`,
  );
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">\n` +
    `  <id>${xml(id(feed.path))}</id>\n  <title>${xml(feed.title)}</title>\n` +
    `  <subtitle>${xml(CHANGES_NOTE)}</subtitle>\n` +
    // Atom requires a date. A feed without entries has none of its own.
    `  <updated>${feed.entries[0]?.time ?? '1970-01-01T00:00:00Z'}</updated>\n` +
    `  <author><name>${xml(SITE.name)}</name><uri>${SITE.url}/</uri></author>\n` +
    `  <rights>${xml(`Data ${DATA_LICENSE.name}, ${DATA_LICENSE.url}`)}</rights>\n` +
    `  <link rel="self" type="application/atom+xml" href="${xml(url(feed.path))}"/>\n` +
    `  <link rel="alternate" type="text/html" href="${xml(url(feed.page))}"/>\n${entries.join('')}</feed>\n`
  );
}

/** "Slack: Owner changed: … (and 2 more changes)" */
const entryTitle = (name: string, lines: string[]) => {
  const rest = lines.length - 1;
  return `${name}: ${lines[0]}${rest > 0 ? ` (and ${rest} more ${rest === 1 ? 'change' : 'changes'})` : ''}`;
};

const BULK_TEXT: Record<Field, string> = {
  added: 'added to the directory',
  removed: 'removed from the directory',
  name: 'names updated',
  kind: 'type of offer updated',
  operator: 'operator or developer updated',
  hosting: 'storage locations updated',
  dependencies: 'providers updated',
  encryption: 'encryption updated',
  licence: 'open source status or licence updated',
  'self-hosting': 'self-hosting updated',
  export: 'data export updated',
  maintenance: 'End of the tool',
  country: 'countries updated',
  owners: 'owners updated',
  listings: 'sanctions and restriction listings updated',
  law: 'details updated',
};
const NOUN = { product: 'tools', org: 'organisations', law: 'laws' };

let usedIn: Map<string, ProductView[]> | undefined;
/** The tools of an organisation: those it runs or owns, or else those that use it as a provider. */
function toolsOfOrg(id: string): ProductView[] {
  if (!usedIn) {
    usedIn = new Map();
    const add = (key: string, v: ProductView) => usedIn!.set(key, [...(usedIn!.get(key) ?? []), v]);
    for (const v of Object.values(allViews())) {
      for (const o of v.chain) add(`chain/${o.id}`, v);
      for (const o of new Set(v.dependencyChains.flat().map((x) => x.id))) add(`provider/${o}`, v);
    }
  }
  return usedIn.get(`chain/${id}`) ?? usedIn.get(`provider/${id}`) ?? [];
}

const toolsOf = (views: ProductView[]) => views.map(({ product: p }) => ({ name: p.name, path: `/products/${p.id}/` }));

/** Name of a record and the page that shows it. A record that left the directory has none: its list stands in. */
function about(kind: RecordKind, id: string): { name: string; path: string } {
  const ds = loadDataset();
  const record = { product: ds.products, org: ds.orgs, law: ds.laws }[kind][id];
  const name = record?.name ?? siteChanges().formerNames.get(`${kind}/${id}`) ?? id;
  if (kind === 'product') return { name, path: record ? `/products/${id}/` : '/products/' };
  if (kind === 'law') return { name, path: record ? lawPath(id) : '/laws/' };
  return { name, path: companyPath(id) ?? toolsOf(toolsOfOrg(id))[0]?.path ?? '/companies/' };
}

function recordEntry(r: RecordChange): FeedEntry {
  const { name, path } = about(r.kind, r.id);
  const lines = r.changes.map((c) => c.text);
  return {
    key: `${r.kind}/${r.id}/${r.day}`,
    time: r.time,
    title: entryTitle(name, lines),
    path,
    lines,
    ...(r.kind === 'org' ? { tools: toolsOf(toolsOfOrg(r.id)) } : {}),
  };
}

/** The entry for a part that changed in many records at once; `scope` tells the feeds it appears in apart. */
function bulkEntry(b: BulkChange, scope: string): FeedEntry {
  const path = { product: '/products/', org: '/companies/', law: '/laws/' }[b.kind];
  const n = `${b.records.length.toLocaleString('en')} ${NOUN[b.kind]}`;
  const listing = b.field === 'added' || b.field === 'removed';
  const title = `${n}${listing ? '' : ':'} ${BULK_TEXT[b.field]}`;
  const records = b.records
    .map(({ id, lines }) => ({ ...about(b.kind, id), lines }))
    .sort((x, y) => x.name.localeCompare(y.name, 'en'));
  return {
    key: `${scope}/${b.day}/${b.kind}-${b.field}`,
    time: b.time,
    title,
    path,
    ...(listing
      ? { lines: [title], tools: records }
      : {
          lines: [
            ...records.slice(0, MAX_NAMED).map((r) => `${r.name}: ${r.lines.join('; ')}`),
            ...(records.length > MAX_NAMED ? [`and ${records.length - MAX_NAMED} more`] : []),
          ],
        }),
  };
}

function sharedEntries(all: RecordChange[], scope: string): FeedEntry[] {
  const { entries, bulk } = foldBulk(all, FOLD_FROM);
  return [...entries.map(recordEntry), ...bulk.map((b) => bulkEntry(b, scope))]
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || a.title.localeCompare(b.title, 'en'))
    .slice(0, MAX_ENTRIES);
}

export const siteFeed = (): Feed => ({
  title: `Changes to the directory · ${SITE.name}`,
  path: SITE_FEED,
  page: '/',
  entries: sharedEntries(siteChanges().all, 'site'),
});

export const toolFeedOf = ({ product: { id, name } }: ProductView): Feed => ({
  title: `${name}: changes to its record · ${SITE.name}`,
  path: toolFeed(id),
  page: `/products/${id}/`,
  entries: changesOf(id)
    .slice(0, MAX_ENTRIES)
    .map((c) => ({
      key: `tool/${id}/${c.day}`,
      time: c.time,
      title: entryTitle(name, c.lines),
      path: `/products/${id}/`,
      lines: c.lines,
    })),
});

/** Changes to the law's record, the tools it can reach today, and their operators and owners. */
export function lawFeedOf(law: Law): Feed {
  const views = lawViews(law.id);
  const records = new Set([
    `law/${law.id}`,
    ...views.flatMap((v) => [`product/${v.product.id}`, ...v.chain.map((o) => `org/${o.id}`)]),
  ]);
  return {
    title: `${law.short}: changes to the tools it can reach · ${SITE.name}`,
    path: lawFeed(law.id),
    page: lawPath(law.id),
    entries: sharedEntries(
      siteChanges().all.filter((r) => records.has(`${r.kind}/${r.id}`)),
      `law/${law.id}`,
    ),
  };
}

export const atomResponse = (feed: Feed) =>
  new Response(atom(feed), { headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' } });
