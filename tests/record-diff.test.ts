import { CORE_SCHEMA, load } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { diffRecord, type Names, type RecordKind } from '../src/lib/record-diff.ts';

const ORGS: Record<string, string> = { aws: 'AWS', google: 'Google', acme: 'Acme Inc.', 'acme-old': 'Acme Inc.' };
const PLACES: Record<string, string> = { DE: 'Germany', US: 'United States', EU: 'European Union', NO: 'Norway' };
const names: Names = {
  org: (id) => ORGS[id] ?? id,
  place: (code) => PLACES[code] ?? code,
  regime: (id) => ({ eu: 'EU sanctions list', bis: 'US Entity List' })[id] ?? id,
};
const yaml = (text: string) => load(text, { schema: CORE_SCHEMA });
const lines = (kind: RecordKind, before: string, after: string) =>
  diffRecord(kind, yaml(before), yaml(after), names).map((c) => c.text);

const TOOL = `
id: chat
name: Chat
categories: [messaging]
kind: service
operator: acme
website: https://chat.example
hosting: [DE]
dependencies:
  - { org: aws, role: hosting, data: content }
encryption: at-rest
open_source: none
self_hostable: false
data_export: unknown
notes: A note.
sources:
  - url: https://chat.example/privacy
    updated_at: 2026-11-01
`;
const tool = (from: string, to: string) => {
  expect(TOOL).toContain(from);
  return lines('product', TOOL, TOOL.replace(from, to));
};

describe('what is no change', () => {
  it('formatting, key order and comments', () => {
    const rewritten = `
# a comment
name: "Chat"
id: chat
hosting:
  - DE
sources: [{ updated_at: "2026-11-01", url: "https://chat.example/privacy" }]
dependencies:
  - data: content
    role: hosting
    org: aws
notes: >-
  A note.
operator: acme
categories:
  - messaging
kind: service
data_export: unknown
self_hostable: false
open_source: none
encryption: at-rest
website: https://chat.example
`;
    expect(lines('product', TOOL, rewritten)).toEqual([]);
  });

  it.each([
    ['source dates', 'updated_at: 2026-11-01', 'updated_at: 2026-12-19'],
    ['sources', 'https://chat.example/privacy', 'https://chat.example/legal'],
    ['notes', 'A note.', 'Another note.'],
    [
      'entries in official registers',
      'operator: acme',
      'operator: acme\nassurance: [{ scheme: secnumcloud, service: Chat, scope: product, sources: [] }]',
    ],
    ['categories', '[messaging]', '[email]'],
    ['the website', 'website: https://chat.example', 'website: https://www.chat.example'],
    ['another id for the same company', 'operator: acme', 'operator: acme-old'],
  ])('%s', (_, from, to) => expect(tool(from, to)).toEqual([]));

  it('the order of lists', () => {
    const two = TOOL.replace('[DE]', '[DE, US]');
    expect(lines('product', two, two.replace('[DE, US]', '[US, DE]'))).toEqual([]);
  });
});

describe('changes to a tool', () => {
  it.each([
    ['name: Chat', 'name: Chat Pro', ['Name changed: Chat → Chat Pro']],
    ['operator: acme', 'operator: google', ['Operator changed: Acme Inc. → Google']],
    ['operator: acme\n', '', ['Operator removed: Acme Inc.']],
    ['[DE]', '[DE, US]', ['Storage location added: United States']],
    ['[DE]', '["NO", EU]', ['Storage locations added: Norway, European Union', 'Storage location removed: Germany']],
    ['[DE]', '[DE]\nhosting_mode: customer-choice', ['Storage location now recorded as chosen by the customer']],
    ['org: aws', 'org: google', ['Hosting provider added: Google', 'Hosting provider removed: AWS']],
    ['data: content', 'data: none', ['Data access of AWS (Hosting) changed: content → no user data']],
    ['role: hosting', 'role: other', ['Hosting provider removed: AWS', 'Provider added: AWS']],
    ['encryption: at-rest', 'encryption: e2e', ['Encryption changed: at rest → end-to-end']],
    ['open_source: none', 'open_source: full', ['Open source status changed: proprietary → open source']],
    ['open_source: none', 'open_source: none\nlicense: MIT', ['Licence added: MIT']],
    ['self_hostable: false', 'self_hostable: true', ['Now recorded as self-hostable']],
    ['data_export: unknown', 'data_export: open-format', ['Data export changed: not documented → open formats']],
  ])('%j → %j', (from, to, expected) => expect(tool(from, to)).toEqual(expected));

  it('calls the operator of software its developer', () => {
    const software = TOOL.replace('kind: service', 'kind: software');
    expect(lines('product', software, software.replace('operator: acme', 'operator: google'))).toEqual([
      'Developer changed: Acme Inc. → Google',
    ]);
  });

  it('cuts a long list of places short', () => {
    const codes = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'];
    expect(tool('[DE]', `[DE, ${codes.join(', ')}]`)).toEqual([
      'Storage locations added: A1, A2, A3, A4, A5, A6 and 3 more',
    ]);
  });

  it('says only that a tool is new or gone', () => {
    expect(diffRecord('product', undefined, yaml(TOOL), names)).toEqual([
      { field: 'added', text: 'Tool added to the directory' },
    ]);
    expect(diffRecord('product', yaml(TOOL), undefined, names)).toEqual([
      { field: 'removed', text: 'Tool removed from the directory' },
    ]);
  });
});

describe('changes to an organisation', () => {
  const ORG = 'id: x\nname: X\nsources: [{ url: https://x.example }]\n';
  const owned = (owner: string) => `${ORG}owners:\n  - ${owner}\n`;
  it.each([
    [ORG, `${ORG}country: DE\n`, ['Country added: Germany']],
    [`${ORG}country: DE\n`, `${ORG}country: US\n`, ['Country changed: Germany → United States']],
    [ORG, owned('{ org: acme }'), ['Owner added: Acme Inc.']],
    [ORG, owned('{ org: acme, certainty: presumed }'), ['Owner added: Acme Inc. (presumed)']],
    [ORG, owned('{ org: acme, control: false }'), ['Minority owner added: Acme Inc.']],
    [owned('{ org: acme }'), owned('{ org: google }'), ['Owner changed: Acme Inc. → Google']],
    [owned('{ org: acme }'), owned('{ org: acme, share: 100% }'), []],
    [
      owned('{ org: acme, certainty: presumed }'),
      owned('{ org: acme }'),
      ['Owner Acme Inc. now recorded as confirmed, before as presumed'],
    ],
    [
      owned('{ org: acme }'),
      owned('{ org: acme, control: false }'),
      ['Owner Acme Inc. now recorded as a minority owner, before as controlling'],
    ],
    [ORG, `${ORG}sanctions: [{ regime: eu }]\n`, ['Sanctions listing added: EU sanctions list']],
    [`${ORG}restrictions: [{ regime: bis }]\n`, ORG, ['Restriction listing removed: US Entity List']],
  ])('%#: %j → %j', (before, after, expected) => expect(lines('org', before, after)).toEqual(expected));
});

it('names what a law covers and what triggers it', () => {
  const law = 'id: l\nname: L\njurisdiction: US\ntriggers: [control]\ncovers: content\nsummary: S\n';
  expect(
    lines('law', law, law.replace('[control]', '[control, location]').replace('covers: content', 'covers: both')),
  ).toEqual(['Trigger added: data stored in the jurisdiction', 'Data covered changed: content → content and metadata']);
  expect(lines('law', law, law.replace('summary: S', 'summary: T'))).toEqual([]);
});
