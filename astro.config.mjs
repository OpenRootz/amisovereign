// @ts-check
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { markdownPages } from './src/integrations/markdown-pages.ts';
import { siteConfig } from './src/lib/site-config.ts';
import { SITE } from './src/site.ts';
import { lastmodByUrl } from './src/lib/page-dates.ts';

/** Makes the perspectives, blocs, countries and time zones importable in browser scripts. */
const siteConfigModule = {
  name: 'site-config',
  /** @param {string} id */
  resolveId: (id) => (id === 'virtual:site-config' ? '\0virtual:site-config' : undefined),
  /** @param {string} id */
  load: (id) =>
    id === '\0virtual:site-config'
      ? `export default JSON.parse(${JSON.stringify(JSON.stringify(siteConfig()))});`
      : undefined,
};

/** @type {Map<string, string> | undefined} */
let lastmod;

// https://astro.build/config
export default defineConfig({
  site: SITE.url,
  // Several pages at a time: the preview images (src/lib/preview.ts) are compressed outside the main thread.
  build: { concurrency: 4 },
  // Load a page when its link is hovered or focused, so it opens at once.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  // A content security policy in every page: scripts only from this site or with the hash of an inline script
  // Astro wrote, styles only from this site, no frames, media or workers. The server adds the rest (openrootz-infra/sites/amisovereign/site.caddy).
  security: { csp: { directives: ["frame-src 'none'", "media-src 'none'", "worker-src 'none'"] } },
  integrations: [
    sitemap({
      // Pages with facts carry the date these were last checked; loaded on first use, so `astro dev` skips it.
      serialize: (item) => {
        const date = (lastmod ??= lastmodByUrl(SITE.url)).get(item.url);
        return date ? { ...item, lastmod: date } : item;
      },
    }),
    markdownPages(),
  ],
  vite: { plugins: [siteConfigModule] },
});
