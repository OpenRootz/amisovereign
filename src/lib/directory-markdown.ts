// The directory as markdown, for AI agents and other tools that read text. Split so that every page fits an agent's
// context window (MARKDOWN_LIMIT in markdown.ts): /index.md is the overview with every category,
// /categories/<id>.md lists a category's tools with their facts in short (/categories/<id>/<type>.md those of one
// subcategory), /products.md names every tool with its id.
import {
  categoryGroups,
  categoryPage,
  categoryUrl,
  basedNote,
  figuresNote,
  sortedViews,
  subcategoryPage,
  subcategoryUrl,
  toolCount,
  toolSummary,
  type BasedIn,
  type CategoryFigures,
  type ToolSection,
} from './categories.ts';
import { citation } from './cite.ts';
import { lawPath } from './laws.ts';
import { loadDataset } from './load.ts';
import { markdownFooter, markdownPath } from './markdown.ts';
import type { Category, ToolType } from './types.ts';
import { SITE } from '../site.ts';

const md = (s: string) => s.replace(/([\\`*_[\]<>|])/g, '\\$1');
const page = (path: string) => new URL(path, SITE.url).href;
export const categoryPath = (id: string) => `/categories/${id}.md`;
export const subcategoryPath = (category: string, type: string) => `/categories/${category}/${type}.md`;

/** /index.md: what the directory is, and every category with its number of tools. */
export function indexMarkdown(): string {
  const ds = loadDataset();
  const lines = [
    `# ${SITE.name}`,
    '',
    `> ${SITE.tagline}`,
    '',
    'An open directory of digital tools: who runs them, who owns them, where their data lives, and which governments ' +
      'can compel access. Facts come from public sources, listed and dated on each tool page. On the website, verdicts ' +
      'follow the perspective (the jurisdictions you trust) that the visitor picks; this text lists the facts only.',
    '',
    `${Object.keys(ds.products).length} tools, ${Object.keys(ds.orgs).length} organisations, ` +
      `${Object.keys(ds.laws).length} laws, ${Object.keys(ds.sanctionRegimes).length} sanctions and restriction lists.`,
    '',
    `- [All tools A–Z](${page('/products.md')}): every tool's name and id; its page is at ` +
      `${SITE.url}/products/<id>.md`,
    `- [How it works](${page('/about.md')}): facts, perspectives, the six verdicts, accuracy and limits`,
    `- [Companies](${page('/companies.md')}): organisations behind several tools, with what they run, own and provide`,
    `- [Laws](${page('/laws.md')}): laws that let governments compel access, what triggers them, and the tools each one can reach`,
    `- [Sanctions](${page('/sanctions.md')}): sanctions and restriction listings of operators, owners and providers`,
    `- [All data as JSON](${page('/directory.json')}), source and data: ${SITE.repo}`,
    '',
    '## Categories',
    '',
    'Each category page lists its tools with operator, owners, data location and legal reach in short. ' +
      'A tool can be in several categories.',
  ];
  for (const { group, categories } of categoryGroups()) {
    lines.push('', `### ${group.name}`, '');
    for (const { category, count } of categories) {
      const about = category.description ? `: ${md(category.description)}` : '';
      lines.push(`- [${md(category.name)}](${page(categoryPath(category.id))}) (${count} tools)${about}`);
    }
  }
  lines.push('', markdownFooter(page('/')));
  return lines.join('\n');
}

/** /categories/<id>.md: the tools of one category with their documented facts in short, and its subcategories. */
export function categoryMarkdown(category: Category): string {
  const { heading, title, intro, figures, based, checked, group, sections, subcategories } = categoryPage(category);
  return listingMarkdown({
    heading,
    intro,
    context:
      `${toolCount(figures.total)} in ${md(group.name)}. All categories: [the directory](${page('/index.md')}). ` +
      `To see verdicts for your perspective: ${SITE.url}/?cat=${category.id}`,
    title,
    figures,
    based,
    checked,
    sections,
    subcategories: subcategories.map(({ type, count }) => ({
      name: type.name,
      path: subcategoryPath(category.id, type.id),
      count,
    })),
    url: categoryUrl(category.id),
  });
}

/** /categories/<id>/<type>.md: the tools of one subcategory, which can replace each other. */
export function subcategoryMarkdown(category: Category, type: ToolType): string {
  const { heading, title, parent, intro, figures, based, checked, sections } = subcategoryPage(category, type);
  return listingMarkdown({
    heading,
    intro,
    context:
      `${toolCount(figures.total)} in [${md(parent)}](${page(categoryPath(category.id))}). ` +
      `To see verdicts for your perspective: ${SITE.url}/?type=${type.id}`,
    title,
    figures,
    based,
    checked,
    sections,
    subcategories: [],
    url: subcategoryUrl(category.id, type.id),
  });
}

function listingMarkdown(p: {
  heading: string;
  intro: string;
  context: string;
  title: string;
  figures: CategoryFigures;
  based: BasedIn[];
  checked: string | undefined;
  sections: ToolSection[];
  subcategories: Array<{ name: string; path: string; count: number }>;
  url: string;
}): string {
  const { figures, sections } = p;
  const lines = [`# ${md(p.heading)}`, '', md(p.intro), '', p.context];
  if (p.subcategories.length > 0) {
    lines.push('', '## Subcategories', '', 'Tools in one subcategory can replace each other.', '');
    for (const s of p.subcategories) lines.push(`- [${md(s.name)}](${page(s.path)}) (${toolCount(s.count)})`);
  }
  lines.push(
    '',
    '## In figures',
    '',
    `- Fully open source: ${figures.open} of ${figures.total}`,
    `- Self-hostable: ${figures.selfHostable} of ${figures.total}`,
    ...figures.laws.map(
      ({ law, count }) =>
        `- Data within reach of [${md(law.short)}](${page(markdownPath(lawPath(law.id)))}): ${count} of ${figures.total}`,
    ),
    '',
    figuresNote(figures),
  );
  for (const b of p.based) {
    lines.push('', `## Based in the ${b.code}`, '', basedNote(b, figures.total));
    if (b.tools.length > 0)
      lines.push('', ...b.tools.map((v) => `- [${md(v.product.name)}](${page(`/products/${v.product.id}.md`)})`));
  }
  for (const { type, tools } of sections) {
    const name = sections.length > 1 ? (type?.name ?? 'Other tools') : 'All tools';
    lines.push('', `## ${md(name)}`, '');
    for (const v of tools) {
      const kind = v.product.kind === 'software' ? 'self-hosted software' : 'service';
      const link = page(`/products/${v.product.id}.md`);
      lines.push(`- [${md(v.product.name)}](${link}) (${kind}): ${md(toolSummary(v))}`);
    }
  }
  lines.push('', `**Cite this page:** ${md(citation(p.title, p.url, p.checked))}`);
  lines.push('', markdownFooter(page(p.url)));
  return lines.join('\n');
}

/** /products.md: every tool's name and id, A–Z. Short lines, so all of them fit one page. */
export function productsMarkdown(): string {
  const views = sortedViews();
  const lines = [
    '# All tools A–Z',
    '',
    `${views.length} tools, as name and id. A tool's page is at \`${SITE.url}/products/<id>.md\`; by category, with ` +
      `facts in short: [the directory](${page('/index.md')}).`,
    '',
    ...views.map((v) => `- ${md(v.product.name)}: \`${v.product.id}\``),
  ];
  lines.push('', markdownFooter(page('/products/')));
  return lines.join('\n');
}
