// Markdown versions of the pages, for AI agents and other tools that read text: every page at /<path>.md (the home page
// at /index.md). Built from the finished HTML, so both always say the same; the web server returns them for
// `Accept: text/markdown`.
import { matches, select } from 'hast-util-select';
import rehypeParse from 'rehype-parse';
import rehypeRemark from 'rehype-remark';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { SITE } from '../site.ts';

/** Most characters of one markdown page (~25K tokens); the build fails above it (src/integrations/markdown-pages.ts). */
export const MARKDOWN_LIMIT = 100_000;

/** Text for a markdown page, with the characters escaped that have a meaning there. */
export const md = (s: string) => s.replace(/([\\`*_[\]<>|])/g, '\\$1');

/** Address of the markdown version of a page path: `/` → `/index.md`, `/about/` → `/about.md`. */
export const markdownPath = (pagePath: string) =>
  pagePath === '/' || pagePath === '' ? '/index.md' : `${pagePath.replace(/\/$/, '')}.md`;

/**
 * Left out: controls, decoration and what only the browser fills in. `[data-md="skip"]` marks such parts in the
 * templates. Hidden tab panels hold content and stay. `[data-md="text"]` marks long lists of links whose text is
 * enough: their links become plain text, which keeps the page short.
 */
const DROP = [
  'script',
  'style',
  'template',
  'noscript',
  'svg',
  'form',
  'button',
  'select',
  'input',
  'textarea',
  '.skip',
  '[data-md="skip"]',
  '[aria-hidden="true"]',
  '[hidden]:not([role="tabpanel"])',
].join(', ');

// Minimal hast shapes, enough for the clean-up below.
interface HastElement {
  type: 'element';
  tagName: string;
  properties: Record<string, unknown>;
  children: HastNode[];
}
type HastNode = HastElement | { type: string; value?: string; children?: HastNode[] };
const isElement = (n: HastNode): n is HastElement => n.type === 'element';
const INLINE = new Set(['a', 'abbr', 'b', 'code', 'em', 'i', 'img', 'small', 'span', 'strong', 'time']);
const isInline = (n: HastNode | undefined): n is HastElement => !!n && isElement(n) && INLINE.has(n.tagName);

/** Adjacent inline elements are laid out apart by CSS; in text they need a space. */
function spaced(children: HastNode[]): HastNode[] {
  return children.flatMap((c, i) =>
    isInline(c) && isInline(children[i - 1]) ? [{ type: 'text', value: ' ' }, c] : [c],
  );
}

/** Page links lead to their markdown version; links with a query (filters, perspective) stay on the HTML page. */
function rewriteHref(href: string, base: URL): string {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return href;
  }
  if (url.origin === SITE.url && !url.search && url.pathname.endsWith('/')) url.pathname = markdownPath(url.pathname);
  return url.href;
}

/** The text of a `[data-md="text"]` part: links replaced by their content. */
function unlink(node: HastNode): HastNode[] {
  if (!isElement(node)) return [node];
  if (node.tagName === 'a') return node.children.flatMap(unlink);
  node.children = node.children.flatMap(unlink);
  return [node];
}

function clean(node: HastNode, base: URL): HastNode[] {
  if (!isElement(node)) {
    if (node.children) node.children = node.children.flatMap((c) => clean(c, base));
    return [node];
  }
  if (matches(DROP, node as never)) return [];
  // Flags: their alternative text is the country name.
  if (node.tagName === 'img') {
    const alt = String(node.properties.alt ?? '').trim();
    return alt ? [{ type: 'text', value: alt }] : [];
  }
  if (matches('[data-md="text"]', node as never)) {
    node.children = node.children.flatMap(unlink);
    return [node];
  }
  if (node.tagName === 'a' && typeof node.properties.href === 'string')
    node.properties.href = rewriteHref(node.properties.href, base);
  node.children = spaced(node.children).flatMap((c) => clean(c, base));
  return [node];
}

const toMarkdown = unified()
  .use(rehypeRemark)
  .use(remarkGfm)
  .use(remarkStringify, { bullet: '-', emphasis: '_', rule: '-' });

/** Footer of every markdown page: where it comes from and under which licence. */
export const markdownFooter = (pageUrl: string) =>
  `---\n\n${SITE.name} · ${pageUrl} · Data [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), ` +
  `sources on each entry · Compiled to the best of our knowledge, not legal advice.\n`;

/**
 * The markdown version of a built page: its `<main>`, without controls and browser-only parts. Undefined for pages that
 * stay out of search engines (error page).
 */
export function htmlToMarkdown(html: string): string | undefined {
  const tree = unified().use(rehypeParse).parse(html) as unknown as HastNode;
  if (select('meta[name="robots"][content*="noindex"]', tree as never)) return undefined;
  const canonical = select('link[rel="canonical"]', tree as never) as HastElement | undefined;
  const pageUrl = String(canonical?.properties.href ?? SITE.url);
  const main = select('main', tree as never) as HastElement | undefined;
  if (!main) return undefined;
  const [body] = clean(main, new URL(pageUrl));
  const root = { type: 'root', children: [body] };
  const text = toMarkdown.stringify(toMarkdown.runSync(root as never) as never);
  return `${text.trim()}\n\n${markdownFooter(pageUrl)}`;
}
