// "Changed since your last visit" on /check/. The comparison runs in the browser on /changes.json, the same file for
// every visitor, and the time of the visit is stored only for those who saved a list. Nothing here makes a request.

/** /changes.json: the newest changes of each tool, newest first. Tools without any are left out. */
export interface ChangesFile {
  /** Time of the newest change in the records this file was made from; missing if it was built without the history. */
  asOf?: string;
  tools: Record<string, Array<[time: string, lines: string[]]>>;
}

/** Most entries per tool in /changes.json. The tool's page shows the rest. */
export const CHANGES_PER_TOOL = 3;

/** Local storage key; the privacy page names it. */
export const VISIT_KEY = 'amisovereign.last-visit';

export interface Visit {
  /** When the visitor last opened their saved list. */
  at: string;
  /**
   * The state of the records they saw then (ChangesFile.asOf). Changes are compared with this and not with `at`: a
   * change reaches the site some time after its date, and a visit in between has not seen it.
   */
  records: string;
}

const isTime = (x: unknown): x is string => typeof x === 'string' && !Number.isNaN(Date.parse(x));

/** Storage and history entries can hold anything. */
export function asVisit(x: unknown): Visit | null {
  const { at, records } = (x ?? {}) as Partial<Visit>;
  return isTime(at) && isTime(records) ? { at, records } : null;
}

export function loadVisit(): Visit | null {
  try {
    return asVisit(JSON.parse(localStorage.getItem(VISIT_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

export function saveVisit(visit: Visit) {
  try {
    localStorage.setItem(VISIT_KEY, JSON.stringify(visit));
  } catch {
    /* storage is off or full: the next visit shows no changes */
  }
}

export function deleteVisit() {
  try {
    localStorage.removeItem(VISIT_KEY);
  } catch {
    /* storage is off: nothing was saved */
  }
}

export interface ChangedTool {
  id: string;
  /** Newest first. */
  changes: Array<{ day: string; lines: string[] }>;
}

/** Those of `tools` whose records changed after the visit, the latest change first. */
export function changedSince(file: ChangesFile, tools: string[], visit: Visit | null): ChangedTool[] {
  if (!visit) return [];
  const seen = Date.parse(visit.records);
  return tools
    .flatMap((id) => {
      const news = (Object.hasOwn(file.tools, id) ? file.tools[id]! : []).filter(([time]) => Date.parse(time) > seen);
      return news.length > 0 ? [{ id, news }] : [];
    })
    .sort((a, b) => Date.parse(b.news[0]![0]) - Date.parse(a.news[0]![0]))
    .map(({ id, news }) => ({ id, changes: news.map(([time, lines]) => ({ day: time.slice(0, 10), lines })) }));
}
