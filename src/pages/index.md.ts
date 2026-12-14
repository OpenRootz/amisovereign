// The directory as markdown, for AI agents and other tools that read text: every tool with its documented facts in
// short, grouped by category. The HTML home page ships only its first page of tools; this lists all of them.
import type { APIRoute } from 'astro';
import { cardData } from '../lib/directory-data.ts';
import { loadDataset } from '../lib/load.ts';
import { markdownFooter } from '../lib/markdown.ts';
import { productSummary } from '../lib/summary.ts';
import { allViews } from '../lib/views.ts';
import { SITE } from '../site.ts';

const md = (s: string) => s.replace(/([\\`*_[\]<>|])/g, '\\$1');

export const GET: APIRoute = () => {
  const ds = loadDataset();
  const views = Object.values(allViews()).sort((a, b) => a.product.name.localeCompare(b.product.name, 'en'));
  const countryName = (c: string) => ds.countries[c] ?? ds.blocs[c]?.name ?? c;
  const page = (path: string) => new URL(path, SITE.url).href;

  const lines = [
    `# ${SITE.name}`,
    '',
    `> ${SITE.tagline}`,
    '',
    'An open directory of digital tools: who runs them, who owns them, where their data lives, and which governments ' +
      'can compel access. Facts come from public sources, listed and dated on each tool page. On the website, verdicts ' +
      'follow the perspective (the jurisdictions you trust) that the visitor picks; this text lists the facts only.',
    '',
    `${views.length} tools, ${Object.keys(ds.orgs).length} organisations, ${Object.keys(ds.laws).length} laws, ` +
      `${Object.keys(ds.sanctionRegimes).length} sanctions and restriction lists.`,
    '',
    `- [How it works](${page('/about.md')}): facts, perspectives, the six verdicts, accuracy and limits`,
    `- [Laws](${page('/laws.md')}): laws that let governments compel access, and what triggers them`,
    `- [Sanctions](${page('/sanctions.md')}): sanctions and restriction listings of operators, owners and providers`,
    `- [Dependencies](${page('/dependencies.md')}): the providers that the most tools rely on`,
    `- [All data as JSON](${page('/directory.json')}), source and data: ${SITE.repo}`,
    '',
    'Each tool is listed once, under its main category.',
  ];

  for (const group of ds.categoryGroups) {
    const categories = ds.categories.filter((c) => c.group === group.id);
    const sections = categories
      .map((c) => ({ c, tools: views.filter((v) => v.product.categories[0] === c.id) }))
      .filter((s) => s.tools.length > 0);
    if (sections.length === 0) continue;
    lines.push('', `## ${group.name}`);
    for (const { c, tools } of sections) {
      lines.push('', `### ${c.name}`, '');
      if (c.description) lines.push(c.description, '');
      for (const v of tools) {
        const summary = productSummary(cardData(v), v.reaches, countryName);
        const kind = v.product.kind === 'software' ? 'self-hosted software' : 'service';
        lines.push(`- [${md(v.product.name)}](${page(`/products/${v.product.id}.md`)}) (${kind}): ${md(summary)}`);
      }
    }
  }
  lines.push('', markdownFooter(page('/')));

  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
};
