import { describe, expect, it } from 'vitest';
import {
  companies,
  COMPANY_MIN_TOOLS,
  companyJsonLd,
  companyMarkdown,
  companyPath,
  companySummary,
  companyTitle,
  findCompanies,
  lawsFor,
} from '../src/lib/companies.ts';
import { buildView } from '../src/lib/graph.ts';
import { loadDataset } from '../src/lib/load.ts';
import { MARKDOWN_LIMIT } from '../src/lib/markdown.ts';
import { PROVIDER_MIN_TOOLS, providerOptions } from '../src/lib/provider-filter.ts';
import type { Dataset, Org, Product } from '../src/lib/types.ts';
import { SITE } from '../src/site.ts';

const real = loadDataset();
const src = [{ url: 'https://example.org' }];
const org = (id: string, country: string, over: Partial<Org> = {}): Org => ({
  id,
  name: id,
  country,
  sources: src,
  ...over,
});
const orgs = [
  org('top', 'US'),
  org('sub', 'DE', { owners: [{ org: 'top' }] }),
  org('maybe', 'DE', { owners: [{ org: 'top', certainty: 'presumed', sources: src }] }),
  org('host', 'FR'),
  org('person', 'DE', { kind: 'individual' }),
];
const product = (id: string, operator: string, hosts: string[] = []): Product => ({
  id,
  name: id,
  categories: ['email'],
  kind: 'service',
  operator,
  website: 'https://example.org',
  hosting: [],
  dependencies: hosts.flatMap((h) => [
    { org: h, role: 'cdn' as const, data: 'metadata' as const },
    { org: h, role: 'hosting' as const, data: 'content' as const },
  ]),
  encryption: 'unknown',
  open_source: 'none',
  self_hostable: false,
  data_export: 'unknown',
  sources: src,
});
const ds: Dataset = { ...real, orgs: Object.fromEntries(orgs.map((o) => [o.id, o])), products: {} };
const find = (products: Product[]) =>
  findCompanies(
    ds,
    products.map((p) => buildView(p, ds)),
  );

describe('companies', () => {
  it('tells tools it runs from tools of companies it controls, and leaves out unconfirmed ownership', () => {
    const found = find([product('a', 'top'), product('b', 'sub'), product('c', 'sub'), product('d', 'maybe')]);
    const top = found.find((c) => c.org.id === 'top')!;
    expect(top.runs.map((v) => v.product.id)).toEqual(['a']);
    expect(top.owns.map((v) => v.product.id)).toEqual(['b', 'c']);
    expect(top.total).toBe(3);
  });

  it('counts a provider once per tool, with all its roles and the most data it can access', () => {
    const [host] = find([
      product('a', 'sub', ['host']),
      product('b', 'top', ['host']),
      product('c', 'maybe', ['host']),
    ]);
    expect(host!.org.id).toBe('host');
    expect(host!.total).toBe(3);
    expect(host!.usedBy[0]).toMatchObject({ roles: ['hosting', 'cdn'], data: 'content' });
  });

  it('gives no page to an organisation behind fewer tools, nor to a person', () => {
    expect(find([product('a', 'sub'), product('b', 'sub')])).toEqual([]);
    expect(find(['a', 'b', 'c'].map((id) => product(id, 'person')))).toEqual([]);
  });

  it('names the nearest organisation a law applies through', () => {
    const us = lawsFor(ds.orgs.sub!, ds).find((l) => l.law.id === 'us-cloud-act');
    expect(us?.through.id).toBe('top');
    expect(lawsFor(ds.orgs.maybe!, ds).some((l) => l.law.id === 'us-cloud-act')).toBe(false);
  });
});

describe('company pages', () => {
  const all = companies();

  it('cover every provider the directory can be filtered by', () => {
    expect(COMPANY_MIN_TOOLS).toBeLessThanOrEqual(PROVIDER_MIN_TOOLS);
    for (const { org: o } of providerOptions(real)) expect(companyPath(o.id), o.id).toBe(`/companies/${o.id}/`);
  });

  it('have their own title and a clean summary', () => {
    expect(new Set(all.map(companyTitle)).size).toBe(all.length);
    for (const c of all)
      expect(companySummary(c, real), c.org.id).not.toMatch(/undefined|\.\.(?: |$)| {2}| [.,;](?: |$)/);
  });

  it('have a markdown version that fits one page and names every tool with its id', () => {
    for (const c of all) {
      const md = companyMarkdown(c);
      expect(md.length, c.org.id).toBeLessThan(MARKDOWN_LIMIT);
      for (const v of [...c.runs, ...c.owns, ...c.usedBy.map((u) => u.view)])
        expect(md).toContain(`\`${v.product.id}\``);
      expect(md).toContain('**Cite this page:**');
    }
  });

  it('name the listings of the organisation itself', () => {
    const listed = {
      ...all[0]!,
      org: { ...all[0]!.org, sanctions: [{ regime: 'un', since: '2020-01-01', sources: src }] },
    };
    expect(companyMarkdown(listed)).toContain('## Sanctions and restriction lists');
    for (const c of all)
      expect(companyMarkdown(c).includes('## Sanctions and restriction lists'), c.org.id).toBe(
        (c.org.sanctions?.length ?? 0) + (c.org.restrictions?.length ?? 0) > 0,
      );
  });

  it('describe themselves to search engines', () => {
    const c = all[0]!;
    const url = `${SITE.url}/companies/${c.org.id}/`;
    const [node, crumbs] = companyJsonLd(c, real)['@graph'];
    expect(node).toMatchObject({ url, dateModified: c.checked, about: { '@type': 'Organization', name: c.org.name } });
    expect(crumbs!.itemListElement!.map((i) => i.item)).toEqual([`${SITE.url}/`, `${SITE.url}/companies/`, url]);
  });
});
