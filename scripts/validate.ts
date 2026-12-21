// Validates everything under data/: JSON Schema per file, ids match file names, then referential checks.
// Usage: pnpm validate
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import { loadDataset, loadRaw, strayFiles } from '../src/lib/load.ts';
import { checkDataset, duplicates, undated, type Issue } from '../src/lib/check.ts';

const ajv = new Ajv({ allErrors: true });
addFormats.default(ajv);
const compiled = new Map<string, ReturnType<typeof ajv.compile>>();
const schema = (name: string) => {
  if (!compiled.has(name)) {
    compiled.set(
      name,
      ajv.compile(JSON.parse(readFileSync(join(process.cwd(), 'schema', `${name}.schema.json`), 'utf8'))),
    );
  }
  return compiled.get(name)!;
};

const issues: Issue[] = [];
const validateWith = (name: string, where: string, value: unknown) => {
  const fn = schema(name);
  if (!fn(value)) {
    for (const e of fn.errors ?? []) {
      const detail =
        e.params && 'allowedValues' in e.params ? ` (${(e.params.allowedValues as string[]).join(', ')})` : '';
      issues.push({ level: 'error', where, message: `${e.instancePath || '/'} ${e.message}${detail}` });
    }
    return false;
  }
  return true;
};

const raw = loadRaw();
let schemaOk = true;
for (const [dir, name] of [
  ['orgs', 'org'],
  ['products', 'product'],
  ['laws', 'law'],
] as const) {
  for (const where of strayFiles(dir))
    issues.push({
      level: 'error',
      where,
      message: 'is not read: files must be named <id>.yaml and stand in this folder',
    });
  for (const f of raw[dir]) {
    schemaOk = validateWith(name, f.file, f.value) && schemaOk;
    const id = (f.value as { id?: string } | null)?.id;
    if (id !== f.stem) {
      issues.push({ level: 'error', where: f.file, message: `id "${id}" must match file name "${f.stem}"` });
      schemaOk = false;
    }
  }
}
schemaOk = validateWith('jurisdictions', 'jurisdictions.yaml', raw.jurisdictions) && schemaOk;
schemaOk = validateWith('perspectives', 'perspectives.yaml', raw.perspectives) && schemaOk;
schemaOk = validateWith('categories', 'categories.yaml', raw.categories) && schemaOk;
schemaOk = validateWith('types', 'types.yaml', raw.types) && schemaOk;
schemaOk = validateWith('sanctions', 'sanctions.yaml', raw.sanctions) && schemaOk;
schemaOk = validateWith('assurance', 'assurance.yaml', raw.assurance) && schemaOk;

// Later entries with the same id would replace earlier ones.
for (const [where, list] of Object.entries({
  'jurisdictions.yaml': raw.jurisdictions?.blocs,
  'perspectives.yaml': raw.perspectives?.perspectives,
  'categories.yaml, groups': raw.categories?.groups,
  'categories.yaml': raw.categories?.categories,
  'types.yaml': raw.types?.types,
  'sanctions.yaml': raw.sanctions?.regimes,
  'assurance.yaml': raw.assurance?.schemes,
}))
  for (const id of schemaOk ? duplicates(list.map((x) => x.id)) : [])
    issues.push({ level: 'error', where, message: `id "${id}" is used twice` });

// Referential checks only make sense on structurally valid data.
if (schemaOk) {
  const ds = loadDataset();
  issues.push(...checkDataset(ds));
  for (const f of [...raw.orgs, ...raw.products, ...raw.laws])
    for (const url of undated(f.value))
      issues.push({ level: 'warning', where: f.file, message: `source ${url} has no updated_at date` });
  for (const t of ds.toolTypes)
    if (Object.values(ds.products).filter((p) => p.types?.includes(t.id)).length < 2)
      issues.push({
        level: 'warning',
        where: `types/${t.id}`,
        message: 'fewer than two tools, so it yields no alternatives',
      });
}

const errors = issues.filter((i) => i.level === 'error');
for (const i of issues) console.log(`${i.level === 'error' ? '✗' : '!'} ${i.where}: ${i.message}`);
const counts = Object.fromEntries((['orgs', 'products', 'laws'] as const).map((k) => [k, raw[k].length]));
console.log(
  `\n${errors.length} error(s), ${issues.length - errors.length} warning(s) — ${counts.orgs} orgs, ${counts.products} products, ${counts.laws} laws`,
);
process.exit(errors.length > 0 ? 1 : 0);
