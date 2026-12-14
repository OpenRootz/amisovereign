// Everything the directory needs to filter, sort and render all tools, loaded by the homepage after first paint.
import type { APIRoute } from 'astro';
import { directoryEntries } from '../lib/directory-data.ts';
import { loadDataset } from '../lib/load.ts';
import { allViews } from '../lib/views.ts';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      types: Object.fromEntries(loadDataset().toolTypes.map((t) => [t.id, t.name])),
      entries: directoryEntries(allViews()),
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
