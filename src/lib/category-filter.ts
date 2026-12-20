// The directory's category filter as a tree of three levels: group, category, subcategory (a type in data/types.yaml).
// A selection holds whole categories and single subcategories. A whole category includes its tools without a
// subcategory; a subcategory is dropped once its category is whole. A tool matches if it is in any selected category
// or has any selected subcategory. Pure functions, so the browser (directory.ts) and the tests share them.

export interface Selection {
  cats: Set<string>;
  types: Set<string>;
}

export interface CategoryTree {
  /** Category ids of each group, in order. */
  groups: Map<string, string[]>;
  /** Subcategory ids of each category; only categories with two or more have an entry. */
  subs: Map<string, string[]>;
}

/** Category of each subcategory in the tree. */
export const parentOf = (tree: CategoryTree) =>
  new Map([...tree.subs].flatMap(([cat, types]) => types.map((t) => [t, cat] as const)));

export const matchesSelection = (card: { categories: string[]; types?: string[] }, sel: Selection) =>
  (sel.cats.size === 0 && sel.types.size === 0) ||
  card.categories.some((c) => sel.cats.has(c)) ||
  (card.types ?? []).some((t) => sel.types.has(t));

/** Drops subcategories that a whole category already includes. */
export function normalise(sel: Selection, tree: CategoryTree): Selection {
  const parent = parentOf(tree);
  for (const t of sel.types) {
    const cat = parent.get(t);
    if (cat && sel.cats.has(cat)) sel.types.delete(t);
  }
  return sel;
}

/** Ticking a category selects it whole; clearing it also clears its subcategories. */
export function setCategory(sel: Selection, tree: CategoryTree, cat: string, on: boolean): Selection {
  for (const t of tree.subs.get(cat) ?? []) sel.types.delete(t);
  if (on) sel.cats.add(cat);
  else sel.cats.delete(cat);
  return sel;
}

/**
 * Ticking a subcategory adds it, and selects its category whole once every subcategory is ticked. Clearing one of a
 * whole category keeps the other subcategories; the category's tools without a subcategory then drop out.
 */
export function setSubcategory(sel: Selection, tree: CategoryTree, type: string, on: boolean): Selection {
  const cat = parentOf(tree).get(type);
  const siblings = cat ? (tree.subs.get(cat) ?? []) : [];
  if (on) {
    if (cat && sel.cats.has(cat)) return sel;
    sel.types.add(type);
    if (cat && siblings.every((t) => sel.types.has(t))) setCategory(sel, tree, cat, true);
  } else if (cat && sel.cats.has(cat)) {
    sel.cats.delete(cat);
    for (const t of siblings) if (t !== type) sel.types.add(t);
  } else sel.types.delete(type);
  return sel;
}

/** A group box selects or clears all of its categories, whole. */
export function setGroup(sel: Selection, tree: CategoryTree, group: string, on: boolean): Selection {
  for (const cat of tree.groups.get(group) ?? []) setCategory(sel, tree, cat, on);
  return sel;
}

export interface BoxState {
  checked: boolean;
  indeterminate: boolean;
}

export function categoryBox(sel: Selection, tree: CategoryTree, cat: string): BoxState {
  const checked = sel.cats.has(cat);
  return { checked, indeterminate: !checked && (tree.subs.get(cat) ?? []).some((t) => sel.types.has(t)) };
}

export const subcategoryBox = (sel: Selection, cat: string, type: string): BoxState => ({
  checked: sel.cats.has(cat) || sel.types.has(type),
  indeterminate: false,
});

export function groupBox(sel: Selection, tree: CategoryTree, group: string): BoxState {
  const cats = tree.groups.get(group) ?? [];
  const states = cats.map((c) => categoryBox(sel, tree, c));
  const checked = cats.length > 0 && states.every((s) => s.checked);
  return { checked, indeterminate: !checked && states.some((s) => s.checked || s.indeterminate) };
}

/** Is anything in this category or group selected? Used to open the tree where a shared link points. */
export const touchesCategory = (sel: Selection, tree: CategoryTree, cat: string) =>
  sel.cats.has(cat) || (tree.subs.get(cat) ?? []).some((t) => sel.types.has(t));
export const touchesGroup = (sel: Selection, tree: CategoryTree, group: string) =>
  (tree.groups.get(group) ?? []).some((c) => touchesCategory(sel, tree, c));

/** From this many subcategories of one category, the active filters show one tag for them. */
export const MERGE_TAGS_FROM = 3;

export interface SelectionTag {
  /** `subs`: several subcategories of the category `id`, removed together. */
  kind: 'cat' | 'type' | 'subs';
  id: string;
  name: string;
}

/** The removable tags above the results: whole categories, then subcategories, merged per category when many. */
export function selectionTags(
  sel: Selection,
  tree: CategoryTree,
  names: { cat: (id: string) => string; type: (id: string) => string },
): SelectionTag[] {
  const parent = parentOf(tree);
  const byCat = new Map<string, string[]>();
  for (const t of sel.types) {
    const cat = parent.get(t);
    if (cat) byCat.set(cat, [...(byCat.get(cat) ?? []), t]);
  }
  const merged = new Set([...byCat].filter(([, ts]) => ts.length >= MERGE_TAGS_FROM).map(([c]) => c));
  return [
    ...[...sel.cats].map((id): SelectionTag => ({ kind: 'cat', id, name: names.cat(id) })),
    ...[...merged].map((id): SelectionTag => ({
      kind: 'subs',
      id,
      name: `${names.cat(id)}: ${byCat.get(id)!.length} subcategories`,
    })),
    ...[...sel.types]
      .filter((t) => !merged.has(parent.get(t) ?? ''))
      .map((id): SelectionTag => ({ kind: 'type', id, name: names.type(id) })),
  ];
}

/** Removing a tag: its category, its subcategory, or all subcategories of a merged tag. */
export function removeTag(sel: Selection, tree: CategoryTree, tag: Pick<SelectionTag, 'kind' | 'id'>): Selection {
  if (tag.kind === 'cat') sel.cats.delete(tag.id);
  else if (tag.kind === 'type') sel.types.delete(tag.id);
  else for (const t of tree.subs.get(tag.id) ?? []) sel.types.delete(t);
  return sel;
}
