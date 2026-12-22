// Whether a tool is still maintained, from the `maintenance` field of its record. A sourced fact that never changes a
// verdict; a record without the field says nothing about it.
import type { Maintenance, Source } from './types.ts';

/** ended and ending: the maker has stopped it, or says when it will. quiet: no update in the year before the check. */
export type MaintenanceState = 'ended' | 'ending' | 'quiet' | 'active';

/** What a card needs; tools with recent updates get no entry. */
export interface MaintenanceMark {
  state: Exclude<MaintenanceState, 'active'>;
  /** The end, or the last update for `quiet`: YYYY, YYYY-MM or YYYY-MM-DD. */
  date?: string;
}

/** A last known update older than this, counted from the day it was looked up, is pointed out. */
export const QUIET_MONTHS = 12;

const isoDay = (now: Date) => now.toISOString().slice(0, 10);

/** Is a date of any precision over? A month or year counts as over once its last day is. */
export const isOver = (date: string, now = new Date()) => date < isoDay(now).slice(0, date.length);

const lookedUp = (sources: Source[]) =>
  sources
    .flatMap((s) => s.updated_at ?? [])
    .sort()
    .at(-1);

/**
 * `quiet` is counted from the day the update was looked up, not from today: a record nobody has looked at again
 * must not make a tool look abandoned.
 */
export function maintenanceState(m: Maintenance, now = new Date()): MaintenanceState {
  if (m.status === 'discontinued') return 'ended';
  if (m.status === 'ending') return m.end_date && isOver(m.end_date, now) ? 'ended' : 'ending';
  const checked = lookedUp(m.sources);
  if (!m.last_update || !checked) return 'active';
  const limit = new Date(`${checked}T00:00:00Z`);
  // From the first of the month, so that no month is too short for the day.
  limit.setUTCDate(1);
  limit.setUTCMonth(limit.getUTCMonth() - QUIET_MONTHS);
  return m.last_update < isoDay(limit).slice(0, m.last_update.length) ? 'quiet' : 'active';
}

export function maintenanceMark(m: Maintenance | undefined, now = new Date()): MaintenanceMark | undefined {
  if (!m) return undefined;
  const state = maintenanceState(m, now);
  if (state === 'active') return undefined;
  const date = state === 'quiet' ? m.last_update : m.end_date;
  return { state, ...(date ? { date } : {}) };
}

/** The same mark on a later day: an announced end may have come since the data was built. */
export const markOn = (mark: MaintenanceMark, now = new Date()): MaintenanceMark =>
  mark.state === 'ending' && mark.date && isOver(mark.date, now) ? { ...mark, state: 'ended' } : mark;

/** "31 December 2026", "December 2026" or "2026", as precise as the source. */
export function formatPartial(date: string, month: 'long' | 'short' = 'long'): string {
  const [year, m, day] = date.split('-');
  if (!m) return year!;
  return new Date(`${year}-${m}-${day ?? '01'}T00:00:00Z`).toLocaleDateString('en-GB', {
    ...(day ? { day: 'numeric' } : {}),
    month,
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const ENDED_LABEL = 'Discontinued';
export const ENDED_TITLE = 'No longer offered or maintained';

/** The badge for a mark, short enough for a card. */
export function markLabel({ state, date }: MaintenanceMark): string {
  if (state === 'ended') return ENDED_LABEL;
  const when = date ? formatPartial(date.slice(0, 7), 'short') : '';
  return state === 'ending' ? `Ends ${when}` : `Last update ${when}`;
}

/** One sentence that stays true after an announced end has come. */
export function maintenanceSentence(name: string, m: Maintenance): string {
  const end = m.end_date && formatPartial(m.end_date);
  if (m.status === 'discontinued') return end ? `${name} was discontinued (${end}).` : `${name} is discontinued.`;
  if (m.status === 'ending') return `The end of ${name} is announced for ${end}.`;
  return `Last known update: ${formatPartial(m.last_update!)}.`;
}
