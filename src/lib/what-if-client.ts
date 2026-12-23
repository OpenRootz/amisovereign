// What-if page: the form, and the result of what-if.ts written into the page. Runs on /directory.json, the same file for
// every visitor. As on /check/, no request may depend on the visitor's tools or on the event: links to tools are not
// prefetched, and the address holds the event only after the "#". The tools never get into the address of this page;
// they are added to a link only when the visitor copies one with them.
import cfg from 'virtual:site-config';
import { esc, type DirectoryEntry } from './card.ts';
import { ICON } from './client.ts';
import { DIMENSION_LABELS, expandTrust } from './evaluate.ts';
import { ENDED_LABEL, markOn } from './maintenance.ts';
import { plain, searchWords } from './text.ts';
import { loadTools, TOOLS_KEY, toolsFromHash, toolsToHash } from './tool-list.ts';
import type { Dataset } from './types.ts';
import type { WhatIfData } from './what-if-data.ts';
import {
  AFFECTED,
  afterTakeover,
  countryCounts,
  failure,
  GAP_TEXT,
  groupCounts,
  GROUPS,
  lawChangeText,
  linkText,
  MAJOR_HOSTS,
  orgOptions,
  sameNames,
  scenarioFromHash,
  scenarioText,
  scenarioToHash,
  simulate,
  takeoverChanges,
  takeoverEffect,
  whatIfDataset,
  type Affected,
  type Changes,
  type Effect,
  type Group,
  type OrgOption,
  type Scenario,
} from './what-if.ts';

const MAX_RESULTS = 8;
/** Tools named in a total. */
const MAX_NAMED = 5;
/** Rows of a group before "Show all": fewer for the groups without a link. */
const FIRST = 40;
const FIRST_OTHER = 10;
const QUIET = 'data-astro-prefetch="false" rel="noreferrer"';

type Event = Scenario['event'];
type Scope = 'link' | 'saved' | 'all';

const place = (code: string) => cfg.blocs[code]?.name ?? cfg.countries[code] ?? code;
const count = (n: number) => n.toLocaleString('en');
const plural = (n: number, one: string) => `${count(n)} ${one}${n === 1 ? '' : 's'}`;

export function initWhatIf() {
  const root = document.querySelector<HTMLElement>('#what-if');
  if (!root) return;
  const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const form = $<HTMLFormElement>('#wi-form');
  const search = $<HTMLInputElement>('#wi-search');
  const found = $('#wi-found');
  const results = $('#wi-results');
  const common = $('#wi-common');
  const country = $<HTMLSelectElement>('#wi-country-select');
  const buyer = $<HTMLSelectElement>('#wi-buyer-select');
  const loadError = $('#wi-load-error');
  const retry = loadError.querySelector('button')!;
  const title = $('#wi-title');
  const groupsBox = $('#wi-groups');
  const copied = $('#wi-copied');
  const radio = (name: string, value: string) => $<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);

  let ds: Dataset | null = null;
  let entries = new Map<string, DirectoryEntry>();
  /** Operators of the tools whose name is not unique. */
  let operators = new Map<string, string>();
  let options: Array<OrgOption & { search: string }> = [];
  let event: Event = 'provider';
  let org = '';
  let saved = loadTools();
  let linked = toolsFromHash(location.hash);
  let scope: Scope = linked ? 'link' : saved?.tools.length ? 'saved' : 'all';
  /** Groups with "Show all" pressed. */
  let expanded = new Set<Group>();
  /** The shown event, to notice when it is another one. */
  let shown = '';

  const listOf = (s: Scope) => (s === 'link' ? linked : s === 'saved' ? saved : null)?.tools ?? [];
  const scenario = (): Scenario | null => {
    if (event === 'country') return country.value ? { event, country: country.value } : null;
    if (!org) return null;
    return event === 'provider' ? { event, org } : { event, org, country: buyer.value };
  };

  // ---------- Result ----------

  const changeLines = ({ laws, verdicts }: Changes, judged: boolean): string[] => {
    const lines = laws.map((l) => `<strong>${esc(l.short)}</strong>: ${esc(lawChangeText(l))}`);
    for (const { dimension, before, after } of verdicts)
      lines.push(
        `<strong>${DIMENSION_LABELS[dimension]}</strong>: ` +
          [before, after]
            .map(
              ({ light }) =>
                `<span data-light="${light}"><span class="icon" aria-hidden="true">${ICON[light]}</span> ${light === 'self' ? 'you decide' : light}</span>`,
            )
            .join(' → ') +
          `. ${esc(after.reason)}`,
      );
    if (lines.length > 0) return lines;
    return [`<span class="muted">No change in the laws that reach it${judged ? ' or in its verdicts' : ''}.</span>`];
  };

  /** Icons of the effects; the words next to them say the same. */
  const MARK: Record<Effect['light'], string> = { bad: '✕', partial: '!', unknown: '?', self: '–' };

  const rowHtml = (t: Affected, effect: Effect | undefined, changes: Changes | undefined, judged: boolean) => {
    const product = ds!.products[t.id]!;
    const maker = product.kind === 'software' ? 'Developer' : 'Operator';
    const company = (product.operator && ds!.orgs[product.operator]?.name) || `${maker} not documented`;
    const mark = entries.get(t.id)?.card.mark;
    const ended = mark && markOn(mark).state === 'ended' ? ` <span class="tag tag-ended">${ENDED_LABEL}</span>` : '';
    const lines = [
      ...t.links.map((l) => esc(linkText(l, product, place))),
      ...(changes ? changeLines(changes, judged) : []),
      ...(t.gaps.length > 0
        ? [`<span class="muted">Not documented: ${esc(t.gaps.map((g) => GAP_TEXT[g]).join(', '))}</span>`]
        : []),
    ];
    return (
      `<li${effect ? ` data-light="${effect.light}"` : ''}><span><a href="/products/${esc(t.id)}/" ${QUIET}>${esc(product.name)}</a>${ended}<span class="wi-company small muted">${esc(company)}</span></span>` +
      (effect
        ? `<strong class="wi-effect"><span class="icon" aria-hidden="true">${MARK[effect.light]}</span><span>${esc(effect.text)}</span></strong>`
        : '') +
      `${lines.length > 0 ? `<ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}</li>`
    );
  };

  /** The totals at the top. Each tool counts once; its names are given for a list of one's own. */
  const tilesHtml = (tools: Affected[], effects: Map<string, Effect>, takeover: boolean) => {
    const light = (t: Affected) => effects.get(t.id)?.light;
    const linked = tools.filter((t) => AFFECTED.has(t.group));
    const tiles: Array<[Effect['light'], string, Affected[]]> = takeover
      ? [
          ['bad', 'under other laws or with changed verdicts', linked.filter((t) => light(t) !== 'self')],
          ['self', 'get a new owner in the chain, nothing else changes', linked.filter((t) => light(t) === 'self')],
        ]
      : [
          ['bad', 'down or cut off', linked.filter((t) => light(t) === 'bad')],
          ['partial', 'keep running, but lose something', linked.filter((t) => light(t) !== 'bad')],
        ];
    tiles.push(
      ['unknown', 'possibly affected', tools.filter((t) => t.group === 'possible')],
      ['unknown', 'unknown, facts are missing', tools.filter((t) => t.group === 'unknown')],
      ['self', 'without a recorded link', tools.filter((t) => t.group === 'self' || t.group === 'none')],
    );
    return tiles
      .filter(([, , list], i) => i === 0 || list.length > 0)
      .map(([l, label, list]) => {
        const names = list
          .map((t) => ds!.products[t.id]!.name + (operators.has(t.id) ? ` (${operators.get(t.id)})` : ''))
          .sort((a, b) => a.localeCompare(b, 'en'));
        const named =
          scope !== 'all' && names.length > 0
            ? `<span class="small">${esc(names.slice(0, MAX_NAMED).join(', '))}${names.length > MAX_NAMED ? ` and ${names.length - MAX_NAMED} more` : ''}</span>`
            : '';
        return `<li data-light="${list.length > 0 ? l : 'self'}"><strong>${count(list.length)}</strong><span>${label}</span>${named}</li>`;
      })
      .join('');
  };

  /** The laws a takeover brings within reach of the tools or takes away, over all of them. */
  const lawsHtml = (changes: Map<string, Changes>) => {
    if (changes.size === 0) return '';
    const totals = new Map<string, { gained: number; possibly: number; lost: number; other: number }>();
    for (const { laws } of changes.values())
      for (const l of laws) {
        const n = totals.get(l.short) ?? { gained: 0, possibly: 0, lost: 0, other: 0 };
        if (!l.after) n.lost += 1;
        else if (l.before) n.other += 1;
        else if (l.after.presumed) n.possibly += 1;
        else n.gained += 1;
        totals.set(l.short, n);
      }
    const lines = [...totals]
      .sort(([, a], [, b]) => b.gained - a.gained || b.possibly - a.possibly || b.lost - a.lost)
      .map(([law, n]) => {
        const parts: Array<[number, string]> = [
          [n.gained, 'newly in reach'],
          [n.possibly, 'possibly in reach, through an unconfirmed owner'],
          [n.other, 'in reach as before, but differently'],
          [n.lost, 'no longer in reach'],
        ];
        return `<li><strong>${esc(law)}</strong>: ${parts.flatMap(([k, what]) => (k > 0 ? [`${plural(k, 'tool')} ${what}`] : [])).join(', ')}</li>`;
      });
    return (
      '<h3>Laws that reach the tools</h3>' +
      (lines.length > 0
        ? `<ul>${lines.join('')}</ul>`
        : '<p>The same recorded laws reach these tools before and after.</p>')
    );
  };

  const summary = (tools: Affected[]) => {
    const n = groupCounts(tools);
    const affected = GROUPS.reduce((sum, g) => sum + (AFFECTED.has(g) ? n[g] : 0), 0);
    const total = tools.length;
    const first =
      affected === 0
        ? total === 1
          ? 'No confirmed link from your tool to this event is recorded.'
          : `None of ${plural(total, 'tool')} has a recorded, confirmed link to this event.`
        : total === 1
          ? 'Your tool is affected according to the data.'
          : `${count(affected)} of ${plural(total, 'tool')} ${affected === 1 ? 'is' : 'are'} affected according to the data.`;
    return [
      first,
      n.possible > 0 ? `Possibly affected: ${count(n.possible)}.` : '',
      n.unknown > 0 ? `Unknown because facts are missing: ${count(n.unknown)}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
  };

  const render = () => {
    const box = $('#wi-result');
    const s = scenario();
    $('#wi-perspective').hidden = event !== 'takeover';
    if (!ds || !s) {
      box.hidden = true;
      $('#wi-status').textContent = '';
      shown = '';
      return;
    }
    const key = `${scope}${scenarioToHash(s)}`;
    const same = key === shown;
    if (!same) {
      expanded = new Set();
      copied.textContent = '';
    }
    shown = key;
    const tools = simulate(ds, s, scope === 'all' ? undefined : listOf(scope));
    const text = scenarioText(s, ds);
    const codes = document.body.dataset.trust;
    const trust = codes ? expandTrust(codes.split(' '), cfg.blocs) : null;
    const changes = new Map<string, Changes>();
    const effects = new Map<string, Effect>();
    if (s.event === 'takeover') {
      const after = afterTakeover(ds, s);
      for (const t of tools)
        if (t.links.length > 0) {
          const change = takeoverChanges(ds.products[t.id]!, ds, after, trust);
          changes.set(t.id, change);
          effects.set(t.id, takeoverEffect(change));
        }
    } else
      for (const t of tools) {
        const effect = failure(t, ds.products[t.id]!, s);
        if (effect) effects.set(t.id, effect);
      }
    box.hidden = false;
    title.textContent = `What if ${text.title}?`;
    $('#wi-assumed').textContent = text.assumed;
    const missing = scope === 'all' ? 0 : listOf(scope).length - tools.length;
    const sum =
      tools.length === 0
        ? 'None of the listed tools is in the directory.'
        : summary(tools) +
          (missing > 0 ? ` Not in the directory any more, so left out: ${plural(missing, 'tool')}.` : '');
    $('#wi-sum').textContent = sum;
    $('#wi-tiles').innerHTML = tools.length > 0 ? tilesHtml(tools, effects, s.event === 'takeover') : '';
    $('#wi-status').textContent = `What if ${text.title}? ${sum}`;
    $('[data-copy="tools"]').hidden = scope === 'all';
    $('#wi-laws').innerHTML = lawsHtml(changes);
    /** What fails or changes most comes first. */
    const severity = (e: Effect | undefined) => (e ? ['bad', 'partial', 'unknown', 'self'].indexOf(e.light) : 0);
    const unfolded = new Set(
      [...groupsBox.querySelectorAll<HTMLDetailsElement>('details[open]')].map((d) => d.dataset.group),
    );
    groupsBox.innerHTML = GROUPS.map((g) => {
      const rows = tools
        .filter((t) => t.group === g)
        .sort(
          (a, b) =>
            severity(effects.get(a.id)) - severity(effects.get(b.id)) ||
            ds!.products[a.id]!.name.localeCompare(ds!.products[b.id]!.name, 'en'),
        );
      if (rows.length === 0) return '';
      const first = AFFECTED.has(g) || g === 'possible' ? FIRST : FIRST_OTHER;
      const visible = expanded.has(g) ? rows : rows.slice(0, first);
      const heading = `<h3 id="wi-${g}">${esc(text.groups[g].heading)} <span class="sx-count">${count(rows.length)}<span class="sr-only"> ${rows.length === 1 ? 'tool' : 'tools'}</span></span></h3>`;
      const body =
        `<p>${esc(text.groups[g].intro)}</p>` +
        `<ul class="wi-tools">${visible.map((t) => rowHtml(t, effects.get(t.id), changes.get(t.id), !!trust)).join('')}</ul>` +
        (visible.length < rows.length
          ? `<button type="button" class="btn btn-small" data-all="${g}">Show all ${count(rows.length)} tools</button>`
          : '');
      // Folded, so that they do not bury what fails; their totals stand at the top.
      return AFFECTED.has(g) || g === 'possible'
        ? `<section class="wi-group" aria-labelledby="wi-${g}">${heading}${body}</section>`
        : `<details class="wi-group" data-group="${g}"${unfolded.has(g) && same ? ' open' : ''}><summary>${heading}</summary>${body}</details>`;
    }).join('');
  };

  groupsBox.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-all]');
    if (!button) return;
    const list = button.previousElementSibling!;
    const before = list.children.length;
    const group = button.dataset.all as Group;
    expanded.add(group);
    render();
    const rows = groupsBox.querySelectorAll<HTMLElement>(`.wi-group:has(#wi-${group}) .wi-tools > li`);
    rows[before]?.querySelector('a')?.focus();
  });

  // ---------- Form ----------

  /** Countries by the number of tools a cut-off affects, in the list or the whole directory; most first. */
  let counted = '';
  const renderCountries = () => {
    const key = scope === 'all' ? 'all' : listOf(scope).join(',');
    if (!ds || key === counted) return;
    counted = key;
    const n = countryCounts(ds, scope === 'all' ? undefined : listOf(scope));
    const chosen = country.value;
    const [none, ...rest] = country.options;
    const of = (o: HTMLOptionElement) => n.get(o.value) ?? 0;
    rest.sort((a, b) => of(b) - of(a) || place(a.value).localeCompare(place(b.value), 'en'));
    for (const o of rest) o.textContent = `${place(o.value)} (${count(of(o))})`;
    country.replaceChildren(none!, ...rest);
    country.value = chosen;
  };

  const renderForm = () => {
    renderCountries();
    radio('event', event).checked = true;
    const [tools, listed] = [listOf('saved').length, listOf('link').length];
    $('#wi-saved').textContent = tools > 0 ? `My saved list (${plural(tools, 'tool')})` : 'My saved list';
    radio('tools', 'saved').disabled = tools === 0;
    $('#wi-no-list').hidden = tools > 0;
    $('#wi-linked').hidden = !linked;
    $('#wi-linked span').textContent = `The list from the link (${plural(listed, 'tool')})`;
    radio('tools', scope).checked = true;
    $('#wi-org').hidden = event === 'country';
    $('#wi-country').hidden = event !== 'country';
    $('#wi-buyer').hidden = event !== 'takeover';
    $('#wi-search-label').textContent = event === 'takeover' ? 'Which vendor is bought?' : 'Which provider?';
    const picked = $('#wi-picked');
    const name = org && ds?.orgs[org]?.name;
    picked.hidden = !name;
    picked.innerHTML = name ? `Chosen: <strong>${esc(name)}</strong>` : '';
    common.hidden = event !== 'provider' || search.value.trim() !== '';
    for (const b of common.querySelectorAll<HTMLElement>('[data-org]'))
      b.setAttribute('aria-pressed', String(b.dataset.org === org));
  };

  /** The event goes into the address, so a reload keeps it. A list from a link stays there until another one is used. */
  const remember = () => {
    const s = scenario();
    const tools = scope === 'link' && linked ? toolsToHash(linked).slice(1) : '';
    const hash = [s ? scenarioToHash(s).slice(1) : '', tools].filter(Boolean).join('&');
    history.replaceState(history.state, '', location.pathname + location.search + (hash ? `#${hash}` : ''));
  };
  const update = () => {
    renderForm();
    render();
    remember();
  };

  const renderResults = () => {
    const words = searchWords(search.value);
    common.hidden = event !== 'provider' || words.length > 0;
    if (words.length === 0) {
      found.textContent = '';
      return void results.replaceChildren();
    }
    const rank = (o: (typeof options)[number]) => {
      const name = plain(o.org.name);
      const known = plain(MAJOR_HOSTS.get(o.org.id) ?? '');
      return name.startsWith(words[0]!) || known.startsWith(words[0]!)
        ? 0
        : words.every((w) => name.includes(w))
          ? 1
          : 2;
    };
    const hits = options
      .filter((o) => event !== 'provider' || o.named)
      .filter((o) => words.every((w) => o.search.includes(w)))
      .sort((a, b) => rank(a) - rank(b));
    found.textContent =
      hits.length === 0
        ? 'No company found. Only companies recorded for a tool can be picked.'
        : hits.length > MAX_RESULTS
          ? `${count(hits.length)} companies found, the first ${MAX_RESULTS} shown`
          : `${hits.length} ${hits.length === 1 ? 'company' : 'companies'} found`;
    results.innerHTML = hits
      .slice(0, MAX_RESULTS)
      .map((o) => {
        // The tool that was searched for comes first.
        const named = o.runs.toSorted(
          (a, b) => Number(words.some((w) => plain(b).includes(w))) - Number(words.some((w) => plain(a).includes(w))),
        );
        const runs =
          named.length > 0 ? `runs ${named[0]}${named.length > 1 ? ` and ${named.length - 1} more` : ''}` : '';
        return `<li><button type="button" data-org="${esc(o.org.id)}"><span>${esc(o.org.name)} <span class="small muted">${esc([o.org.country ? place(o.org.country) : '', runs].filter(Boolean).join(' · '))}</span></span><span class="small">Choose</span></button></li>`;
      })
      .join('');
  };

  const pick = (e: MouseEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-org]')?.dataset.org;
    if (!id) return;
    org = id;
    const searched = search.value !== '';
    search.value = '';
    renderResults();
    update();
    // The list of results is gone; for a takeover the buyer comes next.
    if (searched) (event === 'takeover' ? buyer : title).focus();
  };
  results.addEventListener('click', pick);
  common.addEventListener('click', pick);
  search.addEventListener('input', renderResults);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    results.querySelector('button')?.focus();
  });
  form.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement | HTMLSelectElement;
    if (input === search) return;
    if (input.name === 'event') {
      event = input.value as Event;
      renderResults();
    } else if (input.name === 'tools') scope = input.value as Scope;
    update();
  });

  root.addEventListener('click', async (e) => {
    const what = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]')?.dataset.copy;
    const s = scenario();
    if (!what || !s) return;
    const tools = what === 'tools' ? `&${toolsToHash({ tools: listOf(scope) }).slice(1)}` : '';
    const link = `${location.origin}/what-if/${scenarioToHash(s)}${tools}`;
    const note = tools ? 'Anyone who has it can read the list of tools.' : 'It does not contain your tools.';
    try {
      await navigator.clipboard.writeText(link);
      copied.textContent = `Link copied. ${note}`;
    } catch {
      copied.textContent = `Copy this link: ${link}`;
    }
  });

  // ---------- Start, and changes from outside ----------

  const readAddress = () => {
    const s = ds && scenarioFromHash(location.hash, ds);
    if (!s) return;
    event = s.event;
    if (s.event !== 'country') org = s.org;
    if (s.event === 'country') country.value = s.country;
    if (s.event === 'takeover') buyer.value = s.country;
  };
  window.addEventListener('hashchange', () => {
    if (!new URLSearchParams(location.hash.slice(1)).has('event')) return;
    linked = toolsFromHash(location.hash);
    if (linked) scope = 'link';
    else if (scope === 'link') scope = saved?.tools.length ? 'saved' : 'all';
    readAddress();
    update();
  });
  const readSaved = () => {
    saved = loadTools();
    if (scope === 'saved' && !saved?.tools.length) scope = 'all';
    renderForm();
    render();
  };
  // The list was changed in another tab, or before the back button brought this page back as it was.
  window.addEventListener('storage', (e) => {
    if (e.key === TOOLS_KEY || e.key === null) readSaved();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) readSaved();
  });
  document.addEventListener('verdicts', () => {
    if (event === 'takeover') render();
  });

  const load = async () => {
    retry.disabled = true;
    try {
      const r = await fetch('/directory.json');
      if (!r.ok) throw new Error(String(r.status));
      const list = ((await r.json()) as { entries: DirectoryEntry[] }).entries;
      const data = JSON.parse(document.getElementById('what-if-data')!.textContent!) as WhatIfData;
      entries = new Map(list.map((e) => [e.card.id, e]));
      ds = whatIfDataset(list, data, cfg);
      operators = sameNames(ds);
    } catch {
      loadError.hidden = false;
      return;
    } finally {
      retry.disabled = false;
    }
    loadError.hidden = true;
    options = orgOptions(ds).map((o) => ({
      ...o,
      search: plain([o.org.name, MAJOR_HOSTS.get(o.org.id) ?? '', ...o.runs].join(' ')),
    }));
    common.innerHTML = options
      .filter((o) => MAJOR_HOSTS.has(o.org.id))
      .toSorted((a, b) => b.hosts - a.hosts)
      .map(
        (o) =>
          `<button type="button" class="btn btn-small" data-org="${esc(o.org.id)}">${esc(MAJOR_HOSTS.get(o.org.id)!)}</button>`,
      )
      .join('');
    search.disabled = false;
    readAddress();
    renderForm();
    render();
  };
  retry.addEventListener('click', () => void load());
  renderForm();
  void load();
}
