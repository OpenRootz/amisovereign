import { describe, expect, it } from 'vitest';
import { alternativesOf } from '../src/lib/directory-data.ts';
import { answerText, faqJsonLd, toolFaq, type FaqContext } from '../src/lib/faq.ts';
import { buildView } from '../src/lib/graph.ts';
import { loadDataset } from '../src/lib/load.ts';
import type { Dataset, Dependency, Org, Product, ProductView } from '../src/lib/types.ts';
import { allViews } from '../src/lib/views.ts';

const real = loadDataset();
const src = [{ url: 'https://example.org' }];
const org = (id: string, name: string, country?: string, owners: Org['owners'] = []): Org => ({
  id,
  name,
  ...(country ? { country } : {}),
  owners,
  sources: src,
});
const orgs = [
  org('de', 'Acme GmbH', 'DE'),
  org('us', 'Big Inc.', 'US'),
  org('ch', 'Alp AG', 'CH'),
  org('nowhere', 'Ghost Ltd.'),
  org('de-of-us', 'Tochter GmbH', 'DE', [{ org: 'us' }]),
  org('de-maybe-us', 'Vielleicht GmbH', 'DE', [{ org: 'us', certainty: 'presumed', sources: src }]),
  org('de-host', 'Host GmbH', 'DE'),
];
const ds: Dataset = { ...real, orgs: Object.fromEntries(orgs.map((o) => [o.id, o])), products: {} };

const host = (id: string, data: Dependency['data'] = 'content'): Dependency => ({ org: id, role: 'hosting', data });
const product = (over: Partial<Product>): Product => ({
  id: 'p',
  name: 'Tool',
  categories: ['email'],
  kind: 'service',
  operator: 'de',
  website: 'https://example.org',
  hosting: ['DE'],
  dependencies: [host('de-host')],
  encryption: 'at-rest',
  open_source: 'none',
  self_hostable: false,
  data_export: 'unknown',
  sources: src,
  ...over,
});
const software: Partial<Product> = {
  kind: 'software',
  hosting: [],
  dependencies: [],
  self_hostable: true,
  open_source: 'full',
};

const context = (over: Partial<FaqContext> = {}): FaqContext => ({
  blocs: ds.blocs,
  countryName: (c) => ds.countries[c] ?? ds.blocs[c]?.name ?? c,
  lawCount: 8,
  related: [],
  peers: [],
  ...over,
});
const faq = (over: Partial<Product>, ctx: Partial<FaqContext> = {}) => {
  const items = toolFaq(buildView(product(over), ds), context(ctx));
  return Object.fromEntries(items.map((i) => [i.id, { lead: i.lead, text: answerText(i) }]));
};

describe('sovereign for the EU / the US', () => {
  it('says yes only when every check is inside and nothing is missing', () => {
    expect(faq({})['sovereign-eu']!.lead).toBe('Yes, as far as documented.');
    expect(faq({})['sovereign-us']!.lead).toBe('No.');
  });

  it.each([
    ['operator', { operator: undefined }, 'No source names the operator.'],
    ['operator country', { operator: 'nowhere' }, 'country not documented'],
    ['storage', { hosting: [] }, 'Where it stores data is not documented.'],
    ['providers', { dependencies: [] }, 'Its infrastructure providers are not documented.'],
    ['hosting provider', { dependencies: [{ ...host('de'), role: 'support' as const }] }, 'No hosting provider is'],
    ['provider country', { dependencies: [host('nowhere')] }, 'No country is documented for Ghost Ltd.'],
    ['owner', { operator: 'de-maybe-us' }, 'do not confirm it'],
  ])('never turns an undocumented %s into a yes or a no', (_, over, gap) => {
    const { lead, text } = faq(over)['sovereign-eu']!;
    expect(lead).toBe('Not clear from the documented facts.');
    expect(text).toContain(gap);
  });

  it('says no when the operator or a confirmed owner is outside, even with a region inside', () => {
    const { lead, text } = faq({ operator: 'de-of-us', hosting_mode: 'customer-choice' })['sovereign-eu']!;
    expect(lead).toBe('No.');
    expect(text).toContain('ultimately controlled by Big Inc. (United States of America)');
    expect(text).toContain('does not change who controls it');
  });

  it('says only in part when a provider brings in foreign law, and names the provider', () => {
    const { lead, text } = faq({ dependencies: [host('us')] })['sovereign-eu']!;
    expect(lead).toBe('Only in part.');
    expect(text).toContain('US CLOUD Act and US FISA 702, through its provider Big Inc. (US).');
  });

  it('makes a yes depend on the region when the customer picks it', () => {
    const { lead } = faq({ hosting: ['DE', 'US'], hosting_mode: 'customer-choice' })['sovereign-eu']!;
    expect(lead).toBe('Yes, as far as documented, if you choose a region in the EU.');
  });

  it('judges open source software you host by more than its developer', () => {
    const { lead, text } = faq({ ...software, operator: 'us' })['sovereign-eu']!;
    expect(lead).toBe('Only in part.');
    expect(text).toContain('you can run it without the developer');
  });

  it('does not treat installed software that needs its vendor as yours to host', () => {
    const { lead, text } = faq({ ...software, self_hostable: false })['sovereign-eu']!;
    expect(lead).toBe('Not clear from the documented facts.');
    expect(text).not.toContain('You host it');
  });

  it('says that an add-on is judged without its platform', () => {
    const view: ProductView = { ...buildView(product({}), ds), hosts: [{ id: 'shop', name: 'Shop' }] };
    expect(answerText(toolFaq(view, context())[0]!)).toContain('it runs inside Shop');
  });
});

describe('authorities', () => {
  const ask = (over: Partial<Product>) => faq(over)['authorities']!;
  const swiss = { operator: 'ch', hosting: ['CH'], dependencies: [host('ch')] };

  it('names the laws of every jurisdiction with their path', () => {
    const { lead, text } = ask({ operator: 'de-of-us' });
    expect(lead).toBe('Yes, possibly, including content.');
    expect(text).toContain('US CLOUD Act and US FISA 702 can apply to its owner Big Inc. (US).');
    expect(text).toContain('EU e-Evidence Regulation can apply to its operator Tochter GmbH (DE)');
    expect(text).toContain('data stored in Germany');
  });

  it('says what encryption changes', () => {
    expect(ask({ encryption: 'unknown' }).text).toContain('no end-to-end encryption is documented');
    expect(ask({ encryption: 'e2e' }).lead).toBe('Metadata only, as far as documented.');
  });

  it('marks a path through an unconfirmed owner as possible', () => {
    expect(ask({ operator: 'de-maybe-us' }).text).toContain('would apply to its owner Big Inc. (US).');
    const maybe = { ...org('ch-maybe-us', 'Evtl AG', 'CH', [{ org: 'us', certainty: 'presumed', sources: src }]) };
    const data = { ...ds, orgs: { ...ds.orgs, [maybe.id]: maybe } };
    const view = buildView(product({ ...swiss, operator: maybe.id }), data);
    expect(toolFaq(view, context()).find((i) => i.id === 'authorities')!.lead).toBe('Possibly, but not confirmed.');
  });

  it('keeps a possible path to content beside a confirmed one to metadata', () => {
    const over = { ...swiss, operator: 'ch', dependencies: [host('us', 'metadata'), host('maybe')] };
    const data = {
      ...ds,
      orgs: {
        ...ds.orgs,
        maybe: org('maybe', 'Evtl AG', 'CH', [{ org: 'us', certainty: 'presumed', sources: src }]),
      },
    };
    const [eu, , ask] = toolFaq(buildView(product(over), data), context());
    expect(ask!.lead).toBe('Metadata, and possibly content.');
    expect(answerText(ask!)).toContain('For content: US CLOUD Act and US FISA 702 would apply to Big Inc. (US), owner');
    expect(answerText(eu!)).toContain(
      'US CLOUD Act and US FISA 702 may reach its content through an unconfirmed owner.',
    );
  });

  it('does not state the country of an unconfirmed owner as fact', () => {
    const kr = org('kr', 'Seoul Corp.', 'KR');
    const maybe = org('ch-maybe-kr', 'Evtl AG', 'CH', [{ org: 'kr', certainty: 'presumed', sources: src }]);
    const data = { ...ds, orgs: { ...ds.orgs, kr, [maybe.id]: maybe } };
    const text = answerText(toolFaq(buildView(product({ ...swiss, operator: maybe.id }), data), context())[2]!);
    expect(text).toContain('authorities in Switzerland, where');
    expect(text).toContain('Sources point to Seoul Corp. (South Korea) as owner but do not confirm it.');
  });

  it('never reads as a no where no recorded law applies', () => {
    const { lead, text } = ask(swiss);
    expect(lead).toBe('No path is documented under the laws recorded here.');
    expect(text).toContain('That does not rule it out: authorities in Switzerland');
    expect(ask({ ...swiss, hosting: [] }).text).toContain('Where it stores data is not documented.');
    for (const operator of [undefined, 'nowhere'])
      expect(ask({ ...swiss, operator }).lead).toBe('Not clear from the documented facts.');
  });

  it('warns that the chosen region brings its own laws', () => {
    expect(ask({ ...swiss, hosting: ['CH', 'US'], hosting_mode: 'customer-choice' }).text).toContain(
      'Laws of the region you choose',
    );
  });

  it('keeps the developer of software you host apart from your data', () => {
    expect(ask({ ...software, operator: 'us' }).lead).toMatch(/^No path to your data is documented, but laws/);
  });
});

describe('storage country and self-hosting', () => {
  const country = (over: Partial<Product>) => faq(over)['storage-country']!;

  it('tells a documented choice from a documented location and from nothing', () => {
    expect(country({ hosting: ['DE', 'US'], hosting_mode: 'customer-choice' }).lead).toBe('Yes.');
    expect(country({ hosting: ['US'], hosting_mode: 'customer-choice' }).lead).toContain('only one country');
    expect(country({}).lead).toBe('No choice is documented.');
    expect(country({ hosting: [] }).lead).toBe('Not documented.');
    expect(country({ ...software }).lead).toBe('You host it, so you decide.');
    expect(country({ ...software, dependencies: [host('us')] }).text).toContain('also sends data to Big Inc., which');
  });

  it('answers self-hosting by licence, and never says it is impossible', () => {
    expect(faq({ ...software, license: 'MIT' })['self-host']!.text).toMatch(/^Yes\. It is fully open source \(MIT\)/);
    expect(faq({ ...software, open_source: 'none' })['self-host']!.lead).toBe('Yes, with limits.');
    expect(faq({})['self-host']!.text).toContain('That does not rule one out.');
    const related = [product({ ...software, id: 'own', name: 'Own Tool' })];
    expect(faq({}, { related })['self-host']!.text).toContain('You can host Own Tool yourself.');
  });
});

describe('alternatives based in the EU / the US', () => {
  const peer = (id: string, over: Partial<Product> = {}) => {
    const view = buildView(product({ id, name: id, ...over }), ds);
    return { id, name: id, kind: view.product.kind, view };
  };

  it('lists only tools documented as meeting the rule, each once', () => {
    const peers = [
      peer('fits'),
      peer('fits'),
      peer('p'),
      peer('american', { operator: 'us' }),
      peer('unknown-storage', { hosting: [] }),
      peer('unknown-operator', { operator: undefined }),
      peer('presumed', { operator: 'de-maybe-us' }),
    ];
    const { lead, text } = faq({}, { peers })['eu-alternatives']!;
    expect(lead).toBe('One is documented here:');
    expect(text).toContain('here: fits. Of 5 similar tools');
  });

  it('applies the same rule to the US', () => {
    const peers = [
      peer('german'),
      peer('american', { operator: 'us', hosting: ['US'], dependencies: [host('us')] }),
      peer('american-unknown-storage', { operator: 'us', hosting: [], dependencies: [host('us')] }),
    ];
    const { lead, text } = faq({}, { peers })['us-alternatives']!;
    expect(lead).toBe('One is documented here:');
    expect(text).toContain('here: american. Of 3 similar tools');
    expect(text).toContain('owner and operator in the US');
  });

  it('says none is documented, not that there is none', () => {
    expect(faq({}, { peers: [peer('a', { hosting: [] })] })['eu-alternatives']!.lead).toBe('None documented here.');
    expect(faq({})['eu-alternatives']!.lead).toBe('None recorded here.');
  });
});

describe('every tool in the directory', () => {
  const views = allViews();
  const all = Object.values(views).map((view) => ({
    view,
    items: toolFaq(view, {
      ...context(),
      related: (view.product.related ?? []).flatMap((id) => real.products[id] ?? []),
      peers: (view.product.types ?? []).flatMap((t) => alternativesOf(t, views)),
    }),
  }));

  it('gets the same seven questions with clean text', () => {
    for (const { view, items } of all) {
      expect(items.map((i) => i.id)).toEqual([
        'sovereign-eu',
        'sovereign-us',
        'authorities',
        'storage-country',
        'self-host',
        'eu-alternatives',
        'us-alternatives',
      ]);
      for (const i of items)
        expect(answerText(i), view.product.id).not.toMatch(/undefined|\.\.(?: |$)| {2}| [.,](?: |$)/);
    }
  });

  it('gets no yes with an undocumented operator, country, storage location or hosting provider', () => {
    for (const { view, items } of all) {
      const p = view.product;
      const own = p.kind === 'software' && p.self_hostable;
      const gap =
        view.chain.length === 0 ||
        view.chain.some((o) => !o.country) ||
        (!own && (p.hosting.length === 0 || !p.dependencies.some((d) => d.role === 'hosting')));
      if (gap) for (const i of items.slice(0, 2)) expect(i.lead, p.id).not.toMatch(/^Yes/);
    }
  });

  it('never answers no to authorities or self-hosting', () => {
    for (const { view, items } of all)
      for (const i of items.slice(2, 5))
        expect(i.lead, view.product.id).not.toMatch(/^No\b(?! path| choice| self-hosted)/);
  });
});

it('repeats the visible answers in the structured data', () => {
  const items = toolFaq(buildView(product({}), ds), context());
  const data = faqJsonLd('https://amisovereign.org/products/p/', items);
  expect(data['@type']).toBe('FAQPage');
  expect(data.mainEntity.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(
    items.map((i) => [i.question, answerText(i)]),
  );
});
