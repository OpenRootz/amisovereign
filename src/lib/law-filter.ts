// The filter of a law page (/laws/<id>/): which rows show, and the counts that follow from it. Pure functions, so the
// page's script and the tests share them; the script only writes the result into the page.
import type { LawTool, Route } from './laws.ts';

/** Rows of a section shown before "Show all", as in the page's style. */
export const FIRST = 40;

/** Does this way lead to the tool's data, on a confirmed path? */
export const isDataRoute = (route: Route) => route !== 'software' && route !== 'possible';

export interface LawSection {
  route: Route;
  rows: Pick<LawTool, 'id' | 'categories'>[];
  /** "Show all" was pressed. */
  expanded: boolean;
}

export interface LawFilter {
  /** Category id, or '' for all. */
  category: string;
  /** The visitor's saved tools (tool-list.ts), or null for all tools. An id may have left the directory. */
  mine: ReadonlySet<string> | null;
}

export interface FilteredSection {
  /** For each row: does it match? */
  matches: boolean[];
  shown: number;
  /** Every match is in view: none waits behind "Show all". */
  whole: boolean;
}

export interface FilteredLaw {
  sections: FilteredSection[];
  total: number;
  /** Tools whose data a confirmed path reaches: the figure on the category page. */
  data: number;
  /** Matches in the other categories, while a category is chosen. */
  elsewhere: number;
}

export const matchesFilter = (row: LawSection['rows'][number], { category, mine }: LawFilter) =>
  (category === '' || row.categories.includes(category)) && (mine === null || mine.has(row.id));

export function filterLaw(sections: LawSection[], filter: LawFilter): FilteredLaw {
  const active = filter.category !== '' || filter.mine !== null;
  let total = 0;
  let data = 0;
  let any = 0;
  const filtered = sections.map(({ route, rows, expanded }) => {
    const matches = rows.map((row) => matchesFilter(row, filter));
    const shown = matches.filter(Boolean).length;
    total += shown;
    any += rows.filter((row) => matchesFilter(row, { ...filter, category: '' })).length;
    if (isDataRoute(route)) data += shown;
    return { matches, shown, whole: active || expanded || rows.length <= FIRST };
  });
  return { sections: filtered, total, data, elsewhere: any - total };
}

/** Tools per category, for the figures in the category menu: all of them, or only the visitor's. */
export function categoryCounts(sections: LawSection[], mine: LawFilter['mine']): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { rows } of sections)
    for (const row of rows)
      if (matchesFilter(row, { category: '', mine }))
        for (const c of row.categories) counts.set(c, (counts.get(c) ?? 0) + 1);
  return counts;
}

/**
 * The line next to the filter; empty without one. The size of the saved list is not named, because it can hold tools
 * that left the directory. That none is listed must not read as an all-clear.
 */
export function filterStatus({ total, data, elsewhere }: FilteredLaw, { category, mine }: LawFilter): string {
  if (!category && !mine) return '';
  const place = category ? ' in this category' : '';
  if (mine && total === 0 && elsewhere > 0) return `None of your saved tools${place}, ${elsewhere} in others`;
  if (mine && total === 0)
    return (
      'None of your saved tools is listed under this law. That does not mean that the law cannot reach them: ' +
      'an owner, provider or data location may not be documented, or a tool may have left the directory.'
    );
  const tools = `${total} ${mine ? 'of your saved tools' : total === 1 ? 'tool' : 'tools'}${place}`;
  return data < total ? `${tools}, ${data} with data in reach` : tools;
}
