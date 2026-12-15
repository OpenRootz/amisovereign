// The directory as markdown, for AI agents and other tools that read text. Split so that every page fits an agent's
// context window (MARKDOWN_LIMIT in markdown.ts): /index.md is the overview with every category,
// /categories/<id>.md lists a category's tools with their facts in short, /products.md names every tool with its id.
import { cardData } from './directory-data.ts';
import { loadDataset } from './load.ts';
import { markdownFooter } from './markdown.ts';
import { productSummary } from './summary.ts';
import type { Category } from './types.ts';
import { allViews } from './views.ts';
import { SITE } from '../site.ts';

const md = (s: string) => s.replace(/([\\`*_[\]<>|])/g, '\\$1');
const page = (path: string) => new URL(path, SITE.url).href;
export const categoryPath = (id: string) => `/categories/${id}.md`;

const sortedViews = () => Object.values(allViews()).sort((a, b) => a.product.name.localeCompare(b.product.name, 'en'));

/** The tools in a category, main category or not, as the directory's category filter shows them. */
const toolsIn = (category: string) => sortedViews().filter((v) => v.product.categories.includes(category));

/** Categories with at least one tool, in their groups. */
export function categoryGroups() {
  const ds = loadDataset();
  return ds.categoryGroups
    .map((g) => ({
      group: g,
      categories: ds.categories
        .filter((c) => c.group === g.id)
        .map((c) => ({ category: c, count: toolsIn(c.id).length }))
        .filter((c) => c.count > 0),
    }))
    .filter((g) => g.categories.length > 0);
}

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
    `- [Laws](${page('/laws.md')}): laws that let governments compel access, and what triggers them`,
    `- [Sanctions](${page('/sanctions.md')}): sanctions and restriction listings of operators, owners and providers`,
    `- [Dependencies](${page('/dependencies.md')}): the providers that the most tools rely on`,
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

/** /categories/<id>.md: the tools of one category with their documented facts in short. */
export function categoryMarkdown(category: Category): string {
  const ds = loadDataset();
  const countryName = (c: string) => ds.countries[c] ?? ds.blocs[c]?.name ?? c;
  const group = ds.categoryGroups.find((g) => g.id === category.group);
  const tools = toolsIn(category.id);
  const lines = [
    `# ${md(category.name)}`,
    '',
    ...(category.description ? [md(category.description), ''] : []),
    `${tools.length} tools${group ? ` in ${md(group.name)}` : ''}. All categories: [the directory](${page('/index.md')}). ` +
      `To see verdicts for your perspective: ${SITE.url}/?cat=${category.id}`,
    '',
  ];
  for (const v of tools) {
    const summary = productSummary(cardData(v), v.reaches, countryName);
    const kind = v.product.kind === 'software' ? 'self-hosted software' : 'service';
    lines.push(`- [${md(v.product.name)}](${page(`/products/${v.product.id}.md`)}) (${kind}): ${md(summary)}`);
  }
  lines.push('', markdownFooter(`${SITE.url}/?cat=${category.id}`));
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
