import { describe, expect, it } from 'vitest';
import {
  categoryBox,
  groupBox,
  matchesSelection,
  normalise,
  removeTag,
  selectionTags,
  setCategory,
  setGroup,
  setSubcategory,
  subcategoryBox,
  touchesGroup,
  type CategoryTree,
  type Selection,
} from '../src/lib/category-filter.ts';

const tree: CategoryTree = {
  groups: new Map([
    ['web', ['hosting', 'dns']],
    ['it', ['security']],
  ]),
  subs: new Map([['hosting', ['servers', 'dedicated-servers', 'web-hosting']]]),
};
const sel = (cats: string[] = [], types: string[] = []): Selection => ({ cats: new Set(cats), types: new Set(types) });
const plain = (s: Selection) => ({ cats: [...s.cats].sort(), types: [...s.types].sort() });

describe('category filter tree', () => {
  it('matches a tool by a whole category or by one of its subcategories', () => {
    const untyped = { categories: ['hosting'] };
    const dedicated = { categories: ['hosting'], types: ['dedicated-servers'] };
    expect(matchesSelection(untyped, sel())).toBe(true);
    expect(matchesSelection(untyped, sel(['hosting']))).toBe(true);
    expect(matchesSelection(untyped, sel([], ['servers']))).toBe(false);
    expect(matchesSelection(dedicated, sel([], ['dedicated-servers']))).toBe(true);
    expect(matchesSelection(dedicated, sel(['dns'], ['servers']))).toBe(false);
  });

  it('selects a category whole and drops its subcategories', () => {
    expect(plain(setCategory(sel([], ['servers']), tree, 'hosting', true))).toEqual({ cats: ['hosting'], types: [] });
    expect(plain(setCategory(sel(['hosting']), tree, 'hosting', false))).toEqual({ cats: [], types: [] });
    expect(plain(normalise(sel(['hosting'], ['servers', 'other']), tree))).toEqual({
      cats: ['hosting'],
      types: ['other'],
    });
  });

  it('turns the last missing subcategory into the whole category, and splits a whole category when one is cleared', () => {
    const s = sel([], ['servers', 'dedicated-servers']);
    expect(plain(setSubcategory(s, tree, 'web-hosting', true))).toEqual({ cats: ['hosting'], types: [] });
    expect(plain(setSubcategory(s, tree, 'servers', false))).toEqual({
      cats: [],
      types: ['dedicated-servers', 'web-hosting'],
    });
    expect(plain(setSubcategory(s, tree, 'web-hosting', false))).toEqual({ cats: [], types: ['dedicated-servers'] });
  });

  it('keeps subcategories that the tree does not show, as links from tool pages set them', () => {
    expect(plain(setSubcategory(sel(), tree, 'captcha', true))).toEqual({ cats: [], types: ['captcha'] });
  });

  it('shows ticked, partly ticked and empty boxes on all three levels', () => {
    const partial = sel([], ['servers']);
    expect(categoryBox(partial, tree, 'hosting')).toEqual({ checked: false, indeterminate: true });
    expect(groupBox(partial, tree, 'web')).toEqual({ checked: false, indeterminate: true });
    expect(subcategoryBox(partial, 'hosting', 'servers').checked).toBe(true);
    expect(subcategoryBox(sel(['hosting']), 'hosting', 'web-hosting').checked).toBe(true);
    expect(groupBox(setGroup(sel(), tree, 'web', true), tree, 'web')).toEqual({ checked: true, indeterminate: false });
    expect(groupBox(sel(), tree, 'it')).toEqual({ checked: false, indeterminate: false });
    expect(touchesGroup(partial, tree, 'web')).toBe(true);
    expect(touchesGroup(partial, tree, 'it')).toBe(false);
  });
});

describe('active filter tags', () => {
  const names = { cat: (id: string) => id.toUpperCase(), type: (id: string) => `<${id}>` };

  it('lists categories and subcategories, and merges many subcategories of one category into one tag', () => {
    expect(selectionTags(sel(['dns'], ['servers', 'captcha']), tree, names)).toEqual([
      { kind: 'cat', id: 'dns', name: 'DNS' },
      { kind: 'type', id: 'servers', name: '<servers>' },
      { kind: 'type', id: 'captcha', name: '<captcha>' },
    ]);
    const many: CategoryTree = { ...tree, subs: new Map([['hosting', ['a', 'b', 'c', 'd']]]) };
    const s = sel([], ['a', 'b', 'c', 'x']);
    expect(selectionTags(s, many, names)).toEqual([
      { kind: 'subs', id: 'hosting', name: 'HOSTING: 3 subcategories' },
      { kind: 'type', id: 'x', name: '<x>' },
    ]);
    expect(plain(removeTag(s, many, { kind: 'subs', id: 'hosting' }))).toEqual({ cats: [], types: ['x'] });
  });
});
