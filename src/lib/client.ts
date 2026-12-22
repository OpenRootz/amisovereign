// Browser-side: resolves the visitor's perspective and paints verdicts onto server-rendered markup.
import { ENDED_LABEL, ENDED_TITLE, isOver } from './maintenance.ts';
import cfg from 'virtual:site-config';
import { DIMENSIONS, evaluate, expandTrust, isBinding, type Evaluation, type Light } from './evaluate.ts';
import { resolvePerspective, toParams, withPerspective, type PerspectiveState } from './detect.ts';
import type { ProductView } from './types.ts';

const STORAGE_KEY = 'amisovereign.perspective';
const DISMISS_KEY = 'amisovereign.suggestion-dismissed';
export const ICON: Record<Light, string> = { good: '✓', partial: '◐', bad: '✕', unknown: '?', self: '⌂' };
const WORD: Record<Light, string> = {
  good: 'good',
  partial: 'partial',
  bad: 'bad',
  unknown: 'unknown',
  self: 'you decide',
};

const readJson = <T>(id: string): T | undefined => {
  const el = document.getElementById(id);
  return el?.textContent ? (JSON.parse(el.textContent) as T) : undefined;
};

const saved = () => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

let state: PerspectiveState;
/** A perspective guessed from timezone or language: offered to the visitor, applied only once confirmed. */
let suggestion: PerspectiveState | null = null;
/** The perspective is only in the address (a shared link, or storage is off): internal links have to pass it on. */
let inAddressOnly = false;

/** This page's address was written by a choice made here, not by a link: a later choice on another page wins over it. */
const chosenHere = () => !!(history.state as { chosen?: boolean } | null)?.chosen;

/** Badges of an announced end, once it has come: a page that is not rebuilt still ages. */
function markEnded() {
  for (const el of document.querySelectorAll<HTMLElement>('.tag[data-ends]'))
    if (isOver(el.dataset.ends!)) {
      el.textContent = ENDED_LABEL;
      el.title = ENDED_TITLE;
      el.classList.replace('tag-stale', 'tag-ended');
    }
}

export function init() {
  markEnded();
  resolve();
  setupPicker();
  setupLinks();
  render();
  // The back button can bring a page back as it was left, before another perspective was chosen elsewhere.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted || state.source === 'url' || saved() === (state.id ? paramsOf(state) : null)) return;
    resolve();
    render();
  });
}

function resolve() {
  const stored = saved();
  const outdated = chosenHere() && stored !== null;
  suggestion = null;
  state = resolvePerspective(
    {
      params: new URLSearchParams(outdated ? '' : location.search),
      saved: stored,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      languages: navigator.languages ?? [navigator.language],
    },
    cfg,
  );
  if (state.source === 'timezone' || state.source === 'language') {
    if (!dismissed()) suggestion = state;
    state = { id: null, trust: [], source: 'none' };
  }
  inAddressOnly = state.source === 'url' && stored !== paramsOf(state);
  if (outdated && state.id) writeAddress(new URL(location.href));
}

/** Puts the chosen perspective into the address of this page. */
function writeAddress(url: URL) {
  url.searchParams.delete('view');
  url.searchParams.delete('trust');
  toParams(state).forEach((v, k) => url.searchParams.set(k, v));
  history.replaceState({ ...(history.state as object | null), chosen: true }, '', url.toString().replace(/%2C/g, ','));
}

/** Adds the perspective to internal links just before they are prefetched or followed, including links added later. */
function setupLinks() {
  const known = new WeakMap<HTMLAnchorElement, { original: string; written: string }>();
  const update = (e: Event) => {
    const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link) return;
    const now = link.getAttribute('href')!;
    // The perspective may have changed since the link was last touched, or a page script may have set a new address.
    const last = known.get(link);
    const href = last?.written === now ? last.original : now;
    const next = inAddressOnly && state.id ? withPerspective(href, location.href, state) : null;
    if (next) known.set(link, { original: href, written: next });
    else known.delete(link);
    if (now !== (next ?? href)) link.setAttribute('href', next ?? href);
  };
  for (const type of ['pointerover', 'focusin', 'click']) document.addEventListener(type, update, { capture: true });
}

const dismissed = () => {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
};

const paramsOf = (s: PerspectiveState) => toParams(s).toString().replace(/%2C/g, ',');

function choose(next: Pick<PerspectiveState, 'id' | 'trust'>) {
  state = { ...next, source: 'saved' };
  suggestion = null;
  const params = paramsOf(state);
  try {
    localStorage.setItem(STORAGE_KEY, params);
    inAddressOnly = false;
  } catch {
    inAddressOnly = true; // storage disabled: the URL still carries the choice
  }
  const url = new URL(location.href);
  url.search = '';
  writeAddress(url);
  render();
  // An explicit choice is the cue for the directory to rank by fit.
  document.dispatchEvent(new Event('perspective-chosen'));
}

function setupPicker() {
  const select = document.querySelector<HTMLSelectElement>('#perspective-select');
  const custom = document.querySelector<HTMLFormElement>('#perspective-custom');
  const input = document.querySelector<HTMLInputElement>('#perspective-trust');
  if (!select || !custom || !input) return;

  select.addEventListener('change', () => {
    if (select.value === 'custom') {
      custom.hidden = false;
      input.value = state.trust.join(', ');
      input.dispatchEvent(new Event('input'));
      input.focus();
    } else if (select.value) {
      custom.hidden = true;
      const p = cfg.perspectives.find((x) => x.id === select.value)!;
      choose({ id: p.id, trust: p.trust });
    }
  });
  const preview = document.querySelector<HTMLElement>('#perspective-preview');
  const showPreview = () => {
    if (!preview) return;
    const { trust, unknown } = parseTrust(input.value);
    const parts: string[] = [];
    if (trust.length > 0) parts.push(`Will trust: ${trust.map(nameOf).join(', ')}.`);
    if (unknown.length > 0) parts.push(`Not recognised: ${unknown.join(', ')} (use two-letter country codes).`);
    preview.textContent = parts.join(' ');
    preview.classList.toggle('has-error', unknown.length > 0);
  };
  input.addEventListener('input', showPreview);

  document.querySelectorAll<HTMLButtonElement>('.perspective-add').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.code!;
      const { trust } = parseTrust(input.value);
      if (!trust.includes(code)) input.value = [...trust, code].join(', ');
      showPreview();
      input.focus();
    });
  });

  custom.addEventListener('submit', (e) => {
    e.preventDefault();
    const { trust } = parseTrust(input.value);
    if (trust.length > 0) choose({ id: 'custom', trust });
    else if (preview) {
      preview.textContent = 'Enter at least one country code (e.g. DE) or bloc (e.g. EU).';
      preview.classList.add('has-error');
    }
  });
}

const nameOf = (c: string) => cfg.blocs[c]?.name ?? cfg.countries[c] ?? c;

/** Splits free-text input into known country/bloc codes and the rest. */
function parseTrust(text: string): { trust: string[]; unknown: string[] } {
  const codes = [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  return {
    trust: codes.filter((c) => c in cfg.countries || c in cfg.blocs),
    unknown: codes.filter((c) => !(c in cfg.countries || c in cfg.blocs)),
  };
}

function describe(s: PerspectiveState): string {
  if (!s.id) return '';
  const names = s.trust.map(nameOf).join(', ');
  const why =
    s.source === 'timezone'
      ? ' (guessed from your timezone)'
      : s.source === 'language'
        ? ' (guessed from your browser language)'
        : '';
  return `Trusting ${names}${why}.`;
}

/** The hint line: what the perspective is, or a prompt to confirm the guessed one. */
function renderHint(hint: HTMLElement) {
  if (state.id) return void (hint.textContent = describe(state));
  if (!suggestion) return void (hint.textContent = 'Choose whose perspective to judge from.');
  const s = suggestion;
  const label =
    s.id === 'custom' ? s.trust.map(nameOf).join(', ') : (cfg.perspectives.find((p) => p.id === s.id)?.label ?? s.id);
  const where = s.source === 'timezone' ? 'Your time zone' : 'Your browser language';
  const text = document.createElement('span');
  text.textContent = `${where} suggests ${s.country ? nameOf(s.country) : label}. `;
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'btn btn-small btn-primary';
  yes.textContent = `View as ${label}`;
  // Both buttons disappear once used: keyboard users go on at the select they stand for.
  const toSelect = () => document.querySelector<HTMLElement>('#perspective-select')?.focus();
  yes.addEventListener('click', () => {
    choose(s);
    toSelect();
  });
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'perspective-dismiss';
  no.textContent = 'Not now';
  no.addEventListener('click', () => {
    suggestion = null;
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* storage disabled: the prompt returns on the next visit */
    }
    render();
    toSelect();
  });
  hint.replaceChildren(text, yes, no);
}

function render() {
  const bar = document.querySelector<HTMLElement>('.perspective');
  const select = document.querySelector<HTMLSelectElement>('#perspective-select');
  const input = document.querySelector<HTMLInputElement>('#perspective-trust');
  const hint = document.querySelector<HTMLElement>('#perspective-hint');
  if (select) select.value = state.id ?? '';
  if (input) input.value = state.trust.join(', ');
  document.querySelector<HTMLFormElement>('#perspective-custom')?.toggleAttribute('hidden', state.id !== 'custom');
  if (hint) renderHint(hint);
  delete document.documentElement.dataset.hint; // the box has its content: no more space to keep (Base.astro)
  bar?.classList.toggle('needs-choice', !state.id);
  document.querySelectorAll<HTMLElement>('.perspective-echo').forEach((el) => {
    el.textContent = state.id
      ? `Judged as someone trusting ${state.trust.map((c) => cfg.blocs[c]?.name ?? cfg.countries[c] ?? c).join(', ')}`
      : 'Pick a perspective above to see verdicts';
  });
  document.body.dataset.perspective = state.id ? 'set' : 'none';

  const trusted = state.id ? expandTrust(state.trust, cfg.blocs) : null;
  // Mark each legal-reach path as within or outside the chosen trust.
  document.querySelectorAll<HTMLElement>('[data-reach-jurisdiction]').forEach((el) => {
    const j = el.dataset.reachJurisdiction!;
    const kind = el.dataset.kind;
    const listing = kind === 'sanction' || kind === 'restriction';
    const own =
      !!trusted &&
      (listing ? isBinding({ global: el.dataset.global === 'true', jurisdiction: j }, trusted) : trusted.codes.has(j));
    el.dataset.trust = !trusted ? 'pending' : listing ? (own ? 'foreign' : 'elsewhere') : own ? 'trusted' : 'foreign';
    const tag = el.querySelector('.trust-tag');
    if (tag)
      tag.textContent = !trusted
        ? ''
        : listing
          ? own
            ? kind === 'restriction'
              ? 'your own jurisdiction'
              : 'binding on you'
            : kind === 'restriction'
              ? 'foreign restriction'
              : 'foreign sanctions'
          : own
            ? 'within your trust'
            : 'outside your trust';
  });

  // The directory evaluates its own data (loaded separately); it reads the trust set from here.
  if (trusted) document.body.dataset.trust = [...trusted.codes].join(' ');
  else delete document.body.dataset.trust;

  const views = readJson<Record<string, ProductView>>('product-views');
  if (!views) return document.dispatchEvent(new Event('verdicts'));

  document.querySelectorAll<HTMLElement>('[data-product]').forEach((el) => {
    const view = views[el.dataset.product!];
    if (view) paintVerdicts(el, trusted ? evaluate(view, trusted) : null);
  });
  document.dispatchEvent(new Event('verdicts'));
}

/** Paint the verdict cells inside `el` (a card or a product page) for one evaluation, or as pending. */
export function paintVerdicts(el: HTMLElement, result: Evaluation | null) {
  for (const dim of DIMENSIONS) {
    const cell = el.querySelector<HTMLElement>(`[data-dim="${dim}"]`);
    if (!cell) continue;
    const light: Light = result ? result[dim].light : 'unknown';
    cell.dataset.light = result ? light : 'pending';
    cell.querySelector('.icon')!.textContent = result ? ICON[light] : '·';
    const word = cell.querySelector('.word');
    if (word) word.textContent = result ? WORD[light] : '';
    const reason = result ? result[dim].reason : 'Pick a perspective';
    const reasonEl = cell.querySelector('.reason');
    if (reasonEl) reasonEl.textContent = reason;
    cell.title = reason;
  }
}
