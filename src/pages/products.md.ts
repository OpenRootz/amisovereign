// /products.md: every tool's name and id for AI agents (src/lib/directory-markdown.ts), shorter than a markdown copy of
// the A–Z page's links would be.
import type { APIRoute } from 'astro';
import { productsMarkdown } from '../lib/directory-markdown.ts';

export const GET: APIRoute = () =>
  new Response(productsMarkdown(), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
