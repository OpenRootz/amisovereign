import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDataset, duplicates, undated } from '../src/lib/check.ts';
import { loadDataset, strayFiles } from '../src/lib/load.ts';
import type { Dataset, Org, Product } from '../src/lib/types.ts';

const real = loadDataset();
const sources = [{ url: 'https://example.org', updated_at: '2026-12-01' }];
const today = new Date('2026-12-21T12:00:00Z');
const org = (over: Partial<Org> = {}): Org => ({ id: 'op', name: 'Op', country: 'DE', sources, ...over });
const product = (over: Partial<Product> = {}): Product => ({
  id: 'p',
  name: 'P',
  categories: [real.categories[0]!.id],
  kind: 'service',
  operator: 'op',
  website: 'https://example.org',
  hosting: [],
  dependencies: [],
  encryption: 'unknown',
  open_source: 'none',
  self_hostable: false,
  data_export: 'unknown',
  sources,
  ...over,
});
const messages = (o: Org, p: Product = product()) => {
  const orgs = { [o.id]: o, us: org({ id: 'us', country: 'US' }) };
  const ds: Dataset = { ...real, orgs, products: { [p.id]: p }, laws: {}, assuranceSchemes: {} };
  return checkDataset(ds, today).map((i) => `${i.level}: ${i.message}`);
};

const restriction = Object.values(real.sanctionRegimes).find((r) => r.kind === 'restriction')!.id;
const sanction = Object.values(real.sanctionRegimes).find((r) => r.kind !== 'restriction')!.id;

describe('data checks', () => {
  it('accepts a sound record', () => expect(messages(org())).toEqual([]));

  it.each<[string, Partial<Org>, string]>([
    ['an owner that is the org itself', { owners: [{ org: 'op' }] }, 'error: an org cannot own itself'],
    ['an owner twice', { owners: [{ org: 'us' }, { org: 'us' }] }, 'error: owner "us" is recorded twice'],
    ['an owner named like an object method', { owners: [{ org: 'constructor' }] }, 'error: owner "constructor" does'],
    ['a presumed owner without sources', { owners: [{ org: 'us', certainty: 'presumed' }] }, 'error: presumed owner'],
    ['a country code of no country', { country: 'XX' }, 'error: unknown country "XX"'],
    ['a list in the wrong place', { sanctions: [{ regime: restriction, sources }] }, 'is a restriction list'],
    ['a listing from the future', { sanctions: [{ regime: sanction, since: '2099-01-01', sources }] }, 'in the future'],
    [
      'a listing twice',
      {
        sanctions: [
          { regime: sanction, sources },
          { regime: sanction, sources },
        ],
      },
      `error: a listing under "${sanction}" is recorded twice`,
    ],
    [
      'a clearance for an unknown list',
      { screening_cleared: [{ regime: 'nope', reference: '1', note: 'x' }] },
      'error: screening_cleared names an unknown list "nope"',
    ],
  ])('finds %s', (_, over, message) => expect(messages(org(over)).join('\n')).toContain(message));

  it.each<[string, Partial<Product>, string]>([
    ['a tool related to itself', { related: ['p'] }, 'error: a product cannot be related to itself'],
    ['an unknown operator', { operator: 'nope' }, 'error: operator "nope" does not exist'],
    ['an unknown hosting place', { hosting: ['toString'] }, 'error: unknown hosting country or bloc "toString"'],
    [
      'a provider twice in one role',
      {
        dependencies: [
          { org: 'us', role: 'cdn', data: 'none' },
          { org: 'us', role: 'cdn', data: 'content' },
        ],
      },
      'error: dependency "us" as "cdn" is recorded twice',
    ],
  ])('finds %s', (_, over, message) => expect(messages(org(), product(over)).join('\n')).toContain(message));

  it('finds sources without a date at any depth', () => {
    const none = [{ url: 'https://example.org/none' }];
    expect(undated(org({ owners: [{ org: 'us', sources: none }] }))).toEqual(['https://example.org/none']);
    expect(undated(product())).toEqual([]);
  });

  it('names repeated ids once', () => expect(duplicates(['a', 'b', 'a', 'a'])).toEqual(['a']));

  it('finds files that would not be read', () => {
    const root = mkdtempSync(join(tmpdir(), 'data-'));
    try {
      mkdirSync(join(root, 'orgs', 'more'), { recursive: true });
      for (const f of ['a.yaml', 'b.yml', 'c.YAML', 'd']) writeFileSync(join(root, 'orgs', f), '');
      expect(strayFiles('orgs', root).sort()).toEqual(['orgs/b.yml', 'orgs/c.YAML', 'orgs/d', 'orgs/more']);
    } finally {
      rmSync(root, { recursive: true });
    }
  });
});
