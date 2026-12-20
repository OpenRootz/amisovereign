import { describe, expect, it } from 'vitest';
import {
  FOLD_FROM,
  foldBulk,
  recordChanges,
  renamedIds,
  REWRITE_FROM,
  toolChanges,
  type RecordChange,
  type Revision,
} from '../src/lib/changes.ts';
import type { Names, RecordKind } from '../src/lib/record-diff.ts';
import type { ProductView } from '../src/lib/types.ts';

const names: Names = { org: (id) => id, place: (c) => c, regime: (id) => id };
const tool = (hosting: string[], more: object = {}) => ({
  name: 'T',
  kind: 'service',
  hosting,
  dependencies: [],
  encryption: 'unknown',
  open_source: 'none',
  self_hostable: false,
  data_export: 'unknown',
  ...more,
});
const rev = (time: string, id: string, before?: object, after?: object, kind: RecordKind = 'product'): Revision => ({
  time,
  kind,
  id,
  ...(before ? { before } : {}),
  ...(after ? { after } : {}),
});
const MON = '2026-12-14T09:00:00+01:00';
const MON_LATE = '2026-12-14T18:00:00+01:00';
const TUE = '2026-12-15T09:00:00+01:00';
const texts = (changes: RecordChange[]) => changes.map((r) => [r.day, r.id, ...r.changes.map((c) => c.text)]);

describe('changes per record and day', () => {
  it('puts the changes of one day in one entry, newest day first', () => {
    const steps = [
      [rev(MON, 'a', tool([]), tool(['DE']))],
      [rev(MON_LATE, 'a', tool(['DE']), tool(['DE'], { encryption: 'e2e' }))],
      [rev(TUE, 'a', tool(['DE'], { encryption: 'e2e' }), tool(['DE', 'FR'], { encryption: 'e2e' }))],
    ];
    const changes = recordChanges(steps, names);
    expect(texts(changes)).toEqual([
      ['2026-12-15', 'a', 'Storage location added: FR'],
      ['2026-12-14', 'a', 'Storage location added: DE', 'Encryption changed: not documented → end-to-end'],
    ]);
    expect(changes[1]!.time).toBe(MON_LATE);
  });

  it('leaves out what was changed back on the same day', () => {
    const steps = [[rev(MON, 'a', tool([]), tool(['DE']))], [rev(MON_LATE, 'a', tool(['DE']), tool([]))]];
    expect(recordChanges(steps, names)).toEqual([]);
  });

  it('dates the entry by the step that changed a fact, not by a later one that did not', () => {
    const steps = [
      [rev(MON, 'a', tool([]), tool(['DE']))],
      [rev(MON_LATE, 'a', tool(['DE']), tool(['DE'], { notes: 'new' }))],
    ];
    expect(recordChanges(steps, names)[0]!.time).toBe(MON);
  });

  it('follows a record to its new id', () => {
    const old = tool(['DE'], { name: 'Same' });
    const steps = [
      [rev(MON, 'old', tool([], { name: 'Same' }), old)],
      [rev(TUE, 'old', old), rev(TUE, 'new', undefined, old), rev(TUE, 'other', undefined, tool([]))],
    ];
    expect(renamedIds(steps[1]!)).toEqual(new Map([['product/old', 'new']]));
    expect(texts(recordChanges(steps, names))).toEqual([
      ['2026-12-15', 'other', 'Tool added to the directory'],
      ['2026-12-14', 'new', 'Storage location added: DE'],
    ]);
  });
});

describe('folding of bulk changes', () => {
  const many = (n: number, after: object, before: object | undefined = tool([])) =>
    Array.from({ length: n }, (_, i) => rev(MON, `t${i}`, before, after));
  const changes = (revisions: Revision[]) => recordChanges([revisions], names);

  it('folds a part that changed in many records on one day, and leaves the others alone', () => {
    const all = changes([
      ...many(FOLD_FROM, tool(['DE'])),
      rev(MON, 'single', tool([]), tool(['FR'], { operator: 'acme' })),
    ]);
    const { entries, bulk } = foldBulk(all, FOLD_FROM);
    expect(texts(entries)).toEqual([['2026-12-14', 'single', 'Operator added: acme']]);
    expect(bulk).toMatchObject([{ day: '2026-12-14', kind: 'product', field: 'hosting' }]);
    expect(bulk[0]!.records).toHaveLength(FOLD_FROM + 1);
    expect(bulk[0]!.records).toContainEqual({ id: 'single', lines: ['Storage location added: FR'] });
  });

  it('keeps fewer records than that, and the same number spread over days', () => {
    const few = changes(many(FOLD_FROM - 1, tool(['DE'])));
    expect(foldBulk(few, FOLD_FROM)).toEqual({ entries: few, bulk: [] });
    const spread = recordChanges([many(FOLD_FROM - 1, tool(['DE'])), [rev(TUE, 'x', tool([]), tool(['DE']))]], names);
    expect(foldBulk(spread, FOLD_FROM).bulk).toEqual([]);
  });

  it('counts facts, not files: a commit that only updates source dates leaves nothing', () => {
    expect(changes(many(1000, tool([], { sources: [{ updated_at: '2026-12-14' }] })))).toEqual([]);
  });

  it('keeps additions on the tools themselves however many there are', () => {
    const added = changes(Array.from({ length: REWRITE_FROM }, (_, i) => rev(MON, `t${i}`, undefined, tool([]))));
    expect(foldBulk(added, FOLD_FROM).entries).toEqual([]);
    expect(foldBulk(added, REWRITE_FROM, ['added']).entries).toHaveLength(REWRITE_FROM);
    const rewritten = changes(many(REWRITE_FROM, tool([], { encryption: 'transport' })));
    expect(foldBulk(rewritten, REWRITE_FROM, ['added']).entries).toEqual([]);
  });
});

describe('changes shown on a tool', () => {
  const view = {
    product: { id: 'a' },
    chain: [
      { id: 'op', name: 'Op Ltd.' },
      { id: 'top', name: 'Top Inc.' },
    ],
  };
  const org = (time: string, id: string) => rev(time, id, { name: id }, { name: id, country: 'DE' }, 'org');
  const shown = (steps: Revision[][]) =>
    toolChanges(
      view as unknown as ProductView,
      Map.groupBy(recordChanges(steps, names), (r) => `${r.kind}/${r.id}`),
    );

  it('joins those of the operator and its owners', () => {
    const steps = [
      [rev(MON, 'a', tool([]), tool(['DE'])), org(MON, 'op')],
      [org(TUE, 'top'), org(TUE, 'unrelated')],
    ];
    expect(shown(steps)).toEqual([
      { day: '2026-12-15', time: TUE, lines: ['Top Inc., country added: DE'] },
      { day: '2026-12-14', time: MON, lines: ['Storage location added: DE', 'Op Ltd., country added: DE'] },
    ]);
  });

  it('starts when the tool came into the directory', () => {
    const steps = [[org(MON, 'op')], [rev(TUE, 'a', undefined, tool([])), org(TUE, 'top')]];
    expect(shown(steps)).toEqual([
      { day: '2026-12-15', time: TUE, lines: ['Tool added to the directory'], added: true },
    ]);
  });
});
