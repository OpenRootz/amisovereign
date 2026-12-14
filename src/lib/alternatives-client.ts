// Browser side of the alternatives list (alternatives.ts): ranks it for the chosen perspective.
import cfg from 'virtual:site-config';
import { alternativeHtml, rankGroups, type Alternative } from './alternatives.ts';
import { paintVerdicts } from './client.ts';
import { expandTrust } from './evaluate.ts';

const ctx = { countryName: (c: string) => cfg.countries[c] ?? cfg.blocs[c]?.name ?? c };

export function initAlternatives() {
  const root = document.querySelector<HTMLElement>('[data-alternatives]');
  if (!root) return;
  const lists = [...root.querySelectorAll<HTMLElement>('[data-type]')];
  const note = root.querySelector<HTMLElement>('.alt-note')!;
  const pending = note.textContent;
  const exclude = JSON.parse(root.dataset.alternatives!) as string[];
  const kind = root.dataset.kind as Alternative['kind'];
  let groups: Alternative[][] | undefined;

  const update = () => {
    const trust = document.body.dataset.trust;
    if (!groups) return;
    rankGroups(groups, kind, trust ? expandTrust(trust.split(' '), cfg.blocs) : null, exclude).forEach((ranked, i) => {
      const list = lists[i];
      if (!list) return;
      list.innerHTML = ranked.map((r) => alternativeHtml(r.alt, ctx)).join('');
      list.closest<HTMLElement>('.alt-group')!.hidden = ranked.length === 0;
      ranked.forEach((r, k) => paintVerdicts(list.children[k] as HTMLElement, r.result));
    });
    note.textContent = trust
      ? `Best fit for your perspective, ${kind === 'software' ? 'self-hosted software' : 'services'} first.`
      : pending;
  };
  document.addEventListener('verdicts', update);

  // Loaded only when the visitor gets near the list, which is at the end of the page.
  const near = new IntersectionObserver(
    (seen) => {
      if (!seen.some((s) => s.isIntersecting)) return;
      near.disconnect();
      Promise.all(
        lists.map((l) =>
          fetch(`/alternatives/${l.dataset.type}.json`).then((r) =>
            r.ok ? (r.json() as Promise<Alternative[]>) : Promise.reject(new Error(String(r.status))),
          ),
        ),
      )
        .then((data) => {
          groups = data;
          update();
        })
        .catch(() => {
          // The list from the server stays, with its note that it is not ranked.
        });
    },
    { rootMargin: '1200px' },
  );
  near.observe(root);
}
