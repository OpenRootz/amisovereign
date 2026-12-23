// Titles and descriptions of the site's fixed pages, as search results and link previews show them. Search results cut
// a description off after about 160 characters and treat one under about 120 as thin, so each page has its own text
// within that range (tests/page-meta.test.ts).
import { SITE } from '../site.ts';

export const DESCRIPTION_MIN = 120;
export const DESCRIPTION_MAX = 160;

/** Title shown in the browser tab and search results; the home page's names the product. */
export const pageTitle = (title?: string) =>
  title ? `${title} · ${SITE.name}` : `${SITE.name} — Digital sovereignty directory of your tools`;

/** Title of a link preview: the page's own title, on the home page the full one. */
export const ogTitle = (title?: string) => title ?? pageTitle();

export const homeDescription = (tools: number) =>
  `Open directory of ${tools.toLocaleString('en')} digital tools: who owns and runs them, where their data is ` +
  'stored, what they depend on and which laws can reach them from your country.';

export const PAGES = {
  about: {
    title: 'How it works',
    description:
      'How the directory works: facts with sources, verdicts computed in your browser from the perspective you pick, ' +
      'and what the verdicts mean.',
  },
  categories: {
    title: 'Categories of digital tools',
    description: (n: number) =>
      `${n} categories of digital tools, from email and web hosting to payments and AI: who runs the tools, where ` +
      'their data is stored and which laws reach them.',
  },
  check: {
    title: 'Check my tools',
    description:
      'List the tools you use and see together which laws reach them, what they all depend on, which are hard to ' +
      'leave and what is undocumented. Runs in your browser.',
  },
  companies: {
    /** Name in breadcrumbs. */
    crumb: 'Companies',
    title: 'Companies behind digital tools',
    description: (n: number) =>
      `${n.toLocaleString('en')} companies and organisations behind several digital tools: what they run and own, who ` +
      'owns them and which tools use them as a provider.',
  },
  contact: {
    title: 'Contact and corrections',
    description: `How to reach the people behind ${SITE.name}: report a wrong fact or a missing tool, ask a question or report a security issue.`,
  },
  laws: {
    title: 'Laws that reach your data',
    description:
      'Laws that let governments compel providers to hand over or give access to data, and for each law the tools in ' +
      'the directory it can reach.',
  },
  legalNotice: {
    title: 'Legal notice',
    description: `Legal notice of ${SITE.name} under § 5 DDG: who runs the site, the postal address, how to get in touch and who is responsible for content.`,
  },
  privacy: {
    title: 'Privacy policy',
    description: `Privacy policy of ${SITE.name}: no cookies, no third-party content, anonymous visit counts on our own server, and your tools stay in your browser.`,
  },
  products: {
    title: 'All tools A–Z',
    description: (n: number) =>
      `All ${n.toLocaleString('en')} tools in the directory from A to Z, each with a page on its operator, owners, ` +
      'data location, dependencies and legal reach.',
  },
  sanctions: {
    title: 'Sanctions and restriction lists',
    description:
      'Which tool operators, owners and infrastructure providers are on a sanctions or restriction list, which tools ' +
      'that touches, and what it means.',
  },
  whatIf: {
    title: 'What-if scenarios',
    description:
      'See which digital tools are affected if a provider fails, a country cuts off access or a vendor is bought from ' +
      'abroad. Runs in your browser.',
  },
} as const;
