import { describe, expect, it } from 'vitest';
import { rankAlternatives } from '../src/lib/alternatives.ts';
import { toolBadges } from '../src/lib/badges.ts';
import { checkDataset } from '../src/lib/check.ts';
import { alternativesOf, directoryEntries } from '../src/lib/directory-data.ts';
import { loadDataset } from '../src/lib/load.ts';
import { isOver, maintenanceMark, maintenanceSentence, maintenanceState, markOn } from '../src/lib/maintenance.ts';
import { diffRecord } from '../src/lib/record-diff.ts';
import { findings, toolsReport } from '../src/lib/tools-report.ts';
import type { Maintenance, Product } from '../src/lib/types.ts';
import { allViews } from '../src/lib/views.ts';

const now = new Date('2026-12-22T12:00:00Z');
const m = (over: Partial<Maintenance>, checked = '2026-12-21'): Maintenance => ({
  status: 'active',
  sources: [{ url: 'https://example.org', updated_at: checked }],
  ...over,
});

describe('maintenance', () => {
  it('counts a date as over only after its last day', () => {
    expect(isOver('2026-12-21', now)).toBe(true);
    expect(isOver('2026-12-22', now)).toBe(false);
    expect(isOver('2026-12', now)).toBe(false);
    expect(isOver('2026-11', now)).toBe(true);
    expect(isOver('2026', now)).toBe(false);
    expect(isOver('2025', now)).toBe(true);
  });

  it('points out an old last update, counted from the day it was looked up', () => {
    expect(maintenanceState(m({ last_update: '2025-12' }), now)).toBe('active');
    expect(maintenanceState(m({ last_update: '2025-11' }), now)).toBe('quiet');
    expect(maintenanceState(m({ last_update: '2025' }), now)).toBe('active');
    expect(maintenanceState(m({ last_update: '2024' }), now)).toBe('quiet');
    // Not looked up again for two years: that says nothing about the tool.
    expect(maintenanceState(m({ last_update: '2026-11' }), new Date('2028-12-22'))).toBe('active');
  });

  it('turns an announced end into an end once the date is over', () => {
    const ending = m({ status: 'ending', end_date: '2026-12-31' });
    const mark = maintenanceMark(ending, now)!;
    expect(mark).toEqual({ state: 'ending', date: '2026-12-31' });
    expect(markOn(mark, new Date('2027-01-01T12:00:00Z')).state).toBe('ended');
    expect(maintenanceState(ending, new Date('2027-01-01T12:00:00Z'))).toBe('ended');
    expect(maintenanceSentence('X', ending)).toBe('The end of X is announced for 31 December 2026.');
  });

  it('gives badges for an end and an old update, none for a maintained tool', () => {
    const labels = (x?: Maintenance) =>
      toolBadges({ kind: 'service', self_hostable: false, open: true, mark: maintenanceMark(x, now) }).map(
        (b) => b.label,
      );
    expect(labels()).toEqual(['Service', 'Open source']);
    expect(labels(m({ last_update: '2026-12' }))).toEqual(['Service', 'Open source']);
    expect(labels(m({ last_update: '2025-03' }))).toEqual(['Service', 'Open source', 'Last update Mar 2025']);
    expect(labels(m({ status: 'ending', end_date: '2029-03-28' })).at(-1)).toBe('Ends Mar 2029');
    expect(labels(m({ status: 'discontinued' })).at(-1)).toBe('Discontinued');
  });

  it('reports an end as a change, but not a newer update', () => {
    const names = { org: String, place: String, regime: String };
    const base = Object.values(loadDataset().products)[0]!;
    const diff = (a?: Maintenance, b?: Maintenance) =>
      diffRecord('product', { ...base, maintenance: a }, { ...base, maintenance: b }, names).map((c) => c.text);
    expect(diff(undefined, m({ last_update: '2026-12' }))).toEqual([]);
    expect(diff(undefined, m({ status: 'ending', end_date: '2027-03-31' }))).toEqual([
      'End of the tool added: announced for 31 March 2027',
    ]);
  });
});

describe('maintenance in the data', () => {
  const ds = loadDataset();
  const views = allViews();

  it('never suggests a tool that has ended or will', () => {
    const type = 'issue-tracking';
    const all = alternativesOf(type, views);
    expect(all.find((a) => a.id === 'jira-data-center')?.ends).toBe(true);
    const shown = rankAlternatives(all, 'software', null, new Set(), all.length).map((r) => r.alt.id);
    expect(shown).not.toContain('jira-data-center');
    expect(shown.length).toBeGreaterThan(0);
  });

  it('names ended tools first in the report on a list', () => {
    const list = directoryEntries({ quip: views.quip!, godmode: views.godmode!, slack: views.slack! });
    const report = toolsReport(list, null, now);
    expect(report.ending.map((t) => [t.id, t.ended])).toEqual([
      ['godmode', true],
      ['quip', false],
    ]);
    expect(findings(report).findings.find((f) => f.id === 'ending')).toMatchObject({
      light: 'bad',
      title: '2 of 3 tools: discontinued or about to end',
      detail: 'Godmode (discontinued), Quip (ends 31 March 2027)',
    });
  });

  it.each<[Partial<Maintenance>, string]>([
    [{}, 'active needs last_update'],
    [{ last_update: '2027-02' }, 'is in the future'],
    [{ last_update: '2026-12', end_date: '2027' }, 'active cannot have an end_date'],
    [{ status: 'ending' }, 'ending needs end_date'],
    [{ status: 'ending', end_date: '2026-11' }, 'has passed: look it up again'],
    [{ status: 'discontinued', end_date: '2027-03' }, 'use ending'],
    [{ status: 'discontinued', successor: 'nope' }, 'successor "nope" does not exist'],
  ])('checks %j', (over, message) => {
    const p: Product = { ...ds.products.slack!, maintenance: m(over) };
    const issues = checkDataset({ ...ds, products: { ...ds.products, slack: p } }, now);
    expect(issues.filter((i) => i.where === 'products/slack').map((i) => i.message)).toContainEqual(
      expect.stringContaining(message),
    );
  });
});
