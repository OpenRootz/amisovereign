import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  asVisit,
  changedSince,
  deleteVisit,
  loadVisit,
  saveVisit,
  VISIT_KEY,
  type ChangesFile,
} from '../src/lib/last-visit.ts';

const file: ChangesFile = {
  asOf: '2026-12-20T14:00:00+01:00',
  tools: {
    slack: [
      ['2026-12-20T13:00:00+01:00', ['Operator changed: A → B']],
      ['2026-12-10T10:00:00+01:00', ['Storage location added: Germany']],
    ],
    trello: [['2026-12-12T00:30:00+01:00', ['Data export changed: none → open formats']]],
    zoom: [['2026-12-01T10:00:00+01:00', ['Encryption changed: not documented → at rest']]],
  },
};
const visit = (records: string, at = records) => ({ at, records });

describe('changedSince', () => {
  it('lists the tools that changed after the visit, the latest first, with only the new changes', () => {
    expect(changedSince(file, ['zoom', 'trello', 'slack'], visit('2026-12-11T12:00:00Z'))).toEqual([
      { id: 'slack', changes: [{ day: '2026-12-20', lines: ['Operator changed: A → B'] }] },
      { id: 'trello', changes: [{ day: '2026-12-12', lines: ['Data export changed: none → open formats'] }] },
    ]);
  });

  it('shows nothing on a first visit, for other tools or when nothing is new', () => {
    expect(changedSince(file, ['slack'], null)).toEqual([]);
    expect(changedSince(file, ['notion', 'constructor'], visit('2026-01-01T00:00:00Z'))).toEqual([]);
    expect(changedSince(file, ['slack'], visit(file.asOf!))).toEqual([]);
  });

  it('compares points in time, not text: offsets differ', () => {
    // 2026-12-11T23:30Z, so before a visit at 23:45Z although its date is the later one.
    expect(changedSince(file, ['trello'], visit('2026-12-11T23:45:00Z'))).toEqual([]);
    expect(changedSince(file, ['trello'], visit('2026-12-11T23:15:00Z'))).toHaveLength(1);
  });

  it('shows a change that is older than the visit but reached the site after it', () => {
    const seen = visit('2026-12-19T10:00:00+01:00', '2026-12-20T20:00:00Z');
    expect(changedSince(file, ['slack'], seen).map((t) => t.id)).toEqual(['slack']);
  });
});

describe('the stored visit', () => {
  afterEach(() => vi.unstubAllGlobals());
  const storage = () => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
      removeItem: (k: string) => void items.delete(k),
    });
    return items;
  };

  it('is kept under its own key and can be deleted', () => {
    const items = storage();
    expect(loadVisit()).toBeNull();
    saveVisit(visit('2026-12-11T12:00:00Z'));
    expect([...items.keys()]).toEqual([VISIT_KEY]);
    expect(loadVisit()).toEqual(visit('2026-12-11T12:00:00Z'));
    deleteVisit();
    expect(items.size).toBe(0);
  });

  it('ignores anything else, and storage that is off', () => {
    storage().set(VISIT_KEY, '{broken');
    expect(loadVisit()).toBeNull();
    for (const x of [null, undefined, 'x', [], {}, { at: 'x', records: 'y' }, { at: '2026-12-11T12:00:00Z' }])
      expect(asVisit(x)).toBeNull();
    vi.unstubAllGlobals();
    expect(loadVisit()).toBeNull();
    expect(() => saveVisit(visit('2026-12-11T12:00:00Z'))).not.toThrow();
    expect(() => deleteVisit()).not.toThrow();
  });
});
