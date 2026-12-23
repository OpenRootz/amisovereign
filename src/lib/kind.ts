// What kind of offer a tool is, in one place: whether you host it, and the badge that says so.
import type { Product } from './types.ts';

type Offer = Pick<Product, 'kind' | 'self_hostable'>;

/** Software you run yourself. Installed software that is not self-hostable depends on its vendor like a service. */
export const youHost = (p: Offer) => p.kind === 'software' && p.self_hostable;

export const kindLabel = (p: Offer) =>
  p.kind === 'service' ? 'Service' : youHost(p) ? 'Self-hosted' : 'Installed app';

/** What a link to a related tool (product.related) offers. */
export const relatedLabel = (p: Offer) =>
  p.kind === 'service' ? 'Hosted version:' : youHost(p) ? 'Self-host it:' : 'Installed app:';

export const kindClass = (p: Offer) => (p.kind === 'software' ? 'tag-software' : 'tag-service');

export const OPEN_SOURCE_LABELS: Record<Product['open_source'], string> = {
  full: 'Open source',
  'open-core': 'Open core',
  clients: 'Open clients only',
  none: 'Proprietary',
};
