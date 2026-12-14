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
