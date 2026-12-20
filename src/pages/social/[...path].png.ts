// /social/<page>.png: the preview images of category, subcategory, law and company pages (src/lib/preview.ts).
import type { APIRoute, GetStaticPaths } from 'astro';
import { allPreviews, drawPreview, previewImage, type Preview } from '../../lib/preview.ts';

export const getStaticPaths = (() =>
  allPreviews().map((preview) => ({
    params: { path: previewImage(preview).replace(/^\/social\/|\.png$/g, '') },
    props: { preview },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ preview: Preview }> = async ({ props }) =>
  new Response(new Uint8Array(await drawPreview(props.preview)), { headers: { 'Content-Type': 'image/png' } });
