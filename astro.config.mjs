// @ts-check
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { markdownPages } from './src/integrations/markdown-pages.ts';
import { siteConfig } from './src/lib/site-config.ts';
import { SITE } from './src/site.ts';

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

// https://astro.build/config
export default defineConfig({
  site: SITE.url,
  // Load a page when its link is hovered or focused, so it opens at once.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  integrations: [sitemap(), markdownPages()],
  vite: { plugins: [siteConfigModule] },
});
