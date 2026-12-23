// Alternatives on a tool page: the few tools of the same type that fit the visitor's perspective best.
// Rendered on the server without a perspective, then ranked in the browser from /alternatives/<type>.json.
import { esc, flag, lights, type CardContext } from './card.ts';
import { evaluate, sortScore, type Evaluation, type Trust } from './evaluate.ts';
import { kindLabel } from './kind.ts';
import type { Code, ProductView } from './types.ts';

export interface Alternative {
  id: string;
  name: string;
  kind: 'service' | 'software';
  /** Country of the operator or developer. */
  country?: Code;
  /** Discontinued or with an announced end: never suggested. */
  ends?: boolean;
  /** Trimmed view (directory-data.ts) to judge the tool from. */
  view: ProductView;
}

export interface Ranked {
  alt: Alternative;
  /** Null while no perspective is chosen. */
  result: Evaluation | null;
}

/** With several types each gets one row of three, so the page stays short. */
export const perType = (types: number) => (types > 1 ? 3 : 6);

const NONE: Trust = { codes: new Set(), partial: new Set() };

type Kind = Alternative['kind'];

/**
 * The best `limit` tools for a perspective, ties by name. Without one, the order follows what does not depend on it:
 * open source and self-hostable first, then services with an open export.
 * Two thirds of the places go to tools of the same kind, listed first: software you host scores high almost by
 * definition and would otherwise push every other service off the list of a service.
 */
export function rankAlternatives(
  alts: Alternative[],
  kind: Kind,
  trusted: Trust | null,
  exclude: Set<string>,
  limit: number,
): Ranked[] {
  const ranked = alts
    .filter((a) => !a.ends && !exclude.has(a.id))
    .map((alt) => {
      const result = evaluate(alt.view, trusted ?? NONE);
      return { alt, result: trusted ? result : null, score: trusted ? sortScore(result) : result.exitScore };
    })
    .sort((a, b) => b.score - a.score || a.alt.name.localeCompare(b.alt.name, 'en'))
    .map(({ alt, result }) => ({ alt, result }));
  const same = ranked.filter((r) => r.alt.kind === kind);
  const other = ranked.filter((r) => r.alt.kind !== kind);
  // Places one kind cannot fill go to the other.
  const places = Math.max(Math.ceil((limit * 2) / 3), limit - other.length);
  const first = same.slice(0, places);
  return [...first, ...other.slice(0, limit - first.length)];
}

/** Ranks every type in turn; a tool already listed under an earlier one is not repeated. */
export function rankGroups(
  groups: Alternative[][],
  kind: Kind,
  trusted: Trust | null,
  exclude: Iterable<string>,
): Ranked[][] {
  const used = new Set(exclude);
  return groups.map((alts) => {
    const ranked = rankAlternatives(alts, kind, trusted, used, perType(groups.length));
    ranked.forEach((r) => used.add(r.alt.id));
    return ranked;
  });
}

export const alternativeHtml = (a: Alternative, ctx: Pick<CardContext, 'countryName'>) =>
  `<li class="alt"><div class="alt-head">${flag(a.country, ctx)}<a href="/products/${esc(a.id)}/">${esc(a.name)}</a>` +
  `<span class="muted small">${kindLabel(a.view.product).toLowerCase()}</span></div>${lights()}</li>`;
