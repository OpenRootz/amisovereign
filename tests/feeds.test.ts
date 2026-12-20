import { readFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { atom, CHANGES_NOTE } from '../src/lib/feeds.ts';
import { VISIT_KEY } from '../src/lib/last-visit.ts';

const feed = {
  title: 'A & B',
  path: '/products/a/feed.xml',
  page: '/products/a/',
  entries: [
    {
      key: 'tool/a/2026-12-14',
      time: '2026-12-14T09:00:00+01:00',
      title: 'A & B: Owner changed: <X> → "Y"',
      path: '/products/a/',
      lines: ['Owner changed: <X> → "Y"'],
      tools: [{ name: 'C & D', path: '/products/c/' }],
    },
  ],
};

describe('Atom feeds', () => {
  it('have escaped text, stable ids and the date of the newest entry', () => {
    const text = atom(feed);
    const parsed = new XMLParser({ ignoreAttributes: false, processEntities: true }).parse(text).feed;
    expect(parsed).toMatchObject({
      id: 'tag:amisovereign.org,2026:/products/a/feed.xml',
      title: 'A & B',
      updated: '2026-12-14T09:00:00+01:00',
      entry: { id: 'tag:amisovereign.org,2026:tool/a/2026-12-14', title: 'A & B: Owner changed: <X> → "Y"' },
    });
    const html = parsed.entry.content['#text'];
    expect(html).toContain('<li>Owner changed: &lt;X&gt; → &quot;Y&quot;</li>');
    expect(html).toContain('<a href="https://amisovereign.org/products/c/">C &amp; D</a>');
  });

  it('say in the feed and in every entry that they describe the records', () => {
    expect(CHANGES_NOTE).toMatch(/records/);
    expect(atom(feed).split(CHANGES_NOTE)).toHaveLength(3);
  });

  it('are valid without entries', () => {
    const text = atom({ ...feed, entries: [] });
    expect(text).toContain('<updated>1970-01-01T00:00:00Z</updated>');
  });
});

it('the privacy page names the key of the last visit', () => {
  const page = readFileSync(new URL('../src/pages/privacy.astro', import.meta.url), 'utf8');
  expect(page).toContain(`<code>${VISIT_KEY}</code>`);
});
