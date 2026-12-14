import { describe, expect, it } from 'vitest';
import { resolvePerspective, toParams, withPerspective, type ClientConfig } from '../src/lib/detect.ts';

const cfg: ClientConfig = {
  perspectives: [
    { id: 'eu', label: 'EU', trust: ['EU'], default_for: ['EU'] },
    { id: 'us', label: 'US', trust: ['US'], default_for: ['US'] },
  ],
  blocs: { EU: { id: 'EU', name: 'EU', members: ['DE', 'FR'] } },
  tz: { 'Europe/Berlin': 'DE', 'America/New_York': 'US', 'America/Mexico_City': 'MX' },
  countries: { DE: 'Germany', FR: 'France', US: 'United States', MX: 'Mexico', CH: 'Switzerland' },
};

const resolve = (over: Partial<Parameters<typeof resolvePerspective>[0]>) =>
  resolvePerspective({ params: new URLSearchParams(), saved: null, languages: [], ...over }, cfg);

describe('perspective detection', () => {
  it('prefers the URL over everything', () => {
    expect(
      resolve({ params: new URLSearchParams('view=us'), saved: 'view=eu', timeZone: 'Europe/Berlin' }),
    ).toMatchObject({
      id: 'us',
      source: 'url',
    });
  });

  it('accepts custom trust lists and drops unknown codes', () => {
    expect(resolve({ params: new URLSearchParams('trust=de,ch,xx') })).toMatchObject({
      id: 'custom',
      trust: ['DE', 'CH'],
    });
  });

  it('uses a saved choice before guessing', () => {
    expect(resolve({ saved: 'view=us', timeZone: 'Europe/Berlin' })).toMatchObject({ id: 'us', source: 'saved' });
  });

  it('guesses from the timezone through bloc membership', () => {
    expect(resolve({ timeZone: 'Europe/Berlin', languages: ['en-US'] })).toMatchObject({
      id: 'eu',
      source: 'timezone',
      country: 'DE',
    });
  });

  it('turns a country without a preset into a custom perspective', () => {
    expect(resolve({ timeZone: 'America/Mexico_City' })).toMatchObject({ id: 'custom', trust: ['MX'] });
  });

  it('falls back to the browser language region', () => {
    expect(resolve({ timeZone: 'Etc/UTC', languages: ['en', 'en-US'] })).toMatchObject({
      id: 'us',
      source: 'language',
    });
  });

  it('gives up when nothing is known', () => {
    expect(resolve({ languages: ['en'] })).toMatchObject({ id: null, source: 'none' });
  });

  it('round-trips through URL parameters', () => {
    expect(toParams({ id: 'eu', trust: ['EU'] }).toString()).toBe('view=eu');
    expect(toParams({ id: 'custom', trust: ['DE', 'CH'] }).toString()).toBe('trust=DE%2CCH');
  });

  it('passes a perspective on to internal links only', () => {
    const page = 'https://site.org/?view=us';
    const us = { id: 'us', trust: ['US'] };
    expect(withPerspective('/products/x/', page, us)).toBe('https://site.org/products/x/?view=us');
    expect(withPerspective('/?cat=email#q', page, us)).toBe('https://site.org/?cat=email&view=us#q');
    expect(withPerspective('/laws/', page, { id: 'custom', trust: ['DE', 'CH'] })).toBe(
      'https://site.org/laws/?trust=DE,CH',
    );
    expect(withPerspective('/?view=eu', page, us)).toBeNull();
    expect(withPerspective('https://other.org/', page, us)).toBeNull();
    expect(withPerspective('#main', page, us)).toBeNull();
    expect(withPerspective('#main', 'https://site.org/laws/', us)).toBeNull();
  });
});
