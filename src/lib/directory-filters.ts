// The filters of the directory page, without the page: which tools match what the visitor has chosen (directory.ts).
import type { DirectoryEntry } from './card.ts';
import { matchesSelection } from './category-filter.ts';
import { contentOutOfReach, type Evaluation } from './evaluate.ts';
import { matchesProvider } from './provider-filter.ts';
import { searchWords } from './text.ts';

export interface Entry extends DirectoryEntry {
  result: Evaluation | null;
  score: number;
  /** Last checked more than STALE_MONTHS ago, as of today in the browser. */
  stale: boolean;
}

interface CheckFilter {
  test: (e: Entry) => boolean;
  /** Has no effect until the visitor has chosen a perspective. */
  perspective?: true;
}

/** The checkboxes, by the name of the input and of the value in `?f=`. */
export const CHECKS = {
  open: { test: (e) => e.card.open === 'full' },
  selfhost: { test: (e) => e.card.selfhost },
  owned: { test: (e) => e.result?.ownership.light === 'good', perspective: true },
  reach: { test: (e) => !!e.result && contentOutOfReach(e.result), perspective: true },
  data: { test: (e) => ['good', 'self'].includes(e.result?.data.light ?? ''), perspective: true },
  nosanction: { test: (e) => e.result?.sanctions.light === 'good', perspective: true },
  fresh: { test: (e) => !e.stale },
} satisfies Record<string, CheckFilter>;
export type Check = keyof typeof CHECKS;
export const CHECK_NAMES = Object.keys(CHECKS) as Check[];
export const isCheck = (name: string): name is Check => Object.hasOwn(CHECKS, name);

/** The chosen checks that have an effect. */
export const activeChecks = (checks: Iterable<Check>, hasPerspective: boolean) =>
  [...checks].filter((k) => hasPerspective || !(CHECKS[k] as CheckFilter).perspective);

const ends = (e: Entry) => !!e.card.mark && e.card.mark.state !== 'quiet';

/** Maintenance, by the value in `?status=`: without tools that have ended or will, only those, or only quiet ones. */
const STATUS = {
  maintained: (e) => !ends(e),
  ending: ends,
  quiet: (e) => e.card.mark?.state === 'quiet',
} satisfies Record<string, (e: Entry) => boolean>;
export type Status = keyof typeof STATUS | '';
export const isStatus = (name: string): name is Status => name === '' || Object.hasOwn(STATUS, name);

export const SCOPES = ['operator', 'owner', 'data'] as const;
export type Scope = (typeof SCOPES)[number] | '';

/** Does the tool have `country` as operator seat, ultimate owner or data location (or the one scope asked for)? */
const inCountry = ({ card }: Entry, country: string, scope: Scope) =>
  (scope ? [scope] : SCOPES).some((s) =>
    s === 'operator'
      ? card.cOperator === country
      : s === 'owner'
        ? card.cOwner.includes(country)
        : card.hosting.includes(country),
  );

/** Does the tool have an entry in the register (in any register for "any")? */
const inRegister = ({ registers = [] }: Entry, register: string) =>
  registers.some((r) => register === 'any' || r.scheme === register);

export interface Filters {
  /** Whole categories. */
  cats: Set<string>;
  /** Subcategories (types of data/types.yaml) whose category is not selected whole. Links from tool pages may set
   * types that the tree does not show; they appear as removable tags only. */
  types: Set<string>;
  q: string;
  kind: string;
  checks: Set<Check>;
  status: Status;
  country: string;
  scope: Scope;
  /** Org id of a provider, and whether to show the tools that name only others instead of those that name it. */
  provider: string;
  others: boolean;
  /** Scheme id of data/assurance.yaml, or "any": tools with an entry in that register (any register). */
  register: string;
}

export function filterEntries(entries: Entry[], f: Filters, hasPerspective: boolean): Entry[] {
  const words = searchWords(f.q);
  const checks = activeChecks(f.checks, hasPerspective);
  return entries.filter(
    (e) =>
      matchesSelection(e.card, f) &&
      (!f.kind || e.card.kind === f.kind) &&
      (!f.status || STATUS[f.status](e)) &&
      (!f.country || inCountry(e, f.country, f.scope)) &&
      (!f.provider || matchesProvider(e.view, f.provider, f.others)) &&
      (!f.register || inRegister(e, f.register)) &&
      words.every((w) => e.card.search.includes(w)) &&
      checks.every((k) => CHECKS[k].test(e)),
  );
}
