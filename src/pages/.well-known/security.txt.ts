// /.well-known/security.txt (RFC 9116): where to report a vulnerability. The text is in src/lib/agents.ts.
import type { APIRoute } from 'astro';
import { securityText } from '../../lib/agents.ts';

export const GET: APIRoute = () =>
  new Response(securityText(new Date()), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
