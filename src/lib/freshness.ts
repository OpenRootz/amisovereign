import type { Org, ProductView, Source } from './types.ts';

// Date formatting for source dates.
export const formatDate = (iso: string | undefined) =>
  iso
    ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : 'unknown';

/**
 * Every source a tool page lists, each URL once: the product's, its dependencies', its ownership chain's (orgs and
 * owner links) and those of the sanctions and restriction listings that reach it. Register entries (`assurance`) are
 * left out: they show their own date, and looking up a register says nothing about the rest of the record.
 */
export function pageSources(view: ProductView, orgs: Record<string, Org>): Source[] {
  const { product, chain, sanctions } = view;
  return [
    ...product.sources,
    ...product.dependencies.flatMap((d) => d.sources ?? []),
    ...chain.flatMap((o) => [...o.sources, ...(o.owners ?? []).flatMap((l) => l.sources ?? [])]),
    ...sanctions.flatMap((h) => {
      const o = orgs[h.org.id];
      return [...(o?.sanctions ?? []), ...(o?.restrictions ?? [])]
        .filter((l) => l.regime === h.regime)
        .flatMap((l) => l.sources);
    }),
  ].filter((s, i, a) => a.findIndex((x) => x.url === s.url) === i);
}

/**
 * When a record was last checked: the newest `updated_at` among the sources its page lists. It changes only when a
 * source on the page is added or looked up again, so it also serves as the page's `<lastmod>` in the sitemap (page-dates.ts).
 */
export const checkedDate = (sources: Source[]) =>
  sources
    .map((s) => s.updated_at)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1);

/** The newest check among several tools, for the pages that list them. */
export const newestCheck = (views: Array<Pick<ProductView, 'checked'>>) =>
  views
    .flatMap((v) => v.checked ?? [])
    .sort()
    .at(-1);

/** A record whose newest source is older than this may be out of date. */
export const STALE_MONTHS = 6;

/** Was the record last checked more than STALE_MONTHS before `now`? A record with no dated source counts as stale. */
export function isStale(checked: string | undefined, now = new Date()): boolean {
  if (!checked) return true;
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - STALE_MONTHS);
  // Whole days: checked exactly six months ago still counts as recent.
  return checked < limit.toISOString().slice(0, 10);
}
