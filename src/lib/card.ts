// Directory card markup, shared by the server (first page of results) and the browser (the rest, on demand).
import { DIMENSIONS, type Dimension } from './evaluate.ts';
import { flagUrl } from './flags.ts';
import { toolBadges, type Badge } from './badges.ts';
import { youHost } from './kind.ts';
import { markOn, type MaintenanceMark } from './maintenance.ts';
import type { AssuranceEntry, Code, Dependency, ProductView } from './types.ts';

/** Perspective-independent facts a directory card shows and filters on. */
export interface CardData {
  id: string;
  name: string;
  brands?: string[];
  /** Names of the platforms this is an add-on for. */
  extends?: string[];
  kind: 'service' | 'software';
  open: string;
  selfhost: boolean;
  operator?: { name: string; country?: Code };
  /** Ultimate owners other than the operator; presumed ones flagged. */
  owners: Array<{ name: string; country?: Code; presumed?: true }>;
  hosting: Code[];
  choice?: true;
  categories: string[];
  types?: string[];
  /** Text in lower case and without accents (text.ts) that the search box matches against. */
  search: string;
  /** Country filter: operator seat, confirmed ultimate owners, data locations. */
  cOperator?: Code;
  cOwner: Code[];
  /** When the record was last checked (freshness.ts); the browser flags and filters stale records. */
  checked?: string;
  /** Discontinued, about to end or without a recent update. Omitted otherwise. */
  mark?: MaintenanceMark;
}

/** One directory entry: card facts plus the trimmed view the browser evaluates per perspective. */
export interface DirectoryEntry {
  card: CardData;
  view: ProductView;
  /** Role of each dependency, aligned with the view's dependencies. Omitted when there are none. */
  roles?: Dependency['role'][];
  /** Entries in official registers, summed up per scheme. Omitted when there are none. */
  registers?: RegisterSummary[];
}

export interface RegisterSummary {
  /** Scheme id from data/assurance.yaml. */
  scheme: string;
  entries: number;
  /** Lowest first. */
  levels?: string[];
  scopes: AssuranceEntry['scope'][];
  /** End dates the register states, soonest first, without entries that stay valid while a renewal is decided. */
  until?: string[];
  /** For schemes without a register: the latest end of an audited period. */
  audited?: string;
}

export interface CardContext {
  countryName: (code: Code) => string;
  categoryName: (id: string) => string;
}

const SHORT: Record<Dimension, string> = {
  ownership: 'Owner',
  operations: 'Operator',
  data: 'Data',
  legal: 'Legal',
  sanctions: 'Sanctions',
  exit: 'Exit',
};
const MAX_FLAGS = 5;

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const flag = (code: Code | undefined, ctx: Pick<CardContext, 'countryName'>) => {
  if (!code) return '';
  const name = esc(ctx.countryName(code));
  const src = flagUrl(code);
  return src
    ? `<img class="flag flag-sm" src="${esc(src)}" alt="${name}" title="${name}" width="20" height="15" loading="lazy" decoding="async">`
    : `<abbr class="cc" title="${name}">${esc(code)}</abbr>`;
};

const light = (d: Dimension) =>
  `<div class="light" role="listitem" data-dim="${d}" data-light="pending"><span class="icon" aria-hidden="true">·</span><span class="label">${SHORT[d]}</span><span class="sr-only word"></span><span class="sr-only reason"></span></div>`;

/** The six verdicts, filled in by paintVerdicts (client.ts). */
export const lights = () =>
  `<div class="lights" role="list" aria-label="Verdicts" data-md="skip">${DIMENSIONS.map(light).join('')}</div>`;

/** "Add-on for WordPress", "Add-on for Shopify and BigCommerce". */
export const addonLabel = (hosts: string[]) =>
  `Add-on for ${hosts.length > 1 ? `${hosts.slice(0, -1).join(', ')} and ${hosts.at(-1)}` : hosts[0]}`;

const badgeHtml = (b: Badge) =>
  `<span class="tag ${b.class}"${b.title ? ` title="${esc(b.title)}"` : ''}${b.ends ? ` data-ends="${esc(b.ends)}"` : ''}>${esc(b.label)}</span>`;

export function cardHtml(c: CardData, ctx: CardContext): string {
  const offer = { kind: c.kind, self_hostable: c.selfhost };
  const facts = [
    `<div><dt>${c.kind === 'software' ? 'By' : 'Run by'}</dt><dd>${flag(c.operator?.country, ctx)}${c.operator ? esc(c.operator.name) : '<span class="muted">not documented</span>'}</dd></div>`,
  ];
  if (c.owners.length > 0)
    facts.push(
      `<div><dt>Owner</dt><dd>${c.owners
        .map(
          (o) =>
            `${flag(o.country, ctx)}${esc(o.name)}${o.presumed ? '<span class="presumed-tag" title="Sources point to this owner but do not confirm it"> (presumed)</span>' : ''}`,
        )
        .join(', ')}</dd></div>`,
    );
  if (!youHost(offer)) {
    const hosting =
      c.hosting.length === 0
        ? '<span class="muted">not documented</span>'
        : `<span title="${esc(c.hosting.map(ctx.countryName).join(', '))}">${c.hosting
            .slice(0, MAX_FLAGS)
            .map((h) => flag(h, ctx))
            .join(
              '',
            )}${c.hosting.length > MAX_FLAGS ? `<span class="muted"> +${c.hosting.length - MAX_FLAGS}</span>` : ''}${
            c.choice ? '<span class="muted"> · your choice</span>' : ''
          }</span>`;
    facts.push(`<div><dt>Data in</dt><dd>${hosting}</dd></div>`);
  }
  return (
    `<li class="card" data-product="${esc(c.id)}">` +
    `<div class="card-top"><h3 class="card-title"><a href="/products/${esc(c.id)}/">${esc(c.name)}</a></h3>` +
    `<div class="card-badges">${toolBadges({ ...offer, open: c.open === 'full', mark: c.mark && markOn(c.mark) })
      .map(badgeHtml)
      .join('')}</div></div>` +
    (c.extends?.length ? `<p class="card-addon">${esc(addonLabel(c.extends))}</p>` : '') +
    (c.brands?.length ? `<p class="card-brands">${esc(c.brands.join(' · '))}</p>` : '') +
    `<dl class="card-facts">${facts.join('')}</dl>` +
    lights() +
    `<p class="card-cats">${c.categories.map((id) => `<span>${esc(ctx.categoryName(id))}</span>`).join('')}</p>` +
    `</li>`
  );
}
