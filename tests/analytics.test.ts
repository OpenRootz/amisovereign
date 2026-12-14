import { expect, it } from 'vitest';
import { pageview } from '../src/lib/analytics.ts';

it('sends nothing but the path of the page', () => {
  expect(pageview('/products/signal/')).toEqual({
    n: 'pageview',
    d: 'amisovereign.org',
    u: 'https://amisovereign.org/products/signal/',
  });
});
