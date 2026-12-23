// Build side of the directory: the data the browser loads from /directory.json.
import type { Alternative } from './alternatives.ts';
import type { CardData, DirectoryEntry, RegisterSummary } from './card.ts';
import { confirmedUltimate } from './graph.ts';
import { maintenanceMark } from './maintenance.ts';
import { plain } from './text.ts';
import type { AssuranceEntry, AssuranceScheme, Org, ProductView } from './types.ts';

export function cardData(view: ProductView): CardData {
  const { product, chain, ultimate } = view;
  const operator = chain[0];
  // Confirmed ultimate owners as fact; presumed ones only with a marker.
  const presumedIds = new Set(view.presumed ?? []);
  const confirmed = confirmedUltimate(chain, view.presumed);
  const owners = [
    ...confirmed.map((o) => ({ o, presumed: false })),
    ...ultimate.filter((o) => presumedIds.has(o.id)).map((o) => ({ o, presumed: true })),
  ]
    .filter(({ o }) => o.id !== operator?.id)
    .map(({ o, presumed }) => ({
      name: o.name,
      ...(o.country ? { country: o.country } : {}),
      ...(presumed ? { presumed: true as const } : {}),
    }));
  const mark = maintenanceMark(product.maintenance);
  return {
    id: product.id,
    name: product.name,
    ...(product.brands?.length ? { brands: product.brands } : {}),
    ...(view.hosts?.length ? { extends: view.hosts.map((h) => h.name) } : {}),
    kind: product.kind,
    open: product.open_source,
    selfhost: product.self_hostable,
    ...(operator
      ? { operator: { name: operator.name, ...(operator.country ? { country: operator.country } : {}) } }
      : {}),
    owners,
    hosting: product.hosting,
    ...(product.hosting_mode === 'customer-choice' ? { choice: true as const } : {}),
    categories: product.categories,
    ...(product.types ? { types: product.types } : {}),
    search: plain(
      [
        product.name,
        ...(product.brands ?? []),
        ...chain.map((o) => o.name),
        ...(view.hosts ?? []).map((h) => h.name),
        product.id,
      ].join(' '),
    ),
    ...(operator?.country ? { cOperator: operator.country } : {}),
    cOwner: [...new Set(confirmed.flatMap((o) => o.country ?? []))],
    ...(view.checked ? { checked: view.checked } : {}),
    ...(mark ? { mark } : {}),
  };
}

/** An org reduced to what evaluate() and confirmedUltimate() read. */
export const slimOrg = (o: Org): Org =>
  ({
    id: o.id,
    name: o.name,
    country: o.country,
    ...(o.owners?.length
      ? {
          owners: o.owners.map((l) => ({
            org: l.org,
            ...(l.control === false ? { control: false } : {}),
            ...(l.certainty ? { certainty: l.certainty } : {}),
          })),
        }
      : {}),
  }) as Org;

/**
 * The view reduced to the fields evaluate() reads. Notes, sources, descriptions and reach paths stay on the
 * product pages; tests/directory.test.ts checks that every verdict is unchanged.
 */
export function slimView(view: ProductView): ProductView {
  const { product: p } = view;
  return {
    product: {
      id: p.id,
      kind: p.kind,
      hosting: p.hosting,
      ...(p.hosting_mode ? { hosting_mode: p.hosting_mode } : {}),
      dependencies: p.dependencies.map((d) => ({ data: d.data })),
      open_source: p.open_source,
      self_hostable: p.self_hostable,
      data_export: p.data_export,
    },
    chain: view.chain.map(slimOrg),
    minority: view.minority.map((m) => ({
      owner: { name: m.owner.name, country: m.owner.country },
      ...(m.share ? { share: m.share } : {}),
      ...(m.presumed ? { presumed: true } : {}),
    })),
    presumed: view.presumed,
    sanctions: view.sanctions.map((h) => ({
      kind: h.kind,
      org: { name: h.org.name },
      role: h.role,
      ...(h.jurisdiction ? { jurisdiction: h.jurisdiction } : {}),
      global: h.global,
      ...(h.presumed ? { presumed: true } : {}),
    })),
    dependencyChains: view.dependencyChains.map((c) => c.map((o) => ({ id: o.id, name: o.name, country: o.country }))),
    dependencyPresumed: view.dependencyPresumed,
    reaches: view.reaches.map((r) => ({
      lawShort: r.lawShort,
      jurisdiction: r.jurisdiction,
      exposes: r.exposes,
      ...(r.presumed ? { presumed: true } : {}),
    })),
  } as unknown as ProductView;
}

const unique = <T>(list: T[]) => [...new Set(list)];

/** Register entries of a product, one summary per scheme in the order of data/assurance.yaml. */
export const registerSummaries = (
  entries: AssuranceEntry[] = [],
  schemes: Record<string, AssuranceScheme>,
): RegisterSummary[] =>
  Object.values(schemes).flatMap((scheme) => {
    const own = entries.filter((a) => a.scheme === scheme.id);
    if (own.length === 0) return [];
    const levels = (scheme.levels ?? []).filter((l) => own.some((a) => a.level === l));
    const until = unique(own.flatMap((a) => (a.until && !a.renewal_pending ? [a.until] : []))).sort();
    const audited = own
      .flatMap((a) => a.audited?.to ?? [])
      .sort()
      .at(-1);
    return {
      scheme: scheme.id,
      entries: own.length,
      ...(levels.length > 0 ? { levels } : {}),
      scopes: unique(own.map((a) => a.scope)),
      ...(until.length > 0 ? { until } : {}),
      ...(audited ? { audited } : {}),
    };
  });

/** All directory entries, sorted by name. */
export const directoryEntries = (
  views: Record<string, ProductView>,
  schemes: Record<string, AssuranceScheme> = {},
): DirectoryEntry[] =>
  Object.values(views)
    .sort((a, b) => a.product.name.localeCompare(b.product.name))
    .map((v) => {
      const roles = v.product.dependencies.map((d) => d.role);
      const registers = registerSummaries(v.product.assurance, schemes);
      return {
        card: cardData(v),
        view: slimView(v),
        ...(roles.length > 0 ? { roles } : {}),
        ...(registers.length > 0 ? { registers } : {}),
      };
    });

const byType = new WeakMap<object, Map<string, Alternative[]>>();

/** The tools of a type as the alternatives list needs them; `ends` marks those not to suggest. Kept per set of views: every tool page asks for it. */
export function alternativesOf(type: string, views: Record<string, ProductView>): Alternative[] {
  let map = byType.get(views);
  if (!map) {
    map = new Map();
    for (const view of Object.values(views)) {
      const { id, name, kind, types = [], maintenance } = view.product;
      const ends = maintenance !== undefined && maintenance.status !== 'active';
      const country = view.chain[0]?.country;
      const alt: Alternative = {
        id,
        name,
        kind,
        ...(country ? { country } : {}),
        ...(ends ? { ends } : {}),
        view: slimView(view),
      };
      for (const t of types) map.set(t, [...(map.get(t) ?? []), alt]);
    }
    byType.set(views, map);
  }
  return map.get(type) ?? [];
}
