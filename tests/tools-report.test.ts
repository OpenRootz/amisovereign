import { describe, expect, it } from 'vitest';
import { BACK_OFFICE_ROLES, owners, PRODUCT_ROLES, providers } from '../src/lib/concentration.ts';
import { directoryEntries, registerSummaries } from '../src/lib/directory-data.ts';
import { evaluate, expandTrust } from '../src/lib/evaluate.ts';
import { buildView } from '../src/lib/graph.ts';
import { loadDataset } from '../src/lib/load.ts';
import { findings, toolRegisters, toolsDataset, toolsReport } from '../src/lib/tools-report.ts';
import type { AssuranceEntry, Dataset, Org, Product } from '../src/lib/types.ts';
import { allViews } from '../src/lib/views.ts';

const real = loadDataset();
const source = (updated_at: string) => [{ url: `https://example.com/${updated_at}`, updated_at }];
const org = (id: string, rest: Partial<Org> = {}): Org => ({ id, name: id, country: 'US', sources: [], ...rest });
const product = (id: string, rest: Partial<Product> = {}): Product => ({
  id,
  name: id,
  categories: [],
  kind: 'service',
  operator: 'vendor-us',
  website: 'https://example.com',
  hosting: ['US'],
  dependencies: [],
  encryption: 'transport',
  open_source: 'none',
  self_hostable: false,
  data_export: 'open-format',
  sources: source('2026-12-01'),
  ...rest,
});

/** Entries as the browser gets them: through JSON. */
const entriesOf = (orgs: Org[], products: Product[]) => {
  const ds: Dataset = {
    ...real,
    orgs: Object.fromEntries(orgs.map((o) => [o.id, o])),
    products: Object.fromEntries(products.map((p) => [p.id, p])),
  };
  const views = Object.fromEntries(products.map((p) => [p.id, buildView(p, ds)]));
  return JSON.parse(JSON.stringify(directoryEntries(views))) as ReturnType<typeof directoryEntries>;
};
const eu = expandTrust(['EU'], real.blocs);
const now = new Date('2026-12-18T00:00:00Z');

const orgs = [
  org('group', { country: 'US' }),
  org('vendor-us', { owners: [{ org: 'group' }] }),
  org('vendor-de', { country: 'DE' }),
  org('cloud'),
  org('helpdesk'),
];

describe('tools report', () => {
  it('counts each law once per tool and marks the ones from outside your trust', () => {
    const entries = entriesOf(orgs, [
      product('a', { dependencies: [{ org: 'cloud', role: 'hosting', data: 'content' }] }),
      product('b', { encryption: 'e2e' }),
      product('c', { kind: 'software', hosting: [] }),
      product('d', { operator: 'vendor-de', hosting: ['DE'] }),
    ]);
    const { laws, contentExposed } = toolsReport(entries, eu, now);
    const cloudAct = laws.find((l) => l.lawShort === real.laws['us-cloud-act']!.short)!;
    expect(cloudAct).toMatchObject({ foreign: true, content: ['a'], metadata: ['b'], vendor: ['c'], possible: [] });
    expect(contentExposed).toEqual(['a']);
    expect(laws.findIndex((l) => !l.foreign)).toBeGreaterThan(laws.findLastIndex((l) => l.foreign));

    const none = toolsReport(entries, null, now);
    expect(none.contentExposed).toBeNull();
    expect(none.laws.every((l) => l.foreign === null)).toBe(true);
    expect(none.tools.every((t) => t.result === null)).toBe(true);
  });

  it('keeps reach through a presumed owner apart', () => {
    const entries = entriesOf(
      [...orgs, org('maybe', { country: 'DE', owners: [{ org: 'group', certainty: 'presumed' }] })],
      [product('a', { operator: 'maybe', hosting: ['DE'] })],
    );
    const report = toolsReport(entries, eu, now);
    expect(report.laws.filter((l) => l.foreign).length).toBeGreaterThan(0);
    for (const l of report.laws.filter((x) => x.foreign))
      expect(l).toMatchObject({ content: [], metadata: [], possible: ['a'] });
    expect(report.contentExposed).toEqual([]);
    expect(report.unknown.find((u) => u.fact === 'owner')?.tools).toEqual(['a']);
  });

  it('lists providers, vendor services and owners that tools share', () => {
    const on = (...roles: Array<[string, 'hosting' | 'cdn' | 'support']>) => ({
      dependencies: roles.map(([o, role]) => ({ org: o, role, data: 'content' as const })),
    });
    const report = toolsReport(
      entriesOf(orgs, [
        product('a', on(['cloud', 'hosting'], ['cloud', 'cdn'], ['helpdesk', 'support'])),
        product('b', on(['cloud', 'hosting'], ['helpdesk', 'support'])),
        product('c', { operator: 'vendor-de' }),
      ]),
      eu,
      now,
    );
    expect(report.builtOn).toEqual([{ name: 'cloud', country: 'US', tools: ['a', 'b'] }]);
    expect(report.backOffice).toEqual([{ name: 'helpdesk', country: 'US', tools: ['a', 'b'] }]);
    expect(report.owners).toEqual([{ name: 'group', country: 'US', tools: ['a', 'b'] }]);
    expect(report.unknown).toEqual([{ fact: 'providers', tools: ['c'] }]);
  });

  it('calls a tool hard to leave only when the facts say so', () => {
    const report = toolsReport(
      entriesOf(orgs, [
        product('none', { data_export: 'none' }),
        product('proprietary', { data_export: 'proprietary' }),
        product('unknown', { data_export: 'unknown' }),
        product('export', { data_export: 'open-format' }),
        product('self-hosted', { data_export: 'none', self_hostable: true }),
        product('open-source', { data_export: 'none', open_source: 'full' }),
        product('open-apps', { data_export: 'none', open_source: 'clients' }),
      ]),
      null,
      now,
    );
    expect(report.hardToLeave).toEqual(['none', 'proprietary']);
    expect(report.leavingUnknown).toEqual(['unknown']);
  });

  it('tells listings that bind you from foreign ones, binding ones first', () => {
    const [ua, euList] = ['UA', 'EU'].map(
      (j) => Object.values(real.sanctionRegimes).find((r) => r.jurisdiction === j && r.kind !== 'restriction')!.id,
    );
    const listing = (regime: string) => ({ sanctions: [{ regime, sources: [] }] });
    const entries = entriesOf(
      [...orgs, org('x', { country: 'RU', ...listing(ua!) }), org('y', { country: 'RU', ...listing(euList!) })],
      [product('a', { operator: 'x' }), product('b', { operator: 'y' }), product('c')],
    );
    expect(toolsReport(entries, eu, now).listed).toMatchObject([
      { id: 'b', hits: [{ org: 'y', role: 'operator', where: 'EU', binding: true }] },
      { id: 'a', hits: [{ org: 'x', where: 'UA', binding: false }] },
    ]);
    expect(toolsReport(entries, null, now).listed.flatMap((l) => l.hits.map((h) => h.binding))).toEqual([null, null]);
  });

  it('names missing facts and stale records', () => {
    const report = toolsReport(
      entriesOf(
        [org('nowhere', { country: undefined })],
        [
          product('a', { operator: undefined, hosting: [], data_export: 'unknown', sources: source('2026-01-01') }),
          product('b', { operator: 'nowhere' }),
          product('c', { operator: 'nowhere', kind: 'software', self_hostable: true, hosting: [] }),
        ],
      ),
      eu,
      now,
    );
    expect(Object.fromEntries(report.unknown.map((u) => [u.fact, u.tools]))).toEqual({
      operator: ['a'],
      country: ['b', 'c'],
      location: ['a'],
      providers: ['a', 'b'],
      export: ['a'],
    });
    expect(report.stale).toEqual(['a']);
  });
});

describe('findings', () => {
  const [euList] = Object.values(real.sanctionRegimes).filter(
    (r) => r.jurisdiction === 'EU' && r.kind !== 'restriction',
  );
  const listedOrg = org('listed', { country: 'RU', sanctions: [{ regime: euList!.id, sources: [] }] });
  const hosted = { dependencies: [{ org: 'cloud', role: 'hosting' as const, data: 'content' as const }] };
  const of = (products: Product[], trust: typeof eu | null = eu) =>
    findings(toolsReport(entriesOf([...orgs, listedOrg], products), trust, now));

  it('puts what matters most first', () => {
    const { findings: found, quiet } = of([
      product('a', { ...hosted, data_export: 'none' }),
      product('b', { ...hosted, data_export: 'unknown' }),
      product('c', { operator: 'listed', hosting: ['DE'], sources: source('2026-01-01') }),
    ]);
    expect(found.map((f) => [f.id, f.tools])).toEqual([
      ['binding', ['c']],
      ['content', expect.arrayContaining(['a', 'b'])],
      ['provider', ['a', 'b']],
      ['hard', ['a']],
      ['gap', expect.any(Array)],
      ['stale', ['c']],
    ]);
    expect(found[2]!.title).toBe('At least 2 of 3 tools run on cloud');
    expect(quiet).toEqual([]);
  });

  it('lists what has nothing to report in one place', () => {
    const { findings: found, quiet } = of([product('a', { operator: 'vendor-de', hosting: ['DE'], ...hosted })]);
    // The provider is American, so its law still reaches the content.
    expect(found.map((f) => f.id)).toEqual(['content']);
    expect(found[0]!.title).toBe('Your tool: a foreign law can reach your content');
    expect(quiet).toHaveLength(5);
  });

  it('says nothing about foreign laws without a perspective', () => {
    const { findings: found, quiet } = of([product('a', hosted)], null);
    expect(found.map((f) => f.id)).not.toContain('content');
    expect(quiet.join()).not.toContain('foreign');
  });
});

describe('official registers in the report', () => {
  const entry = (rest: Partial<AssuranceEntry>): AssuranceEntry => ({
    scheme: 'ens',
    service: 'a',
    scope: 'product',
    sources: source('2026-12-01'),
    ...rest,
  });
  const views = (list: Product[]) =>
    Object.fromEntries(list.map((p) => [p.id, buildView(p, { ...real, products: {} })]));
  const entries = directoryEntries(
    views([
      product('later', { assurance: [entry({ level: 'Alta', until: '2028-01-01' })] }),
      product('soon', { assurance: [entry({ until: '2027-05-01' }), entry({ scheme: 'fedramp', service: 'b' })] }),
      product('passed', { assurance: [entry({ until: '2026-12-01' })] }),
      product('none'),
    ]),
    real.assuranceSchemes,
  );
  const ids = (list: ReturnType<typeof toolRegisters>) => list.map((g) => [g.name, g.tools.map((t) => [t.id, t.ends])]);
  const { ens, fedramp } = real.assuranceSchemes;

  it('shows the registers of your trust, entries that end soon first, and no tools without an entry', () => {
    expect(ids(toolRegisters(entries, real.assuranceSchemes, eu, now))).toEqual([
      [
        ens!.name,
        [
          ['passed', 'passed'],
          ['soon', 'soon'],
          ['later', undefined],
        ],
      ],
    ]);
    expect(ids(toolRegisters(entries, real.assuranceSchemes, expandTrust(['US'], real.blocs), now))).toEqual([
      [fedramp!.name, [['soon', undefined]]],
    ]);
    expect(toolRegisters(entries, real.assuranceSchemes, expandTrust(['CH'], real.blocs), now)).toEqual([]);
  });

  it('shows all registers without a perspective, those with most tools first', () => {
    expect(toolRegisters(entries, real.assuranceSchemes, null, now).map((g) => g.name)).toEqual([
      ens!.name,
      fedramp!.name,
    ]);
  });

  it('shows a bloc register to visitors who trust one of its members', () => {
    const seal = directoryEntries(
      views([product('a', { assurance: [entry({ scheme: 'seal', level: 'SEAL-3' })] })]),
      real.assuranceSchemes,
    );
    const shown = (trust: string[]) =>
      toolRegisters(seal, real.assuranceSchemes, expandTrust(trust, real.blocs), now).length;
    expect([shown(['EU']), shown(['DE']), shown(['US']), shown(['CH'])]).toEqual([1, 1, 0, 0]);
  });

  it('sums up several entries of one scheme', () => {
    const list = [
      entry({ level: 'Alta', scope: 'part', until: '2028-01-01' }),
      entry({ level: 'Básica', scope: 'part', until: '2027-01-01' }),
      entry({ level: 'Alta', until: '2026-01-01', renewal_pending: true }),
    ];
    expect(registerSummaries(list, real.assuranceSchemes)).toEqual([
      {
        scheme: 'ens',
        entries: 3,
        levels: ['Básica', 'Alta'],
        scopes: ['part', 'product'],
        until: ['2027-01-01', '2028-01-01'],
      },
    ]);
  });
});

describe('the report on the whole directory', () => {
  const entries = JSON.parse(JSON.stringify(directoryEntries(allViews()))) as ReturnType<typeof directoryEntries>;
  const counts = (list: Array<{ org: Org; tools: Set<string> }>) =>
    Object.fromEntries(list.map((x) => [x.org.id, [...x.tools].sort()]));

  it('counts providers and owners as the full dataset does', () => {
    const ds = toolsDataset(entries);
    expect(counts(providers(ds, PRODUCT_ROLES))).toEqual(counts(providers(real, PRODUCT_ROLES)));
    expect(counts(providers(ds, BACK_OFFICE_ROLES))).toEqual(counts(providers(real, BACK_OFFICE_ROLES)));
    expect(counts(owners(ds))).toEqual(counts(owners(real)));
  });

  it('agrees with the verdicts of the tool pages', () => {
    const report = toolsReport(entries, eu, now);
    const views = Object.values(allViews());
    const light = (dim: 'exit' | 'legal', l: string) =>
      views.filter((v) => evaluate(v, eu)[dim].light === l).map((v) => v.product.id);
    expect(report.hardToLeave.toSorted()).toEqual(light('exit', 'bad').toSorted());
    expect(report.contentExposed!.toSorted()).toEqual(light('legal', 'bad').toSorted());
  });

  it('can link every law by its short name', () => {
    const shorts = Object.values(real.laws).map((l) => l.short);
    expect(new Set(shorts).size).toBe(shorts.length);
  });
});
