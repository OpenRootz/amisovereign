// /404.md: the missing-page answer for AI agents. The web server returns it, with status 404, for a missing page
// asked for with `Accept: text/markdown`.
import type { APIRoute } from 'astro';
import { notFoundMarkdown } from '../lib/agents.ts';

export const GET: APIRoute = () =>
  new Response(notFoundMarkdown(), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
