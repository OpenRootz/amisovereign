import { describe, expect, it } from 'vitest';
import { alternativeHtml, perType, rankAlternatives, rankGroups } from '../src/lib/alternatives.ts';
import { alternativesOf } from '../src/lib/directory-data.ts';
import { evaluate, expandTrust, sortScore } from '../src/lib/evaluate.ts';
import { loadDataset } from '../src/lib/load.ts';
import { allViews } from '../src/lib/views.ts';

describe('alternatives', () => {
  const ds = loadDataset();
  const views = allViews();
  const eu = expandTrust(['EU'], ds.blocs);
  const largest = ds.toolTypes
    .map((t) => alternativesOf(t.id, views))
    .sort((a, b) => b.length - a.length)
    .find((l) => new Set(l.map((a) => a.kind)).size > 1 && l.filter((a) => a.kind === 'software').length > 3)!;

  const score = (id: string) => sortScore(evaluate(views[id]!, eu));
  const best = (kind: string, n: number) =>
    largest
      .filter((a) => a.kind === kind)
      .map((a) => score(a.id))
      .sort((a, b) => b - a)
      .slice(0, n);

  it('lists the tools that score best in the full evaluation, same kind first', () => {
    const services = rankAlternatives(largest, 'service', eu, new Set(), 6);
    expect(services.map((r) => r.alt.kind)).toEqual([
      'service',
      'service',
      'service',
      'service',
      'software',
      'software',
    ]);
    expect(services.map((r) => score(r.alt.id))).toEqual([...best('service', 4), ...best('software', 2)]);
  });

  it('fills the places one kind leaves empty', () => {
    const services = largest.filter((a) => a.kind === 'service');
    expect(rankAlternatives(services, 'service', eu, new Set(), 6)).toHaveLength(6);
    expect(rankAlternatives(services, 'software', eu, new Set(), 6)).toHaveLength(6);
  });

  it('depends on the perspective', () => {
    const ids = (trust: string[]) =>
      rankAlternatives(largest, 'service', expandTrust(trust, ds.blocs), new Set(), 6).map((r) => r.alt.id);
    expect(ids(['EU'])).not.toEqual(ids(['US']));
  });

  it('gives no verdicts without a perspective', () => {
    expect(rankAlternatives(largest, 'service', null, new Set(), 6).every((r) => r.result === null)).toBe(true);
  });

  it('calls only software you host self-hosted', () => {
    const label = (kind: 'service' | 'software', self_hostable: boolean) => {
      const alt = largest[0]!;
      const product = { ...alt.view.product, kind, self_hostable };
      const html = alternativeHtml({ ...alt, kind, view: { ...alt.view, product } }, { countryName: (c) => c });
      return /<span class="muted small">([^<]*)<\/span>/.exec(html)?.[1];
    };
    expect(label('software', true)).toBe('self-hosted');
    expect(label('software', false)).toBe('installed app');
    expect(label('service', false)).toBe('service');
  });

  it('leaves out the tool itself and never lists a tool twice', () => {
    const ids = rankGroups([largest, largest], 'service', eu, [largest[0]!.id])
      .flat()
      .map((r) => r.alt.id);
    expect(ids).toHaveLength(2 * perType(2));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(largest[0]!.id);
  });
});
