export const SITE = {
  name: 'Am I sovereign?',
  domain: 'amisovereign.org',
  url: 'https://amisovereign.org',
  repo: 'https://github.com/openrootz/amisovereign',
  email: 'amisovereign@openrootz.de',
  tagline: 'Who can reach your tools? Owners, locations and laws, from your perspective.',
};

export const issueUrl = (template: string, title: string) =>
  `${SITE.repo}/issues/new?template=${template}&title=${encodeURIComponent(title)}`;

export const mailUrl = (subject: string) => `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}`;

/**
 * The operator as the legal notice names it. The home page's JSON-LD names the business only, the legal notice and the
 * contact page also the person, whose name the postal address needs.
 */
export const OPERATOR = {
  person: 'Julian Jocham',
  name: 'openrootz',
  description:
    'openrootz from Munich builds websites and web applications on open standards, hosted in the name of the ' +
    'companies and organisations that own them. It runs Am I sovereign?, an open directory of who owns, hosts and ' +
    'can reach digital tools.',
  url: 'https://openrootz.de',
  logo: 'https://openrootz.de/apple-touch-icon.png',
  sameAs: ['https://github.com/openrootz'],
  email: SITE.email,
  address: {
    street: ['c/o POSTFLEX PFX-983-662', 'Emsdettener Straße 10'],
    postalCode: '48268',
    locality: 'Greven',
    country: 'DE',
    countryName: 'Germany',
  },
};
