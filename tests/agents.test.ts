import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { homeJsonLd, jsonLdScript, KEYWORDS, llmsText, notFoundMarkdown } from '../src/lib/agents.ts';
import { OPERATOR, SITE } from '../src/site.ts';

const counts = { products: 123, orgs: 45, laws: 6 };
type Node = Record<string, unknown> & { '@type': string };
const graph = () => {
  const nodes = homeJsonLd(counts)['@graph'] as Node[];
  const get = (type: string) => {
    const node = nodes.find((n) => n['@type'] === type);
    if (!node) throw new Error(`no ${type}`);
    return node;
  };
  return { Organization: get('Organization'), WebSite: get('WebSite'), Dataset: get('Dataset') };
};

describe('home page JSON-LD', () => {
  it('describes the operator with contact details and a postal address', () => {
    const org = graph().Organization;
    expect(org).toMatchObject({ name: OPERATOR.name, url: OPERATOR.url, email: SITE.email });
    expect(String(org.description).length).toBeGreaterThan(50);
    expect(org.address).toMatchObject({
      '@type': 'PostalAddress',
      postalCode: '48268',
      addressLocality: 'Greven',
      addressCountry: 'DE',
    });
    expect(org.contactPoint).toMatchObject({
      '@type': 'ContactPoint',
      email: SITE.email,
      contactType: expect.any(String),
    });
  });

  it('describes the website and the dataset with links to the data', () => {
    const { WebSite: site, Dataset: data, Organization: org } = graph();
    expect(site).toMatchObject({ name: SITE.name, url: `${SITE.url}/`, publisher: { '@id': org['@id'] } });
    expect(data.description).toContain('123 digital tools');
    expect(data.license).toBe('https://creativecommons.org/licenses/by-sa/4.0/');
    expect(JSON.stringify(data.distribution)).toContain(`${SITE.url}/directory.json`);
  });

  it('names product terms that the home page shows', () => {
    const home = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8').replace(/\s+/g, ' ');
    for (const k of KEYWORDS) expect(home.toLowerCase()).toContain(k.toLowerCase());
  });

  it('cannot close its script element', () => {
    const json = jsonLdScript({ name: '</script><b>' });
    expect(json).not.toContain('<');
    expect(JSON.parse(json)).toEqual({ name: '</script><b>' });
  });
});

describe('llms.txt', () => {
  const text = llmsText(counts);

  it('follows the llms.txt format: title, summary, sections of links', () => {
    expect(text).toMatch(/^# Am I sovereign\?\n\n> /);
    expect(text).toMatch(/^## Optional$/m);
    expect(text).toContain(`(${SITE.url}/index.md)`);
    expect(text).toContain(`[All tools A–Z](${SITE.url}/products.md)`);
    expect(text).toContain(`[Contact](${SITE.url}/contact.md)`);
  });

  it('says when and how an agent should use the site', () => {
    const section = text.split('## When to use this site')[1]?.split('\n## ')[0] ?? '';
    expect(section).toContain('Which laws');
    expect(section).toContain(`${SITE.url}/products/<id>.md`);
    expect(section).toContain('123 tools');
    expect(section).toMatch(/not legal advice|no legal advice/i);
  });
});

describe('markdown 404', () => {
  it('explains the error and links the directory, llms.txt and sitemap', () => {
    const md = notFoundMarkdown();
    expect(md).toMatch(/^# Page not found\n\n.{20,}/);
    for (const path of ['/index.md', '/llms.txt', '/sitemap-index.xml']) expect(md).toContain(`(${SITE.url}${path})`);
  });
});
