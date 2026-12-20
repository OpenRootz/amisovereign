import { describe, expect, it } from 'vitest';
import { levelMeter, levelScale } from '../src/lib/levels.ts';

const text = (html: string) => html.split(/<[^>]*>/).join('');
const count = (html: string, name: string) => html.split(`class="${name}"`).length - 1;

describe('level meter', () => {
  const levels = ['Level 1', 'Level 2', 'Level 3', 'Level 4'];

  it('counts the steps up to the level', () => {
    const html = levelMeter(['Level 2'], { levels });
    expect(text(html)).toBe('Level 2 of 4');
    expect([count(html, 'on'), count(html, 'some')]).toEqual([2, 0]);
  });

  it('shows the range when entries differ', () => {
    const html = levelMeter(['Level 3', 'Level 1', 'Level 1'], { levels });
    expect(text(html)).toBe('Level 1 to 3 of 4');
    expect([count(html, 'on'), count(html, 'some')]).toEqual([1, 2]);
  });

  it('shows nothing for schemes without levels', () => {
    expect(levelMeter([], {})).toBe('');
    expect(levelMeter([], { levels })).toBe('');
  });

  it('shows no bar and names the types for unranked levels', () => {
    const types = { levels: ['Type 1', 'Type 2'], ranked: false as const };
    expect(levelMeter(['Type 2'], types)).toBe('');
    expect(levelScale(types)).toBe('Types, not ranked: Type 1, Type 2.');
    expect(levelScale({ levels })).toBe('Levels, lowest first: Level 1, Level 2, Level 3, Level 4.');
  });
});
