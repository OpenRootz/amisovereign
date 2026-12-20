// The newest changes of every tool, for "changed since your last visit" on /check/ (src/lib/last-visit.ts).
import type { APIRoute } from 'astro';
import { changesOf, siteChanges } from '../lib/changes.ts';
import { CHANGES_PER_TOOL, type ChangesFile } from '../lib/last-visit.ts';
import { allViews } from '../lib/views.ts';

export const GET: APIRoute = () => {
  const { asOf } = siteChanges();
  const file: ChangesFile = {
    ...(asOf ? { asOf } : {}),
    tools: Object.fromEntries(
      Object.keys(allViews()).flatMap((id) => {
        // A tool on a saved list was in the directory already: that it was added is no news there.
        const changes = changesOf(id).filter((c) => !c.added);
        return changes.length > 0
          ? [[id, changes.slice(0, CHANGES_PER_TOOL).map((c): [string, string[]] => [c.time, c.lines])]]
          : [];
      }),
    ),
  };
  return new Response(JSON.stringify(file), { headers: { 'Content-Type': 'application/json' } });
};
