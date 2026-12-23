import { describe, expect, it } from 'vitest';
import { buildView, controlGraph, noControllerNote, withoutController } from '../src/lib/graph.ts';
import { contentOutOfReach, evaluate, expandTrust, sortScore } from '../src/lib/evaluate.ts';
import { checkDataset } from '../src/lib/check.ts';
import { addonLabel, cardHtml } from '../src/lib/card.ts';
import { cardData } from '../src/lib/directory-data.ts';
import { loadDataset } from '../src/lib/load.ts';
import { BACK_OFFICE_ROLES, owners, providers } from '../src/lib/concentration.ts';
import type { Dataset, Law, Org, Product } from '../src/lib/types.ts';

const src = [{ url: 'https://example.org' }];
const org = (id: string, country: string | undefined, parent?: string): Org => ({
  id,
  name: id,
  country,
  owners: parent ? [{ org: parent }] : [],
  sources: src,
});
const law = (id: string, jurisdiction: string, triggers: Law['triggers']): Law => ({
  id,
  name: id,
  short: id,
  jurisdiction,
  year: 2020,
  url: 'https://example.org',
  triggers,
  covers: 'both',
  summary: '',
  sources: src,
});
const product = (over: Partial<Product>): Product => ({
  id: 'p',
  name: 'P',
  categories: ['email'],
  kind: 'service',
  operator: 'op',
  website: 'https://example.org',
  hosting: [],
  dependencies: [],
  encryption: 'at-rest',
  open_source: 'none',
  self_hostable: false,
  data_export: 'proprietary',
  sources: src,
  ...over,
});

function dataset(orgs: Org[], products: Product[] = []): Dataset {
  return {
    orgs: Object.fromEntries(orgs.map((o) => [o.id, o])),
    products: Object.fromEntries(products.map((p) => [p.id, p])),
    laws: Object.fromEntries(
      [
        law('cloud', 'US', ['control']),
        law('ipa', 'GB', ['control', 'location']),
        law('eev', 'EU', ['control', 'location']),
      ].map((l) => [l.id, l]),
    ),
    blocs: { EU: { id: 'EU', name: 'EU', members: ['DE', 'FR', 'IE'] } },
    perspectives: [],
    categoryGroups: [{ id: 'communication', name: 'Communication' }],
    categories: [{ id: 'email', group: 'communication', name: 'Email' }],
    toolTypes: [],
    countries: {
      DE: 'Germany',
      FR: 'France',
      IE: 'Ireland',
      US: 'United States',
      GB: 'United Kingdom',
      CH: 'Switzerland',
      RU: 'Russia',
      UA: 'Ukraine',
    },
    assuranceSchemes: {
      plain: {
        id: 'plain',
        name: 'Plain',
        issuer: 'Agency',
        jurisdiction: 'FR',
        status: 'Listed',
        covers: 'security',
        means: 'The listed services are certified.',
        url: 'https://example.org',
        updated_at: '2026-12-01',
      },
      audit: {
        id: 'audit',
        name: 'Audit',
        issuer: 'Agency',
        jurisdiction: 'DE',
        levels: ['Type 1', 'Type 2'],
        ranked: false,
        no_register: 'The agency keeps no list.',
        covers: 'security',
        means: 'An auditor checked the listed services.',
        url: 'https://example.org',
        updated_at: '2026-12-01',
      },
      tiered: {
        id: 'tiered',
        name: 'Tiered',
        issuer: 'Agency',
        jurisdiction: 'US',
        levels: ['Low', 'High'],
        covers: 'security',
        means: 'The listed services are certified.',
        url: 'https://example.org',
        updated_at: '2026-12-01',
      },
    },
    sanctionRegimes: {
      un: { id: 'un', name: 'UN', global: true, url: 'https://example.org' },
      eu: { id: 'eu', name: 'EU', jurisdiction: 'EU', url: 'https://example.org' },
      ua: { id: 'ua', name: 'Ukraine', jurisdiction: 'UA', url: 'https://example.org' },
      'us-fcc': {
        id: 'us-fcc',
        name: 'FCC Covered List',
        kind: 'restriction',
        jurisdiction: 'US',
        url: 'https://example.org',
      },
    },
  };
}

const EU = (ds: Dataset) => expandTrust(['EU'], ds.blocs);
const US = (ds: Dataset) => expandTrust(['US'], ds.blocs);

describe('ownership chain', () => {
  it('walks to the ultimate owner and survives cycles', () => {
    const ds = dataset([org('a', 'DE', 'b'), org('b', 'US', 'a')]);
    expect(controlGraph('a', ds.orgs).map((n) => n.org.id)).toEqual(['a', 'b']);
  });
});

describe('joint and minority ownership', () => {
  it('joint control passes on the laws of every controlling owner', () => {
    const ds = dataset([
      { ...org('op', 'SE'), owners: [{ org: 'eqt' }, { org: 'hg' }, { org: 'ta', control: false, share: '10%' }] },
      org('eqt', 'SE'),
      org('hg', 'GB'),
      org('ta', 'US'),
    ]);
    const view = buildView(product({}), ds);
    expect(view.ultimate.map((o) => o.id)).toEqual(['eqt', 'hg']);
    expect(view.reaches.map((r) => r.law)).toContain('ipa');
    expect(view.reaches.map((r) => r.law)).not.toContain('cloud');
    const e = evaluate(view, EU(ds));
    expect(e.ownership.light).toBe('bad');
    expect(e.ownership.reason).toContain('hg (GB)');
    expect(e.ownership.reason).toContain('minority stake: ta (US) 10%');
  });

  it('a minority stake alone does not make an owner foreign', () => {
    const ds = dataset([{ ...org('op', 'DE'), owners: [{ org: 'pp', control: false }] }, org('pp', 'US')]);
    const e = evaluate(buildView(product({ hosting: ['DE'] }), ds), EU(ds));
    expect(e.ownership.light).toBe('good');
    expect(e.legal.light).toBe('good');
  });

  it('calls an operator outside the trust an operator, not an intermediate owner', () => {
    const ds = dataset([org('op', 'CH', 'mid'), org('mid', 'US', 'top'), org('top', 'DE')]);
    const { ownership } = evaluate(buildView(product({}), ds), EU(ds));
    expect(ownership.light).toBe('partial');
    expect(ownership.reason).toBe(
      'Operator outside your trust: op (CH); Intermediate owner outside your trust: mid (US)',
    );
  });

  it('names the companies at the top without a documented controller, unless an owner is presumed', () => {
    const tops = (owners: Org['owners'], fund = org('fund', 'US')) => {
      const ds = dataset([{ ...org('op', 'DE'), owners }, fund, org('vc', 'US')]);
      return withoutController(buildView(product({}), ds)).map((o) => o.id);
    };
    const minority = { org: 'vc', control: false };
    const presumed = { certainty: 'presumed' as const, sources: src };
    expect(tops(undefined)).toEqual(['op']);
    expect(tops([minority])).toEqual(['op']);
    expect(tops([{ ...minority, ...presumed }])).toEqual(['op']);
    expect(tops([{ org: 'fund' }])).toEqual(['fund']);
    expect(tops([{ org: 'fund' }], { ...org('fund', 'US'), owners: [minority] })).toEqual(['fund']);
    expect(tops([{ org: 'fund' }, { org: 'vc' }])).toEqual(['fund', 'vc']);
    expect(tops([{ org: 'fund', ...presumed }])).toEqual([]);
    expect(tops([minority, { org: 'fund', ...presumed }])).toEqual([]);
    expect(withoutController({ ultimate: [], presumed: [] })).toEqual([]);
  });

  it('words the missing controller with every name, and says nothing without a company to name', () => {
    const ultimate = [org('fund', 'US'), org('vc', 'US')];
    expect(noControllerNote({ ultimate, presumed: [] })).toBe('No company that controls fund or vc is documented.');
    expect(noControllerNote({ ultimate, presumed: ['vc'] })).toBeUndefined();
    expect(noControllerNote({ ultimate: [], presumed: [] })).toBeUndefined();
  });

  it('marks a minority stake that is not confirmed', () => {
    const owners: Org['owners'] = [{ org: 'fund', control: false, certainty: 'presumed', sources: src }];
    const ds = dataset([{ ...org('op', 'DE'), owners }, org('fund', 'US')]);
    expect(evaluate(buildView(product({}), ds), EU(ds)).ownership.reason).toContain('fund (US) (presumed)');
  });

  it('a contracted developer abroad adds software-supply exposure only', () => {
    const ds = dataset([org('op', 'US'), org('dev', 'GB')]);
    const view = buildView(
      product({ kind: 'software', dependencies: [{ org: 'dev', role: 'development', data: 'none' }] }),
      ds,
    );
    expect(view.reaches.find((r) => r.law === 'ipa')).toMatchObject({ via: 'dependency', exposes: 'software-supply' });
  });
});

describe('presumed ownership', () => {
  const presumedOwner = (id: string, country: string, owner: string): Org => ({
    ...org(id, country),
    owners: [{ org: owner, certainty: 'presumed', share: 'presumed majority', sources: src }],
  });

  it('a presumed foreign owner makes ownership and legal reach unknown, not bad', () => {
    const ds = dataset([presumedOwner('op', 'DE', 'pe'), org('pe', 'US')]);
    const view = buildView(product({ hosting: ['DE'] }), ds);
    expect(view.presumed).toEqual(['pe']);
    const cloud = view.reaches.find((r) => r.law === 'cloud');
    expect(cloud?.presumed).toBe(true);
    expect(cloud?.path.map((s) => s.rel)).toContain('presumably owned by');
    const e = evaluate(view, EU(ds));
    expect(e.ownership.light).toBe('unknown');
    expect(e.ownership.reason).toContain('Presumably controlled by pe (US) (not confirmed)');
    expect(e.legal.light).toBe('unknown');
    expect(e.legal.reason).toContain('possibly cloud via a presumed owner');
  });

  it('confirmed foreign control stays bad, the presumed owner above is only named', () => {
    const ds = dataset([org('op', 'US', 'mid'), presumedOwner('mid', 'US', 'pe'), org('pe', 'DE')]);
    const e = evaluate(buildView(product({}), ds), EU(ds));
    expect(e.ownership.light).toBe('bad');
    expect(e.ownership.reason).toContain('Confirmed control up to mid (US)');
    expect(e.ownership.reason).toContain('presumed, not confirmed: pe (DE)');
    expect(e.legal.light).toBe('bad');
  });

  it('a confirmed path wins over a presumed one to the same owner', () => {
    const ds = dataset([
      { ...org('op', 'DE'), owners: [{ org: 'a', certainty: 'presumed', sources: src }, { org: 'b' }] },
      org('a', 'DE', 'pe'),
      org('b', 'DE', 'pe'),
      org('pe', 'US'),
    ]);
    const view = buildView(product({}), ds);
    expect(view.presumed).toEqual(['a']);
    expect(view.reaches.find((r) => r.law === 'cloud')?.presumed).toBeUndefined();
    expect(evaluate(view, EU(ds)).ownership.light).toBe('bad');
  });

  it('validation needs sources for presumed owners and rejects unclear or mislabelled ones', () => {
    const msgs = (o: Org) =>
      checkDataset(dataset([o, org('pe', 'US')]))
        .map((i) => i.message)
        .join('\n');
    expect(msgs({ ...org('op', 'DE'), owners: [{ org: 'pe', certainty: 'presumed' }] })).toContain(
      'needs its own sources',
    );
    expect(msgs({ ...org('op', 'DE'), owners: [{ org: 'pe', share: 'unclear (lead investor)' }] })).toContain(
      'marked unclear',
    );
    expect(msgs({ ...org('op', 'DE'), owners: [{ org: 'pe', share: 'presumed majority' }] })).toContain(
      'set certainty: presumed',
    );
  });
});

describe('sanctions', () => {
  const listed = (regime: string) => ({ ...org('op', 'RU'), sanctions: [{ regime, sources: src }] });

  it('a listing by your own jurisdiction is bad, a foreign one is partial', () => {
    const ds = dataset([listed('ua')]);
    const view = buildView(product({}), ds);
    expect(view.sanctions).toHaveLength(1);
    expect(evaluate(view, expandTrust(['UA'], ds.blocs)).sanctions.light).toBe('bad');
    expect(evaluate(view, EU(ds)).sanctions.light).toBe('partial');
  });

  it('a listing by a bloc binds its member states, while its laws stay foreign to them', () => {
    const ds = dataset([listed('eu')]);
    const view = buildView(product({}), ds);
    expect(evaluate(view, expandTrust(['DE'], ds.blocs)).sanctions.light).toBe('bad');
    expect(evaluate(view, expandTrust(['CH'], ds.blocs)).sanctions.light).toBe('partial');
  });

  it('an org confirmed on one path is not reported as presumed because of another', () => {
    const owned = (id: string, certainty?: 'presumed'): Org => ({
      ...org(id, 'DE'),
      owners: [{ org: 'bad', ...(certainty && { certainty }), sources: src }],
    });
    const bad = { ...org('bad', 'RU'), sanctions: [{ regime: 'eu', sources: src }] };
    const p = product({ dependencies: [{ org: 'host', role: 'hosting', data: 'content' }] });
    for (const orgs of [
      [owned('op'), owned('host', 'presumed'), bad],
      [owned('op', 'presumed'), owned('host'), bad],
    ]) {
      const ds = dataset(orgs);
      const view = buildView(p, ds);
      expect(view.sanctions).toHaveLength(1);
      expect(view.sanctions[0]?.presumed).toBeUndefined();
      expect(evaluate(view, EU(ds)).sanctions.light).toBe('bad');
    }
    const ds = dataset([owned('op', 'presumed'), owned('host', 'presumed'), bad]);
    expect(evaluate(buildView(p, ds), EU(ds)).sanctions.light).toBe('partial');
  });

  it('UN listings bind every perspective', () => {
    const ds = dataset([listed('un')]);
    const view = buildView(product({}), ds);
    expect(evaluate(view, US(ds)).sanctions.light).toBe('bad');
    expect(evaluate(view, EU(ds)).sanctions.light).toBe('bad');
  });

  it('owners and data-holding dependencies count, payment-only dependencies do not', () => {
    const ds = dataset([
      { ...org('op', 'DE'), owners: [{ org: 'parent' }] },
      { ...org('parent', 'RU'), sanctions: [{ regime: 'eu', sources: src }] },
      { ...org('host', 'RU'), sanctions: [{ regime: 'eu', sources: src }] },
      { ...org('pay', 'RU'), sanctions: [{ regime: 'eu', sources: src }] },
    ]);
    const view = buildView(
      product({
        dependencies: [
          { org: 'host', role: 'hosting', data: 'content' },
          { org: 'pay', role: 'payments', data: 'none' },
        ],
      }),
      ds,
    );
    expect(view.sanctions.map((h) => `${h.org.id}:${h.role}`)).toEqual(['parent:owner', 'host:dependency']);
  });

  it('a binding sanction sorts last', () => {
    const ds = dataset([listed('eu'), org('clean', 'US')]);
    const bad = sortScore(evaluate(buildView(product({}), ds), EU(ds)));
    const foreign = sortScore(evaluate(buildView(product({ operator: 'clean' }), ds), EU(ds)));
    expect(bad).toBeLessThan(foreign);
  });

  it('a restriction listing is partial even under your own jurisdiction, and never outranks a sanction', () => {
    const ds = dataset([{ ...org('op', 'CN'), restrictions: [{ regime: 'us-fcc', sources: src }] }]);
    const view = buildView(product({}), ds);
    expect(view.sanctions.map((h) => h.kind)).toEqual(['restriction']);
    const us = evaluate(view, US(ds)).sanctions;
    expect(us.light).toBe('partial');
    expect(us.reason).toContain('Restricted under your own jurisdiction');
    expect(evaluate(view, EU(ds)).sanctions.reason).toContain('Restricted elsewhere');
  });

  it('a sanction stays bad when the org is also restricted', () => {
    const ds = dataset([{ ...listed('eu'), restrictions: [{ regime: 'us-fcc', sources: src }] }]);
    const verdict = evaluate(buildView(product({}), ds), EU(ds)).sanctions;
    expect(verdict.light).toBe('bad');
    expect(verdict.reason).toContain('Restricted elsewhere');
  });

  it('keeps sanctions and restriction lists in their own fields', () => {
    const ds = dataset([
      {
        ...org('op', 'RU'),
        sanctions: [{ regime: 'us-fcc', sources: src }],
        restrictions: [{ regime: 'eu', sources: src }],
      },
    ]);
    const messages = checkDataset(ds).map((i) => i.message);
    expect(messages).toContain('"us-fcc" is a restriction list: record it under restrictions');
    expect(messages).toContain('"eu" is a sanctions regime: record it under sanctions');
  });

  it('flags unknown regimes', () => {
    const ds = dataset([listed('nope')]);
    expect(checkDataset(ds).map((i) => i.message)).toContain('unknown sanctions regime "nope"');
  });
});

describe('register entries', () => {
  const entry = { scheme: 'plain', service: 'P Cloud', scope: 'product' as const, sources: src };
  const issues = (assurance: Product['assurance']) =>
    checkDataset(dataset([org('op', 'DE')], [product({ assurance })]), new Date('2026-12-20T12:00:00Z'));

  it('accepts valid entries', () => {
    expect(
      issues([
        { ...entry, since: '2026-01-01', until: '2026-12-20' },
        { ...entry, scheme: 'tiered', level: 'High' },
        { ...entry, service: 'Other', until: '2026-01-01', renewal_pending: true },
      ]),
    ).toEqual([]);
  });

  it('flags unknown schemes, wrong or missing levels, duplicates and reversed dates', () => {
    const messages = issues([
      { ...entry, scheme: 'nope' },
      { ...entry, level: 'High' },
      { ...entry },
      { ...entry, scheme: 'tiered' },
      { ...entry, scheme: 'tiered', service: 'B', level: 'Medium' },
      { ...entry, service: 'C', since: '2026-02-01', until: '2026-01-01', renewal_pending: true },
    ]).map((i) => i.message);
    expect(messages).toEqual([
      'unknown assurance scheme "nope"',
      '"High" is not a level of assurance scheme "plain"',
      'plain entry "P Cloud" is recorded twice',
      'tiered entry "P Cloud" needs a level',
      '"Medium" is not a level of assurance scheme "tiered"',
      'plain entry "C" ends before it starts',
    ]);
  });

  it('needs a type or the audited period for schemes without a register, and audited only there', () => {
    const audit = { ...entry, scheme: 'audit', level: 'Type 2' };
    expect(issues([{ ...audit, audited: { from: '2026-01-01', to: '2026-06-30', report: '2026-09-01' } }])).toEqual([]);
    expect(issues([{ ...audit, service: 'T1', level: 'Type 1', audited: { to: '2026-06-30' } }])).toEqual([]);
    // The type may be left out when the provider does not state it.
    expect(issues([{ ...entry, scheme: 'audit', audited: { from: '2026-01-01', to: '2026-06-30' } }])).toEqual([]);
    // The period may be left out when the provider states only the type.
    expect(issues([audit])).toEqual([]);
    expect(
      issues([
        { ...entry, scheme: 'audit' },
        { ...entry, service: 'B', audited: { to: '2026-06-30' } },
        { ...audit, service: 'C', audited: { from: '2026-07-01', to: '2026-06-30' } },
      ]).map((i) => i.message),
    ).toEqual([
      'audit entry "P Cloud" needs a type or the audited period: the scheme has no register',
      'plain entry "B": audited is only for schemes without a register',
      'audit entry "C" has an audited period that ends before it starts',
    ]);
  });

  it('warns when the audited period ended long ago', () => {
    const old = { ...entry, scheme: 'audit', level: 'Type 2', audited: { from: '2024-01-01', to: '2025-06-01' } };
    expect(issues([old])).toMatchObject([{ level: 'warning' }]);
  });

  it('warns once an entry has ended', () => {
    expect(issues([{ ...entry, until: '2026-12-19' }])).toMatchObject([{ level: 'warning' }]);
  });

  it('never changes a verdict or the date of the record', () => {
    const ds = dataset([org('op', 'US')]);
    const dated = [{ url: 'https://example.org/register', updated_at: '2026-12-20' }];
    const plain = buildView(product({}), ds);
    const listed = buildView(product({ assurance: [{ ...entry, sources: dated }] }), ds);
    expect(evaluate(listed, EU(ds))).toEqual(evaluate(plain, EU(ds)));
    expect(listed.checked).toBe(plain.checked);
  });
});

describe('legal reach', () => {
  it('EU subsidiary of a US parent is reachable by the CLOUD Act even with EU hosting', () => {
    const ds = dataset([org('op', 'IE', 'parent'), org('parent', 'US')]);
    const view = buildView(product({ hosting: ['IE'] }), ds);
    const cloud = view.reaches.find((r) => r.law === 'cloud')!;
    expect(cloud.via).toBe('operator');
    expect(cloud.path.map((s) => s.id)).toEqual(['p', 'op', 'parent', 'cloud']);

    const e = evaluate(view, EU(ds));
    expect(e.data.light).toBe('good');
    expect(e.ownership.light).toBe('bad');
    expect(e.legal.light).toBe('bad');
  });

  it('EU company on US-owned infrastructure gets an indirect reach through the provider', () => {
    const ds = dataset([org('op', 'DE'), org('aws', 'US', 'amazon'), org('amazon', 'US')]);
    const view = buildView(
      product({ hosting: ['DE'], dependencies: [{ org: 'aws', role: 'hosting', data: 'content' }] }),
      ds,
    );
    const reach = view.reaches.find((r) => r.law === 'cloud')!;
    expect(reach).toMatchObject({ via: 'dependency', strength: 'indirect', exposes: 'content' });
    expect(reach.path.map((s) => s.id)).toEqual(['p', 'aws', 'cloud']);
    expect(evaluate(view, EU(ds)).legal.light).toBe('bad');
  });

  it('end-to-end encryption reduces exposure to metadata', () => {
    const ds = dataset([org('op', 'US')]);
    const view = buildView(product({ encryption: 'e2e', hosting: ['US'] }), ds);
    expect(view.reaches.every((r) => r.exposes === 'metadata')).toBe(true);
    expect(evaluate(view, EU(ds)).legal.light).toBe('partial');
  });

  it('a provider used in several roles counts with its widest access, in any order', () => {
    const ds = dataset([org('op', 'DE'), org('g', 'US')]);
    const deps: Product['dependencies'] = [
      { org: 'g', role: 'analytics', data: 'metadata' },
      { org: 'g', role: 'hosting', data: 'content' },
    ];
    for (const dependencies of [deps, deps.toReversed()]) {
      const view = buildView(product({ dependencies }), ds);
      expect(view.reaches.filter((r) => r.law === 'cloud').map((r) => r.exposes)).toEqual(['content']);
      expect(evaluate(view, EU(ds)).legal.light).toBe('bad');
    }
  });

  it('dependencies without data access add no reach', () => {
    const ds = dataset([org('op', 'DE'), org('pay', 'US')]);
    const view = buildView(product({ dependencies: [{ org: 'pay', role: 'payments', data: 'none' }] }), ds);
    expect(view.reaches.some((r) => r.law === 'cloud')).toBe(false);
  });

  it('location-based laws apply to where data is stored', () => {
    const ds = dataset([org('op', 'CH')]);
    const view = buildView(product({ hosting: ['GB'] }), ds);
    expect(view.reaches.map((r) => `${r.law}:${r.via}`)).toEqual(['ipa:hosting']);
  });

  it('self-hosted software only carries vendor (supply) exposure', () => {
    const ds = dataset([org('op', 'US')]);
    const view = buildView(product({ kind: 'software', open_source: 'full', self_hostable: true }), ds);
    expect(view.reaches[0]).toMatchObject({ via: 'vendor', exposes: 'software-supply' });
    const e = evaluate(view, EU(ds));
    expect(e.data.light).toBe('self');
    expect(e.legal.light).toBe('partial');
    expect(e.exit.light).toBe('good');
  });
});

describe('self-hosting and region choice', () => {
  it('fully open source software softens a foreign vendor to partial, but still names the owner', () => {
    const ds = dataset([org('op', 'US')]);
    const open = evaluate(
      buildView(product({ kind: 'software', open_source: 'full', self_hostable: true }), ds),
      EU(ds),
    );
    expect(open.ownership).toMatchObject({ light: 'partial' });
    expect(open.ownership.reason).toContain('op (US)');
    const closed = evaluate(
      buildView(product({ kind: 'software', open_source: 'open-core', self_hostable: true }), ds),
      EU(ds),
    );
    expect(closed.ownership.light).toBe('bad');
    expect(closed.exit).toMatchObject({ light: 'partial', reason: 'Self-hostable, but parts are proprietary' });
  });

  it('ranks self-hosting above SaaS in the exit score', () => {
    const ds = dataset([org('op', 'DE')]);
    const score = (over: Partial<Product>) => evaluate(buildView(product(over), ds), EU(ds)).exitScore;
    const full = score({ kind: 'software', open_source: 'full', self_hostable: true });
    const proprietarySelfHosted = score({ kind: 'software', open_source: 'none', self_hostable: true });
    const openSaas = score({ open_source: 'full' });
    const closedSaas = score({});
    expect(full).toBeGreaterThan(proprietarySelfHosted);
    expect(proprietarySelfHosted).toBeGreaterThan(openSaas);
    expect(openSaas).toBeGreaterThan(closedSaas);
  });

  it('software that syncs data to a foreign cloud is not "you decide"', () => {
    const ds = dataset([org('op', 'US'), org('cloud', 'US')]);
    const view = buildView(
      product({
        kind: 'software',
        self_hostable: true,
        dependencies: [{ org: 'cloud', role: 'sync', data: 'content' }],
      }),
      ds,
    );
    const e = evaluate(view, EU(ds));
    expect(e.data.light).toBe('partial');
    expect(e.legal.light).toBe('bad');
  });

  it('a presumed foreign owner of a sync provider is named as unconfirmed', () => {
    const ds = dataset([
      org('op', 'DE'),
      { ...org('cloud', 'DE'), owners: [{ org: 'pe', certainty: 'presumed', sources: src }] },
      org('pe', 'US'),
    ]);
    const { data } = evaluate(
      buildView(
        product({
          kind: 'software',
          self_hostable: true,
          dependencies: [{ org: 'cloud', role: 'sync', data: 'content' }],
        }),
        ds,
      ),
      EU(ds),
    );
    expect(data.light).toBe('unknown');
    expect(data.reason).toContain('cloud, presumably controlled by pe (US) (not confirmed)');
  });

  it('a foreign provider that receives no data does not count against software you host', () => {
    const ds = dataset([org('op', 'DE'), org('pay', 'US')]);
    const dependencies: Product['dependencies'] = [{ org: 'pay', role: 'payments', data: 'none' }];
    const view = buildView(product({ kind: 'software', self_hostable: true, dependencies }), ds);
    expect(evaluate(view, EU(ds)).data).toEqual({ light: 'self', reason: 'You run it: data is where you host it' });
  });

  it('judges an installed app that is not self-hostable by where its vendor stores data', () => {
    const ds = dataset([org('op', 'DE')]);
    const app = (hosting: string[]) => evaluate(buildView(product({ kind: 'software', hosting }), ds), EU(ds));
    expect(app([]).data.light).toBe('unknown');
    expect(app([]).legal.light).toBe('unknown');
    expect(app(['DE']).data.light).toBe('good');
    expect(app(['US']).data.light).toBe('bad');
  });

  it('does not call installed software a service', () => {
    const ds = dataset([org('op', 'DE')]);
    for (const open_source of ['full', 'clients', 'none'] as const)
      for (const data_export of ['open-format', 'unknown', 'none'] as const) {
        const { exit } = evaluate(buildView(product({ kind: 'software', open_source, data_export }), ds), EU(ds));
        expect(exit.reason).toContain('not self-hostable');
        expect(exit.reason.toLowerCase()).not.toContain('service');
      }
  });

  it('customer-chosen regions: data can stay inside, but control-based laws still apply', () => {
    const ds = dataset([org('op', 'US')]);
    const view = buildView(product({ hosting: ['US', 'DE', 'GB'], hosting_mode: 'customer-choice' }), ds);
    expect(view.reaches.some((r) => r.via === 'hosting')).toBe(false);
    const e = evaluate(view, EU(ds));
    expect(e.data).toMatchObject({ light: 'good' });
    expect(e.data.reason).toContain('DE');
    expect(e.legal.light).toBe('bad');
    expect(evaluate(view, expandTrust(['CH'], ds.blocs)).data.light).toBe('bad');
  });
});

describe('perspectives', () => {
  it('the same facts give opposite verdicts from EU and US perspectives', () => {
    const ds = dataset([org('op', 'DE')]);
    const view = buildView(product({ hosting: ['DE'] }), ds);
    const eu = evaluate(view, EU(ds));
    const us = evaluate(view, US(ds));
    expect([eu.operations.light, eu.data.light, eu.legal.light]).toEqual(['good', 'good', 'good']);
    expect([us.operations.light, us.data.light, us.legal.light]).toEqual(['bad', 'bad', 'bad']);
    expect(us.foreignReaches.map((r) => r.law)).toContain('eev');
  });

  it('trusting a single member state does not trust EU-level law', () => {
    const ds = dataset([org('op', 'DE')]);
    const view = buildView(product({ hosting: ['DE'] }), ds);
    const de = evaluate(view, expandTrust(['DE'], ds.blocs));
    expect(de.operations.light).toBe('good');
    expect(de.legal.light).toBe('bad');
  });

  it('trusting all members of a bloc trusts the bloc', () => {
    const ds = dataset([]);
    expect(expandTrust(['DE', 'FR', 'IE'], ds.blocs).codes.has('EU')).toBe(true);
  });
});

describe('dataset checks', () => {
  it('reports broken references and cycles', () => {
    const ds = dataset(
      [org('a', 'DE', 'b'), org('b', 'XX', 'a')],
      [product({ operator: 'missing', categories: ['nope'], hosting: ['ZZ'] })],
    );
    const messages = checkDataset(ds).map((i) => i.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        'unknown country "XX"',
        expect.stringContaining('ownership cycle'),
        'operator "missing" does not exist',
        'unknown category "nope"',
        'unknown hosting country or bloc "ZZ"',
      ]),
    );
  });

  it('requires the categories of a typed tool to be those of its types, in order', () => {
    const errors = (categories: string[], types: string[]) => {
      const ds = dataset([org('op', 'DE')], [product({ categories, types })]);
      ds.categories.push({ id: 'web', group: 'communication', name: 'Web' });
      ds.toolTypes = [
        { id: 'mailbox', category: 'email', name: 'Mailbox' },
        { id: 'newsletter', category: 'email', name: 'Newsletter' },
        { id: 'site', category: 'web', name: 'Site' },
      ];
      return checkDataset(ds).filter((i) => i.message.startsWith('categories must be')).length;
    };
    expect(errors(['email', 'web'], ['mailbox', 'site', 'newsletter'])).toBe(0);
    expect(errors(['email', 'web'], ['mailbox'])).toBe(1);
    expect(errors(['email'], ['mailbox', 'site'])).toBe(1);
    expect(errors(['web', 'email'], ['mailbox', 'site'])).toBe(1);
  });

  it('flags stale sources', () => {
    const ds = dataset([{ ...org('a', 'DE'), sources: [{ url: 'https://x.org', updated_at: '2020-01-01' }] }]);
    expect(checkDataset(ds, new Date('2026-11-25'))[0]).toMatchObject({ level: 'warning' });
  });

  it('accepts a date that is already today in some timezone', () => {
    const at = (updated_at: string) =>
      checkDataset(
        dataset([{ ...org('a', 'DE'), sources: [{ url: 'https://x.org', updated_at }] }]),
        new Date('2026-12-17T23:30:00Z'),
      );
    expect(at('2026-12-18')).toEqual([]);
    expect(at('2026-12-19')[0]).toMatchObject({
      level: 'error',
      message: 'updated_at date 2026-12-19 is in the future',
    });
  });

  it('the real dataset has no errors', () => {
    expect(checkDataset(loadDataset()).filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe('hosting given only as a bloc', () => {
  const ds = dataset([org('op', 'US')]);
  const view = (hosting: string[], mode?: Product['hosting_mode']) =>
    buildView(product({ hosting, ...(mode && { hosting_mode: mode }) }), ds);

  it('EU hosting is inside the trust of an EU perspective, outside a US one', () => {
    expect(evaluate(view(['EU']), EU(ds)).data.light).toBe('good');
    expect(evaluate(view(['EU']), US(ds)).data.light).toBe('bad');
    expect(evaluate(view(['EU', 'US'], 'customer-choice'), EU(ds)).data.light).toBe('good');
  });

  it('EU hosting is not judged as outside the trust of a member state', () => {
    const data = (hosting: string[], mode?: Product['hosting_mode']) =>
      evaluate(view(hosting, mode), expandTrust(['DE'], ds.blocs)).data.light;
    expect(data(['EU'])).toBe('unknown');
    expect(data(['DE', 'EU'])).toBe('partial');
    expect(data(['EU', 'US'])).toBe('partial');
    expect(data(['US'])).toBe('bad');
    expect(data(['EU', 'US'], 'customer-choice')).toBe('unknown');
    expect(data(['DE', 'EU'], 'customer-choice')).toBe('good');
  });

  it('EU hosting triggers EU location laws, not those of other countries', () => {
    const laws = view(['EU'])
      .reaches.filter((r) => r.via === 'hosting')
      .map((r) => r.law);
    expect(laws).toEqual(['eev']);
  });

  it('validation accepts a bloc code as hosting', () => {
    const errors = checkDataset(dataset([org('op', 'US')], [product({ hosting: ['EU'] })])).filter(
      (i) => i.level === 'error',
    );
    expect(errors.filter((e) => e.message.includes('hosting'))).toEqual([]);
  });
});

describe('dependency concentration', () => {
  const ds = dataset(
    [
      org('aws', 'US', 'amazon'),
      org('amazon', 'US'),
      org('zendesk', 'US', 'pe'),
      org('pe', 'US'),
      org('op', 'DE'),
      { ...org('op2', 'DE'), owners: [{ org: 'pe', certainty: 'presumed', sources: src }] },
    ],
    [
      product({
        id: 'a',
        operator: 'op',
        dependencies: [
          { org: 'aws', role: 'hosting', data: 'content' },
          { org: 'aws', role: 'email-delivery', data: 'metadata' },
          { org: 'zendesk', role: 'support', data: 'content' },
        ],
      }),
      product({ id: 'b', operator: 'aws' }),
      product({ id: 'c', operator: 'op2' }),
      product({ id: 'd', operator: 'zendesk' }),
    ],
  );

  it('counts providers as the tools name them, with owners as context only', () => {
    const p = [...providers(ds), ...providers(ds, BACK_OFFICE_ROLES)];
    expect(providers(ds).map((x) => x.org.id)).toEqual(['aws']);
    expect(providers(ds, BACK_OFFICE_ROLES).map((x) => x.org.id)).toEqual(['zendesk']);
    const aws = p.find((x) => x.org.id === 'aws')!;
    expect([...aws.tools]).toEqual(['a']);
    expect([...aws.content]).toEqual(['a']);
    expect(aws.owners.map((o) => o.id)).toEqual(['amazon']);
    expect(p.find((x) => x.org.id === 'zendesk')!.owners.map((o) => o.id)).toEqual(['pe']);
  });

  it('counts own tools at the top of the confirmed ownership chain', () => {
    const o = owners(ds);
    expect([...o.find((x) => x.org.id === 'amazon')!.tools]).toEqual(['b']);
    expect([...o.find((x) => x.org.id === 'pe')!.tools]).toEqual(['d']);
    expect([...o.find((x) => x.org.id === 'op2')!.tools]).toEqual(['c']);
  });
});

describe('undocumented operator or country', () => {
  const lights = (orgs: Org[], over: Partial<Product>) => {
    const p = product({ hosting: ['DE'], ...over });
    const ds = dataset(orgs, [p]);
    const e = evaluate(buildView(p, ds), EU(ds));
    return {
      ownership: e.ownership.light,
      operations: e.operations.light,
      legal: e.legal.light,
      sanctions: e.sanctions.light,
    };
  };

  it('never scores a missing operator as good', () => {
    expect(lights([], { operator: undefined })).toEqual({
      ownership: 'unknown',
      operations: 'unknown',
      legal: 'unknown',
      sanctions: 'unknown',
    });
  });

  it('does not list a missing operator as out of foreign reach', () => {
    const ds = dataset([org('op', 'DE')]);
    const passes = (operator?: string) =>
      contentOutOfReach(evaluate(buildView(product({ operator, hosting: ['DE'] }), ds), EU(ds)));
    expect([passes('op'), passes(undefined)]).toEqual([true, false]);
  });

  it('never scores legal reach as good without a storage location, unless you host the tool', () => {
    expect(lights([org('op', 'DE')], { hosting: [] }).legal).toBe('unknown');
    expect(lights([org('op', 'DE')], {}).legal).toBe('good');
    expect(lights([org('op', 'DE')], { kind: 'software', self_hostable: true, hosting: [] }).legal).toBe('good');
    // A known foreign law still counts.
    expect(lights([org('op', 'US')], { hosting: [] }).legal).toBe('bad');
  });

  it('never scores a missing country as good', () => {
    const l = lights([org('op', undefined)], {});
    expect([l.ownership, l.operations, l.legal]).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it('keeps ownership and legal reach unknown when only the parent has no country', () => {
    const l = lights([org('op', 'DE', 'top'), org('top', undefined)], {});
    expect([l.ownership, l.operations, l.legal]).toEqual(['unknown', 'good', 'unknown']);
  });

  it('still reports a known foreign owner above an operator without a country', () => {
    const l = lights([org('op', undefined, 'top'), org('top', 'US')], {});
    expect([l.ownership, l.operations, l.legal]).toEqual(['bad', 'unknown', 'bad']);
  });

  it('requires notes explaining the gap', () => {
    const messages = (orgs: Org[], p: Product) =>
      checkDataset(dataset(orgs, [p]))
        .map((i) => i.message)
        .join('\n');
    expect(messages([org('op', undefined)], product({}))).toContain('org without a country needs notes');
    expect(messages([], product({ operator: undefined }))).toContain('product without an operator needs notes');
    expect(messages([], product({ operator: undefined, notes: 'x' }))).not.toContain('needs notes');
  });
});

describe('add-ons', () => {
  const platform = product({ id: 'shop', name: 'Shop', operator: 'pl' });
  const addon = (over: Partial<Product> = {}) => product({ id: 'app', name: 'App', extends: ['shop'], ...over });
  const messages = (...products: Product[]) =>
    checkDataset(dataset([org('op', 'DE'), org('pl', 'US')], products)).map((i) => i.message);

  it('resolves the platforms it extends', () => {
    const ds = dataset([org('op', 'DE'), org('pl', 'US')], [platform]);
    expect(buildView(addon(), ds).hosts).toEqual([{ id: 'shop', name: 'Shop' }]);
    expect(buildView(platform, ds).hosts).toBeUndefined();
  });

  it("keeps the platform's exposure out of the add-on's own verdicts", () => {
    const ds = dataset([org('op', 'DE'), org('pl', 'US')], [platform]);
    const own = evaluate(buildView(product({ id: 'app' }), ds), EU(ds));
    expect(evaluate(buildView(addon(), ds), EU(ds))).toEqual(own);
  });

  it('validation rejects unknown platforms, itself and add-ons of add-ons', () => {
    expect(messages(addon({ extends: ['nope'] }))).toContain('extended product "nope" does not exist');
    expect(messages(platform, addon({ extends: ['app'] }))).toContain('a product cannot extend itself');
    expect(messages(platform, addon(), product({ id: 'x', extends: ['app'] }))).toContain(
      '"app" is itself an add-on: extend the platform instead',
    );
    expect(messages(platform, addon())).toEqual([]);
  });

  it('cards label the add-on and make the platform searchable', () => {
    const ds = dataset([org('op', 'DE'), org('pl', 'US')], [platform]);
    const card = cardData(buildView(addon(), ds));
    expect(card.extends).toEqual(['Shop']);
    expect(card.search).toContain('shop');
    const ctx = { countryName: (c: string) => c, categoryName: (c: string) => c };
    expect(cardHtml(card, ctx)).toContain('<p class="card-addon">Add-on for Shop</p>');
    expect(cardHtml(cardData(buildView(platform, ds)), ctx)).not.toContain('card-addon');
  });

  it('names several platforms in one label', () => {
    expect(addonLabel(['WordPress'])).toBe('Add-on for WordPress');
    expect(addonLabel(['Shopify', 'BigCommerce'])).toBe('Add-on for Shopify and BigCommerce');
    expect(addonLabel(['A', 'B', 'C'])).toBe('Add-on for A, B and C');
  });
});
