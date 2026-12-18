// Matches pasted tool names against the directory. Only an exact name counts (ignoring case, accents, spaces and
// punctuation); everything else is returned as open, with similar names to pick from, and never decided here.
import type { CardData } from './card.ts';

type Named = Pick<CardData, 'id' | 'name' | 'brands'>;

export interface Match {
  input: string;
  id: string;
  /** The tool was found by one of its brands, not by its name. */
  brand?: true;
}

export interface OpenName {
  input: string;
  /** Ids the visitor can choose from: several tools of that name, or tools with a similar one. */
  candidates: string[];
}

const MAX_CANDIDATES = 4;

const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
/** "+" and "#" tell names apart (Notepad and Notepad++). */
const key = (s: string) => plain(s).replace(/[^\p{L}\p{N}+#]/gu, '');
const words = (s: string) =>
  plain(s)
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter(Boolean);

/** One name per line, or separated by commas, semicolons, tabs or bars. Bullets and list numbers are dropped. */
export const splitNames = (text: string): string[] => {
  const names = text
    .split(/[\n\r,;\t|]+/)
    .map((s) =>
      s
        .trim()
        .replace(/^(?:[-*•–—]|\d+[.)])\s+/, '')
        .replace(/^["'“”„]+|["'“”]+$/g, '')
        .trim(),
    )
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
  return [...new Map(names.map((n) => [key(n), n])).values()];
};

export function matchTools(text: string, tools: Named[]): { matched: Match[]; open: OpenName[] } {
  const byName = new Map<string, string[]>();
  const byBrand = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, name: string, id: string) => {
    const ids = map.get(key(name)) ?? [];
    if (!ids.includes(id)) map.set(key(name), [...ids, id]);
  };
  for (const t of tools) {
    add(byName, t.name, t.id);
    t.brands?.forEach((b) => add(byBrand, b, t.id));
  }
  const indexed = tools.map((t) => ({ id: t.id, names: [t.name, ...(t.brands ?? [])].map(words) }));
  /** Every word of one name occurs in the other: "AWS" and "Amazon Web Services (AWS)". */
  const similar = (input: string) => {
    const asked = words(input);
    const within = (a: string[], b: string[]) => a.length > 0 && a.every((w) => b.includes(w));
    return indexed
      .flatMap(({ id, names }) => {
        const extra = names
          .filter((n) => within(asked, n) || within(n, asked))
          .map((n) => Math.abs(n.length - asked.length));
        return extra.length > 0 ? [{ id, extra: Math.min(...extra) }] : [];
      })
      .sort((a, b) => a.extra - b.extra)
      .slice(0, MAX_CANDIDATES)
      .map((c) => c.id);
  };

  const matched: Match[] = [];
  const open: OpenName[] = [];
  for (const input of splitNames(text)) {
    const named = byName.get(key(input));
    const ids = named ?? byBrand.get(key(input)) ?? [];
    if (ids.length === 1) matched.push({ input, id: ids[0]!, ...(named ? {} : { brand: true as const }) });
    else open.push({ input, candidates: ids.length > 1 ? ids : similar(input) });
  }
  return { matched, open };
}
