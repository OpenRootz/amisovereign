// The tools of one type with what is needed to judge them, loaded by tool pages to rank their alternatives.
import type { APIRoute } from 'astro';
import { alternativesOf } from '../../lib/directory-data.ts';
import { loadDataset } from '../../lib/load.ts';
import { allViews } from '../../lib/views.ts';

export const getStaticPaths = () => loadDataset().toolTypes.map((t) => ({ params: { type: t.id } }));

export const GET: APIRoute = ({ params }) =>
  new Response(JSON.stringify(alternativesOf(params.type!, allViews())), {
    headers: { 'Content-Type': 'application/json' },
  });
