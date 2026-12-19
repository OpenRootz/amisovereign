import { describe, expect, it } from 'vitest';
import { categoryGroups, categoryPage } from '../src/lib/categories.ts';
import { lawSummary, toolsUnder } from '../src/lib/laws.ts';
import { loadDataset } from '../src/lib/load.ts';
import { DESCRIPTION_MAX, DESCRIPTION_MIN, homeDescription, ogTitle, PAGES, pageTitle } from '../src/lib/page-meta.ts';
import { allViews } from '../src/lib/views.ts';
import { SITE } from '../src/site.ts';

const ds = loadDataset();
const toolTotal = Object.keys(ds.products).length;

const fixed = [
  homeDescription(toolTotal),
  ...Object.values(PAGES).map((p) => (typeof p.description === 'function' ? p.description(toolTotal) : p.description)),
];
const categories = categoryGroups().flatMap((g) => g.categories.map((c) => categoryPage(c.category)));
const views = Object.values(allViews());
const laws = Object.values(ds.laws).map((law) => lawSummary(law, toolsUnder(law.id, views), ds));

const inRange = (text: string) => {
  expect(text.length, text).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
  expect(text.length, text).toBeLessThanOrEqual(DESCRIPTION_MAX);
};

describe('page titles', () => {
  it('names the product in full on the home page, in the tab and in link previews', () => {
    expect(pageTitle()).toBe(`${SITE.name} — Digital sovereignty directory of your tools`);
    expect(ogTitle()).toBe(pageTitle());
  });

  it('adds the site name to other pages, but not to their link previews', () => {
    expect(pageTitle('Laws that reach your data')).toBe(`Laws that reach your data · ${SITE.name}`);
    expect(ogTitle('Laws that reach your data')).toBe('Laws that reach your data');
  });

  it('gives every fixed page a title of 30 characters or more, and its own', () => {
    const titles = Object.values(PAGES).map((p) => pageTitle(p.title));
    for (const t of titles) expect(t.length, t).toBeGreaterThanOrEqual(30);
    expect(new Set(titles).size).toBe(titles.length);
  });
});

describe('page descriptions', () => {
  it('fits the home page and every fixed page within the length search results show, each its own', () => {
    fixed.forEach(inRange);
    expect(new Set(fixed).size).toBe(fixed.length);
    expect(fixed).not.toContain(SITE.tagline);
  });

  it('counts the tools on the home page', () => {
    expect(homeDescription(2426)).toContain('2,426 digital tools');
  });

  it('fits every category page and every law page', () => {
    categories.forEach((c) => inRange(c.description));
    laws.forEach(inRange);
  });
});
