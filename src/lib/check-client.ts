// "Check my tools" page: the list of tools and the report on it (tools-report.ts). Everything runs on /directory.json,
// which is the same file for every visitor. No request may depend on the chosen tools: links from the report are not
// prefetched and do not say where the visitor comes from, no flags are loaded, and nothing is put in the query string.
import cfg from 'virtual:site-config';
import { esc, type DirectoryEntry } from './card.ts';
import { ICON } from './client.ts';
import { expandTrust, sortScore, type Light } from './evaluate.ts';
import { markLabel, markOn } from './maintenance.ts';
import { formatDate, STALE_MONTHS } from './freshness.ts';
import {
  asVisit,
  changedSince,
  deleteVisit,
  loadVisit,
  saveVisit,
  type ChangedTool,
  type ChangesFile,
} from './last-visit.ts';
import { youHost } from './kind.ts';
import { levelMeter, levelScale } from './levels.ts';
import { matchTools, type OpenName } from './match-tools.ts';
import { plain, searchWords } from './text.ts';
import {
  deleteTools,
  loadTools,
  sameTools,
  saveTools,
  TOOLS_KEY,
  toolsFromHash,
  toolsToHash,
  type ToolList,
} from './tool-list.ts';
import {
  EXPIRY_MONTHS,
  findings,
  toolRegisters,
  toolsReport,
  type LawRow,
  type ListedTool,
  type RegisterScheme,
  type RegisterTool,
  type Report,
  type ReportedTool,
  type Shared,
  type UnknownFact,
} from './tools-report.ts';

const MAX_RESULTS = 8;
/** For links that depend on the list: not loaded ahead, and the server is not told that they were on this page. */
const QUIET = 'data-astro-prefetch="false" rel="noreferrer"';

const FACT: Record<UnknownFact, string> = {
  operator: 'Operator or developer',
  country: 'Country of the operator or an owner',
  owner: 'Owner (only presumed)',
  location: 'Where data is stored',
  providers: 'Providers it runs on',
  export: 'Data export',
};
const COVERS = { product: 'The product', edition: 'A separate edition', part: 'Part of the offer' };
const ROLE = { operator: 'operator', owner: 'owner', dependency: 'provider' };

const place = (code: string | undefined) => (code ? (cfg.blocs[code]?.name ?? cfg.countries[code] ?? code) : '');
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function initCheck() {
  const root = document.querySelector<HTMLElement>('#check');
  if (!root) return;
  const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const search = $<HTMLInputElement>('#check-search');
  const found = $('#check-found');
  const results = $('#check-results');
  const paste = $<HTMLTextAreaElement>('#check-paste');
  const pasteAdd = $<HTMLButtonElement>('#check-paste-add');
  const status = $('#check-status');
  const openBox = $('#check-open');
  const loadError = $('#check-load-error');
  const retry = loadError.querySelector('button')!;
  const title = $('#check-tools-title');
  const savedNote = $('#check-saved');
  const chips = $('#check-chips');
  const form = $('#check-form');
  const reportBox = $('#check-report');
  const action = (name: string) => $<HTMLButtonElement>(`[data-do="${name}"]`);
  const lawIds = JSON.parse(document.getElementById('check-laws')!.textContent!) as Record<string, string>;

  const schemes = JSON.parse(document.getElementById('check-schemes')!.textContent!) as Record<string, RegisterScheme>;

  let entries = new Map<string, DirectoryEntry>();
  let saved = loadTools();
  let open: OpenName[] = [];
  // A reload or the back button keeps the list (history.state), then a link counts, then the saved list.
  const kept = (history.state as { tools?: ToolList } | null)?.tools;
  const linked = toolsFromHash(location.hash);
  let mine: ToolList = kept ?? linked ?? saved ?? { tools: [] };
  let changes: ChangesFile | null = null;
  // The visit the saved list is compared with. A reload keeps it, so the marks do not vanish with it.
  let since = saved ? asVisit((history.state as { since?: unknown } | null)?.since) : null;
  /** This visit is stored already. */
  let visited = false;

  /** Keeps the list with this tab's history entry, which survives a reload and is sent nowhere. */
  const keep = () => {
    // An edited list no longer is the one in the link.
    const hash = toolsFromHash(location.hash);
    const url = hash && !sameTools(hash, mine) ? location.pathname + location.search : location.href;
    history.replaceState({ ...(history.state as object | null), tools: mine, since }, '', url);
  };

  /** Stores this visit once the visitor sees their saved list with its changes. */
  const visit = () => {
    if (visited || !changes?.asOf || !saved) return;
    // Another tab may have deleted the list: then nothing about it may be stored again.
    saved = loadTools();
    if (!saved || !sameTools(saved, mine)) return;
    since ??= loadVisit();
    saveVisit({ at: new Date().toISOString(), records: changes.asOf });
    visited = true;
    keep();
  };
  /** The tools of the saved list that changed since the last visit. */
  const changed = (): ChangedTool[] =>
    changes && saved
      ? changedSince(
          changes,
          saved.tools.filter((id) => mine.tools.includes(id) && entries.has(id)),
          since,
        )
      : [];

  const nameOf = (id: string) => entries.get(id)?.card.name ?? id;

  // ---------- Report ----------

  /** The tools behind a finding or a bar, shown alone in the overview when selected. */
  interface Selection {
    label: string;
    tools: string[];
    href?: string;
  }
  let selections = new Map<string, Selection>();
  let selected = '';
  const opened = new Set<string>();
  const lawHref = (short: string) => `/laws/${lawIds[short] ?? ''}/`;

  const MAX_CHANGED = 5;
  const changeLines = ({ changes: days }: ChangedTool) =>
    days.flatMap((d) => d.lines.map((l) => `${esc(l)} <span class="muted">(${formatDate(d.day)})</span>`));
  const changesHtml = (tools: ChangedTool[]) => {
    const day = new Date(since!.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    if (tools.length === 0)
      return `<p class="small muted">No changes to your saved tools since your visit on ${day}.</p>`;
    const item = (t: ChangedTool) =>
      `<li><a href="/products/${esc(t.id)}/" ${QUIET}>${esc(nameOf(t.id))}</a><ul>${changeLines(t)
        .map((l) => `<li>${l}</li>`)
        .join('')}</ul></li>`;
    const [first, rest] = [tools.slice(0, MAX_CHANGED), tools.slice(MAX_CHANGED)];
    return (
      `<h2 id="changed">Changed since your last visit</h2><p class="small muted">${plural(tools.length, 'record')} changed since ${day}. <a href="#since">What counts as a change</a></p>` +
      `<ul class="changes">${first.map(item).join('')}</ul>` +
      (rest.length > 0
        ? `<details class="dep-details"><summary>${rest.length} more</summary><ul class="changes">${rest.map(item).join('')}</ul></details>`
        : '')
    );
  };

  const findingsHtml = (r: Report) => {
    const { findings: found } = findings(r);
    const pick = r.contentExposed
      ? ''
      : '<li class="check-finding" data-light="unknown"><span class="icon" aria-hidden="true">?</span><span><strong>Choose a perspective above</strong><span class="small muted">Which laws are foreign to you depends on whom you trust.</span></span></li>';
    return (
      pick +
      found
        .map((f) => {
          const key = `finding:${f.id}`;
          selections.set(key, { label: f.title, tools: f.tools });
          return (
            `<li><button type="button" class="check-finding" data-light="${f.light}" data-select="${key}" aria-pressed="${selected === key}">` +
            `<span class="icon" aria-hidden="true">${f.light === 'partial' ? '!' : ICON[f.light]}</span><span><strong>${esc(f.title)}</strong><span class="small muted">${esc(f.detail)}</span></span></button></li>`
          );
        })
        .join('')
    );
  };

  interface Bar {
    key: string;
    name: string;
    note: string;
    tools: string[];
    href?: string;
  }
  const MAX_BARS = 5;
  const commonHtml = (r: Report) => {
    const total = r.tools.length;
    const bar = ({ key, name, note, tools, href }: Bar) => {
      selections.set(key, { label: name, tools, ...(href ? { href } : {}) });
      return (
        `<li><button type="button" class="check-bar-row" data-select="${esc(key)}" aria-pressed="${selected === key}">` +
        `<span class="check-bar-name">${esc(name)}</span><span class="check-bar-n">${tools.length}<span class="sr-only"> of ${total} tools</span></span>` +
        `<svg viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true"><rect width="${(tools.length / total) * 100}" height="1"></rect></svg>` +
        `<span class="small muted">${esc(note)}</span></button></li>`
      );
    };
    const group = (heading: string, bars: Bar[], note = '') => {
      if (bars.length === 0) return '';
      const [first, rest] = [bars.slice(0, MAX_BARS), bars.slice(MAX_BARS)];
      return (
        `<div><h3>${heading}</h3><ul class="check-bars">${first.map(bar).join('')}</ul>` +
        (rest.length > 0
          ? `<details class="dep-details"${rest.some((b) => b.key === selected) ? ' open' : ''}><summary>${rest.length} more</summary><ul class="check-bars">${rest.map(bar).join('')}</ul></details>`
          : '') +
        (note ? `<p class="small muted">${note}</p>` : '') +
        '</div>'
      );
    };
    const law = (l: LawRow): Bar => {
      const parts: Array<[string[], string]> = [
        [l.content, 'content'],
        [l.metadata, 'metadata only'],
        [l.vendor, 'vendor only'],
        [l.possible, 'possible, owner unconfirmed'],
      ];
      return {
        key: `law:${l.lawShort}`,
        name: l.lawShort,
        note: parts.flatMap(([ids, what]) => (ids.length > 0 ? [`${ids.length} ${what}`] : [])).join(' · '),
        tools: parts.flatMap(([ids]) => ids),
        href: lawHref(l.lawShort),
      };
    };
    const company =
      (kind: string) =>
      (s: Shared): Bar => ({ key: `${kind}:${s.name}`, name: s.name, note: place(s.country), tools: s.tools });
    const gap = r.unknown.find((u) => u.fact === 'providers')?.tools.length ?? 0;
    return (
      group(r.contentExposed ? 'Foreign laws' : 'Laws', r.laws.filter((l) => l.foreign !== false).map(law)) +
        group('Laws within your trust', r.laws.filter((l) => l.foreign === false).map(law)) +
        group(
          'Run on',
          r.builtOn.map(company('provider')),
          gap > 0 ? `A minimum: for ${plural(gap, 'tool')} no provider is documented.` : '',
        ) +
        group('Vendor also uses', r.backOffice.map(company('service'))) +
        group('Same owner', r.owners.map(company('owner'))) || '<p class="muted">Nothing recorded.</p>'
    );
  };

  const cell = (light: Light, text: string) =>
    `<span class="check-cell" data-light="${light}"><span class="icon" aria-hidden="true">${ICON[light]}</span><span>${esc(text)}</span></span>`;

  const lawCell = ({ entry: { view }, result }: ReportedTool) => {
    if (!result) {
      const n = new Set(view.reaches.map((r) => r.lawShort)).size;
      return `<span class="muted">${n === 0 ? 'None known' : plural(n, 'law')}</span>`;
    }
    const { light } = result.legal;
    const metadata = result.foreignReaches.some((r) => !r.presumed && r.exposes === 'metadata');
    const text = { bad: 'Content', partial: metadata ? 'Metadata' : 'Vendor only', good: 'None known', self: '' };
    return cell(light, light === 'unknown' ? 'Unclear' : text[light]);
  };
  const listedCell = ({ entry: { view }, result }: ReportedTool) => {
    const sanctioned = view.sanctions.some((h) => h.kind === 'sanctions');
    const text = view.sanctions.length === 0 ? 'None' : sanctioned ? 'Sanctions' : 'Restrictions';
    if (!result) return `<span class="muted">${text}</span>`;
    const { light } = result.sanctions;
    return cell(light, light === 'bad' ? 'Binding on you' : light === 'unknown' ? 'Unclear' : text);
  };
  const runsCell = ({ entry, runsOn }: ReportedTool) => {
    const [first, ...rest] = runsOn;
    if (first)
      return `${esc(first)}${rest.length > 0 ? ` <span class="muted" title="${esc(rest.join(', '))}">+${rest.length}</span>` : ''}`;
    return `<span class="muted">${youHost(entry.view.product) ? 'Where you host it' : 'Not documented'}</span>`;
  };
  const leavingCell = ({ entry: { view, card } }: ReportedTool, r: Report) => {
    const { open_source: open, self_hostable: host } = view.product;
    if (r.hardToLeave.includes(card.id)) return cell('bad', 'Hard');
    if (r.leavingUnknown.includes(card.id)) return cell('unknown', 'Export unknown');
    if (host) return open === 'full' ? cell('good', 'Open, self-hosted') : cell('partial', 'Self-hosted');
    if (open === 'full' || open === 'open-core') return cell('partial', 'Open source');
    return cell('partial', view.product.data_export === 'open-format' ? 'Open export' : 'Open apps');
  };
  const gapsCell = ({ missing, stale }: ReportedTool) =>
    missing.length + (stale ? 1 : 0) === 0
      ? '<span class="muted">None</span>'
      : `<span>${[missing.length > 0 ? plural(missing.length, 'gap') : '', stale ? 'old record' : ''].filter(Boolean).join(', ')}</span>`;

  const hitText = (h: ListedTool['hits'][number]) =>
    `${h.org} (${h.presumed ? 'presumed ' : ''}${ROLE[h.role]}): ${h.kind === 'sanctions' ? 'sanctions' : 'restriction list'}, ${h.where === 'UN' ? 'United Nations' : place(h.where)}` +
    (h.binding ? (h.kind === 'sanctions' ? ' – binding on you' : ' – your own jurisdiction') : '');

  /** Everything recorded about one tool, below its row. */
  const detailHtml = (t: ReportedTool, r: Report, news: ChangedTool | undefined) => {
    const { card } = t.entry;
    const laws = r.laws.flatMap((l) => {
      const what = l.content.includes(card.id)
        ? 'content'
        : l.metadata.includes(card.id)
          ? 'metadata only'
          : l.vendor.includes(card.id)
            ? 'vendor only, not your data'
            : l.possible.includes(card.id)
              ? 'possible, through an unconfirmed owner'
              : '';
      const trusted = l.foreign === false ? ', within your trust' : '';
      return what ? [`<a href="${esc(lawHref(l.lawShort))}" ${QUIET}>${esc(l.lawShort)}</a> (${what}${trusted})`] : [];
    });
    const hits = r.listed.find((x) => x.id === card.id)?.hits ?? [];
    const where = card.hosting.map(place).join(', ');
    const org = (o: { name: string; country?: string; presumed?: true }) =>
      `${esc(o.name)}${o.country ? ` (${esc(place(o.country))})` : ''}${o.presumed ? ', presumed' : ''}`;
    const facts: Array<[string, string]> = [
      ['Changed since your last visit', news ? changeLines(news).join('<br>') : ''],
      [card.kind === 'software' ? 'Developed by' : 'Run by', card.operator ? org(card.operator) : 'Not documented'],
      ['Owned by', card.owners.map(org).join('; ')],
      [
        'Data in',
        youHost(t.entry.view.product)
          ? 'Where you host it'
          : where
            ? `${esc(where)}${card.choice ? ' (your choice)' : ''}`
            : 'Not documented',
      ],
      ['Laws', laws.join('<br>') || 'None known'],
      ['Listings', hits.map((h) => esc(hitText(h))).join('<br>')],
      ['Runs on', esc(t.runsOn.join(', '))],
      ['Vendor also uses', esc(t.uses.join(', '))],
      ['Not documented', esc(t.missing.map((f) => FACT[f]).join(', '))],
      ['Maintenance', card.mark ? esc(markLabel(markOn(card.mark))) : ''],
      ['Last checked', `${formatDate(card.checked)}${t.stale ? ` (more than ${STALE_MONTHS} months ago)` : ''}`],
    ];
    return (
      `<dl>${facts.map(([k, v]) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '')).join('')}</dl>` +
      `<a href="/products/${esc(card.id)}/" ${QUIET}>All facts and sources for ${esc(card.name)}</a>`
    );
  };

  const COLUMNS = ['Tool', 'Foreign laws', 'Listings', 'Runs on', 'Leaving', 'Not documented'];
  const tableHtml = (r: Report, news: ChangedTool[]) => {
    const only = selections.get(selected)?.tools;
    const shown = r.tools
      .filter((t) => !only || only.includes(t.entry.card.id))
      .sort(
        (a, b) =>
          (a.result && b.result ? sortScore(a.result) - sortScore(b.result) : 0) ||
          a.entry.card.name.localeCompare(b.entry.card.name),
      );
    const head = COLUMNS.map((c, i) => (i === 1 && !r.contentExposed ? 'Laws' : c));
    const row = (t: ReportedTool) => {
      const { id, name } = t.entry.card;
      const open = opened.has(id);
      const own = news.find((n) => n.id === id);
      // Left out of the cards on small screens.
      const nothing = [false, t.entry.view.sanctions.length === 0, false, false, t.missing.length === 0 && !t.stale];
      const cells = [lawCell(t), listedCell(t), runsCell(t), leavingCell(t, r), gapsCell(t)];
      return (
        `<tr class="check-row" role="row"><th scope="row" role="rowheader"><button type="button" data-toggle="${esc(id)}" aria-expanded="${open}" aria-controls="detail-${esc(id)}">` +
        `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"></path></svg><span>${esc(name)}${own ? ' <span class="check-new">Changed</span>' : ''}</span></button></th>` +
        cells
          .map(
            (c, i) =>
              `<td role="cell" data-label="${head[i + 1]}"${nothing[i] ? ' class="check-nothing"' : ''}>${c}</td>`,
          )
          .join('') +
        `</tr><tr class="check-detail" role="row" id="detail-${esc(id)}"${open ? '' : ' hidden'}><td role="cell" colspan="${COLUMNS.length}">${detailHtml(t, r, own)}</td></tr>`
      );
    };
    return (
      `<table class="check-table" role="table" aria-labelledby="overview"><thead role="rowgroup"><tr role="row">${head.map((h) => `<th scope="col" role="columnheader">${h}</th>`).join('')}</tr></thead>` +
      `<tbody role="rowgroup">${shown.map(row).join('')}</tbody></table>`
    );
  };

  const registersHtml = (groups: ReturnType<typeof toolRegisters>) => {
    const until = ({ until: dates = [], ends, audited }: RegisterTool) => {
      const [first] = dates;
      if (!first) return audited ? `Audited to ${formatDate(audited)}` : '<span class="muted">Not stated</span>';
      const date = `${dates.length > 1 ? 'First ends ' : ''}${formatDate(first)}`;
      if (!ends) return date;
      return `${date} <strong class="check-ends">${ends === 'soon' ? `Within ${EXPIRY_MONTHS} months` : 'This date has passed'}</strong>`;
    };
    const row = (scheme: RegisterScheme) => (t: RegisterTool) =>
      `<tr><th scope="row"><a href="/products/${esc(t.id)}/#registers" ${QUIET}>${esc(nameOf(t.id))}</a></th>` +
      `<td>${esc(t.levels?.join(', ') ?? scheme.status ?? 'Not stated')}${t.levels ? ` ${levelMeter(t.levels, scheme)}` : ''}${t.entries > 1 ? ` <span class="muted">(${t.entries} entries)</span>` : ''}</td>` +
      `<td>${t.scopes.map((s) => COVERS[s]).join(', ')}</td><td>${until(t)}</td></tr>`;
    return groups
      .map(
        (g) =>
          `<table class="check-registers"><caption>${esc(g.name)} <span class="small muted">${esc(place(g.jurisdiction))}</span>` +
          `<span class="check-means small muted">${esc(g.means)}${g.no_register ? ` ${esc(g.no_register)}` : ''}${g.levels ? ` ${esc(levelScale(g))}` : ''}</span></caption>` +
          `<thead><tr><th scope="col">Tool</th><th scope="col">Level</th><th scope="col">Covers</th><th scope="col">Valid until</th></tr></thead>` +
          `<tbody>${g.tools.map(row(g)).join('')}</tbody></table>`,
      )
      .join('');
  };

  const renderReport = () => {
    const known = mine.tools.flatMap((id) => entries.get(id) ?? []);
    reportBox.hidden = known.length === 0;
    if (known.length === 0) return;
    const trust = document.body.dataset.trust;
    const trusted = trust ? expandTrust(trust.split(' '), cfg.blocs) : null;
    const report = toolsReport(known, trusted);
    selections = new Map();
    const news = changed();
    const changesBox = $('#check-changes');
    changesBox.hidden = !since || !changes || !saved;
    changesBox.innerHTML = changesBox.hidden ? '' : changesHtml(news);
    $('#check-findings').innerHTML = findingsHtml(report);
    $('#check-common').innerHTML = commonHtml(report);
    // The selection may be gone with a removed tool or another perspective.
    const selection = selections.get(selected);
    if (!selection) selected = '';
    const { quiet } = findings(report);
    $('#check-quiet').textContent = quiet.length > 0 ? `Nothing recorded: ${quiet.join(', ')}.` : '';
    $('#check-table').innerHTML = tableHtml(report, news);
    const registers = toolRegisters(known, schemes, trusted);
    $('#check-registers').hidden = registers.length === 0;
    $('#check-registers-list').innerHTML = registersHtml(registers);
    $('#check-filter').innerHTML = selection
      ? `Showing ${selection.tools.length} of ${known.length}: <strong>${esc(selection.label)}</strong>${selection.href ? ` · <a href="${esc(selection.href)}" ${QUIET}>About this law</a>` : ''} · <button type="button" class="check-all" data-select="">Show all</button>`
      : report.contentExposed
        ? 'Worst fit for your perspective first. Select a tool for details.'
        : 'Select a tool for details.';
  };

  reportBox.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const select = target.closest<HTMLElement>('[data-select]');
    if (select) {
      const key = select.dataset.select!;
      selected = key === selected ? '' : key;
      renderReport();
      // The clicked button was rendered anew. On a small screen the overview is further down.
      const again = [...reportBox.querySelectorAll<HTMLElement>('[data-select]')].find((b) => b.dataset.select === key);
      const overview = $('#overview');
      (key ? (again ?? overview) : overview).focus({ preventScroll: true });
      const { top } = overview.getBoundingClientRect();
      if (selected && (top < 0 || top > innerHeight * 0.75)) overview.scrollIntoView();
      return;
    }
    const row = target.closest<HTMLElement>('.check-row');
    const toggle = row?.querySelector<HTMLElement>('[data-toggle]');
    if (!toggle) return;
    const id = toggle.dataset.toggle!;
    const open = !opened.has(id);
    if (open) opened.add(id);
    else opened.delete(id);
    toggle.setAttribute('aria-expanded', String(open));
    document.getElementById(`detail-${id}`)!.hidden = !open;
  });

  // ---------- List of tools ----------

  const renderOpen = () => {
    const missing = mine.tools.filter((id) => !entries.has(id));
    openBox.hidden = open.length + missing.length === 0;
    const operator = (id: string) => {
      const name = entries.get(id)?.card.operator?.name;
      return name ? ` <span class="small muted">${esc(name)}</span>` : '';
    };
    openBox.innerHTML =
      (open.length > 0
        ? `<h3>${plural(open.length, 'name')} not matched</h3><p class="small">Not in the report. Pick the right tool or dismiss the name. Is a tool missing? <a href="/contact/">Suggest it</a>.</p>` +
          `<ul>${open
            .map(
              (o, i) =>
                `<li><strong>${esc(o.input)}</strong>` +
                (o.candidates.length > 0
                  ? `<span class="small muted">Did you mean</span>${o.candidates.map((id) => `<button type="button" class="btn btn-small" data-open="${i}" data-pick="${esc(id)}">${esc(nameOf(id))}${operator(id)}</button>`).join('')}`
                  : '<span class="small muted">No tool with a similar name</span>') +
                `<button type="button" class="check-x" data-open="${i}" aria-label="Dismiss ${esc(o.input)}">×</button></li>`,
            )
            .join('')}</ul>`
        : '') +
      (missing.length > 0
        ? `<h3>No longer in the directory</h3><ul>${missing
            .map(
              (id) =>
                `<li><strong>${esc(id)}</strong><button type="button" class="check-x" data-remove="${esc(id)}" aria-label="Remove ${esc(id)}">×</button></li>`,
            )
            .join('')}</ul>`
        : '');
  };

  /** The form is open while the list is being made, and closed once there is a report to read. */
  const setEditing = (open: boolean) => {
    const editing = open || mine.tools.length === 0;
    form.hidden = !editing;
    action('edit').setAttribute('aria-expanded', String(editing));
    action('edit').textContent = editing ? 'Done' : 'Edit list';
  };
  const renderActions = () => {
    const any = mine.tools.length > 0;
    const same = saved !== null && sameTools(saved, mine);
    title.textContent = any ? plural(mine.tools.length, 'tool') : 'Add your tools';
    action('edit').hidden = !any;
    action('save').hidden = !any || same;
    action('save').textContent = saved ? 'Replace saved list' : 'Save in this browser';
    action('load').hidden = !saved || same;
    action('delete').hidden = !saved;
    action('link').hidden = !any;
    if (!any) setEditing(true);
    savedNote.textContent = same
      ? 'Saved in this browser.'
      : saved
        ? `${any ? 'Not saved. ' : ''}This browser holds ${any ? 'another' : 'a'} list with ${plural(saved.tools.length, 'tool')}.`
        : any
          ? 'Not saved.'
          : '';
    chips.hidden = !any;
    chips.innerHTML =
      mine.tools
        .filter((id) => entries.has(id))
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
        .map(
          (id) =>
            `<li>${esc(nameOf(id))}<button type="button" class="check-x" data-remove="${esc(id)}" aria-label="Remove ${esc(nameOf(id))}">×</button></li>`,
        )
        .join('') +
      '<li class="check-clear"><button type="button" class="check-all" data-do="clear">Remove all</button></li>';
  };

  const renderResults = () => {
    const words = searchWords(search.value);
    if (words.length === 0) {
      found.textContent = '';
      return void results.replaceChildren();
    }
    const starts = (e: DirectoryEntry) => Number(plain(e.card.name).startsWith(words[0]!));
    const hits = [...entries.values()]
      .filter((e) => words.every((w) => e.card.search.includes(w)))
      .sort((a, b) => starts(b) - starts(a));
    found.textContent =
      hits.length > MAX_RESULTS
        ? `${hits.length} tools found, the first ${MAX_RESULTS} shown`
        : `${plural(hits.length, 'tool')} found`;
    results.innerHTML = hits
      .slice(0, MAX_RESULTS)
      .map(({ card }) => {
        const added = mine.tools.includes(card.id);
        return `<li><button type="button" data-add="${esc(card.id)}" aria-disabled="${added}"><span>${esc(card.name)}${card.operator ? ` <span class="small muted">${esc(card.operator.name)}</span>` : ''}</span><span class="small">${added ? 'Added' : '+ Add'}</span></button></li>`;
      })
      .join('');
  };

  const render = () => {
    if (entries.size === 0) return;
    visit();
    renderOpen();
    renderActions();
    renderReport();
  };
  const change = (tools: string[]) => {
    mine = { tools: [...new Set(tools)] };
    keep();
    render();
    renderResults();
  };
  const say = (text: string) => (status.textContent = text);

  search.addEventListener('input', renderResults);
  results.addEventListener('click', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-add]')?.dataset.add;
    if (!id || mine.tools.includes(id)) return;
    change([...mine.tools, id]);
    say(`${nameOf(id)} added.`);
    results.querySelector<HTMLElement>(`[data-add="${id}"]`)?.focus();
  });

  pasteAdd.addEventListener('click', () => {
    const { matched, open: unmatched } = matchTools(
      paste.value,
      [...entries.values()].map((e) => e.card),
    );
    if (matched.length + unmatched.length === 0) return void say('Enter at least one name.');
    const before = mine.tools.length;
    open = unmatched;
    paste.value = '';
    change([...mine.tools, ...matched.map((m) => m.id)]);
    setEditing(mine.tools.length === 0);
    if (form.hidden) title.focus({ preventScroll: true });
    const added = mine.tools.length - before;
    const already = matched.length - added;
    const brands = matched.filter((m) => m.brand).map((m) => `${m.input} as ${nameOf(m.id)}`);
    say(
      [
        `${plural(added, 'tool')} added.`,
        already > 0 ? `${already} already in your list.` : '',
        brands.length > 0 ? `Found by brand: ${brands.join(', ')}.` : '',
        open.length > 0 ? `${plural(open.length, 'name')} not matched, see below.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  });

  openBox.addEventListener('click', (e) => {
    const { open: index, pick } = (e.target as HTMLElement).closest<HTMLElement>('[data-open]')?.dataset ?? {};
    if (index === undefined) return;
    const [name] = open.splice(Number(index), 1);
    change(pick ? [...mine.tools, pick] : mine.tools);
    say(pick ? `${nameOf(pick)} added for “${name?.input}”.` : `“${name?.input}” dismissed.`);
    (openBox.querySelector<HTMLElement>('button') ?? (form.hidden ? title : paste)).focus();
  });

  root.addEventListener('click', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-remove]')?.dataset.remove;
    if (!id) return;
    change(mine.tools.filter((x) => x !== id));
    say(`${nameOf(id)} removed.`);
    (mine.tools.length > 0 ? (chips.querySelector<HTMLElement>('button') ?? title) : search).focus();
  });

  const actions: Record<string, () => void | Promise<void>> = {
    edit: () => setEditing(form.hidden !== false),
    save: () => {
      const ok = saveTools(mine);
      if (ok) {
        saved = mine;
        visit();
      }
      say(ok ? 'List saved in this browser.' : 'Your browser does not allow saving. Copy a link instead.');
      renderActions();
    },
    load: () => {
      if (!saved) return;
      open = [];
      change(saved.tools);
      setEditing(false);
      say('Saved list opened.');
    },
    delete: () => {
      deleteTools();
      deleteVisit();
      saved = since = null;
      visited = false;
      keep();
      say('Saved list deleted from this browser.');
      renderActions();
      renderReport();
    },
    link: async () => {
      const link = `${location.origin}/check/${toolsToHash(mine)}`;
      try {
        await navigator.clipboard.writeText(link);
        say('Link copied. Anyone who has it can read your list.');
      } catch {
        say(`Copy this link: ${link}`);
      }
    },
    clear: () => {
      open = [];
      change([]);
      say('List cleared.');
      search.focus();
    },
  };
  root.addEventListener('click', (e) => {
    const name = (e.target as HTMLElement).closest<HTMLElement>('[data-do]')?.dataset.do;
    if (!name) return;
    void actions[name]?.();
    // A button that has done its work disappears: keep keyboard users in place.
    if (document.activeElement === document.body) title.focus();
  });

  // The back button, a link to a part of this page and another list link change the entry without a new page: the
  // list kept with the entry counts, then the one in the link. Otherwise the list stays as it is.
  const navigated = () => {
    const entry = (history.state as { tools?: ToolList } | null)?.tools;
    const next = toolsFromHash(location.hash);
    if (entry) {
      if (sameTools(entry, mine)) return;
      open = [];
      change(entry.tools);
      return say('List of this step in your browser history opened.');
    }
    if (!next) return keep();
    open = [];
    change(next.tools);
    setEditing(false);
    say('List opened from the link.');
  };
  window.addEventListener('popstate', navigated);
  window.addEventListener('hashchange', navigated);
  // The list was saved or deleted in another tab.
  window.addEventListener('storage', (e) => {
    if (e.key !== TOOLS_KEY && e.key !== null) return;
    saved = loadTools();
    if (!saved) {
      since = null;
      visited = false;
      keep();
    }
    render();
  });
  document.addEventListener('verdicts', () => {
    keep();
    render();
  });

  // Loaded for every visitor, with a saved list or without: the request tells nothing about them.
  const loadChanges = async () => {
    try {
      const r = await fetch('/changes.json');
      if (!r.ok) return;
      changes = (await r.json()) as ChangesFile;
      render();
    } catch {
      /* The report works without it. The visit is not stored, so the next one shows the changes. */
    }
  };
  const load = async () => {
    retry.disabled = true;
    try {
      const r = await fetch('/directory.json');
      if (!r.ok) throw new Error(String(r.status));
      const data = (await r.json()) as { entries: DirectoryEntry[] };
      entries = new Map(data.entries.map((e) => [e.card.id, e]));
    } catch {
      loadError.hidden = false;
      return;
    } finally {
      retry.disabled = false;
    }
    loadError.hidden = true;
    for (const el of [search, paste, pasteAdd]) el.disabled = false;
    if (!kept && linked) say('List opened from the link.');
    setEditing(false);
    render();
  };
  retry.addEventListener('click', () => void load());
  keep();
  void load();
  void loadChanges();
}
