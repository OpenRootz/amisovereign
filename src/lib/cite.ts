// The "Cite this page" line: everything a reader or an AI assistant needs to name a page as its source.
import { formatDate } from './freshness.ts';
import { OPERATOR, SITE } from '../site.ts';

export const DATA_LICENSE = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };

/** `title` is the page title without the site name, `checked` the newest check behind the page (page-dates.ts). */
export const citation = (title: string, path: string, checked?: string) =>
  `${OPERATOR.name}, “${title}”, ${SITE.name}, ` +
  `${checked ? `facts checked up to ${formatDate(checked)}, ` : ''}${new URL(path, SITE.url).href} (${DATA_LICENSE.name})`;
