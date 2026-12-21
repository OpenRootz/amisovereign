import { describe, expect, it } from 'vitest';
import { cardData } from '../src/lib/directory-data.ts';
import { plain, searchWords } from '../src/lib/text.ts';
import { allViews } from '../src/lib/views.ts';

describe('search text', () => {
  it('ignores case, accents and compatibility forms', () => {
    expect(plain('Cegedim Santé')).toBe('cegedim sante');
    expect(plain('ccloud³')).toBe('ccloud3');
    expect(searchWords('  RHÖN  Cloud ')).toEqual(['rhon', 'cloud']);
    expect(searchWords('   ')).toEqual([]);
  });

  it('finds every tool by its own name', () => {
    for (const view of Object.values(allViews())) {
      const { search } = cardData(view);
      expect(
        searchWords(view.product.name).every((w) => search.includes(w)),
        view.product.id,
      ).toBe(true);
    }
  });
});
