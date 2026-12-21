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
  'llc ltd limited liability joint stock inc incorporated corp corporation co company plc gmbh ag se sa sas sarl srl spa bv nv oy ab as asa kk pte pvt jsc ojsc pjsc cjsc ooo zao oao pao ao llp lp group holding holdings the kgaa ohg oyj ltda srls doo kft zrt nyrt sro ооо зао оао пао ао'.split(
    ' ',
  ),
);
/** "N.V.", "S.p.A." or "A/S" as one word. */
const joinInitials = (s: string) =>
  s.replace(/(?<![\p{L}\p{N}])\p{L}(?:[./]\p{L})+(?![\p{L}\p{N}])/gu, (m) => m.replace(/[./]/g, ''));
/** Legal forms written out, longest first, as they read after the clean-up in norm(). */
const WRITTEN_OUT = [
  'gesellschaft mit beschrankter haftung',
  'besloten vennootschap met beperkte aansprakelijkheid',
  'общество с ограниченнои ответственностью',
  'публичное акционерное общество',
  'открытое акционерное общество',
  'закрытое акционерное общество',
  'акционерное общество',
  'public joint stock company',
  'open joint stock company',
  'closed joint stock company',
  'public limited company',
  'private limited company',
  'societe par actions simplifiee',
  'societe a responsabilite limitee',
  'societe anonyme',
  'sociedad anonima',
  'societa per azioni',
  'besloten vennootschap',
  'naamloze vennootschap',
  'aktiengesellschaft',
  'aktiebolag',
];
const WRITTEN_OUT_FORM = new RegExp(`(?<= )(?:${WRITTEN_OUT.join('|')})(?= )`, 'g');

/** Words of a name in lower case, without accents, punctuation and legal forms. */
export const norm = (s: string) =>
  joinInitials(s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase())
    // Luxembourg's "S.à r.l.", joined in two parts above
    .replace(/(?<![\p{L}\p{N}])sa\.? rl(?![\p{L}\p{N}])/gu, 'sarl')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/^ ?| ?$/g, ' ')
    .replace(WRITTEN_OUT_FORM, '')
    .split(' ')
    .filter(Boolean)
    // "GmbH & Co. KG", but not the first word of "KG Chemical"
    .filter((t, i) => !LEGAL_FORMS.has(t) && !(t === 'kg' && i > 0));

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

/**
 * The entries that can match an org at all, in list order: match() needs the first word of one of its names or a
 * registry number. Comparing every org with every entry takes minutes.
 */
export function candidatesIn(entries: Entry[]): (org: Org) => Entry[] {
  const byWord = new Map<string, Set<number>>();
  const byNumber = new Map<string, Set<number>>();
  const add = (map: Map<string, Set<number>>, key: string, i: number) =>
    map.set(key, (map.get(key) ?? new Set<number>()).add(i));
  entries.forEach((e, i) => {
    for (const word of keysOf(e).flat()) add(byWord, word, i);
    for (const number of e.ids ?? []) add(byNumber, number, i);
  });
  return (org) => {
    const { keys, numbers } = orgInfo(org);
    const found = new Set<number>();
    for (const [first = ''] of keys) for (const i of byWord.get(first) ?? []) found.add(i);
    for (const number of numbers) for (const i of byNumber.get(number) ?? []) found.add(i);
    return [...found].sort((a, b) => a - b).map((i) => entries[i]!);
  };
}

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
