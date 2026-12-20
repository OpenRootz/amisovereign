// Levels of schemes with official registers, as a step bar and a number. Shared by the server and the browser.
// A level only ranks within its own scheme, so the bar is neutral: no colour says good or bad.
// Schemes with `ranked: false` (C5 Type 1 and Type 2) have kinds, not steps: they get words and no bar.
import { esc } from './card.ts';
import type { AssuranceScheme } from './types.ts';

type Scale = Pick<AssuranceScheme, 'levels' | 'ranked'>;

/** "Levels, lowest first: Básica, Media, Alta.", or "Types, not ranked: Type 1, Type 2." Empty without levels. */
export const levelScale = ({ levels, ranked }: Scale) =>
  !levels ? '' : `${ranked === false ? 'Types, not ranked' : 'Levels, lowest first'}: ${levels.join(', ')}.`;

/** Step bar with "2 of 4", or "1 to 3 of 4" when entries have different levels. Empty without a known level or rank. */
export function levelMeter(own: string[], scale: Scale): string {
  if (scale.ranked === false) return '';
  const levels = scale.levels ?? [];
  const steps = own.map((l) => levels.indexOf(l) + 1).filter((n) => n > 0);
  if (steps.length === 0) return '';
  const [low, high] = [Math.min(...steps), Math.max(...steps)];
  const bars = levels.map((_, i) => `<i${i < low ? ' class="on"' : i < high ? ' class="some"' : ''}></i>`).join('');
  const text = `${low === high ? low : `${low} to ${high}`} of ${levels.length}`;
  return `<span class="level-meter" title="${esc(levelScale(scale))}"><span class="level-bars" aria-hidden="true">${bars}</span><span class="sr-only">Level </span>${text}</span>`;
}
