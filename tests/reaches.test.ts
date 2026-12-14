import { describe, expect, it } from 'vitest';
import { reachesByLaw } from '../src/lib/graph.ts';
import type { Reach } from '../src/lib/types.ts';
import { allViews } from '../src/lib/views.ts';

const reach = (law: string, over: Partial<Reach> = {}) =>
  ({
    law,
    lawShort: law,
    jurisdiction: 'US',
    via: 'operator',
    strength: 'direct',
    exposes: 'content',
    path: [],
    ...over,
  }) as Reach;

describe('reaches grouped by law', () => {
  it('lists each law once, with the confirmed paths first', () => {
    const presumed = reach('a', { presumed: true });
    const confirmed = reach('a', { exposes: 'metadata' });
    const [a, b] = reachesByLaw([presumed, reach('b'), confirmed]);
    expect([a?.law, b?.law]).toEqual(['a', 'b']);
    expect(a?.ways).toEqual([confirmed, presumed]);
    // What only an unconfirmed owner would expose is not stated for the law as a whole.
    expect(a).toMatchObject({ presumed: false, exposes: 'metadata' });
  });

  it('marks a law as presumed only when no path is confirmed, and puts it last', () => {
    expect(reachesByLaw([reach('a', { presumed: true }), reach('b')]).map((l) => [l.law, l.presumed])).toEqual([
      ['b', false],
      ['a', true],
    ]);
  });

  it('loses no path of any tool', () => {
    for (const { reaches } of Object.values(allViews()))
      expect(new Set(reachesByLaw(reaches).flatMap((l) => l.ways))).toEqual(new Set(reaches));
  });
});
