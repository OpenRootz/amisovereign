import { describe, expect, it } from 'vitest';
import {
  categoryCounts,
  filterLaw,
  filterStatus,
  FIRST,
  type LawFilter,
  type LawSection,
} from '../src/lib/law-filter.ts';

const row = (id: string, ...categories: string[]) => ({ id, categories });
const section = (route: LawSection['route'], rows: LawSection['rows'], expanded = false): LawSection => ({
  route,
  rows,
  expanded,
});
const all: LawFilter = { category: '', mine: null };
const chat: LawFilter = { category: 'chat', mine: null };

const sections = [
  section('operator', [row('slack', 'chat', 'video'), row('trello', 'projects'), row('zoom', 'video')]),
  section('software', [row('element', 'chat')]),
  section('possible', [row('wire', 'chat')]),
];
const long = (expanded = false) =>
  section(
    'provider',
    Array.from({ length: FIRST + 5 }, (_, i) => row(`t${i}`, i < 2 ? 'chat' : 'video')),
    expanded,
  );
const shown = (filter: LawFilter, list = sections) => filterLaw(list, filter).sections.map((s) => s.shown);

describe('law page filter', () => {
  it('shows every tool without a filter', () => {
    expect(shown(all)).toEqual([3, 1, 1]);
    expect(filterStatus(filterLaw(sections, all), all)).toBe('');
  });

  it('keeps the tools of a category, by whole id', () => {
    expect(filterLaw(sections, chat).sections[0]!.matches).toEqual([true, false, false]);
    expect(shown(chat)).toEqual([1, 1, 1]);
    expect(shown({ category: 'cha', mine: null })).toEqual([0, 0, 0]);
  });

  it('counts tools with data in reach apart from software and unconfirmed owners', () => {
    expect(filterLaw(sections, chat)).toMatchObject({ total: 3, data: 1 });
    expect(filterStatus(filterLaw(sections, chat), chat)).toBe('3 tools in this category, 1 with data in reach');
    const video = { category: 'video', mine: null };
    expect(filterStatus(filterLaw(sections, video), video)).toBe('2 tools in this category');
    const projects = { category: 'projects', mine: null };
    expect(filterStatus(filterLaw(sections, projects), projects)).toBe('1 tool in this category');
  });

  it('shortens long sections only without a filter, until expanded', () => {
    const whole = (s: LawSection, filter: LawFilter) => filterLaw([s], filter).sections[0]!.whole;
    expect(whole(long(), all)).toBe(false);
    expect(whole(long(true), all)).toBe(true);
    expect(whole(long(), { category: 'video', mine: null })).toBe(true);
    expect(whole(section('operator', long().rows.slice(0, FIRST)), all)).toBe(true);
  });
});

describe("filter by the visitor's saved tools", () => {
  const mine = (category: string, ...ids: string[]): LawFilter => ({ category, mine: new Set(ids) });
  const status = (filter: LawFilter) => filterStatus(filterLaw(sections, filter), filter);

  it('keeps only the saved tools', () => {
    expect(shown(mine('', 'slack', 'zoom', 'wire'))).toEqual([2, 0, 1]);
    expect(status(mine('', 'slack', 'zoom', 'wire'))).toBe('3 of your saved tools, 2 with data in reach');
    expect(status(mine('', 'slack'))).toBe('1 of your saved tools');
  });

  it('works together with the category', () => {
    expect(shown(mine('video', 'slack', 'trello'))).toEqual([1, 0, 0]);
    expect(status(mine('video', 'slack', 'trello'))).toBe('1 of your saved tools in this category');
  });

  it('leaves out saved ids that are not on the page, without counting them', () => {
    expect(status(mine('', 'slack', 'left-the-directory'))).toBe('1 of your saved tools');
  });

  it('says that none is listed, and that this is no all-clear', () => {
    expect(shown(mine('', 'nextcloud'))).toEqual([0, 0, 0]);
    expect(status(mine('', 'nextcloud'))).toMatch(
      /^None of your saved tools is listed under this law\. That does not mean that the law cannot reach them/,
    );
    expect(status(mine('projects', 'nextcloud'))).toBe(status(mine('', 'nextcloud')));
  });

  it('points to the other categories if the saved tools are listed there', () => {
    expect(status(mine('projects', 'slack', 'wire'))).toBe('None of your saved tools in this category, 2 in others');
  });

  it('shows every match of a long section', () => {
    expect(filterLaw([long()], mine('', `t${FIRST + 1}`)).sections[0]).toMatchObject({ shown: 1, whole: true });
  });

  it('counts the tools per category for the menu', () => {
    expect(Object.fromEntries(categoryCounts(sections, null))).toEqual({ chat: 3, video: 2, projects: 1 });
    expect(Object.fromEntries(categoryCounts(sections, new Set(['slack', 'gone'])))).toEqual({ chat: 1, video: 1 });
  });
});
