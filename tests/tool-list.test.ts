import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteTools,
  loadTools,
  sameTools,
  saveTools,
  TOOLS_KEY,
  toolsFromHash,
  toolsToHash,
} from '../src/lib/tool-list.ts';

describe('tool list in a link', () => {
  it('survives the round trip', () => {
    const list = { tools: ['slack', 'google-workspace', '1password'] };
    expect(toolsFromHash(toolsToHash(list))).toEqual(list);
    expect(toolsFromHash(toolsToHash({ tools: [] }))).toEqual({ tools: [] });
  });

  it('stands after the #, so that browsers do not send it', () => {
    const url = new URL(`https://example.org/check/${toolsToHash({ tools: ['slack', 'trello'] })}`);
    expect(url.pathname + url.search).toBe('/check/');
    expect(url.hash).toBe('#tools=slack,trello');
  });

  it('is told apart from an ordinary anchor', () => {
    for (const hash of ['', '#', '#laws', '#hard-to-leave']) expect(toolsFromHash(hash)).toBeNull();
  });

  it('keeps each id once and drops what cannot be an id', () => {
    expect(toolsFromHash('#tools=slack,,slack,%3Cb%3E,../x,Trello,zoom')).toEqual({ tools: ['slack', 'zoom'] });
  });

  it('reads encoded commas', () => {
    expect(toolsFromHash('#tools=slack%2Czoom')).toEqual({ tools: ['slack', 'zoom'] });
  });
});

describe('saved list', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is loaded as saved, until deleted', () => {
    expect(loadTools()).toBeNull();
    expect(saveTools({ tools: ['slack', 'zoom'] })).toBe(true);
    expect([...store.keys()]).toEqual([TOOLS_KEY]);
    expect(loadTools()).toEqual({ tools: ['slack', 'zoom'] });
    deleteTools();
    expect(loadTools()).toBeNull();
  });

  it('ignores damaged data', () => {
    for (const bad of ['{', '[]', '"x"', '{"tools":"slack"}']) {
      store.set(TOOLS_KEY, bad);
      expect(loadTools()).toBeNull();
    }
    store.set(TOOLS_KEY, '{"tools":["slack",3,"<b>"]}');
    expect(loadTools()).toEqual({ tools: ['slack'] });
  });

  it('says so when storage is off', () => {
    const off = () => {
      throw new Error('denied');
    };
    vi.stubGlobal('localStorage', { getItem: off, setItem: off, removeItem: off });
    expect(loadTools()).toBeNull();
    expect(saveTools({ tools: ['slack'] })).toBe(false);
    expect(deleteTools).not.toThrow();
  });

  it('compares lists without regard to the order', () => {
    expect(sameTools({ tools: ['a', 'b'] }, { tools: ['b', 'a'] })).toBe(true);
    expect(sameTools({ tools: ['a', 'b'] }, { tools: ['a', 'c'] })).toBe(false);
    expect(sameTools({ tools: ['a'] }, { tools: ['a', 'b'] })).toBe(false);
  });
});
