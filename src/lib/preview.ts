// The preview image a link to a category, subcategory, law or company page gets in chats and social networks, drawn at
// build time (src/pages/social/). Every other page shows the site's own image (public/social.png).
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import satori from 'satori';
import sharp from 'sharp';
import {
  type BasedIn,
  categoryGroups,
  categoryPage,
  categoryUrl,
  subcategoryPage,
  subcategoryPaths,
  subcategoryUrl,
} from './categories.ts';
import { companies, companyUrl, type Company } from './companies.ts';
import { lawCounts, lawPath, toolsUnder } from './laws.ts';
import { loadDataset } from './load.ts';
import type { Category, Dataset, Law, Org, ToolType } from './types.ts';
import { allViews } from './views.ts';
import { SITE } from '../site.ts';

export interface Preview {
  /** Address of the page. */
  path: string;
  /** What kind of page it is, above the heading. */
  kind: string;
  heading: string;
  /** The main figures, below the heading. */
  facts: string;
}

export const PREVIEW_WIDTH = 1200;
export const PREVIEW_HEIGHT = 630;

/** `/laws/us-cloud-act/` → `/social/laws/us-cloud-act.png` */
export const previewImage = (p: Preview) => `/social${p.path.replace(/\/$/, '')}.png`;

const tools = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'tool' : 'tools'}`;
const listing = (figures: { total: number; open: number }, based: BasedIn[]) =>
  [tools(figures.total), `${figures.open} open source`, ...based.map((b) => `${b.tools.length} ${b.code}-based`)].join(
    ' · ',
  );

export function categoryPreview(category: Category): Preview {
  const { heading, figures, based } = categoryPage(category);
  return { path: categoryUrl(category.id), kind: 'Category', heading, facts: listing(figures, based) };
}

export function subcategoryPreview(category: Category, type: ToolType): Preview {
  const { heading, parent, figures, based } = subcategoryPage(category, type);
  return { path: subcategoryUrl(category.id, type.id), kind: parent, heading, facts: listing(figures, based) };
}

export function lawPreview(law: Law): Preview {
  const n = lawCounts(toolsUnder(law.id, Object.values(allViews())));
  return {
    path: lawPath(law.id),
    kind: 'Law',
    heading: law.short,
    facts: `Can reach ${n.confirmed.toLocaleString('en')} listed tools`,
  };
}

const KIND: Record<NonNullable<Org['kind']>, string> = {
  company: 'Company',
  foundation: 'Foundation',
  nonprofit: 'Non-profit',
  'public-body': 'Public body',
  cooperative: 'Cooperative',
  individual: 'Person',
};

export function companyPreview({ org, runs, owns, usedBy }: Company, ds: Dataset): Preview {
  const facts = [
    ...(usedBy.length > 0 ? [`used by ${tools(usedBy.length)}`] : []),
    ...(runs.length > 0 ? [`runs ${runs.length}`] : []),
    ...(owns.length > 0 ? [`owns ${owns.length}`] : []),
  ].join(' · ');
  return {
    path: companyUrl(org.id),
    kind: [KIND[org.kind ?? 'company'], org.country && (ds.countries[org.country] ?? org.country)]
      .filter(Boolean)
      .join(' · '),
    heading: org.name,
    facts: facts.charAt(0).toUpperCase() + facts.slice(1),
  };
}

export function allPreviews(): Preview[] {
  const ds = loadDataset();
  return [
    ...categoryGroups().flatMap((g) => g.categories.map((c) => categoryPreview(c.category))),
    ...subcategoryPaths().map(({ category, type }) => subcategoryPreview(category, type)),
    ...Object.values(ds.laws).map(lawPreview),
    ...companies().map((c) => companyPreview(c, ds)),
  ];
}

// The fonts of the site, in the format the image library reads (it knows no woff2).
const file = createRequire(import.meta.url).resolve;
const font = async (weight: 400 | 600, subset: 'latin' | 'latin-ext') => ({
  name: subset === 'latin' ? 'Plex' : 'Plex Ext',
  weight,
  data: await readFile(file(`@fontsource/ibm-plex-sans/files/ibm-plex-sans-${subset}-${weight}-normal.woff`)),
});
let fonts: ReturnType<typeof loadFonts> | undefined;
const loadFonts = () =>
  Promise.all([font(400, 'latin'), font(600, 'latin'), font(400, 'latin-ext'), font(600, 'latin-ext')]);

const SHIELD =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M16 1.8 27.6 6v9.2c0 7.3-4.9 12.8-11.6 15.2C9.3 28 4.4 22.5 4.4 15.2V6Z" fill="#2f5e45"/>` +
  `<path d="M16 1.8 27.6 6v9.2c0 7.3-4.9 12.8-11.6 15.2Z" fill="#264d39"/><path d="M16 5.4 24.4 8.4v6.8c0 5.3-3.4 9.4-8.4 11.5-5-2.1-8.4-6.2-8.4-11.5V8.4Z" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="1.3"/></svg>`;

type Style = Record<string, string | number>;
const el = (type: string, style: Style, children?: unknown, props: Record<string, unknown> = {}) => ({
  type,
  props: { ...props, style, ...(children !== undefined && { children }) },
});

/** Long names get smaller type, so that they stay within two or three lines. */
const headingSize = (s: string) => (s.length <= 24 ? 88 : s.length <= 44 ? 72 : 56);

export async function drawPreview(p: Preview): Promise<Buffer> {
  const tree = el(
    'div',
    {
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: '72px 98px 60px',
      background: '#f6f6f3',
      borderTop: '14px solid #2f5e45',
      fontFamily: 'Plex, Plex Ext',
      color: '#15211d',
    },
    [
      el('div', { display: 'flex', alignItems: 'center', fontSize: 34, fontWeight: 600 }, [
        el('img', { marginRight: 18 }, undefined, {
          src: `data:image/svg+xml;base64,${Buffer.from(SHIELD).toString('base64')}`,
          width: 56,
          height: 56,
        }),
        SITE.name,
      ]),
      el('div', { display: 'flex', flexDirection: 'column' }, [
        el('div', { display: 'flex', fontSize: 30, color: '#56635c' }, p.kind),
        el(
          'div',
          {
            display: 'block',
            fontSize: headingSize(p.heading),
            fontWeight: 600,
            lineHeight: 1.12,
            margin: '8px 0 20px',
            lineClamp: 3,
          },
          p.heading,
        ),
        el('div', { display: 'flex', fontSize: 36, color: '#33403a' }, p.facts),
      ]),
      el('div', { display: 'flex', fontSize: 28, fontWeight: 600, color: '#2f5e45' }, SITE.domain),
    ],
  );
  const svg = await satori(tree as Parameters<typeof satori>[0], {
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    fonts: await (fonts ??= loadFonts()),
  });
  // Few flat colours: a palette keeps each image small.
  return sharp(Buffer.from(svg)).png({ palette: true, colours: 64, effort: 4 }).toBuffer();
}
