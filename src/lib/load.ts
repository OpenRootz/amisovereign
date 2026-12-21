import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { load as parseYaml, CORE_SCHEMA } from 'js-yaml';
import ct from 'countries-and-timezones';
import type {
  AssuranceScheme,
  Bloc,
  Category,
  CategoryGroup,
  Dataset,
  Law,
  Org,
  Perspective,
  Product,
  SanctionRegime,
  ToolType,
} from './types.ts';

export const DATA_DIR = join(process.cwd(), 'data');

export interface RawFile<T> {
  file: string;
  /** Expected id, derived from the file name. */
  stem: string;
  value: T;
}

// CORE_SCHEMA keeps dates as strings and does not turn "NO" (Norway) into false.
export const readYaml = <T>(file: string): T => parseYaml(readFileSync(file, 'utf8'), { schema: CORE_SCHEMA }) as T;

export function readDir<T>(dir: string): RawFile<T>[] {
  const full = join(DATA_DIR, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full)
    .filter((f) => f.endsWith('.yaml'))
    .sort()
    .map((f) => ({ file: join(dir, f), stem: basename(f, '.yaml'), value: readYaml<T>(join(full, f)) }));
}

/** Files that would silently be left out: another extension, or in a folder of their own. */
export const strayFiles = (dir: string, root = DATA_DIR): string[] =>
  readdirSync(join(root, dir), { withFileTypes: true })
    .filter((e) => !e.isFile() || !e.name.endsWith('.yaml'))
    .map((e) => join(dir, e.name));

const byId = <T extends { id: string }>(files: RawFile<T>[]): Record<string, T> =>
  Object.fromEntries(files.map((f) => [f.value.id, f.value]));

export function countryNames(): Record<string, string> {
  return Object.fromEntries(Object.values(ct.getAllCountries()).map((c) => [c.id, c.name]));
}

export function loadRaw() {
  return {
    orgs: readDir<Org>('orgs'),
    products: readDir<Product>('products'),
    laws: readDir<Law>('laws'),
    jurisdictions: readYaml<{ blocs: Bloc[] }>(join(DATA_DIR, 'jurisdictions.yaml')),
    perspectives: readYaml<{ perspectives: Perspective[] }>(join(DATA_DIR, 'perspectives.yaml')),
    categories: readYaml<{ groups: CategoryGroup[]; categories: Category[] }>(join(DATA_DIR, 'categories.yaml')),
    types: readYaml<{ types: ToolType[] }>(join(DATA_DIR, 'types.yaml')),
    sanctions: readYaml<{ regimes: SanctionRegime[] }>(join(DATA_DIR, 'sanctions.yaml')),
    assurance: readYaml<{ schemes: AssuranceScheme[] }>(join(DATA_DIR, 'assurance.yaml')),
  };
}

let cache: Dataset | undefined;

export function loadDataset(): Dataset {
  if (cache) return cache;
  const raw = loadRaw();
  cache = {
    orgs: byId(raw.orgs),
    products: byId(raw.products),
    laws: byId(raw.laws),
    blocs: Object.fromEntries(raw.jurisdictions.blocs.map((b) => [b.id, b])),
    perspectives: raw.perspectives.perspectives,
    categoryGroups: raw.categories.groups,
    categories: raw.categories.categories,
    toolTypes: raw.types.types,
    countries: countryNames(),
    sanctionRegimes: Object.fromEntries(raw.sanctions.regimes.map((r) => [r.id, r])),
    assuranceSchemes: Object.fromEntries(raw.assurance.schemes.map((s) => [s.id, s])),
  };
  return cache;
}

/** IANA timezone -> ISO country, for the cookie-free perspective guess in the browser. */
export function timezoneCountries(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const tz of Object.values(ct.getAllTimezones({ deprecated: true }))) {
    const country = tz.countries[0];
    if (country) map[tz.name] = country;
  }
  return map;
}
