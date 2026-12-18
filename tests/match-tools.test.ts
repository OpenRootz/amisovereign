import { describe, expect, it } from 'vitest';
import { loadDataset } from '../src/lib/load.ts';
import { matchTools, splitNames } from '../src/lib/match-tools.ts';

const tools = [
  { id: 'slack', name: 'Slack' },
  { id: 'aws', name: 'Amazon Web Services (AWS)' },
  { id: 'app', name: 'App (self-hosted)' },
  { id: 'app-cloud', name: 'App Cloud' },
  { id: 'notepad', name: 'Notepad' },
  { id: 'notepad-plus-plus', name: 'Notepad++' },
  { id: 'suite', name: 'Example Suite', brands: ['Écrit Mail', 'Duo'] },
  { id: 'duo-a', name: 'Double', brands: ['Duo'] },
  { id: 'twin-a', name: 'Twin' },
  { id: 'twin-b', name: 'Twin' },
];
const match = (text: string) => matchTools(text, tools);

describe('splitting a pasted list', () => {
  it('reads lines, separators, bullets, list numbers and quotes', () => {
    expect(splitNames('- Slack\r\n* Zoom\n1. Trello\n2) Jira; "Miro",Figma\tNotion\n\n---\n')).toEqual([
      'Slack',
      'Zoom',
      'Trello',
      'Jira',
      'Miro',
      'Figma',
      'Notion',
    ]);
  });

  it('keeps numbers and symbols that belong to a name', () => {
    expect(splitNames('1Password\n3CX\nNotepad++\nSAP S/4HANA')).toEqual([
      '1Password',
      '3CX',
      'Notepad++',
      'SAP S/4HANA',
    ]);
  });
});

describe('matching names', () => {
  it('ignores case, accents, spaces and punctuation', () => {
    expect(match('SLACK').matched).toEqual([{ input: 'SLACK', id: 'slack' }]);
    expect(match('app (Self Hosted)').matched).toEqual([{ input: 'app (Self Hosted)', id: 'app' }]);
    expect(match('ecrit-mail').matched).toEqual([{ input: 'ecrit-mail', id: 'suite', brand: true }]);
    expect(match('Notepad++').matched).toEqual([{ input: 'Notepad++', id: 'notepad-plus-plus' }]);
  });

  it('never decides for a name that is only similar', () => {
    expect(match('AWS')).toEqual({ matched: [], open: [{ input: 'AWS', candidates: ['aws'] }] });
    // Both editions share the name: the visitor has to say which one they use.
    expect(match('App').matched).toEqual([]);
    expect(match('App').open[0]!.candidates.toSorted()).toEqual(['app', 'app-cloud']);
    expect(match('Slack Enterprise').open).toEqual([{ input: 'Slack Enterprise', candidates: ['slack'] }]);
  });

  it('offers every tool that shares a name or brand', () => {
    expect(match('twin').open).toEqual([{ input: 'twin', candidates: ['twin-a', 'twin-b'] }]);
    expect(match('Duo').open).toEqual([{ input: 'Duo', candidates: ['suite', 'duo-a'] }]);
  });

  it('returns unknown names as they were written', () => {
    expect(match('Slak, Our Intranet')).toEqual({
      matched: [],
      open: [
        { input: 'Slak', candidates: [] },
        { input: 'Our Intranet', candidates: [] },
      ],
    });
  });

  it('finds every listed tool by its name, or offers it where several share the name', () => {
    const all = Object.values(loadDataset().products);
    const { matched, open } = matchTools(all.map((p) => p.name).join('\n'), all);
    const found = new Set([...matched.map((m) => m.id), ...open.flatMap((o) => o.candidates)]);
    expect(all.filter((p) => !found.has(p.id)).map((p) => p.name)).toEqual([]);
    expect(open.every((o) => o.candidates.length > 1)).toBe(true);
  });
});
