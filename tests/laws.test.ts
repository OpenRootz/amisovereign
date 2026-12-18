import { describe, expect, it } from 'vitest';
import {
  byRoute,
  LAW_LIMITS,
  lawCounts,
  lawJsonLd,
  lawMarkdown,
  lawPath,
  lawSummary,
  reachesData,
  toolsUnder,
} from '../src/lib/laws.ts';
import { categoryGroups, categoryPage } from '../src/lib/categories.ts';
import { categoryMarkdown } from '../src/lib/directory-markdown.ts';
import { loadDataset } from '../src/lib/load.ts';
import { MARKDOWN_LIMIT } from '../src/lib/markdown.ts';
import type { ProductView, Reach, Step } from '../src/lib/types.ts';
import { allViews } from '../src/lib/views.ts';
import { SITE } from '../src/site.ts';

const org = (label: string, rel: string): Step => ({ kind: 'org', id: label, label, rel });
const reach = (path: Step[], over: Partial<Reach> = {}): Reach => ({
  law: 'a',
  lawShort: 'A',
  jurisdiction: 'US',
  via: 'operator',
  strength: 'direct',
  exposes: 'content',
  path: [{ kind: 'product', id: 'p', label: 'P' }, ...path, { kind: 'law', id: 'a', label: 'A', rel: 'subject to' }],
  ...over,
});
const view = (name: string, reaches: Reach[]) =>
  ({ product: { id: name.toLowerCase(), name, categories: ['chat'] }, reaches }) as unknown as ProductView;
const only = (...reaches: Reach[]) => toolsUnder('a', [view('P', reaches)])[0];

const direct = reach([org('Op (US)', 'operated by')]);
const owned = reach([org('Op (DE)', 'operated by'), org('Parent (US)', 'owned by')]);
const presumed = reach([org('Op (DE)', 'operated by'), org('Parent (US)', 'presumably owned by')], { presumed: true });
const cdn = reach([org('Cdn (US)', 'cdn by')], { via: 'dependency', exposes: 'metadata' });
const place = reach([{ kind: 'country', id: 'US', label: 'United States', rel: 'stores data in' }], { via: 'hosting' });
const vendor = reach([org('Dev (US)', 'developed by')], { via: 'vendor', exposes: 'software-supply' });

describe('tools under a law', () => {
  it('names the route and the path that leads to the tool', () => {
    expect(only(direct)).toMatchObject({ route: 'operator', path: 'Op (US)', exposes: 'content', more: 0 });
    expect(only(owned)).toMatchObject({ route: 'owner', path: 'Op (DE), owned by Parent (US)' });
    expect(only(place)).toMatchObject({ route: 'location', path: 'United States' });
    expect(only(cdn)).toMatchObject({ route: 'provider', path: 'CDN by Cdn (US)', exposes: 'metadata' });
    expect(only(vendor)).toMatchObject({ route: 'software', path: 'developed by Dev (US)' });
  });

  it('lists a tool once, with the confirmed path that exposes the most', () => {
    expect(only(cdn, presumed, owned)).toMatchObject({ route: 'owner', exposes: 'content', more: 2 });
    // What only an unconfirmed owner would expose does not replace a confirmed path.
    expect(only(presumed, cdn)).toMatchObject({ route: 'provider', exposes: 'metadata', more: 1 });
  });

  it('keeps tools with only unconfirmed paths apart from the totals', () => {
    const tools = toolsUnder('a', [view('B', [presumed]), view('A', [direct]), view('C', [vendor])]);
    expect(tools.map((t) => [t.name, t.route])).toEqual([
      ['A', 'operator'],
      ['B', 'possible'],
      ['C', 'software'],
    ]);
    expect(tools[1]?.path).toBe('operated by Op (DE), presumably owned by Parent (US)');
    expect(lawCounts(tools)).toEqual({ confirmed: 2, content: 1, metadata: 0, software: 1, possible: 1 });
  });

  it('leaves out tools that only other laws reach', () => {
    expect(toolsUnder('b', [view('P', [direct])])).toEqual([]);
  });
});

describe('law pages', () => {
  const ds = loadDataset();
  const views = Object.values(allViews());
  const laws = Object.values(ds.laws);

  it('list exactly the tools that the evaluation says the law reaches', () => {
    for (const law of laws) {
      const expected = views.filter((v) => v.reaches.some((r) => r.law === law.id)).map((v) => v.product.id);
      const tools = toolsUnder(law.id, views);
      expect(new Set(tools.map((t) => t.id)), law.id).toEqual(new Set(expected));
      expect(byRoute(tools).reduce((n, s) => n + s.tools.length, 0)).toBe(expected.length);
      const n = lawCounts(tools);
      expect(n.content + n.metadata + n.software).toBe(n.confirmed);
    }
  });

  it('agree with the figures on the category pages, which link to them', () => {
    const under = new Map(laws.map((l) => [l.id, toolsUnder(l.id, views).filter(reachesData)]));
    for (const { category } of categoryGroups().flatMap((g) => g.categories)) {
      const md = categoryMarkdown(category);
      for (const { law, count } of categoryPage(category).figures.laws) {
        expect(under.get(law.id)!.filter((t) => t.categories.includes(category.id)).length, category.id).toBe(count);
        expect(md).toContain(`(${SITE.url}/laws/${law.id}.md)`);
      }
    }
    expect(lawPath('a', 'chat')).toBe('/laws/a/?cat=chat');
  });

  it('have a markdown version that fits one page and names every tool with its id', () => {
    for (const law of laws) {
      const md = lawMarkdown(law);
      expect(md.length, law.id).toBeLessThan(MARKDOWN_LIMIT);
      expect(md).toContain(`(${law.url})`);
      expect(md).toContain(LAW_LIMITS[0]);
      for (const t of toolsUnder(law.id, views)) expect(md, `${law.id}: ${t.id}`).toContain(` \`${t.id}\``);
    }
  });

  it('describe themselves to search engines', () => {
    const law = ds.laws['us-fisa-702']!;
    const summary = lawSummary(law, toolsUnder(law.id, views), ds);
    expect(summary).toContain('US FISA 702');
    const [page, crumbs] = lawJsonLd(law, summary)['@graph'];
    expect(page).toMatchObject({ '@type': 'WebPage', url: `${SITE.url}${lawPath(law.id)}`, description: summary });
    expect(crumbs).toMatchObject({ '@type': 'BreadcrumbList' });
  });
});
