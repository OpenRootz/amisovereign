// /llms.txt (https://llmstxt.org): what this site is, when AI agents should use it, and where they find its pages as
// markdown. The text is in src/lib/agents.ts.
import type { APIRoute } from 'astro';
import { llmsText } from '../lib/agents.ts';
import { loadDataset } from '../lib/load.ts';

export const GET: APIRoute = () => {
  const ds = loadDataset();
  const text = llmsText({
    products: Object.keys(ds.products).length,
    orgs: Object.keys(ds.orgs).length,
    laws: Object.keys(ds.laws).length,
  });
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
