import { describe, expect, it } from 'vitest';
import { directoryEntries } from '../src/lib/directory-data.ts';
import { DIMENSIONS, evaluate, expandTrust, sortScore, type Evaluation } from '../src/lib/evaluate.ts';
import { loadDataset } from '../src/lib/load.ts';
import { allViews } from '../src/lib/views.ts';

// What the browser uses from an evaluation: the six verdicts and the sort score.
const shown = (e: Evaluation) => ({ ...Object.fromEntries(DIMENSIONS.map((d) => [d, e[d]])), score: sortScore(e) });

describe('directory data', () => {
  const ds = loadDataset();
  const views = allViews();
  const entries = directoryEntries(views);

  it('has one entry per product', () => {
    expect(entries.length).toBe(Object.keys(ds.products).length);
  });

  it('gives the same verdicts from the slim view as from the full view, for every perspective', () => {
    const trusts = [...ds.perspectives.map((p) => p.trust), ['US'], ['CN'], ['CH', 'DE']];
    for (const trust of trusts) {
      const trusted = expandTrust(trust, ds.blocs);
      for (const { view } of entries)
        expect(shown(evaluate(view, trusted))).toEqual(shown(evaluate(views[view.product.id]!, trusted)));
    }
  });
});
