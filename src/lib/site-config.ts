// Build side of `virtual:site-config` (see astro.config.mjs): what the browser needs on every page to resolve a perspective.
// Bundled into the shared script instead of each page, so browsers load it once and keep it.
import type { ClientConfig } from './detect.ts';
import { loadDataset, timezoneCountries } from './load.ts';

export function siteConfig(): ClientConfig {
  const ds = loadDataset();
  return { perspectives: ds.perspectives, blocs: ds.blocs, tz: timezoneCountries(), countries: ds.countries };
}
