import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { directoryEntries } from '../src/lib/directory-data.ts';
import { DIMENSIONS, evaluate, expandTrust } from '../src/lib/evaluate.ts';
import { buildView } from '../src/lib/graph.ts';
import { loadDataset } from '../src/lib/load.ts';
import type { Dataset, Org, Product } from '../src/lib/types.ts';
import { allViews } from '../src/lib/views.ts';
import { whatIfData } from '../src/lib/what-if-data.ts';
import {
  AFFECTED,
  afterTakeover,
  countryCounts,
  failure,
  GROUPS,
  groupCounts,
  lawChangeText,
  linkText,
  MAJOR_HOSTS,
  orgOptions,
  sameNames,
  scenarioFromHash,
  scenarioText,
  scenarioToHash,
  simulate,
  takeoverChanges,
  takeoverEffect,
  whatIfDataset,
  type Scenario,
} from '../src/lib/what-if.ts';

const real = loadDataset();
const place = (c: string) => real.countries[c] ?? real.blocs[c]?.name ?? c;
const through = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T;

/** The dataset as the browser puts it together: from the entries and the page's data, both through JSON. */
const inBrowser = (ds: Dataset) => {
  const views = Object.fromEntries(Object.values(ds.products).map((p) => [p.id, buildView(p, ds)]));
  const entries = directoryEntries(views);
  return whatIfDataset(through(entries), through(whatIfData(ds, entries)), ds);
};

const org = (id: string, country: string | undefined, rest: Partial<Org> = {}): Org => ({
  id,
  name: id,
  ...(country ? { country } : {}),
  sources: [],
  ...rest,
});
const on = (
  id: string,
  role: Product['dependencies'][number]['role'] = 'hosting',
  data: 'content' | 'none' = 'content',
) => ({
  org: id,
  role,
  data,
});
/** A service with every fact documented, run from Germany on a German host. */
const tool = (id: string, rest: Partial<Product> = {}): Product => ({
  id,
  name: id,
  categories: [],
  kind: 'service',
  operator: 'maker',
  website: 'https://example.com',
  hosting: ['DE'],
  dependencies: [on('host')],
  encryption: 'transport',
  open_source: 'none',
  self_hostable: false,
  data_export: 'open-format',
  sources: [],
  ...rest,
});
const selfHosted = (id: string, rest: Partial<Product> = {}) =>
  tool(id, { kind: 'software', self_hostable: true, hosting: [], dependencies: [], ...rest });

const ORGS = [
  org('maker', 'DE'),
  org('host', 'DE'),
  org('cloud', 'US', { owners: [{ org: 'cloud-group' }] }),
  org('cloud-group', 'US'),
  org('daughter', 'DE', { owners: [{ org: 'holding' }] }),
  org('holding', 'NL', { owners: [{ org: 'cloud' }] }),
  org('maybe', 'DE', { owners: [{ org: 'cloud', certainty: 'presumed' }] }),
  org('minority', 'DE', { owners: [{ org: 'cloud', control: false, share: '20%' }] }),
  org('platform', 'DE'),
  org('nowhere', undefined),
];
const world = (...products: Product[]) =>
  inBrowser({
    ...real,
    orgs: Object.fromEntries(ORGS.map((o) => [o.id, o])),
    products: Object.fromEntries(products.map((p) => [p.id, p])),
  });
const run = (s: Scenario, ...products: Product[]) =>
  simulate(
    world(...products),
    s,
    products.map((p) => p.id),
  );
const one = (s: Scenario, product: Product) => run(s, product)[0]!;

const outage: Scenario = { event: 'provider', org: 'cloud' };
const cutoff: Scenario = { event: 'country', country: 'US' };
const takeover = { event: 'takeover', org: 'maker', country: 'US' } as const;

describe('the dataset in the browser', () => {
  it('gives every tool the verdicts and laws of its own page', () => {
    const ds = inBrowser(real);
    const views = allViews();
    expect(Object.keys(ds.products).length).toBe(Object.keys(real.products).length);
    const trusts = [['EU'], ['US'], ['DE', 'CH'], ['CN']].map((t) => expandTrust(t, real.blocs));
    for (const [id, view] of Object.entries(views)) {
      const rebuilt = buildView(ds.products[id]!, ds);
      const laws = (v: typeof view) => v.reaches.map((r) => [r.law, r.exposes, !!r.presumed]);
      expect(laws(rebuilt), id).toEqual(laws(view));
      for (const trust of trusts) {
        const [a, b] = [evaluate(rebuilt, trust), evaluate(view, trust)];
        for (const d of DIMENSIONS) {
          expect(a[d].light, `${id} ${d}`).toBe(b[d].light);
          // The size of a minority stake is not in /directory.json, so that reason is shorter.
          if (d !== 'ownership') expect(a[d].reason, `${id} ${d}`).toBe(b[d].reason);
        }
      }
    }
  });

  it('adds little to the page', () => {
    const data = whatIfData(real, directoryEntries(allViews()));
    expect(gzipSync(JSON.stringify(data)).length).toBeLessThan(6000);
  });
});

describe('a provider becomes unavailable', () => {
  it('separates operator and provider, and names the role', () => {
    const [run1, hosted, helped] = run(
      outage,
      tool('run', { operator: 'cloud' }),
      tool('hosted', { dependencies: [on('cloud', 'cdn'), on('cloud')] }),
      tool('helped', { dependencies: [on('host'), on('cloud', 'support')] }),
    );
    expect([run1, hosted, helped].map((t) => t!.group)).toEqual(['direct', 'hosting', 'service']);
    const text = (t: typeof run1) => linkText(t!.links[0]!, { kind: 'service' }, place);
    expect(text(run1)).toBe('Run by cloud (US)');
    expect(text(hosted)).toBe('Hosting, CDN: cloud (US)');
    expect(text(helped)).toBe('Support: cloud (US)');
  });

  it('does not spread through ownership, up or down', () => {
    const products = [
      tool('owned', { operator: 'daughter' }),
      tool('on-owned', { dependencies: [on('daughter')] }),
      tool('presumed', { operator: 'maybe' }),
      tool('owner', { operator: 'cloud-group' }),
      selfHosted('software', { operator: 'daughter' }),
    ];
    expect(run(outage, ...products).map((t) => t.group)).toEqual(['none', 'none', 'none', 'none', 'self']);
    expect(run(outage, ...products).flatMap((t) => t.gaps)).toEqual([]);
  });

  it("counts what the tool's provider runs on as possible, one step far", () => {
    const [app, , far] = run(
      outage,
      tool('app', { dependencies: [on('platform')] }),
      tool('platform-service', { operator: 'platform', dependencies: [on('cloud')] }),
      tool('far', { dependencies: [on('maker')] }),
    );
    expect(app!.group).toBe('possible');
    expect(linkText(app!.links[0]!, { kind: 'service' }, place)).toBe(
      'Hosting: platform, whose service platform-service itself uses cloud (US) (Hosting)',
    );
    // Runs on the maker of `app`, which only possibly depends on the cloud: not followed further.
    expect(far!.group).toBe('none');
  });

  it('does not follow providers that only the vendor uses', () => {
    const [app] = run(
      outage,
      tool('app', { dependencies: [on('host'), on('platform', 'support')] }),
      tool('platform-service', { operator: 'platform', dependencies: [on('cloud')] }),
    );
    expect(app!.group).toBe('none');
  });
});

describe('missing facts', () => {
  const events: Scenario[] = [outage, cutoff, { ...takeover, org: 'cloud' }];

  it('never lists a tool without recorded hosting as having no link', () => {
    for (const s of events) {
      expect(one(s, tool('complete')).group, s.event).toBe('none');
      const noProvider = one(s, tool('a', { dependencies: [] }));
      expect([noProvider.group, noProvider.gaps], s.event).toEqual(['unknown', ['hosting-provider']]);
      const onlyPayments = one(s, tool('b', { dependencies: [on('host', 'payments', 'none')] }));
      expect([onlyPayments.group, onlyPayments.gaps], s.event).toEqual(['unknown', ['hosting-provider']]);
      const noLocation = one(s, tool('c', { hosting: [] }));
      expect([noLocation.group, noLocation.gaps], s.event).toEqual(['unknown', ['location']]);
      const app = one(s, tool('d', { kind: 'software', hosting: [], dependencies: [] }));
      expect(app.group, s.event).toBe('unknown');
    }
  });

  it('counts an unknown operator or a merely presumed owner as unknown', () => {
    for (const s of events) {
      const nobody = one(s, tool('a', { operator: undefined }));
      expect([nobody.group, nobody.gaps], s.event).toEqual(['unknown', ['operator']]);
    }
    const presumed = one({ event: 'country', country: 'FR' }, tool('b', { operator: 'maybe' }));
    expect([presumed.group, presumed.gaps]).toEqual(['unknown', ['owner']]);
  });

  it('needs the countries only for a cut-off', () => {
    const products = [tool('a', { operator: 'nowhere' }), tool('b', { dependencies: [on('nowhere')] })];
    expect(run(cutoff, ...products).map((t) => [t.group, t.gaps])).toEqual([
      ['unknown', ['country']],
      ['unknown', ['provider-country']],
    ]);
    expect(run(outage, ...products).map((t) => t.group)).toEqual(['none', 'none']);
  });

  it('keeps the gaps of a tool that has a link', () => {
    const t = one(outage, tool('a', { hosting: [], dependencies: [on('cloud', 'support')] }));
    expect(t.group).toBe('service');
    expect(t.gaps).toEqual(['hosting-provider', 'location']);
  });

  it('holds for the whole directory, in every scenario', () => {
    const ds = inBrowser(real);
    const all: Scenario[] = [
      { event: 'provider', org: 'aws' },
      { event: 'provider', org: 'cloudflare' },
      { event: 'country', country: 'US' },
      { event: 'country', country: 'DE' },
      { event: 'takeover', org: 'aws', country: 'CN' },
    ];
    for (const s of all) {
      const tools = simulate(ds, s);
      expect(Object.values(groupCounts(tools)).reduce((a, b) => a + b)).toBe(Object.keys(real.products).length);
      for (const t of tools.filter((x) => x.group === 'none')) {
        const p = real.products[t.id]!;
        expect(p.hosting.length, t.id).toBeGreaterThan(0);
        expect(
          p.dependencies.some((d) => d.role === 'hosting'),
          t.id,
        ).toBe(true);
        expect(p.operator, t.id).toBeDefined();
      }
    }
  });
});

describe('software you run yourself', () => {
  it('stands apart when its developer is affected', () => {
    const t = one(cutoff, selfHosted('a', { operator: 'daughter' }));
    expect(t.group).toBe('software');
    expect(linkText(t.links[0]!, { kind: 'software' }, place)).toMatch(/^Developed by daughter/);
  });

  it('depends on where you run it if nothing is recorded', () => {
    for (const s of [outage, cutoff, takeover])
      expect(one(s, selfHosted('a', { operator: 'host' })).group, s.event).toBe('self');
  });

  it('is unknown without a documented developer, and affected through a service it uses', () => {
    expect(one(outage, selfHosted('a', { operator: undefined })).group).toBe('unknown');
    expect(one(outage, selfHosted('b', { dependencies: [on('cloud', 'sync')] })).group).toBe('provider');
  });
});

describe('a country cuts off access', () => {
  it('follows ownership chains of operators and providers', () => {
    const text = (p: Product) => linkText(one(cutoff, p).links[0]!, { kind: 'service' }, place);
    const chain = 'daughter (DE), owned by holding (NL), owned by cloud (US)';
    expect(text(tool('a', { operator: 'daughter' }))).toBe(`Run by ${chain}`);
    expect(text(tool('b', { dependencies: [on('daughter')] }))).toBe(`Hosting: ${chain}`);
  });

  it('keeps presumed owners as possible and ignores minority stakes', () => {
    const presumed = one(cutoff, tool('a', { operator: 'maybe' }));
    expect(presumed.group).toBe('possible');
    expect(linkText(presumed.links[0]!, { kind: 'service' }, place)).toContain('presumably owned by cloud');
    expect(one(cutoff, tool('b', { operator: 'minority' })).group).toBe('none');
  });

  it('lists a tool by its closest link and keeps the others', () => {
    const t = one(cutoff, tool('a', { operator: 'maybe', dependencies: [on('cloud', 'support'), on('daughter')] }));
    expect(t.group).toBe('hosting');
    expect(t.links.map((l) => l.via)).toEqual(['provider', 'provider', 'operator']);
  });

  it('reaches operators, owners, providers and storage in the country', () => {
    expect(
      run(
        cutoff,
        tool('operator', { operator: 'cloud' }),
        tool('owner', { operator: 'daughter' }),
        tool('storage', { hosting: ['DE', 'US'] }),
        tool('provider', { dependencies: [on('cloud')] }),
        tool('none'),
      ).map((t) => t.group),
    ).toEqual(['direct', 'direct', 'location', 'hosting', 'none']);
  });

  it('is only possible where you choose the region, or where the location is a bloc', () => {
    const [choice, bloc] = run(
      { event: 'country', country: 'FR' },
      tool('choice', { hosting: ['FR', 'DE'], hosting_mode: 'customer-choice' }),
      tool('bloc', { hosting: ['EU'] }),
    );
    expect(choice!.group).toBe('possible');
    expect(linkText(choice!.links[0]!, { kind: 'service' }, place)).toBe(
      'Affected if you chose to store your data in France (also offered: Germany)',
    );
    expect(bloc!.group).toBe('possible');
    expect(linkText(bloc!.links[0]!, { kind: 'service' }, place)).toMatch(/the country is not documented$/);
  });
});

describe('tools per country', () => {
  it('matches the result of the scenario', () => {
    const ds = inBrowser(real);
    const counts = countryCounts(ds);
    const affected = (country: string, ids?: string[]) =>
      simulate(ds, { event: 'country', country }, ids).filter((t) => AFFECTED.has(t.group)).length;
    for (const c of ['US', 'DE', 'FR', 'CN', 'CH', 'KY', 'NO', 'AQ']) expect(counts.get(c) ?? 0, c).toBe(affected(c));
    const list = ['slack', 'nextcloud', 'trello', 'gone'];
    expect(countryCounts(ds, list).get('US')).toBe(affected('US', list));
  });
});

describe('a vendor is bought', () => {
  const eu = expandTrust(['EU'], real.blocs);
  const change = (s: Extract<Scenario, { event: 'takeover' }>, product: Product, trust: typeof eu | null = eu) => {
    const ds = world(product);
    return takeoverChanges(ds.products[product.id]!, ds, afterTakeover(ds, s), trust);
  };
  const cloudAct = real.laws['us-cloud-act']!;

  it('shows the laws that newly reach the tool and the verdicts that change', () => {
    const { laws, verdicts } = change(takeover, tool('a'));
    const law = laws.find((l) => l.law === cloudAct.id)!;
    expect(law).toMatchObject({ short: cloudAct.short, after: { exposes: 'content', presumed: false } });
    expect(law.before).toBeUndefined();
    expect(lawChangeText(law)).toBe('newly in reach (content)');
    const lights = Object.fromEntries(verdicts.map((v) => [v.dimension, [v.before.light, v.after.light]]));
    expect(lights).toEqual({ ownership: ['good', 'bad'], legal: ['good', 'bad'] });
    expect(verdicts[0]!.after.reason).toBe('Ultimately controlled by the buyer (US)');
  });

  it('respects encryption, and shows no verdicts without a perspective', () => {
    const { laws, verdicts } = change(takeover, tool('a', { encryption: 'e2e' }), null);
    expect(laws.find((l) => l.law === cloudAct.id)?.after?.exposes).toBe('metadata');
    expect(verdicts).toEqual([]);
  });

  it('replaces the owners above and moves the companies below', () => {
    const s = { event: 'takeover', org: 'holding', country: 'DE' } as const;
    const ds = world(tool('a', { operator: 'daughter' }));
    expect(simulate(ds, s)[0]!.group).toBe('direct');
    const after = buildView(ds.products['a']!, afterTakeover(ds, s));
    expect(after.chain.map((o) => o.name)).toEqual(['daughter', 'holding', 'the buyer']);
    const law = change(s, tool('a', { operator: 'daughter' })).laws.find((l) => l.law === cloudAct.id)!;
    expect(law.after).toBeUndefined();
    expect(lawChangeText(law)).toBe('no longer in reach (before: content)');
  });

  it('works through a provider, and says nothing changes if it sees no data', () => {
    const s = { event: 'takeover', org: 'host', country: 'US' } as const;
    expect(one(s, tool('a')).group).toBe('provider');
    expect(change(s, tool('a')).laws.some((l) => l.law === cloudAct.id)).toBe(true);
    expect(change(s, tool('b', { dependencies: [on('host', 'hosting', 'none')] }))).toEqual({ laws: [], verdicts: [] });
  });

  it('reaches only the developer of software you run', () => {
    const { laws } = change(takeover, selfHosted('a'));
    expect(laws.find((l) => l.law === cloudAct.id)?.after?.exposes).toBe('software-supply');
  });

  it('leaves the data it starts from as it is', () => {
    const ds = world(tool('a'));
    const before = JSON.stringify(ds);
    takeoverChanges(ds.products['a']!, ds, afterTakeover(ds, takeover), eu);
    expect(JSON.stringify(ds)).toBe(before);
  });
});

describe('what fails', () => {
  const of = (s: Scenario, product: Product) => {
    const ds = world(product);
    return failure(simulate(ds, s)[0]!, ds.products[product.id]!, s);
  };

  it('names what a tool loses', () => {
    expect(of(outage, tool('a', { operator: 'cloud' }))).toEqual({ text: 'Service stops', light: 'bad' });
    expect(of(outage, tool('b', { dependencies: [on('cloud'), on('cloud', 'cdn')] }))).toEqual({
      text: 'Loses hosting and CDN',
      light: 'bad',
    });
    expect(of(outage, tool('c', { dependencies: [on('host'), on('cloud', 'payments')] }))).toEqual({
      text: 'Loses payments',
      light: 'partial',
    });
    expect(of(outage, selfHosted('d', { operator: 'cloud' }))?.text).toBe('Runs on, without updates');
    expect(of(outage, tool('e', { dependencies: [on('host'), on('cloud', 'support')] }))?.text).toBe(
      'Runs on; vendor loses support',
    );
  });

  it('does not call a tool down that has another recorded host or location', () => {
    expect(of(outage, tool('a', { dependencies: [on('cloud'), on('host')] }))?.light).toBe('partial');
    expect(of(cutoff, tool('b', { hosting: ['US', 'DE'] }))?.light).toBe('partial');
    expect(of(cutoff, tool('c', { hosting: ['US'] }))?.light).toBe('bad');
  });

  it('keeps possible effects open and claims none without a link', () => {
    expect(of(cutoff, tool('a', { operator: 'maybe' }))).toEqual({ text: 'May stop', light: 'unknown' });
    expect(of(outage, tool('b', { dependencies: [] }))).toBeUndefined();
    expect(of(outage, tool('c'))).toBeUndefined();
  });

  it('names the laws a takeover brings, or that nothing changes', () => {
    const effect = (product: Product) => {
      const ds = world(product);
      const s = { event: 'takeover', org: 'host', country: 'US' } as const;
      return takeoverEffect(takeoverChanges(ds.products[product.id]!, ds, afterTakeover(ds, s), null));
    };
    expect(effect(tool('a')).text).toContain(real.laws['us-cloud-act']!.short);
    expect(effect(tool('b', { dependencies: [on('host', 'hosting', 'none')] }))).toEqual({
      text: 'Nothing changes',
      light: 'self',
    });
  });
});

describe('scenarios in words and addresses', () => {
  const all: Scenario[] = [outage, cutoff, takeover];

  it('has a heading and an intro for every group a scenario can lead to', () => {
    const ds = world(tool('a'));
    for (const s of all)
      for (const g of GROUPS.filter((x) =>
        s.event === 'country' ? true : s.event === 'provider' ? x !== 'location' : x !== 'location' && x !== 'hosting',
      )) {
        const { heading, intro } = scenarioText(s, ds).groups[g];
        expect(heading, `${s.event} ${g}`).not.toBe('');
        expect(intro, `${s.event} ${g}`).not.toBe('');
      }
    expect(scenarioText(cutoff, ds).title).toBe('the United States of America cuts off access');
  });

  it('goes through the address and rejects what the data does not know', () => {
    const ds = world(tool('a', { dependencies: [on('cloud')] }));
    for (const s of all) expect(scenarioFromHash(scenarioToHash(s), ds)).toEqual(s);
    expect(scenarioFromHash('#event=provider&org=constructor', ds)).toBeNull();
    expect(scenarioFromHash('#event=country&country=XX', ds)).toBeNull();
    expect(scenarioFromHash('#method', ds)).toBeNull();
    expect(scenarioToHash(takeover)).not.toContain('tools');
  });

  it('tells tools with the same name apart by their operator', () => {
    const ds = world(tool('a', { name: 'Same' }), tool('b', { name: 'same', operator: 'host' }), tool('c'));
    expect(Object.fromEntries(sameNames(ds))).toEqual({ a: 'maker', b: 'host' });
  });

  it('leaves out tools that are no longer in the directory', () => {
    expect(simulate(world(tool('a')), outage, ['a', 'gone', 'constructor']).map((t) => t.id)).toEqual(['a']);
  });

  it('has a record and at least one tool for every provider offered as a button', () => {
    const options = new Map(orgOptions(real).map((o) => [o.org.id, o]));
    for (const id of MAJOR_HOSTS.keys()) expect(options.get(id)?.hosts, id).toBeGreaterThan(0);
  });

  it('offers every organisation with a recorded role, with the tools it runs', () => {
    const options = orgOptions(world(tool('a', { operator: 'daughter' })));
    expect(options.map((o) => o.org.id).sort()).toEqual(['cloud', 'cloud-group', 'daughter', 'holding', 'host']);
    expect(
      options
        .filter((o) => o.named)
        .map((o) => o.org.id)
        .sort(),
    ).toEqual(['daughter', 'host']);
    expect(options.find((o) => o.org.id === 'daughter')?.runs).toEqual(['a']);
    expect(options.find((o) => o.org.id === 'host')?.hosts).toBe(1);
  });
});
