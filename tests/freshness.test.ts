import { describe, expect, it } from 'vitest';
import { checkedDate, isStale, pageSources } from '../src/lib/freshness.ts';
import { loadDataset } from '../src/lib/load.ts';
import { categoryPage } from '../src/lib/categories.ts';
import { companies } from '../src/lib/companies.ts';
import { lastmodByUrl } from '../src/lib/page-dates.ts';
import { allViews } from '../src/lib/views.ts';

describe('freshness', () => {
  it('takes the newest dated source', () => {
    expect(
      checkedDate([
        { url: 'a', updated_at: '2026-03-01' },
        { url: 'b' },
        { url: 'c', updated_at: '2026-11-20' },
        { url: 'd', updated_at: '2025-12-31' },
      ]),
    ).toBe('2026-11-20');
    expect(checkedDate([{ url: 'a' }])).toBeUndefined();
  });

  it('flags records checked more than six months ago, and undated ones', () => {
    const now = new Date('2026-12-17T12:00:00Z');
    expect(isStale('2026-06-18', now)).toBe(false);
    expect(isStale('2026-06-17', now)).toBe(false);
    expect(isStale('2026-06-16', now)).toBe(true);
    expect(isStale(undefined, now)).toBe(true);
  });

  it('dates each view from the sources its page lists', () => {
    const ds = loadDataset();
    for (const view of Object.values(allViews())) {
      const sources = pageSources(view, ds.orgs);
      expect(new Set(sources.map((s) => s.url)).size).toBe(sources.length);
      expect(view.checked).toBe(checkedDate(sources));
    }
  });

  it('gives every dated tool page a sitemap lastmod', () => {
    const views = Object.values(allViews());
    const map = lastmodByUrl('https://example.org');
    expect([...map.keys()].filter((url) => url.includes('/products/')).length).toBe(
      views.filter((v) => v.checked).length,
    );
    const [view] = views.filter((v) => v.checked);
    expect(map.get(`https://example.org/products/${view!.product.id}/`)).toBe(view!.checked);
  });

  it('dates the pages that list tools by the newest check among them, and no page that has none', () => {
    const map = lastmodByUrl('https://example.org');
    const category = loadDataset().categories.find((c) => c.id === 'servers')!;
    const newest = categoryPage(category)
      .sections.flatMap((s) => s.tools.flatMap((v) => v.checked ?? []))
      .sort()
      .at(-1);
    expect(map.get('https://example.org/categories/servers/')).toBe(newest);
    const company = companies()[0]!;
    expect(map.get(`https://example.org/companies/${company.org.id}/`)).toBe(company.checked);
    expect(map.get('https://example.org/laws/us-cloud-act/')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(map.has('https://example.org/privacy/')).toBe(false);
    for (const date of map.values()) expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
