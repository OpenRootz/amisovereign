// Counts page views with the project's own Plausible instance. Only the page's own path, written into the page when the
// site is built, is sent: nothing is read from the visitor's device (no referrer, address bar, storage or screen size),
// because reading it could require consent (§ 25 TDDDG).
// The web server of the site passes /api/event on to Plausible, so the browser never contacts another host. It shortens
// the IP address and makes page views unlinkable first.
import { SITE } from '../site.ts';

/** What is sent for one page view. */
export const pageview = (path: string) => ({ n: 'pageview', d: SITE.domain, u: SITE.url + path });

/** Counts this page once, and only on the public site (not in development, previews or forks). */
export function countVisit() {
  const path = document.documentElement.dataset.page;
  if (!path || location.hostname !== SITE.domain) return;
  const send = () =>
    void fetch('/api/event', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(pageview(path)),
      keepalive: true,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    }).catch(() => {
      /* blocked or offline: the visit is not counted */
    });
  // A page the browser loads ahead of time counts only when it is shown.
  if ('prerendering' in document && document.prerendering)
    document.addEventListener('prerenderingchange', send, { once: true });
  else send();
}
