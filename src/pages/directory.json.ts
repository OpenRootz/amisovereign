// Everything the directory needs to filter, sort and render all tools, loaded by the homepage after first paint.
import type { APIRoute } from 'astro';
import { directoryEntries } from '../lib/directory-data.ts';
import { loadDataset } from '../lib/load.ts';
import { allViews } from '../lib/views.ts';

export const GET: APIRoute = () => {
  const ds = loadDataset();
  return new Response(
    JSON.stringify({
      types: Object.fromEntries(ds.toolTypes.map((t) => [t.id, t.name])),
      entries: directoryEntries(allViews(), ds.assuranceSchemes),
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
};
