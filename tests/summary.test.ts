import { describe, expect, it } from 'vitest';
import type { CardData } from '../src/lib/card.ts';
import { productSummary, productTitle } from '../src/lib/summary.ts';
import type { Reach } from '../src/lib/types.ts';

const names: Record<string, string> = { DE: 'Germany', US: 'United States', FR: 'France', IE: 'Ireland' };
const card = (over: Partial<CardData>) =>
  ({
    name: 'Acme',
    kind: 'service',
    operator: { name: 'Acme GmbH', country: 'DE' },
    owners: [],
    hosting: ['DE'],
    ...over,
  }) as CardData;
const reach = (lawShort: string, over: Partial<Reach> = {}) => ({ lawShort, exposes: 'content', ...over }) as Reach;
const summary = (over: Partial<CardData>, reaches: Reach[] = [], about?: string) =>
  productSummary(card(over), reaches, (c) => names[c] ?? c, about);

describe('tool page summary', () => {
  it('states operator, owner, data location and laws', () => {
    expect(
      summary(
        { owners: [{ name: 'Big Inc.', country: 'US' }] },
        [reach('US CLOUD Act'), reach('US CLOUD Act')],
        'Mail service.',
      ),
    ).toBe(
      'Run by Acme GmbH (Germany), owned by Big Inc. (United States). Data stored in Germany. Legal reach: US CLOUD Act. Mail service.',
    );
  });

  it('never states an unconfirmed owner, or a law that depends on one, as fact', () => {
    const text = summary({ owners: [{ name: 'Big Inc.', country: 'US', presumed: true }] }, [
      reach('US CLOUD Act', { presumed: true }),
    ]);
    expect(text).toContain('presumably owned by Big Inc.');
    expect(text).not.toContain('CLOUD Act');
  });

  it('says what is not documented', () => {
    expect(summary({ operator: undefined, hosting: [] })).toBe(
      'Operator not documented. Data location not documented.',
    );
  });

  it('names a few of many data locations and says when the customer chooses', () => {
    expect(summary({ choice: true, hosting: ['DE', 'US', 'FR', 'IE'] })).toContain(
      'You choose where data is stored: Germany, United States, France and 1 more.',
    );
  });

  it('claims no data location or data access for software you host', () => {
    expect(productTitle(card({ kind: 'software' }))).toBe('Acme: owner, licence and legal reach');
    expect(
      summary({ kind: 'software', selfhost: true, hosting: [] }, [
        reach('US CLOUD Act', { exposes: 'software-supply' }),
      ]),
    ).toBe('Developed by Acme GmbH (Germany). Runs where you host it.');
  });
});
