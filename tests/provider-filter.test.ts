import { describe, expect, it } from 'vitest';
import { directoryEntries } from '../src/lib/directory-data.ts';
import { loadDataset } from '../src/lib/load.ts';
import { matchesProvider, PROVIDER_MIN_TOOLS, providerOptions, providerShares } from '../src/lib/provider-filter.ts';
import type { Dataset, Dependency, Product } from '../src/lib/types.ts';
import { allViews } from '../src/lib/views.ts';

describe('matchesProvider', () => {
  const view = (kind: Product['kind'], ...chains: string[][]) => ({
    product: { kind, self_hostable: kind === 'software' },
    dependencyChains: chains.map((c) => c.map((id) => ({ id }))),
  });

  it('matches the provider as the tool names it, not its owners', () => {
    const v = view('service', ['aws', 'amazon'], ['zendesk', 'investor']);
    expect(['aws', 'zendesk', 'amazon', 'investor'].map((id) => matchesProvider(v, id, false))).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('counts a service as documented without it only when it names another provider', () => {
    expect(matchesProvider(view('service', ['hetzner']), 'aws', true)).toBe(true);
    expect(matchesProvider(view('service', ['aws'], ['hetzner']), 'aws', true)).toBe(false);
    expect(matchesProvider(view('service'), 'aws', true)).toBe(false);
  });

  it('counts software you run yourself as without it unless it names it', () => {
    expect(matchesProvider(view('software'), 'aws', true)).toBe(true);
    expect(matchesProvider(view('software', ['aws']), 'aws', true)).toBe(false);
  });
});

describe('providerShares', () => {
  const dep = (org: string, role: Dependency['role'] = 'hosting') => ({ org, role, data: 'content' });
  const tool = (id: string, operator: string, dependencies: unknown[], kind = 'service') => ({
    id,
    operator,
    dependencies,
    kind,
  });
  const products = [
    tool('a', 'de', [dep('us'), dep('us', 'cdn')]),
    tool('b', 'de', [dep('de')]),
    tool('c', 'us', [dep('us')]),
    tool('support-only', 'de', [dep('us', 'support')]),
    tool('undocumented', 'de', []),
    tool('software', 'de', [dep('us', 'sync')], 'software'),
  ];
  const ds = {
    orgs: {
      us: { id: 'us', name: 'us', country: 'US', sources: [] },
      de: { id: 'de', name: 'de', country: 'DE', sources: [] },
    },
    products: Object.fromEntries(products.map((p) => [p.id, p])),
    blocs: { EU: { id: 'EU', name: 'EU', members: ['DE'] } },
  } as unknown as Dataset;

  it('is based on the services that name a provider they run on', () => {
    const s = providerShares(ds, 'US', 'EU');
    expect(s).toMatchObject({ hosted: 5, documented: 3, inCountry: 2, fromBloc: 2, fromBlocInCountry: 1 });
    expect(s.top).toMatchObject({ org: { id: 'us' }, tools: 2 });
  });
});

describe('the directory', () => {
  it('offers only providers that several tools name', () => {
    const counts = providerOptions(loadDataset()).map((o) => o.count);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(PROVIDER_MIN_TOOLS);
  });

  it('shows as many tools per provider as the filter promises', () => {
    const entries = directoryEntries(allViews());
    const options = providerOptions(loadDataset());
    expect(options.length).toBeGreaterThan(0);
    for (const { org, count } of options)
      expect(entries.filter((e) => matchesProvider(e.view, org.id, false)).length, org.id).toBe(count);
  });
});
