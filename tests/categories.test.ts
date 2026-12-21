import { describe, expect, it } from 'vitest';
import {
  categoryFigures,
  categoryGroups,
  categoryJsonLd,
  categoryPage,
  basedNote,
  figuresNote,
  subcategoriesOf,
  subcategoryPage,
  subcategoryPaths,
  toolSections,
  toolsIn,
} from '../src/lib/categories.ts';
import { CATEGORY_INTROS } from '../src/lib/category-intros.ts';
import { categoryMarkdown, subcategoryMarkdown } from '../src/lib/directory-markdown.ts';
import { loadDataset } from '../src/lib/load.ts';
import type { Law, ProductView, Reach, ToolType } from '../src/lib/types.ts';
import { SITE } from '../src/site.ts';

const ds = loadDataset();
const categories = categoryGroups().flatMap((g) => g.categories.map((c) => c.category));

const law = (id: string) => ({ id, short: id.toUpperCase() }) as Law;
const reach = (id: string, over: Partial<Reach> = {}) =>
  ({ law: id, lawShort: id.toUpperCase(), jurisdiction: 'US', exposes: 'content', ...over }) as Reach;
const view = (product: Partial<ProductView['product']>, reaches: Reach[] = []) =>
  ({
    product: { kind: 'service', open_source: 'none', self_hostable: false, hosting: ['DE'], ...product },
    reaches,
  }) as ProductView;

describe('category introductions', () => {
  it('has one for every category, and none left over', () => {
    expect(Object.keys(CATEGORY_INTROS).sort()).toEqual(ds.categories.map((c) => c.id).sort());
  });

  it('says something of its own about each category, without figures that would need a source', () => {
    expect(new Set(Object.values(CATEGORY_INTROS)).size).toBe(ds.categories.length);
    for (const [id, text] of Object.entries(CATEGORY_INTROS)) {
      expect(text.length, id).toBeGreaterThan(120);
      expect(text.length, id).toBeLessThan(350);
      expect(text.replace('3D', ''), id).not.toMatch(/\d/);
    }
  });
});

describe('category figures', () => {
  it('counts a tool once per law, only through confirmed paths that reach data', () => {
    const { laws } = categoryFigures(
      [
        view({}, [reach('a'), reach('a', { exposes: 'metadata' })]),
        view({}, [reach('a', { presumed: true }), reach('b', { exposes: 'metadata' })]),
        view({ kind: 'software' }, [reach('a', { exposes: 'software-supply' })]),
        view({}, [reach('b', { presumed: true }), reach('b', { exposes: 'metadata' })]),
      ],
      [law('c'), law('a'), law('b')],
    );
    expect(laws.map((l) => [l.law.id, l.count])).toEqual([
      ['b', 2],
      ['a', 1],
      ['c', 0],
    ]);
  });

  it('counts open source, self-hostable and undocumented data locations', () => {
    const figures = categoryFigures(
      [
        view({ open_source: 'full', self_hostable: true, kind: 'software', hosting: [] }),
        view({ open_source: 'open-core', self_hostable: true }),
        view({ hosting: [] }),
      ],
      [],
    );
    expect(figures).toMatchObject({ total: 3, services: 2, open: 1, selfHostable: 2, noLocation: 1 });
    expect(figuresNote(figures)).toContain('For 1 of 2 hosted services');
    expect(figuresNote(figures)).toContain('Software you host yourself');
    expect(figuresNote({ ...figures, total: 2 })).not.toContain('Software you host yourself');
    expect(figuresNote({ ...figures, noLocation: 0 })).not.toContain('not documented');
  });

  it('agrees with the laws named on each tool', () => {
    for (const c of categories) {
      const tools = toolsIn(c.id);
      for (const { law: l, count } of categoryPage(c).figures.laws)
        expect(count, `${c.id}: ${l.id}`).toBe(
          tools.filter((v) => v.reaches.some((r) => r.law === l.id && !r.presumed && r.exposes !== 'software-supply'))
            .length,
        );
    }
  });
});

describe('narrower types', () => {
  const type = (id: string, category = 'x') => ({ id, category, name: id }) as ToolType;
  const [a, b, both, none] = [view({ types: ['a'] }), view({ types: ['b'] }), view({ types: ['a', 'b'] }), view({})];

  it('lists a tool under each of its types and the rest last', () => {
    const tools = [a, b, both, none];
    expect(toolSections('x', tools, [type('a'), type('b'), type('empty'), type('c', 'y')])).toEqual([
      { type: type('a'), tools: [a, both] },
      { type: type('b'), tools: [b, both] },
      { tools: [none] },
    ]);
  });

  it('does not split a category with a single type', () => {
    expect(toolSections('x', [a, none], [type('a')])).toEqual([{ tools: [a, none] }]);
  });

  it('leaves no tool of a category out', () => {
    for (const c of categories) {
      const listed = new Set(categoryPage(c).sections.flatMap((s) => s.tools.map((v) => v.product.id)));
      expect([...listed].sort(), c.id).toEqual(
        Object.values(ds.products)
          .filter((p) => p.categories.includes(c.id))
          .map((p) => p.id)
          .sort(),
      );
    }
  });
});

describe('category page', () => {
  it('has a title and description of its own that fit a search result', () => {
    const pages = categories.map(categoryPage);
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    for (const p of pages) expect(p.description.length, p.title).toBeLessThanOrEqual(160);
  });

  it('names its own address and breadcrumb in the JSON-LD', () => {
    const c = categories[0]!;
    const url = `${SITE.url}/categories/${c.id}/`;
    const [node, crumbs] = categoryJsonLd(c, categoryPage(c))['@graph'];
    expect(node).toMatchObject({ '@type': 'CollectionPage', url, name: categoryPage(c).title });
    expect(crumbs!.itemListElement!.map((i) => i.item)).toEqual([`${SITE.url}/`, `${SITE.url}/categories/`, url]);
  });

  it('gives the same introduction and figures in its markdown version', () => {
    for (const c of categories) {
      const { figures } = categoryPage(c);
      const md = categoryMarkdown(c);
      expect(md, c.id).toContain(CATEGORY_INTROS[c.id]);
      expect(md).toContain(`- Self-hostable: ${figures.selfHostable} of ${figures.total}\n`);
      expect(md).toContain(`${SITE.url}/categories/${c.id}/`);
    }
  });
});

describe('subcategories', () => {
  it('are the types of a category with tools, only where there are two or more', () => {
    for (const c of categories) {
      const subs = subcategoriesOf(c.id);
      expect(subs.length === 0 || subs.length >= 2, c.id).toBe(true);
      for (const { type, count } of subs) {
        expect(type.category).toBe(c.id);
        expect(count).toBe(toolsIn(c.id).filter((v) => v.product.types?.includes(type.id)).length);
        expect(count).toBeGreaterThan(0);
      }
    }
  });

  it('get a page each, listing exactly the tools of that type, and a markdown version', () => {
    const paths = subcategoryPaths();
    expect(paths.length).toBeGreaterThan(100);
    expect(new Set(paths.map((p) => p.type.id)).size).toBe(paths.length);
    for (const { category, type } of paths) {
      const page = subcategoryPage(category, type);
      const ids = page.sections.flatMap((s) => s.tools.map((v) => v.product.id));
      expect(ids.length).toBe(page.figures.total);
      for (const id of ids) expect(ds.products[id]!.types, id).toContain(type.id);
      expect(page.siblings.map((s) => s.type.id)).not.toContain(type.id);
    }
    const { category, type } = paths[0]!;
    const md = subcategoryMarkdown(category, type);
    expect(md).toContain(`# ${type.name.replace(/([\\`*_[\]<>|])/g, '\\$1')}`);
    expect(md).toContain(`${SITE.url}/?type=${type.id}`);
    expect(md).toContain(`${SITE.url}/categories/${category.id}/${type.id}/`);
  });

  it('are linked from the category page and its markdown, and carry a four-step breadcrumb', () => {
    const servers = categories.find((c) => c.id === 'servers')!;
    const page = categoryPage(servers);
    expect(page.subcategories.map((s) => s.type.id)).toContain('dedicated-servers');
    expect(categoryMarkdown(servers)).toContain(`${SITE.url}/categories/servers/dedicated-servers.md`);
    const type = ds.toolTypes.find((t) => t.id === 'dedicated-servers')!;
    const sub = subcategoryPage(servers, type);
    const ld = categoryJsonLd(servers, sub, { type, parent: sub.parent }) as {
      '@graph': Array<{ itemListElement?: Array<{ name: string; item: string }> }>;
    };
    const crumbs = ld['@graph'][1]!.itemListElement!;
    expect(crumbs.map((c) => c.name)).toEqual(['Directory', 'Categories', sub.parent, type.name]);
    expect(crumbs[3]!.item).toBe(`${SITE.url}/categories/servers/dedicated-servers/`);
  });
});

describe('tools based in the EU and in the US', () => {
  it('follow the rule of the tool pages, on the page and in its markdown', () => {
    const c = categories.find((x) => x.id === 'servers')!;
    const { based, figures } = categoryPage(c);
    expect(based.map((b) => b.code)).toEqual(['EU', 'US']);
    const inside = { EU: new Set(ds.blocs.EU!.members), US: new Set(['US']) };
    for (const b of based) {
      expect(b.tools.length).toBeGreaterThan(0);
      for (const v of b.tools) {
        expect(inside[b.code].has(v.chain[0]!.country!), v.product.id).toBe(true);
        const foreign = v.reaches.filter((r) => !r.presumed && r.exposes === 'content' && r.jurisdiction !== b.code);
        expect(foreign, v.product.id).toEqual([]);
      }
      const text = basedNote(b, figures.total);
      expect(text).toContain(`${b.tools.length} of ${figures.total} tools`);
      expect(categoryMarkdown(c)).toContain(`## Based in the ${b.code}\n\n${text}`);
    }
  });

  it('say for how many of them no hosting provider is documented', () => {
    let open = 0;
    for (const c of categories) {
      const { based, figures } = categoryPage(c);
      for (const b of based) {
        const n = b.tools.filter(
          (v) => v.product.kind === 'service' && !v.product.dependencies.some((d) => d.role === 'hosting'),
        ).length;
        open += n;
        const said = basedNote(b, figures.total).match(/For (\d+) of those listed, no hosting provider/)?.[1];
        expect(Number(said ?? 0), `${c.id} ${b.code}`).toBe(n);
      }
    }
    expect(open).toBeGreaterThan(0);
  });

  it('are never said not to exist', () => {
    expect(basedNote({ code: 'US', tools: [] }, 4)).toMatch(
      /^None of the 4 tools here is documented .* so there may be some\.$/,
    );
  });
});

it('names the newest check in the structured data and the citation', () => {
  const c = categories[0]!;
  const page = categoryPage(c);
  expect(categoryJsonLd(c, page)['@graph'][0]).toMatchObject({ dateModified: page.checked });
  expect(categoryMarkdown(c)).toContain('**Cite this page:** openrootz, “');
});

describe('order', () => {
  const sorted = (counts: number[]) => counts.every((n, i) => i === 0 || counts[i - 1]! >= n);

  it('sorts groups, categories and subcategories by their number of tools, most first', () => {
    const groups = categoryGroups();
    expect(sorted(groups.map((g) => g.count))).toBe(true);
    for (const g of groups) {
      expect(sorted(g.categories.map((c) => c.count)), g.group.id).toBe(true);
      expect(g.count).toBe(new Set(g.categories.flatMap((c) => toolsIn(c.category.id))).size);
      for (const c of g.categories)
        expect(sorted(subcategoriesOf(c.category.id).map((s) => s.count)), c.category.id).toBe(true);
    }
  });
});

it('gives every category and subcategory page its own title', () => {
  const titles = [...new Set(subcategoryPaths().map((s) => s.category))].map((c) => categoryPage(c).title);
  titles.push(...subcategoryPaths().map((s) => subcategoryPage(s.category, s.type).title));
  expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([]);
});
