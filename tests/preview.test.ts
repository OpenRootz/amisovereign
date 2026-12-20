import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { allPreviews, drawPreview, PREVIEW_HEIGHT, PREVIEW_WIDTH, previewImage } from '../src/lib/preview.ts';

describe('preview images', () => {
  const all = allPreviews();

  it('have an address and a text of their own for each page', () => {
    expect(new Set(all.map(previewImage)).size).toBe(all.length);
    expect(previewImage(all[0]!)).toMatch(/^\/social\/categories\/[a-z0-9-]+\.png$/);
    for (const p of all) expect(p.facts, p.path).toMatch(/\d/);
  });

  it('are PNGs in the size that link previews expect, also for the longest name', async () => {
    const longest = all.reduce((a, b) => (b.heading.length > a.heading.length ? b : a));
    const meta = await sharp(await drawPreview(longest)).metadata();
    expect(meta).toMatchObject({ format: 'png', width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT });
  });
});
