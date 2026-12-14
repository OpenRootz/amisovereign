import { buildView } from './graph.ts';
import { loadDataset } from './load.ts';
import type { ProductView } from './types.ts';

let cache: Record<string, ProductView> | undefined;

export function allViews(): Record<string, ProductView> {
  const ds = loadDataset();
  return (cache ??= Object.fromEntries(Object.values(ds.products).map((p) => [p.id, buildView(p, ds)])));
}
