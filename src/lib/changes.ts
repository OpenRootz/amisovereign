// What changed in the records of data/, read from the git history at build time: for the feeds (feeds.ts), the "Recent
// changes" of a tool page and "changed since your last visit" on /check/ (last-visit.ts). Which parts of a record
// count, and their wording, is in record-diff.ts.
//
// - One step is one commit on main: a merged branch counts once, with the date it was merged.
// - All changes to one record on one day are one entry, from its state before that day to the one after. What was
//   changed and changed back within the day leaves no entry.
// - The day is that of the commit. It says when the record changed, not when the change happened in the world.
// - Page dates (page-dates.ts, freshness.ts) are something else: when the sources were last looked up.
import { execFileSync } from 'node:child_process';
import { CORE_SCHEMA, load as parseYaml } from 'js-yaml';
import { loadDataset } from './load.ts';
import { diffRecord, type Change, type Field, type Names, type RecordKind } from './record-diff.ts';
import type { ProductView } from './types.ts';
import { allViews } from './views.ts';

/** One record before and after one step. A missing side means that there was no such record. */
export interface Revision {
  /** Commit time, ISO 8601 with the committer's offset. */
  time: string;
  kind: RecordKind;
  id: string;
  before?: object;
  after?: object;
}

/** The changes to one record on one day. */
export interface RecordChange {
  day: string;
  /** Time of the last step of that day that changed it. */
  time: string;
  kind: RecordKind;
  id: string;
  changes: Change[];
}

/** The same part of many records, changed on one day. */
export interface BulkChange {
  day: string;
  time: string;
  kind: RecordKind;
  field: Field;
  records: Array<{ id: string; lines: string[] }>;
}

/**
 * Feeds about many records (the site's and those of the laws) fold a part, such as the owners or the storage locations,
 * that changed in at least this many records of a kind on one day into one entry. The number of files a commit touches
 * is no measure: one that updates the dates of a thousand sources changes no fact, and one that adds a hundred
 * tools may also hold a single change of owner, which stays an entry of its own.
 */
export const FOLD_FROM = 25;

/**
 * From this many records on, it is a rewrite of the data, such as a new spelling or a new set of values, and no news
 * about each tool: it is left out of the tool's own list as well. Additions stay, as each tool is added only once.
 */
export const REWRITE_FROM = 200;

const dayOf = (time: string) => time.slice(0, 10);
const byTime = (a: { time: string }, b: { time: string }) => Date.parse(b.time) - Date.parse(a.time);

/**
 * A record that got a new id appears as one removed and one added in the same step. If both have the same name or
 * website, and no other record of that step does, they are one record. Returns the old ids with the new ones.
 */
export function renamedIds(step: Revision[]): Map<string, string> {
  const renamed = new Map<string, string>();
  const same = (a: object, b: object, key: string) => {
    const [x, y] = [(a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]];
    return x !== undefined && x === y;
  };
  const removed = step.filter((r) => r.before && !r.after);
  const added = step.filter((r) => !r.before && r.after);
  for (const old of removed) {
    for (const key of ['name', 'website']) {
      const now = added.filter((r) => r.kind === old.kind && same(old.before!, r.after!, key));
      const rivals = removed.filter((r) => r.kind === old.kind && same(old.before!, r.before!, key));
      if (now.length !== 1 || rivals.length !== 1) continue;
      renamed.set(`${old.kind}/${old.id}`, now[0]!.id);
      break;
    }
  }
  return renamed;
}

/** One entry per record and day, newest first. `steps` run from the oldest to the newest. */
export function recordChanges(steps: Revision[][], names: Names): RecordChange[] {
  // Earlier changes belong to the record under its newest id, so ids are resolved from the newest step backwards.
  const ids = new Map<string, string>();
  const days = new Map<string, Revision[]>();
  for (const step of steps.toReversed()) {
    const renamed = renamedIds(step);
    for (const [key, id] of renamed) ids.set(key, ids.get(`${key.split('/')[0]}/${id}`) ?? id);
    const merged = step.flatMap((r) => {
      const key = `${r.kind}/${r.id}`;
      if (renamed.has(key)) return [];
      const old = step.find((o) => o.kind === r.kind && renamed.get(`${o.kind}/${o.id}`) === r.id);
      return [{ ...r, id: ids.get(key) ?? r.id, ...(old ? { before: old.before } : {}) }];
    });
    for (const r of merged) {
      const key = `${dayOf(r.time)}/${r.kind}/${r.id}`;
      days.set(key, [r, ...(days.get(key) ?? [])]);
    }
  }
  const current: Names = { ...names, org: (id) => names.org(ids.get(`org/${id}`) ?? id) };
  return [...days.values()]
    .flatMap((revisions) => {
      const [first, last] = [revisions[0]!, revisions.at(-1)!];
      const changes = diffRecord(first.kind, first.before, last.after, current);
      if (changes.length === 0) return [];
      const decisive = revisions.findLast((r) => diffRecord(r.kind, r.before, r.after, current).length > 0) ?? last;
      return [{ day: dayOf(decisive.time), time: decisive.time, kind: first.kind, id: first.id, changes }];
    })
    .sort(byTime);
}

/** Takes out what changed in `from` or more records of a kind on one day. `keep` names parts that are never taken out. */
export function foldBulk(
  all: RecordChange[],
  from: number,
  keep: Field[] = [],
): { entries: RecordChange[]; bulk: BulkChange[] } {
  const groups = new Map<string, BulkChange>();
  const key = (r: RecordChange, field: Field) => `${r.day}/${r.kind}/${field}`;
  for (const r of all) {
    for (const field of new Set(r.changes.map((c) => c.field))) {
      const group = groups.get(key(r, field));
      const record = { id: r.id, lines: r.changes.filter((c) => c.field === field).map((c) => c.text) };
      // Newest first, so the first one seen has the latest time.
      if (group) group.records.push(record);
      else groups.set(key(r, field), { day: r.day, time: r.time, kind: r.kind, field, records: [record] });
    }
  }
  for (const [k, g] of groups) if (g.records.length < from || keep.includes(g.field)) groups.delete(k);
  return {
    entries: all.flatMap((r) => {
      const changes = r.changes.filter((c) => !groups.has(key(r, c.field)));
      return changes.length > 0 ? [{ ...r, changes }] : [];
    }),
    bulk: [...groups.values()],
  };
}

/** The changes shown on a tool: its own, and those of its operator and the owners above, under the same day. */
export interface ToolChange {
  day: string;
  time: string;
  lines: string[];
  /** The day the tool came into the directory. */
  added?: true;
}

/** "Salesforce, Inc., owner added: …": the change of an organisation, as a line on one of its tools. */
const orgLine = (name: string, text: string) => `${name}, ${text.charAt(0).toLowerCase()}${text.slice(1)}`;

export function toolChanges(view: Pick<ProductView, 'product' | 'chain'>, byRecord: Map<string, RecordChange[]>) {
  const own = byRecord.get(`product/${view.product.id}`) ?? [];
  // What happened to the operator before the tool was listed is no change to the tool.
  const added = own.find((r) => r.changes.some((c) => c.field === 'added'))?.day ?? '';
  const days = new Map<string, ToolChange>();
  const add = (r: RecordChange, lines: string[]) => {
    const day = days.get(r.day) ?? { day: r.day, time: r.time, lines: [] };
    day.lines.push(...lines);
    if (Date.parse(r.time) > Date.parse(day.time)) day.time = r.time;
    days.set(r.day, day);
  };
  for (const r of own) {
    const lines = r.changes.map((c) => c.text);
    add(r, lines);
  }
  for (const org of view.chain) {
    for (const r of byRecord.get(`org/${org.id}`) ?? []) {
      const lines = r.changes.map((c) => orgLine(org.name, c.text));
      if (r.day > added) add(r, lines);
    }
  }
  return [...days.values()].sort(byTime).map((c): ToolChange => (c.day === added ? { ...c, added: true } : c));
}

// ---------- git ----------

const git = (args: string[], input?: string) =>
  execFileSync('git', args, { input, maxBuffer: 2 ** 31 - 1, stdio: ['pipe', 'pipe', 'pipe'] });

const KINDS: Record<string, RecordKind> = { products: 'product', orgs: 'org', laws: 'law' };

/**
 * Every version of every record on main, oldest step first: one `git log` for which files changed and one
 * `git cat-file` for their contents. Without the full history (no git, a downloaded archive, a shallow clone) there is
 * nothing to compare, so the list is empty and the build goes on with empty feeds.
 */
export function readHistory(): Revision[][] {
  let log: string;
  try {
    if (git(['rev-parse', '--is-shallow-repository']).toString().trim() !== 'false') throw new Error('shallow clone');
    const format = ['--first-parent', '-m', '--reverse', '--raw', '--no-renames', '--no-abbrev', '--format=%x00%cI'];
    log = git([
      '-c',
      'core.quotePath=false',
      'log',
      ...format,
      '--',
      ...Object.keys(KINDS).map((d) => `data/${d}`),
    ]).toString();
  } catch (e) {
    const reason = e instanceof Error ? e.message.split('\n')[0] : String(e);
    console.warn(`[changes] No full git history, so the change feeds are empty (${reason}).`);
    return [];
  }
  const steps = log
    .split('\0')
    .slice(1)
    .map((step) => {
      const [time, ...files] = step.split('\n').filter(Boolean);
      return files.flatMap((line) => {
        const m = /^:\d+ \d+ (\w+) (\w+) \w\tdata\/(\w+)\/([^/]+)\.yaml$/.exec(line);
        return m ? [{ time: time!, before: m[1]!, after: m[2]!, kind: KINDS[m[3]!]!, id: m[4]! }] : [];
      });
    });

  const none = (hash: string) => /^0+$/.test(hash);
  const hashes = new Set(steps.flat().flatMap((f) => [f.before, f.after].filter((h) => !none(h))));
  if (hashes.size === 0) return [];
  const blobs = new Map<string, Buffer>();
  const out = git(['cat-file', '--batch'], `${[...hashes].join('\n')}\n`);
  for (let at = 0; at < out.length;) {
    const end = out.indexOf('\n', at);
    const [hash, , size] = out.toString('utf8', at, end).split(' ');
    blobs.set(hash!, out.subarray(end + 1, end + 1 + Number(size)));
    at = end + 2 + Number(size);
  }
  const parsed = new Map<string, object>();
  const read = (hash: string): object | undefined => {
    if (none(hash)) return undefined;
    let value = parsed.get(hash);
    if (!value) {
      value = parseYaml(blobs.get(hash)!.toString(), { schema: CORE_SCHEMA }) as object;
      parsed.set(hash, value);
    }
    return value;
  };
  return steps.map((step) => step.map((f) => ({ ...f, before: read(f.before), after: read(f.after) })));
}

// ---------- the site's changes ----------

interface SiteChanges {
  /** Every change, with nothing folded. Without organisations added or removed: their tools say so. */
  all: RecordChange[];
  byRecord: Map<string, RecordChange[]>;
  /** Names of records that are no longer in the directory. */
  formerNames: Map<string, string>;
  /** Time of the newest step: the state of the records this build shows. */
  asOf?: string;
}

let cache: SiteChanges | undefined;

export function siteChanges(): SiteChanges {
  if (cache) return cache;
  const ds = loadDataset();
  const steps = readHistory();
  const formerNames = new Map<string, string>();
  for (const r of steps.flat()) {
    const name = (r.before as { name?: string } | undefined)?.name;
    if (name) formerNames.set(`${r.kind}/${r.id}`, name);
  }
  const names: Names = {
    org: (id) => ds.orgs[id]?.name ?? formerNames.get(`org/${id}`) ?? id,
    place: (code) => ds.blocs[code]?.name ?? ds.countries[code] ?? code,
    regime: (id) => ds.sanctionRegimes[id]?.name ?? id,
  };
  const all = recordChanges(steps, names).filter(
    (r) => r.kind !== 'org' || !r.changes.some((c) => c.field === 'added' || c.field === 'removed'),
  );
  const own = foldBulk(all, REWRITE_FROM, ['added', 'removed']).entries;
  const asOf = steps.at(-1)?.[0]?.time;
  return (cache = {
    all,
    byRecord: Map.groupBy(own, (r) => `${r.kind}/${r.id}`),
    formerNames,
    ...(asOf ? { asOf } : {}),
  });
}

/** The changes of a listed tool, newest first. */
export const changesOf = (id: string): ToolChange[] => {
  const view = allViews()[id];
  return view ? toolChanges(view, siteChanges().byRecord) : [];
};
