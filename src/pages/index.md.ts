// /index.md: the directory as markdown for AI agents, an overview linking a page per category
// (src/lib/directory-markdown.ts). The HTML home page ships only its first page of tools.
import type { APIRoute } from 'astro';
import { indexMarkdown } from '../lib/directory-markdown.ts';

export const GET: APIRoute = () =>
  new Response(indexMarkdown(), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
