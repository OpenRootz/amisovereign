// Reads the sanctions lists as published (CSV, XML) into entries, for screen-sanctions.ts. A list that cannot be
// read must never look like a list without matches: readers fail on changed columns, complete() on too few entries.
import { XMLParser } from 'fast-xml-parser';
import type { SanctionRegime } from '../src/lib/types.ts';
import type { Entry, Source } from './match-names.ts';

/** RFC 4180 CSV (quoted fields may contain delimiters and newlines). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Rows as objects with the given keys, read from the columns with the given titles. Fails if a title is missing:
 * a renamed column would otherwise look like a list without matches.
 */
function records<K extends string>([header = [], ...rows]: string[][], columns: Record<K, string>) {
  const index = (Object.entries(columns) as [K, string][]).map(([key, title]) => {
    const i = header.indexOf(title);
    if (i < 0) throw new Error(`Column "${title}" not found; has the format of the list changed?`);
    return [key, i] as const;
  });
  return rows.map((r) => Object.fromEntries(index.map(([key, i]) => [key, r[i] ?? ''])) as Record<K, string>);
}

/** Rows of a file without a header line. A changed number of columns means that they may have moved. */
function rowsOf(csv: string, columns: number, name: string): string[][] {
  // the file ends with a line that holds only an end-of-file character
  const rows = parseCsv(csv).filter((r) => r.length > 1);
  const odd = rows.find((r) => r.length !== columns);
  if (odd) throw new Error(`${name}: ${odd.length} columns instead of ${columns}; has the format of the list changed?`);
  return rows;
}

const clean = (s: string | undefined) => (s ?? '').trim().replace(/^-0-$/, '');
const asArray = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

export function ofac(sdn: string, alt: string): Entry[] {
  const aliases = new Map<string, string[]>();
  for (const [id, , , alias] of rowsOf(alt, 5, 'ALT.CSV')) {
    if (id === undefined || alias === undefined) continue;
    aliases.set(id, [...(aliases.get(id) ?? []), clean(alias)]);
  }
  return rowsOf(sdn, 12, 'SDN.CSV').flatMap(([id, name, type, program]) =>
    // empty type = entity (not individual, vessel, aircraft)
    id === undefined || program === undefined || clean(type) !== ''
      ? []
      : [
          {
            source: 'ofac-sdn' as const,
            name: clean(name),
            aliases: aliases.get(id) ?? [],
            reference: id,
            program: clean(program),
          },
        ],
  );
}

export function uk(csv: string): Entry[] {
  // first line is "Report Date: …"
  const rows = records(parseCsv(csv).slice(1), {
    id: 'Unique ID',
    name: 'Name 6',
    nonLatin: 'Name non-latin script',
    type: 'Designation Type',
    program: 'Regime Name',
    since: 'Date Designated',
  });
  const byId = new Map<string, Entry>();
  for (const { id, name, nonLatin, type, program, since } of rows) {
    if (type !== 'Entity' || !name) continue;
    const others = nonLatin ? [nonLatin] : [];
    const e = byId.get(id);
    if (e) e.aliases.push(name, ...others);
    else byId.set(id, { source: 'uk', name, aliases: others, reference: id, program, since });
  }
  return [...byId.values()];
}

export function opensanctions(csv: string, regime: Pick<SanctionRegime, 'id' | 'filter'>): Entry[] {
  const rows = records(parseCsv(csv), {
    id: 'id',
    schema: 'schema',
    name: 'name',
    aliases: 'aliases',
    ids: 'identifiers',
    sanctions: 'sanctions',
    first: 'first_seen',
  });
  return rows
    .filter((r) => r.schema !== 'Person' && r.name)
    .filter((r) => !regime.filter || r.sanctions.includes(regime.filter))
    .map((r) => ({
      source: 'opensanctions' as const,
      regime: regime.id,
      name: r.name,
      aliases: r.aliases ? r.aliases.split(';') : [],
      ids: r.ids.split(/[;\s]+/).filter((x) => /\d{6,}/.test(x)),
      reference: r.id,
      // every decision, not only the first: an old one can stand before the one in force
      program: r.sanctions.split(';').join('; ').slice(0, 300),
      since: r.first.slice(0, 10),
    }));
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the parsed XML has no types */
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text' });

export function un(text: string): Entry[] {
  const doc = xml.parse(text);
  return asArray(doc.CONSOLIDATED_LIST?.ENTITIES?.ENTITY).map((e: any) => ({
    source: 'un-xml' as const,
    name: String(e.FIRST_NAME ?? ''),
    aliases: asArray(e.ENTITY_ALIAS)
      .map((a: any) => String(a.ALIAS_NAME ?? ''))
      .filter(Boolean),
    reference: String(e.REFERENCE_NUMBER ?? ''),
    program: String(e.UN_LIST_TYPE ?? ''),
    since: String(e.LISTED_ON ?? ''),
  }));
}

export function eu(text: string): Entry[] {
  const doc = xml.parse(text);
  const entities = asArray(doc.export?.sanctionEntity);
  console.log(`EU list of ${String(doc.export['@generationDate']).slice(0, 10)}`);
  return entities.flatMap((e: any) => {
    const [name, ...aliases] = asArray(e.nameAlias)
      .map((n: any) => String(n['@wholeName'] ?? ''))
      .filter(Boolean);
    if (e.subjectType?.['@code'] !== 'enterprise' || name === undefined) return [];
    const [regulation] = asArray(e.regulation) as any[];
    return [
      {
        source: 'eu-fsf' as const,
        name,
        aliases,
        reference: String(e['@euReferenceNumber']),
        program: regulation?.['@programme'],
        since: regulation?.['@publicationDate'],
      },
    ];
  });
}

export function ch(text: string): Entry[] {
  const doc = xml.parse(text);
  const values = (v: any): string[] =>
    asArray(v).flatMap((x: any) => (typeof x === 'object' ? [x['#text']].filter(Boolean) : [String(x)]));
  const entries: Entry[] = [];
  for (const t of asArray(doc['swiss-sanctions-list']?.target)) {
    const target = t as any;
    if (!target.entity) continue;
    if (asArray(target.modification).some((m: any) => m['@modification-type'] === 'de-listed')) continue;
    const [name, ...aliases] = asArray(target.entity.identity).flatMap((id: any) =>
      asArray(id.name).flatMap((n: any) =>
        asArray(n['name-part']).flatMap((p: any) => [...values(p.value), ...values(p['spelling-variant'])]),
      ),
    );
    if (name !== undefined) entries.push({ source: 'ch-seco', name, aliases, reference: String(target['@ssid']) });
  }
  return entries;
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * The fewest entities each official list can plausibly have, about half of what it had in December 2026. Fewer mean that
 * the file is cut off or has a new format.
 */
const FEWEST: Partial<Record<Source, number>> = {
  'un-xml': 130,
  'ofac-sdn': 5000,
  'eu-fsf': 1300,
  uk: 850,
  'ch-seco': 1800,
};

/** Fails for a list that is empty or far too short. */
export function complete(source: Source, entries: Entry[]): Entry[] {
  const fewest = FEWEST[source] ?? 1;
  if (entries.length < fewest)
    throw new Error(`${entries.length} entities, at least ${fewest} expected; has the format of the list changed?`);
  return entries;
}
