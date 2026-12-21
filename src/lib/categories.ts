// The categories and their subcategories with their tools and figures, for the category pages (/categories/<id>/),
// the subcategory pages (/categories/<id>/<type>/) and their markdown versions. A subcategory is a type of
// data/types.yaml: tools in one subcategory can replace each other.
// Everything here is the same for every visitor: facts and counts of facts, never verdicts. The lists of tools based
// in the EU and in the US follow one fixed rule, which the pages spell out.
import { pageGraph } from './agents.ts';
import { CATEGORY_INTROS } from './category-intros.ts';
import { cardData } from './directory-data.ts';
import { basedInside, basedInsideRule, expandTrust } from './evaluate.ts';
import { newestCheck } from './freshness.ts';
import { reachesByLaw } from './graph.ts';
import { loadDataset } from './load.ts';
import { productSummary } from './summary.ts';
import type { Category, Code, Law, ProductView, ToolType } from './types.ts';
import { allViews } from './views.ts';

/** Address of a category page. */
export const categoryUrl = (id: string) => `/categories/${id}/`;

/** Address of a subcategory page. */
export const subcategoryUrl = (category: string, type: string) => `/categories/${category}/${type}/`;

// Kept after the first call: every category page asks for all tools and all categories again.
let sorted: ProductView[] | undefined;
let groups: ReturnType<typeof groupCategories> | undefined;
let paths: ReturnType<typeof findSubcategories> | undefined;

export const sortedViews = () =>
  (sorted ??= Object.values(allViews()).sort((a, b) => a.product.name.localeCompare(b.product.name, 'en')));

/** The tools in a category, main category or not, as the directory's category filter shows them. */
export const toolsIn = (category: string) => sortedViews().filter((v) => v.product.categories.includes(category));

/**
 * Categories with at least one tool, in their groups. Every level is sorted by its number of tools, most first; ties
 * keep the order of data/categories.yaml. A group counts each tool once, even if it is in several of its categories.
 */
export const categoryGroups = () => (groups ??= groupCategories());

/** Most tools first; Array.sort is stable, so ties keep the data order. */
const byCount = <T extends { count: number }>(items: T[]) => items.sort((a, b) => b.count - a.count);

function groupCategories() {
  const ds = loadDataset();
  return byCount(
    ds.categoryGroups.map((g) => {
      const categories = byCount(
        ds.categories
          .filter((c) => c.group === g.id)
          .map((c) => ({ category: c, count: toolsIn(c.id).length }))
          .filter((c) => c.count > 0),
      );
      const ids = new Set(categories.map((c) => c.category.id));
      const count = sortedViews().filter((v) => v.product.categories.some((c) => ids.has(c))).length;
      return { group: g, categories, count };
    }),
  ).filter((g) => g.categories.length > 0);
}

export const toolCount = (n: number) => `${n} ${n === 1 ? 'tool' : 'tools'}`;

/** A tool's documented facts in one line. */
export function toolSummary(view: ProductView): string {
  const ds = loadDataset();
  return productSummary(cardData(view), view.reaches, (c: Code) => ds.countries[c] ?? ds.blocs[c]?.name ?? c);
}

export interface CategoryFigures {
  total: number;
  services: number;
  /** Fully open source and self-hostable: the same tools as the directory's filters of that name. */
  open: number;
  selfHostable: number;
  /** Services without a documented data location. */
  noLocation: number;
  /** Every law with the number of tools whose data it reaches, most first. */
  laws: Array<{ law: Law; count: number }>;
}

/**
 * Counts over a set of tools. A law counts as in productSummary: only through confirmed owners, and not if it reaches
 * just the vendor of software you host yourself. Whether a law is foreign depends on the visitor and plays no part.
 */
export function categoryFigures(views: ProductView[], laws: Law[]): CategoryFigures {
  const count = (test: (v: ProductView) => boolean) => views.filter(test).length;
  const reached = views.map(
    (v) =>
      new Set(
        reachesByLaw(v.reaches)
          .filter((l) => !l.presumed && l.exposes !== 'software-supply')
          .map((l) => l.law),
      ),
  );
  return {
    total: views.length,
    services: count((v) => v.product.kind === 'service'),
    open: count((v) => v.product.open_source === 'full'),
    selfHostable: count((v) => v.product.self_hostable),
    noLocation: count((v) => v.product.kind === 'service' && v.product.hosting.length === 0),
    laws: laws
      .map((law) => ({ law, count: reached.filter((ids) => ids.has(law.id)).length }))
      .sort((a, b) => b.count - a.count || a.law.short.localeCompare(b.law.short, 'en')),
  };
}

/** Where the pages list the tools based there. The same two as in the questions on the tool pages, for every visitor. */
const BASES = ['EU', 'US'] as const;

export interface BasedIn {
  code: (typeof BASES)[number];
  tools: ProductView[];
}

/** The tools based in the EU and in the US as far as documented, by the rule of the tool pages (evaluate.ts). */
export const basedIn = (views: ProductView[]): BasedIn[] =>
  BASES.map((code) => {
    const trust = expandTrust([code], loadDataset().blocs);
    return { code, tools: views.filter((v) => basedInside(v, trust)) };
  });

/**
 * What such a list says, and what it leaves open. A service without a documented hosting provider can be in it, so the
 * note counts these: a provider from elsewhere would bring in further laws.
 */
export function basedNote({ code, tools }: BasedIn, total: number): string {
  const rule = basedInsideRule(code);
  const missing = 'Tools whose operator, country or storage location is not documented are left out';
  if (tools.length === 0)
    return `None of the ${toolCount(total)} here is documented as meeting all of this: ${rule}. ${missing}, so there may be some.`;
  const open = tools.filter(
    ({ product: p }) => p.kind === 'service' && !p.dependencies.some((d) => d.role === 'hosting'),
  ).length;
  const addons = tools.some((v) => v.hosts?.length) ? ' An add-on is judged without the platform it runs in.' : '';
  return (
    `${tools.length} of ${toolCount(total)} ${tools.length === 1 ? 'meets' : 'meet'} all of this as far as documented: ${rule}. ` +
    `${missing}.` +
    (open > 0 ? ` For ${open} of those listed, no hosting provider is documented, so further laws may apply.` : '') +
    addons
  );
}

/** A subcategory of a tool that has a page of its own, e.g. for its breadcrumb. */
export const subcategoryIn = (category: string, types: string[] = []) =>
  subcategoryPaths().find((s) => s.category.id === category && types.includes(s.type.id))?.type;

export interface ToolSection {
  /** Undefined for the tools without a type of this category. */
  type?: ToolType;
  tools: ProductView[];
}

/**
 * The tools by their narrower types, most tools first (ties in the order of data/types.yaml). A tool with several
 * types is in each of them; tools without one come last. One section without a type if the category has fewer than two
 * types.
 */
export function toolSections(category: string, tools: ProductView[], toolTypes: ToolType[]): ToolSection[] {
  const typed = toolTypes
    .filter((t) => t.category === category)
    .map((type) => ({ type, tools: tools.filter((v) => v.product.types?.includes(type.id)) }))
    .filter((s) => s.tools.length > 0)
    .sort((a, b) => b.tools.length - a.tools.length);
  if (typed.length < 2) return [{ tools }];
  const placed = new Set(typed.flatMap((s) => s.tools));
  const rest = tools.filter((v) => !placed.has(v));
  return [...typed, ...(rest.length > 0 ? [{ tools: rest }] : [])];
}

/**
 * The subcategories of a category with their number of tools: its types with at least one tool, most tools first. None if fewer than two, since one subcategory would only repeat the category. The directory's filter
 * tree, the category pages and the subcategory pages all use this.
 */
export function subcategoriesOf(category: string): Array<{ type: ToolType; count: number }> {
  return toolSections(category, toolsIn(category), loadDataset().toolTypes).flatMap((s) =>
    s.type ? [{ type: s.type, count: s.tools.length }] : [],
  );
}

/** "Healthcare" alone does not say that the page lists software; names of the other groups do. */
export const categoryHeading = (c: Category) => (c.group === 'industry' ? `${c.name} software` : c.name);

/** Everything a category page shows. */
export function categoryPage(category: Category) {
  const ds = loadDataset();
  const tools = toolsIn(category.id);
  const figures = categoryFigures(tools, Object.values(ds.laws));
  const heading = categoryHeading(category);
  const group = categoryGroups().find((g) => g.group.id === category.group)!;
  return {
    heading,
    title: `${heading}: owners, data location and legal reach`,
    description:
      `${toolCount(figures.total)} compared by operator, owner, data location and the laws that can reach them. ` +
      `${figures.open} fully open source, ${figures.selfHostable} self-hostable.`,
    intro: CATEGORY_INTROS[category.id] ?? category.description ?? '',
    figures,
    based: basedIn(tools),
    checked: newestCheck(tools),
    sections: toolSections(category.id, tools, ds.toolTypes),
    subcategories: subcategoriesOf(category.id),
    group: group.group,
    siblings: group.categories.filter((c) => c.category.id !== category.id),
  };
}

/** Every subcategory page: one per subcategory of each category. */
export const subcategoryPaths = () => (paths ??= findSubcategories());

const findSubcategories = () =>
  categoryGroups().flatMap(({ categories }) =>
    categories.flatMap(({ category }) => subcategoriesOf(category.id).map(({ type }) => ({ category, type }))),
  );

/** Everything a subcategory page shows. */
export function subcategoryPage(category: Category, type: ToolType) {
  const ds = loadDataset();
  const tools = toolsIn(category.id).filter((v) => v.product.types?.includes(type.id));
  const figures = categoryFigures(tools, Object.values(ds.laws));
  const parent = categoryHeading(category);
  return {
    heading: type.name,
    parent,
    // Some categories are named like their main subcategory: the two pages need different titles.
    title: `${type.name}: ${type.name === parent ? 'alternatives by owner' : 'owners'}, data location and legal reach`,
    description:
      `${toolCount(figures.total)} in ${parent} compared by operator, owner, data location and the laws that can ` +
      `reach them. ${figures.open} fully open source, ${figures.selfHostable} self-hostable.`,
    intro:
      `A subcategory of ${parent}. The tools here do the same job, so each one can replace the others. This page ` +
      'compares who runs them, who owns them, where their data is stored and which laws can reach it.',
    figures,
    based: basedIn(tools),
    checked: newestCheck(tools),
    sections: [{ tools }] as ToolSection[],
    siblings: subcategoriesOf(category.id).filter((s) => s.type.id !== type.id),
  };
}

/** What the law counts leave out, in words. */
export function figuresNote({ noLocation, services, total }: CategoryFigures): string {
  const gap =
    noLocation > 0 ? ` For ${noLocation} of ${services} hosted services, the data location is not documented.` : '';
  const own = total > services ? ' Software you host yourself counts only where a provider gets data from it.' : '';
  return (
    'These are minimums: they count documented operators, confirmed owners, providers with access to data and fixed ' +
    `data locations.${own}${gap} The figures are the same for every visitor; whether a law is foreign to you depends on your perspective.`
  );
}

/** JSON-LD of a category or subcategory page: the page and its breadcrumb. */
export const categoryJsonLd = (
  category: Category,
  p: { title: string; description: string; heading: string; checked?: string | undefined },
  sub?: { type: ToolType; parent: string },
) =>
  pageGraph({
    type: 'CollectionPage',
    path: sub ? subcategoryUrl(category.id, sub.type.id) : categoryUrl(category.id),
    title: p.title,
    description: p.description,
    checked: p.checked,
    crumbs: [
      { name: 'Categories', path: '/categories/' },
      ...(sub
        ? [
            { name: sub.parent, path: categoryUrl(category.id) },
            { name: p.heading, path: subcategoryUrl(category.id, sub.type.id) },
          ]
        : [{ name: p.heading, path: categoryUrl(category.id) }]),
    ],
  });
