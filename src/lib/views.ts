import { buildView } from './graph.ts';
import { loadDataset } from './load.ts';
import type { ProductView } from './types.ts';

let cache: Record<string, ProductView> | undefined;

export function allViews(): Record<string, ProductView> {
  const ds = loadDataset();
  return (cache ??= Object.fromEntries(Object.values(ds.products).map((p) => [p.id, buildView(p, ds)])));
}

/**
 * `<lastmod>` per tool page URL for the sitemap: the date the record was last checked (freshness.ts), which changes
 * only when a source on the page changes. Other pages get none: they have no date that tracks their content.
 */
export function lastmodByUrl(site: string): Map<string, string> {
  return new Map(
    Object.values(allViews()).flatMap((v) =>
      v.checked ? [[new URL(`/products/${v.product.id}/`, site).href, v.checked] as const] : [],
    ),
  );
}
