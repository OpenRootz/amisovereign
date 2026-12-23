import { confirmedUltimate, controlGraph } from './graph.ts';
import type { Dataset, Dependency, Org } from './types.ts';

export interface Provider {
  /** The provider exactly as tools name it among their dependencies (AWS, not Amazon; Zendesk, not its investors). */
  org: Org;
  /** Tools that run on or send data to it. */
  tools: Set<string>;
  /** Tools whose user content it can access in the clear. */
  content: Set<string>;
  /** Tools per dependency role. */
  roles: Map<Dependency['role'], Set<string>>;
  /** Top of its confirmed ownership chain, when someone else controls it. Context only, never counted. */
  owners: Org[];
}

export interface Owner {
  /** Top of the confirmed ownership chain. */
  org: Org;
  /** Tools it operates or develops, itself or through companies it controls. */
  tools: Set<string>;
  /** The operating companies the tools name, with their tools. */
  via: Map<string, Set<string>>;
}

/** Top of the confirmed ownership chain of an org (itself when nobody confirmed controls it). */
function topsOf(ds: Dataset, cache: Map<string, Org[]>, orgId: string): Org[] {
  let t = cache.get(orgId);
  if (!t) {
    const graph = controlGraph(orgId, ds.orgs);
    t = confirmedUltimate(
      graph.map((n) => n.org),
      graph.filter((n) => n.presumed).map((n) => n.org.id),
    );
    cache.set(orgId, t);
  }
  return t;
}

/** Roles where the product itself runs on the provider: it stops working or changes when the provider does. */
export const PRODUCT_ROLES: ReadonlySet<Dependency['role']> = new Set([
  'hosting',
  'cdn',
  'dns',
  'email-delivery',
  'ai',
  'sync',
  'payments',
]);
/**
 * Services the vendor uses behind the scenes (support desk, analytics, error tracking, contracted development) and
 * unclassified sub-processors: they can see user data, but the product does not run on them.
 */
export const BACK_OFFICE_ROLES: ReadonlySet<Dependency['role']> = new Set([
  'support',
  'analytics',
  'development',
  'other',
]);

/**
 * How many tools depend on each infrastructure provider or sub-processor, counted per provider as the tools
 * name it. Not rolled up to owners: a tool that uses Zendesk for support depends on Zendesk's service, not on
 * the investment firms that own Zendesk. Only links in `roles` count. Sorted by number of tools, most first.
 */
export function providers(ds: Dataset, roles: ReadonlySet<Dependency['role']> = PRODUCT_ROLES): Provider[] {
  const cache = new Map<string, Org[]>();
  const by = new Map<string, Provider>();
  for (const p of Object.values(ds.products))
    for (const d of p.dependencies) {
      const org = ds.orgs[d.org];
      if (!org || !roles.has(d.role)) continue;
      let e = by.get(org.id);
      if (!e) {
        e = {
          org,
          tools: new Set(),
          content: new Set(),
          roles: new Map(),
          owners: topsOf(ds, cache, org.id).filter((o) => o.id !== org.id),
        };
        by.set(org.id, e);
      }
      e.tools.add(p.id);
      if (d.data === 'content') e.content.add(p.id);
      e.roles.set(d.role, (e.roles.get(d.role) ?? new Set()).add(p.id));
    }
  return [...by.values()].sort((a, b) => b.tools.size - a.tools.size || a.org.name.localeCompare(b.org.name));
}

/**
 * How many tools each company operates or develops, counted at the top of the confirmed ownership chain so that
 * a group's or an investor's portfolio counts together. Presumed owners are left out, as elsewhere; jointly
 * controlled companies count for each controller. Sorted by number of tools, most first.
 */
export function owners(ds: Dataset): Owner[] {
  const cache = new Map<string, Org[]>();
  const by = new Map<string, Owner>();
  for (const p of Object.values(ds.products)) {
    const operator = p.operator;
    if (operator === undefined) continue;
    for (const top of topsOf(ds, cache, operator)) {
      let e = by.get(top.id);
      if (!e) {
        e = { org: top, tools: new Set(), via: new Map() };
        by.set(top.id, e);
      }
      e.tools.add(p.id);
      e.via.set(operator, (e.via.get(operator) ?? new Set()).add(p.id));
    }
  }
  return [...by.values()].sort((a, b) => b.tools.size - a.tools.size || a.org.name.localeCompare(b.org.name));
}

/** Roles in the order they are named. */
const ROLE_TEXT: Record<Dependency['role'], string> = {
  hosting: 'Hosting',
  cdn: 'CDN',
  dns: 'DNS',
  'email-delivery': 'Email delivery',
  payments: 'Payments',
  analytics: 'Analytics',
  support: 'Support',
  ai: 'AI',
  sync: 'Sync',
  development: 'Development',
  other: 'Other services',
};
export const ROLES = Object.keys(ROLE_TEXT) as Dependency['role'][];
export const rolesText = (roles: Dependency['role'][]) => roles.map((r) => ROLE_TEXT[r]).join(', ');
