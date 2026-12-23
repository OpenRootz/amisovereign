// What the site tells AI agents and other programs about itself: /llms.txt, the markdown 404 page, security.txt and
// the JSON-LD (schema.org) of the home page and the tool pages.
import { DATA_LICENSE as LICENSE } from './cite.ts';
import { OPERATOR, SITE } from '../site.ts';

export interface SiteCounts {
  products: number;
  orgs: number;
  laws: number;
}

const page = (path: string) => new URL(path, SITE.url).href;

/** Product terms of the home page, for search engines and agents. Each one must appear in the home page text. */
export const KEYWORDS = ['digital sovereignty directory', 'digital sovereignty'];

const DATA_LICENSE = LICENSE.url;

/** JSON-LD of the home page: the operator, the website and the dataset behind it. */
export function homeJsonLd(counts: SiteCounts) {
  const org = `${OPERATOR.url}/#organization`;
  const description =
    `An open directory of ${counts.products} digital tools: who runs and owns them, where their data lives, which ` +
    'providers they depend on and which laws can compel access. Facts from public sources, dated on each entry.';
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': org,
        name: OPERATOR.name,
        url: OPERATOR.url,
        logo: OPERATOR.logo,
        email: OPERATOR.email,
        description: OPERATOR.description,
        sameAs: OPERATOR.sameAs,
        address: {
          '@type': 'PostalAddress',
          streetAddress: OPERATOR.address.street.join(', '),
          postalCode: OPERATOR.address.postalCode,
          addressLocality: OPERATOR.address.locality,
          addressCountry: OPERATOR.address.country,
        },
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: OPERATOR.email,
          availableLanguage: ['English', 'German'],
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE.url}/#website`,
        name: SITE.name,
        // Other names search engines may show for the site, in order of preference.
        alternateName: ['Am I sovereign', SITE.domain],
        url: `${SITE.url}/`,
        description: SITE.tagline,
        inLanguage: 'en',
        keywords: KEYWORDS.join(', '),
        publisher: { '@id': org },
      },
      {
        '@type': 'Dataset',
        '@id': `${SITE.url}/#dataset`,
        name: `${SITE.name} directory`,
        description,
        url: `${SITE.url}/`,
        keywords: KEYWORDS,
        license: DATA_LICENSE,
        isAccessibleForFree: true,
        creator: { '@id': org },
        publisher: { '@id': org },
        sameAs: SITE.repo,
        distribution: [
          { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: page('/directory.json') },
          { '@type': 'DataDownload', encodingFormat: 'text/markdown', contentUrl: page('/index.md') },
        ],
      },
    ],
  };
}

/**
 * JSON-LD of a page that lists tools: the page with the date its facts were last checked, and its breadcrumb below the
 * directory.
 */
export function pageGraph(p: {
  type?: 'WebPage' | 'CollectionPage';
  path: string;
  title: string;
  description: string;
  checked?: string | undefined;
  crumbs: Array<{ name: string; path: string }>;
  about?: Record<string, unknown>;
}) {
  const url = page(p.path);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': p.type ?? 'WebPage',
        '@id': url,
        url,
        name: p.title,
        description: p.description,
        inLanguage: 'en',
        isPartOf: { '@id': `${SITE.url}/#website` },
        ...(p.about && { about: p.about }),
        breadcrumb: { '@id': `${url}#breadcrumb` },
        license: DATA_LICENSE,
        ...(p.checked && { dateModified: p.checked }),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: [{ name: 'Directory', path: '/' }, ...p.crumbs].map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          item: page(c.path),
        })),
      },
    ],
  };
}

export interface ProductPage {
  id: string;
  name: string;
  kind: 'service' | 'software';
  website: string;
  /** Page title (without the site name) and meta description. */
  title: string;
  summary: string;
  description?: string;
  /** The first category, as the visible breadcrumb shows it. */
  category?: { id: string; name: string };
  /** Its subcategory within that category, if that has a page. */
  subcategory?: { id: string; name: string };
  operator?: { name: string; country?: string; website?: string };
  /** Latest `updated_at` of the page's sources. */
  updated?: string;
}

/**
 * JSON-LD of a tool page: the page, its breadcrumb and the tool. The tool is a `Service`, or for self-hosted software a
 * `CreativeWork` typed as software: Google reads `SoftwareApplication` as a rich result that needs prices and ratings,
 * which the directory does not have.
 */
export function productJsonLd(p: ProductPage) {
  const url = page(`/products/${p.id}/`);
  const operator = p.operator && {
    '@type': 'Organization',
    name: p.operator.name,
    ...(p.operator.website && { url: p.operator.website }),
    ...(p.operator.country && { address: { '@type': 'PostalAddress', addressCountry: p.operator.country } }),
  };
  const crumbs = [
    { name: 'Directory', item: page('/') },
    ...(p.category ? [{ name: p.category.name, item: page(`/categories/${p.category.id}/`) }] : []),
    ...(p.category && p.subcategory
      ? [{ name: p.subcategory.name, item: page(`/categories/${p.category.id}/${p.subcategory.id}/`) }]
      : []),
    { name: p.name, item: url },
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: p.title,
        description: p.summary,
        inLanguage: 'en',
        isPartOf: { '@id': `${SITE.url}/#website` },
        about: { '@id': `${url}#tool` },
        breadcrumb: { '@id': `${url}#breadcrumb` },
        license: DATA_LICENSE,
        ...(p.updated && { dateModified: p.updated }),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
      },
      {
        '@id': `${url}#tool`,
        ...(p.kind === 'service'
          ? { '@type': 'Service', ...(operator && { provider: operator }) }
          : {
              '@type': 'CreativeWork',
              additionalType: 'https://schema.org/SoftwareApplication',
              ...(operator && { author: operator }),
            }),
        name: p.name,
        url: p.website,
        ...(p.description && { description: p.description }),
      },
    ],
  };
}

/**
 * /.well-known/security.txt (RFC 9116). It expires a year after the build, so every release renews it; the reporting
 * rules are in SECURITY.md.
 */
export function securityText(built: Date): string {
  const expires = new Date(built.getTime() + 365 * 24 * 60 * 60 * 1000);
  expires.setUTCHours(0, 0, 0, 0);
  return `Contact: mailto:${SITE.email}
Contact: ${SITE.repo}/security/advisories/new
Expires: ${expires.toISOString().replace('.000Z', 'Z')}
Preferred-Languages: en, de
Canonical: ${page('/.well-known/security.txt')}
Policy: ${SITE.repo}/blob/main/SECURITY.md
`;
}

/** JSON for a `<script type="application/ld+json">`: `<` escaped, so no text in it can close the element. */
export const jsonLdScript = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

/** /llms.txt (https://llmstxt.org). */
export function llmsText(counts: SiteCounts): string {
  return `# ${SITE.name}

> ${SITE.tagline} An open directory of ${counts.products} digital tools: who runs and owns them, where \
their data lives, which providers they depend on and which laws can compel access. Facts come from public sources, \
dated on each entry. Verdicts depend on the jurisdictions a visitor trusts, so the markdown pages state the facts \
and, for each tool, short answers for the EU and the US only.

Every page is also available as markdown: add \`.md\` to its address without the closing slash (\`/about/\` → \
\`/about.md\`, a tool at \`/products/<id>/\` → \`/products/<id>.md\`), or request it with \`Accept: text/markdown\`. \
Data is licensed CC BY-SA 4.0, code MIT. Compiled to the best of our knowledge, not legal advice.

## When to use this site

Use it when a user asks about the people, companies and governments behind a digital tool (software, cloud service, \
app or platform), for example:

- Who operates a tool, which company ultimately owns it, and in which country they are based
- Where a tool stores its data, and which hosting and infrastructure providers it depends on
- Which laws (such as the US CLOUD Act or FISA 702) can compel the operator, owners or providers to hand over data
- Whether an operator, owner or provider is on a sanctions or restriction list
- Which tools in the same category are run, owned and hosted in other jurisdictions (alternatives)
- How many listed tools rely on one provider

It covers ${counts.products} tools and ${counts.orgs} organisations, not every product, and it states facts, not \
security, privacy or compliance ratings. It is no legal advice: point users to a lawyer for a binding assessment.

How to use it:

1. Find the tool's id in [all tools A–Z](${page('/products.md')}), in its category (listed in \
[the directory](${page('/index.md')})) or in [the JSON](${page('/directory.json')}), which has every tool's id, name, \
operator, owners and data locations.
2. Read its page at \`${SITE.url}/products/<id>.md\`. It lists the facts with their sources and dates.
3. For a law named there, read [Laws](${page('/laws.md')}); for listings, [Sanctions](${page('/sanctions.md')}).
4. Quote the source and its date given on the page, and link the tool's page (\`${SITE.url}/products/<id>/\`) so the \
user can pick the jurisdictions they trust and see the verdicts.

## Directory

- [Directory](${page('/index.md')}): every category, each linking a page of its tools with operator, owners, data \
location and legal reach in short
- [All tools A–Z](${page('/products.md')}): every tool's name and id
- [All tools as JSON](${page('/directory.json')}): the same data the directory filters, in one file
- [Changes](${page('/feed.xml')}): Atom feed of changes to the records; each tool has its own at \
\`${SITE.url}/products/<id>/feed.xml\`. They are dated when the record changed, not when something happened at a company

## Background

- [How it works](${page('/about.md')}): facts, perspectives, the six verdicts, accuracy and limits
- [Check my tools](${page('/check.md')}): how the report on all the tools a visitor uses works; it runs in the browser
- [What-if scenarios](${page('/what-if.md')}): which tools are affected if a provider fails, a country cuts off access or a \
vendor is bought, and what counts as affected; it runs in the browser
- [Companies](${page('/companies.md')}): organisations behind several tools, with what they run and own and the tools \
that use them
- [Laws](${page('/laws.md')}): ${counts.laws} laws that let governments compel access, what triggers them, and the tools each one can reach
- [Sanctions](${page('/sanctions.md')}): sanctions and restriction listings of operators, owners and providers

## Optional

- [Source code and data](${SITE.repo}): YAML data, schema and contribution guide
- [Contact](${page('/contact.md')}): corrections, missing tools, security reports and other questions
- [Legal notice](${page('/legal-notice.md')})
- [Privacy](${page('/privacy.md')})
`;
}

/** /404.md: what the web server returns for a missing page asked for as markdown. */
export const notFoundMarkdown = () => `# Page not found

There is no page at this address. It may have moved, or the link may have a typo.

- [Directory](${page('/index.md')}): every category, and [all tools A–Z](${page('/products.md')}) with their ids
- [llms.txt](${page('/llms.txt')}): what this site covers and how to read it
- [Sitemap](${page('/sitemap-index.xml')}): every page address

A tool's page is at \`${SITE.url}/products/<id>.md\`. Is a tool missing? Suggest it at ${SITE.repo}/issues or by \
email to ${SITE.email}.
`;
