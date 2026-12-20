// /categories/<id>/<type>.md: one subcategory's tools with their facts in short, for AI agents
// (src/lib/directory-markdown.ts). The HTML page is [type].astro; both show the same tools and figures.
import type { APIRoute, GetStaticPaths } from 'astro';
import { subcategoryPaths } from '../../../lib/categories.ts';
import { subcategoryMarkdown } from '../../../lib/directory-markdown.ts';
import type { Category, ToolType } from '../../../lib/types.ts';

export const getStaticPaths = (() =>
  subcategoryPaths().map(({ category, type }) => ({
    params: { id: category.id, type: type.id },
    props: { category, type },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ category: Category; type: ToolType }> = ({ props }) =>
  new Response(subcategoryMarkdown(props.category, props.type), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
