// /laws/<id>.md: one law and the tools it can reach, for AI agents (src/lib/laws.ts).
import type { APIRoute, GetStaticPaths } from 'astro';
import { lawMarkdown } from '../../lib/laws.ts';
import { loadDataset } from '../../lib/load.ts';
import type { Law } from '../../lib/types.ts';

export const getStaticPaths = (() =>
  Object.values(loadDataset().laws).map((law) => ({
    params: { id: law.id },
    props: { law },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ law: Law }> = ({ props }) =>
  new Response(lawMarkdown(props.law), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
