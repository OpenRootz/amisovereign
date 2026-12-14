import { describe, expect, it } from 'vitest';
import { match, norm, type Entry } from '../scripts/match-names.ts';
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
    ] as const) {
      expect(match(org(a), entry(b))).toBe('exact');
      expect(match(org(b), entry(a))).toBe('exact');
    }
  });

  it('joins dotted initials in names', () => {
    expect(norm('J.P. Example')).toEqual(['jp', 'example']);
    expect(norm('example.com B.V.')).toEqual(['example', 'com']);
  });

  it('keeps different names apart', () => {
    expect(match(org('Example N.V.'), entry('Sample NV'))).toBeNull();
  });
});
