import { checkedDate, pageSources } from './freshness.ts';
import type {
  Bloc,
  Code,
  Dataset,
  Law,
  Org,
  Ownership,
  Product,
  ProductView,
  Reach,
  SanctionHit,
  Step,
} from './types.ts';

/** Is `country` part of `jurisdiction` (same code, or member of that bloc)? */
export function inJurisdiction(country: Code | undefined, jurisdiction: Code, blocs: Record<string, Bloc>): boolean {
  if (country === undefined) return false;
  if (country === jurisdiction) return true;
  // A bloc (hosting given only as "EU") is inside a jurisdiction when all its members are.
  if (blocs[country]) return blocs[country].members.every((m) => inJurisdiction(m, jurisdiction, blocs));
  return blocs[jurisdiction]?.members.includes(country) ?? false;
}

const controllingOwners = (org: Org) => (org.owners ?? []).filter((o) => o.control !== false);
const isPresumed = (link: Ownership) => link.certainty === 'presumed';

/** Is `owner` only a presumed (unconfirmed) controller of `org`? */
export const presumedLink = (org: Org, ownerId: string) =>
  controllingOwners(org).some((l) => l.org === ownerId && isPresumed(l)) &&
  !controllingOwners(org).some((l) => l.org === ownerId && !isPresumed(l));

export interface ControlNode {
  org: Org;
  /** Path from the start org to this org (start first). */
  path: Org[];
  /** Reached only through at least one presumed (unconfirmed) ownership link. */
  presumed: boolean;
}

/**
 * Every org that controls `orgId`, directly or through intermediate owners, breadth-first with the start org first.
 * Orgs reachable through confirmed links only come first; orgs that need a presumed link come after and are
 * flagged `presumed`. Joint control counts: an org with two controlling owners yields both. Unknown owners and
 * cycles are skipped (validation reports those).
 */
export function controlGraph(orgId: string | undefined, orgs: Record<string, Org>): ControlNode[] {
  const start = orgId === undefined ? undefined : orgs[orgId];
  if (!start) return [];
  const nodes: ControlNode[] = [{ org: start, path: [start], presumed: false }];
  const seen = new Set([start.id]);
  const expand = (includePresumed: boolean) => {
    // Also visits the nodes added on the way.
    for (const node of nodes) {
      for (const link of controllingOwners(node.org)) {
        if (!includePresumed && isPresumed(link)) continue;
        const owner = orgs[link.org];
        if (!owner || seen.has(owner.id)) continue;
        seen.add(owner.id);
        nodes.push({ org: owner, path: [...node.path, owner], presumed: node.presumed || isPresumed(link) });
      }
    }
  };
  expand(false);
  expand(true);
  return nodes;
}

/**
 * Top of the confirmed part of a chain: orgs with no confirmed controlling owner inside it. Presumed owners
 * above them are left out, so this never states an unconfirmed owner as fact.
 */
export function confirmedUltimate(chain: Org[], presumed: string[] = []): Org[] {
  const skip = new Set(presumed);
  const confirmed = chain.filter((o) => !skip.has(o.id));
  const ids = new Set(confirmed.map((o) => o.id));
  return confirmed.filter((o) => !controllingOwners(o).some((l) => !isPresumed(l) && ids.has(l.org)));
}

export const isUltimate = (org: Org, orgs: Record<string, Org>) => !controllingOwners(org).some((o) => orgs[o.org]);

/**
 * The companies at the top of the ownership chain when no company is documented to control them. Minority stakes are
 * not control. Empty if any owner is only presumed: sources then name a controller, without confirming it.
 */
export const withoutController = ({ ultimate, presumed }: Pick<ProductView, 'ultimate' | 'presumed'>): Org[] =>
  presumed.length > 0 ? [] : ultimate;

const or = new Intl.ListFormat('en', { type: 'disjunction' });

/** Says that no company is documented to control those of `withoutController`, by name. Undefined if there are none. */
export const noControllerNote = (view: Pick<ProductView, 'ultimate' | 'presumed'>): string | undefined => {
  const names = withoutController(view).map((o) => o.name);
  return names.length > 0 ? `No company that controls ${or.format(names)} is documented.` : undefined;
};

const orgStep = (org: Org, rel: string): Step => ({
  kind: 'org',
  id: org.id,
  label: `${org.name} (${org.country ?? 'country unknown'})`,
  rel,
});

/** Org steps of a control path: first the operator/dependency relation, then (presumably) owned by. */
const pathSteps = (path: Org[], first: string): Step[] =>
  path.map((o, j) => {
    const owned = path[j - 1];
    return orgStep(o, !owned ? first : presumedLink(owned, o.id) ? 'presumably owned by' : 'owned by');
  });

const lawStep = (law: Law): Step => ({ kind: 'law', id: law.id, label: law.short, rel: 'subject to' });

const protectsContent = (p: Product) => p.encryption === 'e2e' || p.encryption === 'zero-access';

/** Most serious first. */
const EXPOSURE: Reach['exposes'][] = ['content', 'metadata', 'software-supply'];

/** Which laws can reach this product's users' data, and through which path. Perspective-independent. */
export function computeReaches(product: Product, ds: Dataset): Reach[] {
  const laws = Object.values(ds.laws);
  const reaches = new Map<string, Reach>();
  const productStep: Step = { kind: 'product', id: product.id, label: product.name };

  const add = (r: Reach) => {
    // One entry per law and provider. A provider used in several roles counts with the most it can access.
    const key = `${r.law}|${r.via}|${r.path[1]?.id}`;
    const known = reaches.get(key);
    if (!known || EXPOSURE.indexOf(r.exposes) < EXPOSURE.indexOf(known.exposes)) reaches.set(key, r);
  };

  const exposure = (law: Law, clearData: 'content' | 'metadata'): Reach['exposes'] =>
    clearData === 'metadata' || law.covers === 'metadata' || protectsContent(product) ? 'metadata' : 'content';

  // 1. Operator and its controlling owners (control-based laws).
  for (const { org, path, presumed } of controlGraph(product.operator, ds.orgs)) {
    for (const law of laws) {
      if (!law.triggers.includes('control') || !inJurisdiction(org.country, law.jurisdiction, ds.blocs)) continue;
      const orgSteps = pathSteps(path, product.kind === 'software' ? 'developed by' : 'operated by');
      const software = product.kind === 'software';
      add({
        law: law.id,
        lawShort: law.short,
        jurisdiction: law.jurisdiction,
        via: software ? 'vendor' : 'operator',
        strength: software ? 'indirect' : 'direct',
        exposes: software ? 'software-supply' : exposure(law, 'content'),
        path: [productStep, ...orgSteps, lawStep(law)],
        ...(presumed && { presumed }),
      });
    }
  }

  // 2. Where the data physically is (location-based laws). When the customer picks the region,
  //    location-based reach depends on that choice and is judged in the Data location verdict instead.
  const fixedHosting = product.hosting_mode === 'customer-choice' ? [] : product.hosting;
  for (const country of fixedHosting) {
    for (const law of laws) {
      if (!law.triggers.includes('location') || !inJurisdiction(country, law.jurisdiction, ds.blocs)) continue;
      add({
        law: law.id,
        lawShort: law.short,
        jurisdiction: law.jurisdiction,
        via: 'hosting',
        strength: 'direct',
        exposes: exposure(law, 'content'),
        path: [
          productStep,
          { kind: 'country', id: country, label: ds.countries[country] ?? country, rel: 'stores data in' },
          lawStep(law),
        ],
      });
    }
  }

  // 3. Infrastructure and sub-processors that can access data, and their owners.
  for (const dep of product.dependencies) {
    // A contracted developer can affect what you run (updates), even without access to your data.
    const supplyOnly = dep.role === 'development' && dep.data === 'none';
    if (dep.data === 'none' && !supplyOnly) continue;
    for (const { org, path, presumed } of controlGraph(dep.org, ds.orgs)) {
      for (const law of laws) {
        if (!law.triggers.includes('control') || !inJurisdiction(org.country, law.jurisdiction, ds.blocs)) continue;
        const orgSteps = pathSteps(path, `${dep.role} by`);
        add({
          law: law.id,
          lawShort: law.short,
          jurisdiction: law.jurisdiction,
          via: 'dependency',
          strength: 'indirect',
          exposes: supplyOnly ? 'software-supply' : exposure(law, dep.data === 'metadata' ? 'metadata' : 'content'),
          path: [productStep, ...orgSteps, lawStep(law)],
          ...(presumed && { presumed }),
        });
      }
    }
  }

  return [...reaches.values()];
}

export interface LawReach {
  law: string;
  lawShort: string;
  jurisdiction: Code;
  /** The most a confirmed path exposes; of all paths if none is confirmed. */
  exposes: Reach['exposes'];
  /** Every path relies on a presumed (unconfirmed) owner. */
  presumed: boolean;
  /** Confirmed paths first, otherwise in the order found (operator, data location, infrastructure). */
  ways: Reach[];
}

/** One entry per law with all its paths; laws with a confirmed path first. */
export function reachesByLaw(reaches: Reach[]): LawReach[] {
  const byLaw = Map.groupBy(reaches, (r) => r.law);
  return [...byLaw.values()]
    .map((all) => {
      const { law, lawShort, jurisdiction } = all[0]!; // a group is never empty
      const confirmed = all.filter((r) => !r.presumed);
      const basis = confirmed.length > 0 ? confirmed : all;
      return {
        law,
        lawShort,
        jurisdiction,
        exposes: EXPOSURE.find((e) => basis.some((r) => r.exposes === e))!,
        presumed: confirmed.length === 0,
        ways: [...confirmed, ...all.filter((r) => r.presumed)],
      };
    })
    .sort((a, b) => Number(a.presumed) - Number(b.presumed));
}

/** Sanctions and restriction listings of the operator, its controllers and its data-holding (or developing) dependencies. */
export function sanctionHits(
  product: Product,
  ds: Dataset,
  chain: ControlNode[],
  dependencyChains: ControlNode[][],
): SanctionHit[] {
  const hits = new Map<string, SanctionHit>();
  const add = ({ org, presumed }: ControlNode, role: SanctionHit['role']) => {
    const listings = [
      ...(org.sanctions ?? []).map((l) => ({ l, kind: 'sanctions' as const })),
      ...(org.restrictions ?? []).map((l) => ({ l, kind: 'restriction' as const })),
    ];
    for (const { l, kind } of listings) {
      const key = `${org.id}|${l.regime}`;
      // An org can be reached several ways: a confirmed one replaces a presumed one.
      const known = hits.get(key);
      if (known && (!known.presumed || presumed)) continue;
      const regime = ds.sanctionRegimes[l.regime];
      hits.set(key, {
        kind,
        org: { id: org.id, name: org.name, country: org.country },
        role,
        regime: l.regime,
        regimeName: regime?.name ?? l.regime,
        jurisdiction: regime?.jurisdiction,
        global: regime?.global ?? false,
        program: l.program,
        since: l.since,
        ...(presumed && { presumed }),
      });
    }
  };
  chain.forEach((node, i) => add(node, i === 0 ? 'operator' : 'owner'));
  product.dependencies.forEach((d, i) => {
    if (d.data !== 'none' || d.role === 'development') dependencyChains[i]?.forEach((node) => add(node, 'dependency'));
  });
  return [...hits.values()];
}

export function buildView(product: Product, ds: Dataset): ProductView {
  const graph = controlGraph(product.operator, ds.orgs);
  const chain = graph.map((n) => n.org);
  const presumedIds = (nodes: ControlNode[]) => nodes.filter((n) => n.presumed).map((n) => n.org.id);
  const ultimate = chain.filter((o) => isUltimate(o, ds.orgs));
  const minority = graph.flatMap(({ org: of, presumed }) =>
    (of.owners ?? []).flatMap((o) => {
      const owner = ds.orgs[o.org];
      if (!owner || o.control !== false) return [];
      return [{ owner, of, share: o.share, ...((presumed || isPresumed(o)) && { presumed: true as const }) }];
    }),
  );
  const depGraphs = product.dependencies.map((d) => controlGraph(d.org, ds.orgs));
  const view: ProductView = {
    product,
    operator: chain[0],
    chain,
    ultimate,
    minority,
    presumed: presumedIds(graph),
    dependencyChains: depGraphs.map((g) => g.map((n) => n.org)),
    dependencyPresumed: depGraphs.map(presumedIds),
    sanctions: sanctionHits(product, ds, graph, depGraphs),
    reaches: computeReaches(product, ds),
    ...(product.extends
      ? { hosts: product.extends.flatMap((id) => (ds.products[id] ? [{ id, name: ds.products[id].name }] : [])) }
      : {}),
  };
  const checked = checkedDate(pageSources(view, ds.orgs));
  return checked ? { ...view, checked } : view;
}
