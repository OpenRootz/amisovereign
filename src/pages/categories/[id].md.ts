// /categories/<id>.md: one category's tools with their facts in short, for AI agents (src/lib/directory-markdown.ts).
// Markdown only: on the website a category is a filter of the directory (/?cat=<id>).
import type { APIRoute, GetStaticPaths } from 'astro';
import { categoryGroups, categoryMarkdown } from '../../lib/directory-markdown.ts';
import type { Category } from '../../lib/types.ts';

export const getStaticPaths = (() =>
  categoryGroups().flatMap(({ categories }) =>
    categories.map(({ category }) => ({ params: { id: category.id }, props: { category } })),
  )) satisfies GetStaticPaths;

export const GET: APIRoute<{ category: Category }> = ({ props }) =>
  new Response(categoryMarkdown(props.category), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
