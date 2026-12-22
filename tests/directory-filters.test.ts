import { describe, expect, it } from 'vitest';
import { directoryEntries } from '../src/lib/directory-data.ts';
import {
  activeChecks,
  filterEntries,
  isCheck,
  isStatus,
  type Entry,
  type Filters,
} from '../src/lib/directory-filters.ts';
import { evaluate, expandTrust } from '../src/lib/evaluate.ts';
import { loadDataset } from '../src/lib/load.ts';
import { allViews } from '../src/lib/views.ts';

const ds = loadDataset();
const eu = expandTrust(['EU'], ds.blocs);
const entries: Entry[] = directoryEntries(allViews(), ds.assuranceSchemes).map((e, i) => ({
  ...e,
  result: evaluate(e.view, eu),
  score: 0,
  stale: i % 2 === 0,
}));
const none: Filters = {
  cats: new Set(),
  types: new Set(),
  q: '',
  kind: '',
  checks: new Set(),
  status: '',
  country: '',
  scope: '',
  provider: '',
  others: false,
  register: '',
};
const find = (over: Partial<Filters>, perspective = true) => filterEntries(entries, { ...none, ...over }, perspective);
/** The filter keeps exactly the entries that pass the test, and there are some of each. */
const splits = (over: Partial<Filters>, test: (e: Entry) => boolean) => {
  const found = find(over);
  expect(found).toEqual(entries.filter(test));
  expect(found.length).toBeGreaterThan(0);
  expect(found.length).toBeLessThan(entries.length);
};

describe('directory filters', () => {
  it('keeps everything without a filter', () => expect(find({})).toHaveLength(entries.length));

  it('filters by facts', () => {
    splits({ kind: 'software' }, (e) => e.card.kind === 'software');
    splits({ checks: new Set(['open']) }, (e) => e.card.open === 'full');
    splits({ checks: new Set(['selfhost']) }, (e) => e.card.selfhost);
    splits({ checks: new Set(['fresh']) }, (e) => !e.stale);
    splits({ register: 'any' }, (e) => !!e.registers);
    splits({ country: 'DE', scope: 'data' }, (e) => e.card.hosting.includes('DE'));
    splits({ country: 'DE', scope: 'operator' }, (e) => e.card.cOperator === 'DE');
  });

  it('leaves out tools that have ended or will, but not those without a recent update', () => {
    const ids = find({ status: 'maintained' }).map((e) => e.card.id);
    for (const id of ['godmode', 'quip', 'jira-data-center']) expect(ids).not.toContain(id);
    for (const id of ['klaro', 'slack']) expect(ids).toContain(id);
  });

  it('finds only tools that have ended or will, or only those without a recent update', () => {
    splits({ status: 'ending' }, (e) => ['ended', 'ending'].includes(e.card.mark?.state ?? ''));
    splits({ status: 'quiet' }, (e) => e.card.mark?.state === 'quiet');
    expect(isStatus('ending')).toBe(true);
    expect(isStatus('constructor')).toBe(false);
  });

  it('applies filters on verdicts only with a perspective', () => {
    splits({ checks: new Set(['owned']) }, (e) => e.result?.ownership.light === 'good');
    expect(find({ checks: new Set(['owned']) }, false)).toHaveLength(entries.length);
    expect(activeChecks(['owned', 'open'], false)).toEqual(['open']);
  });

  it('combines filters and search words', () => {
    const found = find({ q: 'JIRA data', kind: 'software' }).map((e) => e.card.id);
    expect(found).toContain('jira-data-center');
    expect(found).not.toContain('jira');
  });

  it('knows its own names only', () => {
    expect(isCheck('open')).toBe(true);
    expect(isCheck('constructor')).toBe(false);
  });
});
