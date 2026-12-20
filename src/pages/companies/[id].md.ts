// /companies/<id>.md: one organisation and its tools, for AI agents (src/lib/companies.ts).
import type { APIRoute, GetStaticPaths } from 'astro';
import { companies, companyMarkdown, type Company } from '../../lib/companies.ts';

export const getStaticPaths = (() =>
  companies().map((company) => ({ params: { id: company.org.id }, props: { company } }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ company: Company }> = ({ props }) =>
  new Response(companyMarkdown(props.company), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
