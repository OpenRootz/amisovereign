import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { checkDataset } from '../src/lib/check.ts';
import { loadDataset, readYaml } from '../src/lib/load.ts';
import type { Law, Org, Product } from '../src/lib/types.ts';

const path = (file: string) => join(process.cwd(), 'examples', `${file}.yaml`);
const readSchema = (name: string) =>
  JSON.parse(readFileSync(join(process.cwd(), 'schema', `${name}.schema.json`), 'utf8'));
const templates = { org: ['org'], product: ['product-service', 'product-software'], law: ['law'] };

describe('templates in examples/', () => {
  for (const [name, files] of Object.entries(templates)) {
    const schema = readSchema(name);

    it.each(files)(`%s.yaml matches the ${name} schema`, (file) => {
      const ajv = new Ajv({ allErrors: true });
      addFormats.default(ajv);
      const validate = ajv.compile(schema);
      validate(readYaml(path(file)));
      expect(validate.errors ?? []).toEqual([]);
    });

    it(`${name} templates mention every field of the schema`, () => {
      const text = files.map((f) => readFileSync(path(f), 'utf8')).join('\n');
      expect(Object.keys(schema.properties).filter((key) => !new RegExp(`\\b${key}\\b`).test(text))).toEqual([]);
    });
  }

  it('passes the same checks as real data', () => {
    const org = readYaml<Org>(path('org'));
    const products = templates.product.map((f) => readYaml<Product>(path(f)));
    const law = readYaml<Law>(path('law'));
    // Organisations the templates only refer to.
    const referenced = [...(org.owners ?? []), ...products.flatMap((p) => p.dependencies)].map((r) => r.org);
    const stubs = referenced.map((id): Org => ({
      id,
      name: id,
      country: 'DE',
      sources: [{ url: 'https://example.org' }],
    }));
    const issues = checkDataset({
      ...loadDataset(),
      orgs: Object.fromEntries([...stubs, org].map((o) => [o.id, o])),
      products: Object.fromEntries(products.map((p) => [p.id, p])),
      laws: { [law.id]: law },
    });
    // Source age is left out, so the templates do not expire.
    expect(issues.filter((i) => !i.message.includes('older than'))).toEqual([]);
  });
});
