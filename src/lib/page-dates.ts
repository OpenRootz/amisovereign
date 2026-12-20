// The date a page's facts were last checked: the newest `updated_at` among the sources behind it (freshness.ts). It
// changes only when a source is added or looked up again, so it can stand in the sitemap, the structured data and the
// citation line. Never the date of the build.
import { categoryGroups, categoryUrl, subcategoryPaths, subcategoryUrl, toolsIn } from './categories.ts';
import { companies, companyUrl } from './companies.ts';
import { lawPath, lawViews } from './laws.ts';
import { loadDataset } from './load.ts';
import { newestCheck } from './freshness.ts';
import { allViews } from './views.ts';

/**
 * `<lastmod>` per page address for the sitemap: tool pages, and the pages that list tools (category, subcategory, law
 * and company pages). The other pages get none: they have no date that tracks their content.
 */
export function lastmodByUrl(site: string): Map<string, string> {
  const ds = loadDataset();
  const dates: Array<[path: string, date: string | undefined]> = [
    ...Object.values(allViews()).map((v): [string, string | undefined] => [`/products/${v.product.id}/`, v.checked]),
    ...categoryGroups().flatMap(({ categories }) =>
      categories.map(({ category: c }): [string, string | undefined] => [
        categoryUrl(c.id),
        newestCheck(toolsIn(c.id)),
      ]),
    ),
    ...subcategoryPaths().map(({ category, type }): [string, string | undefined] => [
      subcategoryUrl(category.id, type.id),
      newestCheck(toolsIn(category.id).filter((v) => v.product.types?.includes(type.id))),
    ]),
    ...Object.values(ds.laws).map((law): [string, string | undefined] => [
      lawPath(law.id),
      newestCheck(lawViews(law.id)),
    ]),
    ...companies().map((c): [string, string | undefined] => [companyUrl(c.org.id), c.checked]),
  ];
  return new Map(dates.flatMap(([path, date]) => (date ? [[new URL(path, site).href, date] as const] : [])));
}
