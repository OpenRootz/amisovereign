import type { Bloc, Code, Perspective } from './types.ts';

export interface ClientConfig {
  perspectives: Perspective[];
  blocs: Record<string, Bloc>;
  /** IANA timezone -> ISO country. */
  tz: Record<string, Code>;
  countries: Record<Code, string>;
}

export type PerspectiveSource = 'url' | 'saved' | 'timezone' | 'language' | 'none';

export interface PerspectiveState {
  /** Preset id, "custom" for a hand-picked trust list, or null if nothing could be determined. */
  id: string | null;
  trust: Code[];
  source: PerspectiveSource;
  /** Guessed country, if the perspective came from a guess. */
  country?: Code;
}

export function presetForCountry(country: Code, cfg: ClientConfig): Perspective | undefined {
  return cfg.perspectives.find((p) =>
    (p.default_for ?? []).some((c) => c === country || cfg.blocs[c]?.members.includes(country)),
  );
}

const isCode = (c: string, cfg: ClientConfig) => c in cfg.countries || c in cfg.blocs;

/** Parse "view=eu" or "trust=DE,CH" style parameters. */
export function fromParams(params: URLSearchParams, cfg: ClientConfig): Omit<PerspectiveState, 'source'> | null {
  const view = params.get('view');
  const preset = view ? cfg.perspectives.find((p) => p.id === view) : undefined;
  if (preset) return { id: preset.id, trust: preset.trust };
  const trust = (params.get('trust') ?? '')
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter((c) => isCode(c, cfg));
  if (trust.length > 0) return { id: 'custom', trust: [...new Set(trust)] };
  return null;
}

export function toParams(state: Pick<PerspectiveState, 'id' | 'trust'>): URLSearchParams {
  return new URLSearchParams(state.id && state.id !== 'custom' ? { view: state.id } : { trust: state.trust.join(',') });
}

/**
 * The address of an internal link with the perspective added, or null if the link should stay as it is:
 * other sites, links that name a perspective themselves and anchors on the same page.
 */
export function withPerspective(
  href: string,
  page: string,
  state: Pick<PerspectiveState, 'id' | 'trust'>,
): string | null {
  const url = new URL(href, page);
  const here = new URL(page);
  if (url.origin !== here.origin || url.searchParams.has('view') || url.searchParams.has('trust')) return null;
  if (url.hash && url.pathname === here.pathname && url.search === here.search) return null;
  toParams(state).forEach((v, k) => url.searchParams.set(k, v));
  return url.href.replace(/%2C/g, ',');
}

/**
 * Determine the perspective without cookies or network requests:
 * explicit URL parameter > choice saved by the visitor > timezone guess > browser language region.
 */
export function resolvePerspective(
  input: { params: URLSearchParams; saved: string | null; timeZone?: string; languages: readonly string[] },
  cfg: ClientConfig,
): PerspectiveState {
  const fromUrl = fromParams(input.params, cfg);
  if (fromUrl) return { ...fromUrl, source: 'url' };

  const fromSaved = input.saved ? fromParams(new URLSearchParams(input.saved), cfg) : null;
  if (fromSaved) return { ...fromSaved, source: 'saved' };

  // A guessed country without a preset becomes a custom perspective trusting just that country.
  const guess = (country: Code, source: PerspectiveSource): PerspectiveState => {
    const preset = presetForCountry(country, cfg);
    return preset
      ? { id: preset.id, trust: preset.trust, source, country }
      : { id: 'custom', trust: [country], source, country };
  };

  const tzCountry = input.timeZone ? cfg.tz[input.timeZone] : undefined;
  if (tzCountry && isCode(tzCountry, cfg)) return guess(tzCountry, 'timezone');

  for (const lang of input.languages) {
    const region = lang.split('-')[1]?.toUpperCase();
    if (region && region in cfg.countries) return guess(region, 'language');
  }

  return { id: null, trust: [], source: 'none' };
}
