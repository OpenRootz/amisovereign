// Compares org names with the entries of sanctions lists, for screen-sanctions.ts.
import type { Org, SanctionRegime } from '../src/lib/types.ts';

export type Source = NonNullable<SanctionRegime['screening']>;

export interface Entry {
  source: Source;
  /** Regime id, for sources shared by several regimes (opensanctions). */
  regime?: string;
  /** Registry numbers (tax ids, registration numbers) given on the list. */
  ids?: string[];
  name: string;
  aliases: string[];
  reference: string;
  program?: string;
  since?: string;
}

const LEGAL_FORMS = new Set(
  'llc ltd limited liability joint stock inc incorporated corp corporation co company plc gmbh ag se sa sas sarl srl spa bv nv oy ab as asa kk pte pvt jsc ojsc pjsc cjsc ooo zao oao pao ao llp lp group holding holdings the ооо зао оао пао ао'.split(
    ' ',
  ),
);
/** "N.V.", "S.p.A." or "A/S" as one word. */
const joinInitials = (s: string) =>
  s.replace(/(?<![\p{L}\p{N}])\p{L}(?:[./]\p{L})+(?![\p{L}\p{N}])/gu, (m) => m.replace(/[./]/g, ''));
/** Words of a name in lower case, without accents, punctuation and legal forms. */
export const norm = (s: string) =>
  joinInitials(s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase())
    // Luxembourg's "S.à r.l.", joined in two parts above
    .replace(/(?<![\p{L}\p{N}])sa\.? rl(?![\p{L}\p{N}])/gu, 'sarl')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((t) => t && !LEGAL_FORMS.has(t));

/** Words too common to identify a company on their own. */
const GENERIC = new Set(
  'partners capital international global technologies technology software services systems digital solutions trading exchange investment investments industries enterprises media networks cloud data foundation association'.split(
    ' ',
  ),
);

const containsSeq = (hay: string[], needle: string[]) => hay.some((_, i) => needle.every((t, j) => hay[i + j] === t));

const entryKeyCache = new WeakMap<Entry, string[][]>();
const keysOf = (entry: Entry) => {
  let keys = entryKeyCache.get(entry);
  if (!keys) entryKeyCache.set(entry, (keys = [entry.name, ...entry.aliases].map(norm).filter((k) => k.length > 0)));
  return keys;
};

const orgCache = new WeakMap<Org, { keys: string[][]; numbers: Set<string> }>();
const orgInfo = (org: Org) => {
  let info = orgCache.get(org);
  if (!info)
    orgCache.set(
      org,
      (info = {
        keys: [org.name, ...(org.aliases ?? [])].map(norm).filter((k) => k.length > 0),
        numbers: new Set(org.notes?.match(/\d{6,}/g) ?? []),
      }),
    );
  return info;
};

export function match(org: Org, entry: Entry): 'exact' | 'id' | 'partial' | null {
  if (entry.ids?.length && org.notes) {
    const numbers = orgInfo(org).numbers;
    if (entry.ids.some((i) => numbers.has(i))) return 'id';
  }
  const orgKeys = orgInfo(org).keys;
  const entryKeys = keysOf(entry);
  let partial = false;
  for (const o of orgKeys) {
    const [first = ''] = o;
    for (const e of entryKeys) {
      if (o.join(' ') === e.join(' ')) return 'exact';
      const distinctive = o.length >= 2 || (first.length >= 6 && !GENERIC.has(first));
      if (distinctive && e.length <= o.length + 3 && containsSeq(e, o)) partial = true;
    }
  }
  return partial ? 'partial' : null;
}
