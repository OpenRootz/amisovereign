import { describe, expect, it } from 'vitest';
import { candidatesIn, match, norm, type Entry } from '../scripts/match-names.ts';
import type { Org } from '../src/lib/types.ts';

const org = (name: string): Org => ({ id: 'x', name, sources: [] });
const entry = (name: string): Entry => ({ source: 'ofac-sdn', name, aliases: [], reference: '1' });

describe('sanctions name matching', () => {
  it('ignores how the legal form is written', () => {
    for (const [a, b] of [
      ['Example N.V.', 'EXAMPLE NV'],
      ['Example S.p.A.', 'Example SpA'],
      ['Example A/S', 'Example AS'],
      ['Example S.à r.l.', 'Example SARL'],
      ['Example Co., Ltd.', 'Example'],
      ['Example GmbH & Co. KG', 'Example Gesellschaft mit beschränkter Haftung'],
      ['Example AG', 'Example Aktiengesellschaft'],
      ['PJSC Example', 'Public Joint Stock Company "Example"'],
      ['ООО «Пример»', 'Общество с ограниченной ответственностью "Пример"'],
      ['Example', 'EXAMPLE SOCIETE ANONYME'],
    ] as const) {
      expect(match(org(a), entry(b))).toBe('exact');
      expect(match(org(b), entry(a))).toBe('exact');
    }
  });

  it('keeps words that only look like a legal form', () => {
    expect(norm('KG Chemical Corporation')).toEqual(['kg', 'chemical']);
    expect(norm('Public Broadcasting Service')).toEqual(['public', 'broadcasting', 'service']);
  });

  it('finds the same matches among the candidates as in the whole list', () => {
    const entries: Entry[] = [
      entry('Sample NV'),
      { ...entry('Other'), aliases: ['The Example Group'] },
      { ...entry('Numbered'), ids: ['7701234567'] },
      entry('Big Example Works'),
    ];
    const orgs = [org('Example Ltd.'), { ...org('Nobody'), notes: 'INN 7701234567' }, org('Unlisted AG')];
    const candidates = candidatesIn(entries);
    const hits = (o: Org, list: Entry[]) => list.filter((e) => match(o, e)).map((e) => e.name);
    for (const o of orgs) expect(hits(o, candidates(o))).toEqual(hits(o, entries));
    expect(orgs.map((o) => hits(o, entries))).toEqual([['Other', 'Big Example Works'], ['Numbered'], []]);
  });

  it('joins dotted initials in names', () => {
    expect(norm('J.P. Example')).toEqual(['jp', 'example']);
    expect(norm('example.com B.V.')).toEqual(['example', 'com']);
  });

  it('keeps different names apart', () => {
    expect(match(org('Example N.V.'), entry('Sample NV'))).toBeNull();
  });
});
