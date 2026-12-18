import { describe, expect, it } from 'vitest';
import { categoryGroups } from '../src/lib/categories.ts';
import { categoryMarkdown, indexMarkdown, productsMarkdown } from '../src/lib/directory-markdown.ts';
import { loadDataset } from '../src/lib/load.ts';
import { MARKDOWN_LIMIT } from '../src/lib/markdown.ts';
import { SITE } from '../src/site.ts';

describe('directory as markdown', () => {
  const ds = loadDataset();
  const categories = categoryGroups().flatMap((g) => g.categories.map((c) => c.category));

  it('keeps the overview short and links every category with tools', () => {
    const md = indexMarkdown();
    expect(md.length).toBeLessThan(MARKDOWN_LIMIT);
    expect(md).toMatch(/^# Am I sovereign\?\n/);
    for (const c of categories) expect(md).toContain(`(${SITE.url}/categories/${c.id}.md)`);
    expect(md).toContain(`(${SITE.url}/products.md)`);
  });

  it('fits every category on one page and lists each of its tools', () => {
    for (const c of categories) {
      const md = categoryMarkdown(c);
      expect(md.length, c.id).toBeLessThan(MARKDOWN_LIMIT);
      const ids = Object.values(ds.products).filter((p) => p.categories.includes(c.id));
      for (const p of ids) expect(md, `${c.id}: ${p.id}`).toContain(`(${SITE.url}/products/${p.id}.md)`);
    }
  });

  it('reaches every tool through a category', () => {
    const listed = new Set(categories.map((c) => c.id));
    for (const p of Object.values(ds.products))
      expect(
        p.categories.some((c) => listed.has(c)),
        p.id,
      ).toBe(true);
  });

  it('names every tool with its id on one A–Z page', () => {
    const md = productsMarkdown();
    expect(md.length).toBeLessThan(MARKDOWN_LIMIT);
    for (const p of Object.values(ds.products)) expect(md).toContain(`: \`${p.id}\`\n`);
  });
});
