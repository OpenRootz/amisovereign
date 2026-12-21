// Directory page: category tree (group, category, subcategory; see category-filter.ts), search, filters and sorting. State lives in the URL hash-free query
// (cat, type, q, kind, f, country, in, provider, names, register, sort) next to the perspective params, so filtered views can be
// shared.
// The HTML carries only the first page of cards. All filtering, sorting and verdicts run on /directory.json,
// and cards beyond the first page are rendered on demand ("Show more").
import cfg from 'virtual:site-config';
import { cardHtml, type CardContext, type DirectoryEntry } from './card.ts';
import { paintVerdicts } from './client.ts';
import { contentOutOfReach, evaluate, expandTrust, sortScore, type Evaluation } from './evaluate.ts';
import { isStale, STALE_MONTHS } from './freshness.ts';
import {
  categoryBox,
  groupBox,
  matchesSelection,
  normalise,
  removeTag,
  selectionTags,
  setCategory,
  setGroup,
  setSubcategory,
  subcategoryBox,
  touchesGroup,
  type CategoryTree,
} from './category-filter.ts';
import { matchesProvider } from './provider-filter.ts';
import { searchWords } from './text.ts';

/** Cards per page, server-rendered and per "Show more". Divisible by 2, 3 and 4 columns. */
export const PAGE_SIZE = 48;

const CHECKS = ['open', 'selfhost', 'owned', 'reach', 'data', 'nosanction', 'fresh'] as const;
type Check = (typeof CHECKS)[number];

interface Entry extends DirectoryEntry {
  result: Evaluation | null;
  score: number;
  /** Last checked more than STALE_MONTHS ago, as of today in the browser. */
  stale: boolean;
}

const monthYear = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Highlights a stale record on its card, next to the type badge. */
const markStale = (el: HTMLElement, e: Entry) => {
  if (!e.stale || el.querySelector('.tag-stale')) return;
  const tag = document.createElement('span');
  tag.className = 'tag tag-stale';
  tag.title = `Last checked more than ${STALE_MONTHS} months ago`;
  tag.textContent = e.card.checked ? `Checked ${monthYear(e.card.checked)}` : 'Not dated';
  el.querySelector('.card-badges')?.append(tag);
};

const TESTS: Record<Check, (e: Entry) => boolean> = {
  open: (e) => e.card.open === 'full',
  selfhost: (e) => e.card.selfhost,
  owned: (e) => e.result?.ownership.light === 'good',
  reach: (e) => !!e.result && contentOutOfReach(e.result),
  data: (e) => ['good', 'self'].includes(e.result?.data.light ?? ''),
  nosanction: (e) => e.result?.sanctions.light === 'good',
  fresh: (e) => !e.stale,
};
const NEEDS_PERSPECTIVE: Check[] = ['owned', 'reach', 'data', 'nosanction'];

const SCOPES = ['operator', 'owner', 'data'] as const;
type Scope = (typeof SCOPES)[number] | '';

/** Does the tool have `country` as operator seat, ultimate owner or data location (or the one scope asked for)? */
const inCountry = ({ card }: Entry, country: string, scope: Scope) =>
  (scope ? [scope] : SCOPES).some((s) =>
    s === 'operator'
      ? card.cOperator === country
      : s === 'owner'
        ? card.cOwner.includes(country)
        : card.hosting.includes(country),
  );

interface State {
  /** Whole categories. */
  cats: Set<string>;
  /** Subcategories (types of data/types.yaml) whose category is not selected whole. Links from tool pages may set
   * types that the tree does not show; they appear as removable tags only. */
  types: Set<string>;
  q: string;
  kind: string;
  checks: Set<Check>;
  country: string;
  scope: Scope;
  /** Org id of a provider, and whether to show the tools that name only others instead of those that name it. */
  provider: string;
  others: boolean;
  /** Scheme id of data/assurance.yaml, or "any": tools with an entry in that register (any register). */
  register: string;
  sort: 'fit' | 'name';
}

/** Does the tool have an entry in the register (in any register for "any")? */
const inRegister = ({ registers = [] }: Entry, register: string) =>
  registers.some((r) => register === 'any' || r.scheme === register);

export function initDirectory() {
  const root = document.querySelector<HTMLElement>('#directory');
  if (!root) return;
  const list = root.querySelector<HTMLElement>('.cards')!;
  const more = root.querySelector<HTMLElement>('.more')!;
  const moreBtn = more.querySelector<HTMLAnchorElement>('.more-btn')!;
  const moreStatus = more.querySelector<HTMLElement>('.more-status')!;
  const moreBar = more.querySelector<SVGRectElement>('.more-bar rect')!;
  // Card elements by product id: the server-rendered first page, then the ones built on demand.
  const elements = new Map([...list.querySelectorAll<HTMLElement>('.card')].map((el) => [el.dataset.product!, el]));
  let entries: Entry[] | null = null;
  // A Map, not an object: `?type=constructor` must not find Object's own properties.
  let typeNames = new Map<string, string>();
  let limit = PAGE_SIZE;
  let trustKey = '';
  const catBoxes = [...root.querySelectorAll<HTMLInputElement>('input[name="cat"]')];
  const typeBoxes = [...root.querySelectorAll<HTMLInputElement>('input[name="type"]')];
  const groupBoxes = [...root.querySelectorAll<HTMLInputElement>('input[data-group-box]')];
  const activeCats = root.querySelector<HTMLElement>('.active-cats')!;
  const catName = new Map(catBoxes.map((b) => [b.value, b.dataset.name ?? b.value]));
  const subName = new Map(typeBoxes.map((b) => [b.value, b.dataset.name ?? b.value]));
  // The tree as the HTML has it: categories per group, subcategories per category.
  const tree: CategoryTree = {
    groups: new Map(
      groupBoxes.map((g) => [
        g.dataset.groupBox!,
        [...g.closest('.cat-group')!.querySelectorAll<HTMLInputElement>('input[name="cat"]')].map((b) => b.value),
      ]),
    ),
    subs: new Map(),
  };
  for (const b of typeBoxes) tree.subs.set(b.dataset.cat!, [...(tree.subs.get(b.dataset.cat!) ?? []), b.value]);
  const parent = new Map(typeBoxes.map((b) => [b.value, b.dataset.cat!]));
  const typeLabel = (id: string) => subName.get(id) ?? typeNames.get(id) ?? id;
  const search = root.querySelector<HTMLInputElement>('#q')!;
  const sort = root.querySelector<HTMLSelectElement>('#sort')!;
  const filters = root.querySelector<HTMLElement>('#filters')!;
  const toggle = root.querySelector<HTMLButtonElement>('.filter-toggle')!;
  const count = root.querySelector<HTMLElement>('#result-count')!;
  const about = root.querySelector<HTMLAnchorElement>('.cat-about')!;
  const badge = root.querySelector<HTMLElement>('.filter-count')!;
  const empty = root.querySelector<HTMLElement>('.empty')!;
  const loadError = root.querySelector<HTMLElement>('.load-error')!;
  const retry = loadError.querySelector<HTMLButtonElement>('button')!;
  const resets = [...root.querySelectorAll<HTMLButtonElement>('.reset')];
  const countrySelect = root.querySelector<HTMLSelectElement>('#country')!;
  const providerSelect = root.querySelector<HTMLSelectElement>('#provider')!;
  const registerSelect = root.querySelector<HTMLSelectElement>('#register')!;

  const p = new URLSearchParams(location.search);
  const state: State = {
    // `cat` holds one or more category ids, comma-separated (old single-category links still work).
    cats: new Set((p.get('cat') ?? '').split(',').filter((c) => catName.has(c))),
    // `type` holds one or more subcategory ids, comma-separated; unknown ones are dropped once the data has loaded.
    types: new Set((p.get('type') ?? '').split(',').filter(Boolean)),
    q: p.get('q') ?? '',
    kind: ['service', 'software'].includes(p.get('kind') ?? '') ? p.get('kind')! : '',
    checks: new Set((p.get('f') ?? '').split(',').filter((x): x is Check => (CHECKS as readonly string[]).includes(x))),
    country: (p.get('country') ?? '').toUpperCase(),
    scope: ((SCOPES as readonly string[]).includes(p.get('in') ?? '') ? p.get('in') : '') as Scope,
    provider: p.get('provider') ?? '',
    others: p.get('names') === 'others',
    register: p.get('register') ?? '',
    // A–Z unless asked: best fit reorders only on request, so nothing moves while the page loads.
    sort: p.get('sort') === 'fit' ? 'fit' : 'name',
  };
  // Ignore a country the list does not offer (e.g. an old link).
  if (state.country && ![...countrySelect.options].some((o) => o.value === state.country)) state.country = '';
  if (![...providerSelect.options].some((o) => o.value === state.provider)) state.provider = '';
  if (![...registerSelect.options].some((o) => o.value === state.register)) state.register = '';
  normalise(state, tree);

  const sync = () => {
    search.value = state.q;
    sort.value = state.sort;
    const paint = (box: HTMLInputElement, s: { checked: boolean; indeterminate: boolean }) => {
      box.checked = s.checked;
      box.indeterminate = s.indeterminate;
    };
    catBoxes.forEach((b) => paint(b, categoryBox(state, tree, b.value)));
    typeBoxes.forEach((b) => paint(b, subcategoryBox(state, b.dataset.cat!, b.value)));
    groupBoxes.forEach((g) => paint(g, groupBox(state, tree, g.dataset.groupBox!)));
    const tags = selectionTags(state, tree, { cat: (id) => catName.get(id) ?? id, type: typeLabel });
    const what = { cat: 'category', type: 'subcategory', subs: 'subcategories of' } as const;
    activeCats.replaceChildren(
      ...tags.map(({ kind, id, name }) => {
        const tag = document.createElement('button');
        tag.type = 'button';
        tag.className = 'cat-tag';
        tag.dataset.kind = kind;
        tag.dataset.id = id;
        tag.setAttribute('aria-label', `Remove ${what[kind]} ${kind === 'subs' ? (catName.get(id) ?? id) : name}`);
        tag.append(name);
        tag.insertAdjacentHTML(
          'beforeend',
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>',
        );
        return tag;
      }),
    );
    activeCats.hidden = tags.length === 0;
    filters
      .querySelectorAll<HTMLInputElement>('input[name="kind"]')
      .forEach((r) => (r.checked = r.value === state.kind));
    countrySelect.value = state.country;
    filters.querySelectorAll<HTMLInputElement>('input[name="in"]').forEach((r) => {
      r.checked = r.value === state.scope;
      r.disabled = !state.country;
    });
    providerSelect.value = state.provider;
    registerSelect.value = state.register;
    filters.querySelectorAll<HTMLInputElement>('input[name="names"]').forEach((r) => {
      r.checked = (r.value === 'others') === state.others;
      r.disabled = !state.provider;
    });
    CHECKS.forEach((k) => {
      const box = filters.querySelector<HTMLInputElement>(`input[name="${k}"]`);
      if (box) box.checked = state.checks.has(k);
    });
  };

  const writeUrl = () => {
    const url = new URL(location.href);
    const set = (k: string, v: string) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k));
    set('cat', [...state.cats].join(','));
    set('type', [...state.types].join(','));
    set('q', state.q.trim());
    set('kind', state.kind);
    set('f', [...state.checks].join(','));
    set('country', state.country);
    set('in', state.country ? state.scope : '');
    set('provider', state.provider);
    set('names', state.provider && state.others ? 'others' : '');
    set('register', state.register);
    set('sort', state.sort === 'fit' ? 'fit' : '');
    history.replaceState(history.state, '', url.toString().replace(/%2C/g, ','));
  };

  const ctx: CardContext = {
    countryName: (c) => cfg.countries[c] ?? cfg.blocs[c]?.name ?? c,
    categoryName: (id) => catName.get(id) ?? id,
  };
  const element = (e: Entry) => {
    let el = elements.get(e.card.id);
    if (!el) {
      const tpl = document.createElement('template');
      tpl.innerHTML = cardHtml(e.card, ctx);
      el = tpl.content.firstElementChild as HTMLElement;
      elements.set(e.card.id, el);
    }
    markStale(el, e);
    // Repaint only when the perspective changed since this card was last painted.
    if (el.dataset.paintedFor !== trustKey) {
      paintVerdicts(el, e.result);
      el.dataset.paintedFor = trustKey;
    }
    return el;
  };

  /** Re-evaluate every tool for the perspective client.ts resolved (body[data-trust]). */
  const evaluateAll = () => {
    if (!entries) return;
    const key = document.body.dataset.trust ?? '';
    trustKey = key;
    const trusted = key ? expandTrust(key.split(' '), cfg.blocs) : null;
    for (const e of entries) {
      e.result = trusted ? evaluate(e.view, trusted) : null;
      e.score = e.result ? sortScore(e.result) : 0;
    }
  };

  const apply = () => {
    const hasPerspective = document.body.dataset.perspective === 'set';
    // Filters on verdicts have no effect without a perspective, so they do not count as active.
    const checks = [...state.checks].filter((k) => hasPerspective || !NEEDS_PERSPECTIVE.includes(k));
    const active =
      checks.length +
      state.cats.size +
      state.types.size +
      (state.kind ? 1 : 0) +
      (state.country ? 1 : 0) +
      (state.provider ? 1 : 0) +
      (state.register ? 1 : 0);
    badge.hidden = active === 0;
    badge.textContent = String(active);
    resets.forEach(
      (r) => (r.hidden = active === 0 && state.checks.size === 0 && !state.q && r.closest('.filters') !== null),
    );
    filters.classList.toggle('no-perspective', !hasPerspective);
    // Until the data has loaded, the server-rendered first page stays as it is.
    if (!entries) return;

    const words = searchWords(state.q);
    const matches = entries.filter(
      (e) =>
        matchesSelection(e.card, state) &&
        (!state.kind || e.card.kind === state.kind) &&
        (!state.country || inCountry(e, state.country, state.scope)) &&
        (!state.provider || matchesProvider(e.view, state.provider, state.others)) &&
        (!state.register || inRegister(e, state.register)) &&
        words.every((w) => e.card.search.includes(w)) &&
        checks.every((k) => TESTS[k](e)),
    );
    if (state.sort === 'fit') matches.sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name));
    else matches.sort((a, b) => a.card.name.localeCompare(b.card.name));
    list.replaceChildren(...matches.slice(0, limit).map(element));

    const shown = matches.length;
    const visible = Math.min(limit, shown);
    more.hidden = visible === shown;
    moreStatus.textContent = `Showing ${visible} of ${shown.toLocaleString('en')} tools`;
    moreBar.setAttribute('width', String((visible / Math.max(shown, 1)) * 100));
    if (!moreBtn.dataset.ready) {
      moreBtn.dataset.ready = 'true';
      moreBtn.innerHTML =
        'Show more tools <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
    }
    const [firstCat] = state.cats;
    const [firstType] = state.types;
    const picked = state.cats.size + state.types.size;
    // With one category or subcategory chosen: its page, with an introduction and figures.
    const page =
      picked !== 1
        ? ''
        : firstCat
          ? `/categories/${firstCat}/`
          : parent.has(firstType!)
            ? `/categories/${parent.get(firstType!)}/${firstType}/`
            : '';
    about.hidden = !page;
    if (page) about.href = page;
    about.textContent = firstCat ? 'About this category' : 'About this subcategory';
    const where =
      picked === 1
        ? ` in ${firstCat ? catName.get(firstCat) : typeLabel(firstType!)}`
        : picked > 1
          ? ` in ${picked} ${state.types.size === 0 ? 'categories' : state.cats.size === 0 ? 'subcategories' : 'categories and subcategories'}`
          : '';
    const providerName = providerSelect.selectedOptions[0]?.dataset.name;
    const using = state.provider
      ? state.others
        ? ` documented without ${providerName}`
        : ` using ${providerName}`
      : '';
    const registerName = registerSelect.selectedOptions[0]?.dataset.name;
    const listed = state.register ? ` listed in ${registerName}` : '';
    count.textContent = `${shown} ${shown === 1 ? 'tool' : 'tools'}${where}${using}${listed}`;
    done.textContent = `Show ${shown} ${shown === 1 ? 'tool' : 'tools'}`;
    empty.hidden = shown > 0;
  };

  // A changed filter or sort starts again at the first page.
  const update = () => {
    writeUrl();
    limit = PAGE_SIZE;
    apply();
  };

  // A category box selects its category whole, a subcategory box one subcategory, a group box all its categories.
  catBoxes.forEach((b) =>
    b.addEventListener('change', () => {
      setCategory(state, tree, b.value, b.checked);
      sync();
      update();
    }),
  );
  typeBoxes.forEach((b) =>
    b.addEventListener('change', () => {
      setSubcategory(state, tree, b.value, b.checked);
      sync();
      update();
    }),
  );
  groupBoxes.forEach((g) =>
    g.addEventListener('change', () => {
      setGroup(state, tree, g.dataset.groupBox!, g.checked);
      sync();
      update();
    }),
  );
  const expand = (btn: HTMLButtonElement, open: boolean) => {
    btn.setAttribute('aria-expanded', String(open));
    document.getElementById(btn.getAttribute('aria-controls')!)!.hidden = !open;
  };
  const expanders = [...root.querySelectorAll<HTMLButtonElement>('.cat-expand')];
  expanders.forEach((btn) =>
    btn.addEventListener('click', () => expand(btn, btn.getAttribute('aria-expanded') !== 'true')),
  );
  // Open the groups that already have a selection (e.g. from a shared link), and the categories where only some
  // subcategories are chosen.
  expanders.forEach((btn) => {
    const category = btn.closest<HTMLElement>('.cat-category');
    const open = category
      ? (tree.subs.get(category.dataset.category!) ?? []).some((t) => state.types.has(t))
      : touchesGroup(state, tree, btn.closest<HTMLElement>('.cat-group')!.dataset.group!);
    if (open) expand(btn, true);
  });
  activeCats.addEventListener('click', (e) => {
    const tag = (e.target as HTMLElement).closest<HTMLElement>('.cat-tag');
    if (!tag) return;
    const position = [...activeCats.children].indexOf(tag);
    removeTag(state, tree, { kind: tag.dataset.kind as 'cat' | 'type' | 'subs', id: tag.dataset.id! });
    sync();
    update();
    // The tag is gone: go on at the next one, or at the results.
    const left = activeCats.children;
    ((left[Math.min(position, left.length - 1)] as HTMLElement | undefined) ?? count).focus();
  });
  let t: number | undefined;
  search.addEventListener('input', () => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      state.q = search.value;
      update();
    }, 80);
  });
  sort.addEventListener('change', () => {
    state.sort = sort.value === 'fit' ? 'fit' : 'name';
    update();
  });
  // Picking (or confirming) a perspective ranks the directory by fit for it.
  document.addEventListener('perspective-chosen', () => {
    state.sort = 'fit';
    sync();
    update();
  });
  filters.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.name === 'kind') state.kind = input.value;
    else if (input.name === 'country') {
      state.country = input.value;
      sync();
    } else if (input.name === 'in') state.scope = input.value as Scope;
    else if (input.name === 'provider') {
      state.provider = input.value;
      sync();
    } else if (input.name === 'names') state.others = input.value === 'others';
    else if (input.name === 'register') state.register = input.value;
    else if ((CHECKS as readonly string[]).includes(input.name)) {
      if (input.checked) state.checks.add(input.name as Check);
      else state.checks.delete(input.name as Check);
    }
    update();
  });
  resets.forEach((r) =>
    r.addEventListener('click', () => {
      Object.assign(state, {
        cats: new Set(),
        types: new Set(),
        q: '',
        kind: '',
        checks: new Set(),
        country: '',
        scope: '',
        provider: '',
        others: false,
        register: '',
        sort: state.sort,
      });
      sync();
      update();
      // The button is gone with the filters.
      (filters.classList.contains('open') ? done : count).focus();
    }),
  );
  // Small screens: the filters open as a full-screen overlay.
  const done = filters.querySelector<HTMLButtonElement>('.filters-done')!;
  /** What lies behind the open overlay: out of reach for keyboards and screen readers. */
  let behind: Element[] = [];
  const setOpen = (open: boolean) => {
    for (const el of behind) el.removeAttribute('inert');
    behind = [];
    if (open)
      for (let el: Element = filters; el !== document.body; el = el.parentElement!)
        for (const other of el.parentElement!.children)
          if (other !== el && !other.hasAttribute('inert')) behind.push(other);
    for (const el of behind) el.setAttribute('inert', '');
    for (const [name, value] of [
      ['role', 'dialog'],
      ['aria-modal', 'true'],
    ] as const)
      if (open) filters.setAttribute(name, value);
      else filters.removeAttribute(name);
    toggle.setAttribute('aria-expanded', String(open));
    filters.classList.toggle('open', open);
    document.documentElement.classList.toggle('filters-open', open);
    if (open) filters.querySelector<HTMLElement>('.filters-close')?.focus();
    else toggle.focus();
  };
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  filters.querySelector('.filters-close')!.addEventListener('click', () => setOpen(false));
  done.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && filters.classList.contains('open')) setOpen(false);
  });
  matchMedia('(min-width: 56.01rem)').addEventListener('change', (e) => {
    if (e.matches && filters.classList.contains('open')) setOpen(false);
  });
  // "/" focuses search, like many directories.
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || filters.classList.contains('open')) return;
    if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'SELECT') {
      e.preventDefault();
      search.focus();
    }
  });

  moreBtn.addEventListener('click', (e) => {
    if (!entries) return; // not loaded: follow the link to the A–Z list
    e.preventDefault();
    const first = limit;
    limit += PAGE_SIZE;
    apply();
    // Keep keyboard users in place: focus the first newly shown card.
    list.children[first]?.querySelector<HTMLElement>('.card-title a')?.focus({ preventScroll: true });
  });

  document.addEventListener('verdicts', () => {
    evaluateAll();
    limit = PAGE_SIZE;
    apply();
  });
  sync();
  apply();

  /** Without the data nothing can be filtered or sorted: say so instead of showing settings that have no effect. */
  const setFailed = (failed: boolean) => {
    loadError.hidden = !failed;
    for (const el of [search, sort, ...filters.querySelectorAll('fieldset')]) el.disabled = failed;
  };
  const load = async () => {
    retry.disabled = true;
    try {
      const r = await fetch('/directory.json');
      if (!r.ok) throw new Error(String(r.status));
      const data = (await r.json()) as { types: Record<string, string>; entries: DirectoryEntry[] };
      typeNames = new Map(Object.entries(data.types));
      const now = new Date();
      entries = data.entries.map((d) => ({ ...d, result: null, score: 0, stale: isStale(d.card.checked, now) }));
    } catch {
      // Keep the first page; "Show more" still leads to the A–Z list.
      setFailed(true);
      return;
    } finally {
      retry.disabled = false;
    }
    setFailed(false);
    // An old or mistyped link.
    for (const t of state.types) if (!typeNames.has(t)) state.types.delete(t);
    sync();
    evaluateAll();
    apply();
  };
  retry.addEventListener('click', () => void load());
  void load();
}
