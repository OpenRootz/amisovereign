// Filtering the directory by the providers a tool names among its dependencies, and the share of tools behind them.
import { providers } from './concentration.ts';
import { youHost } from './kind.ts';
import type { Code, Dataset, Org, ProductView } from './types.ts';

type Filterable = {
  product: Pick<ProductView['product'], 'kind' | 'self_hostable'>;
  dependencyChains: Array<Array<{ id: string }>>;
};

/**
 * Does the tool name this provider, for any purpose? `others`: the tools documented without it, which are those with
 * only other providers documented, and software you run yourself. A service with no documented provider matches
 * neither: nothing is known about it.
 */
export function matchesProvider(view: Filterable, provider: string, others: boolean): boolean {
  // Each chain starts with the provider as the tool names it, followed by its owners.
  const named = view.dependencyChains.flatMap((chain) => chain[0]?.id ?? []);
  if (!others) return named.includes(provider);
  return !named.includes(provider) && (named.length > 0 || youHost(view.product));
}

export interface ProviderOption {
  org: Org;
  /** Tools that name it, for any purpose. */
  count: number;
}

/** Providers fewer tools name are not worth a filter: the tool pages show them. */
export const PROVIDER_MIN_TOOLS = 3;

/** The providers the directory can be filtered by, most tools first. */
export function providerOptions(ds: Dataset): ProviderOption[] {
  const count = new Map<string, number>();
  for (const p of Object.values(ds.products))
    for (const id of new Set(p.dependencies.map((d) => d.org)))
      if (ds.orgs[id]) count.set(id, (count.get(id) ?? 0) + 1);
  return [...count]
    .filter(([, n]) => n >= PROVIDER_MIN_TOOLS)
    .map(([id, n]) => ({ org: ds.orgs[id]!, count: n }))
    .sort((a, b) => b.count - a.count || a.org.name.localeCompare(b.org.name, 'en'));
}

export interface ProviderShares {
  /** Services in the directory. */
  hosted: number;
  /** Services with at least one documented provider they run on: the base of the other figures. */
  documented: number;
  /** Of these, with at least one provider based in the country. */
  inCountry: number;
  /** Of the documented ones, those run from a member of the bloc, and how many of them have such a provider too. */
  fromBloc: number;
  fromBlocInCountry: number;
  /** The provider most of them run on. */
  top?: { org: Org; tools: number };
}

export function providerShares(ds: Dataset, country: Code, bloc: Code): ProviderShares {
  const services = new Set(Object.values(ds.products).flatMap((p) => (p.kind === 'service' ? [p.id] : [])));
  const all = providers(ds).map(({ org, tools }) => ({ org, tools: [...tools].filter((id) => services.has(id)) }));
  const documented = new Set(all.flatMap((p) => p.tools));
  const inCountry = new Set(all.flatMap((p) => (p.org.country === country ? p.tools : [])));
  const members = new Set(ds.blocs[bloc]?.members);
  const fromBloc = [...documented].filter((id) => members.has(ds.orgs[ds.products[id]?.operator ?? '']?.country ?? ''));
  const top = all.toSorted((a, b) => b.tools.length - a.tools.length)[0];
  return {
    hosted: services.size,
    documented: documented.size,
    inCountry: inCountry.size,
    fromBloc: fromBloc.length,
    fromBlocInCountry: fromBloc.filter((id) => inCountry.has(id)).length,
    ...(top ? { top: { org: top.org, tools: top.tools.length } } : {}),
  };
}
