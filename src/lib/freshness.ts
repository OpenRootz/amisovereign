import type { Product, Source } from './types.ts';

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

/** Date an entry was last updated: the newest date among its own and its dependencies' sources. */
export const updatedDate = (p: Product) =>
  [...p.sources, ...p.dependencies.flatMap((d) => d.sources ?? [])]
    .map((s: Source) => s.updated_at)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1);
