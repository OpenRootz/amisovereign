// /llms.txt (https://llmstxt.org): what this site is and where AI agents find its pages as markdown.
import type { APIRoute } from 'astro';
import { loadDataset } from '../lib/load.ts';
import { SITE } from '../site.ts';

export const GET: APIRoute = () => {
  const ds = loadDataset();
  const page = (path: string) => new URL(path, SITE.url).href;
  const text = `# ${SITE.name}

> ${SITE.tagline} An open directory of ${Object.keys(ds.products).length} digital tools: who runs and owns them, where \
their data lives, which providers they depend on and which laws can compel access. Facts come from public sources, \
dated on each entry. Verdicts depend on the jurisdictions a visitor trusts, so the markdown pages state the facts only.

Every page is also available as markdown: add \`.md\` to its address without the closing slash (\`/about/\` → \
\`/about.md\`, a tool at \`/products/<id>/\` → \`/products/<id>.md\`), or request it with \`Accept: text/markdown\`. \
Data is licensed CC BY-SA 4.0, code MIT. Compiled to the best of our knowledge, not legal advice.

## Directory

- [All tools](${page('/index.md')}): every tool with operator, owners, data location and legal reach, by category
- [All tools as JSON](${page('/directory.json')}): the same data the directory filters, in one file

## Background

- [How it works](${page('/about.md')}): facts, perspectives, the six verdicts, accuracy and limits
- [Laws](${page('/laws.md')}): laws that let governments compel access, and what triggers them
- [Sanctions](${page('/sanctions.md')}): sanctions and restriction listings of operators, owners and providers
- [Dependencies](${page('/dependencies.md')}): the providers that the most tools rely on

## Optional

- [Source code and data](${SITE.repo}): YAML data, schema and contribution guide
- [Legal notice](${page('/legal-notice.md')})
- [Privacy](${page('/privacy.md')})
`;
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
