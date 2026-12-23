// Build side of the what-if scenarios: the little that /directory.json leaves out but the engine needs to run again
// with another owner. It is written into the page (/what-if/), so the scenarios need no further request.
import type { DirectoryEntry } from './card.ts';
import { slimOrg } from './directory-data.ts';
import { toolsDataset } from './tools-report.ts';
import type { Dataset, Law, Org, SanctionRegime } from './types.ts';

export interface WhatIfData {
  /** Organisations that the entries lack or hold without their owners. */
  orgs: Org[];
  /** Sanctions (`s`) and restriction (`r`) listings per organisation, as regime ids. */
  listings: Record<string, { s?: string[]; r?: string[] }>;
  regimes: Array<Pick<SanctionRegime, 'id' | 'jurisdiction' | 'global'>>;
  /** Tools whose providers cannot read content (end-to-end or zero-access encryption). */
  encrypted: string[];
  laws: Array<Pick<Law, 'id' | 'short' | 'jurisdiction' | 'triggers' | 'covers'>>;
}

export function whatIfData(ds: Dataset, entries: DirectoryEntry[]): WhatIfData {
  const known = toolsDataset(entries).orgs;
  // Minority owners appear in no chain; the verdicts name them.
  const used = new Set(Object.keys(known).flatMap((id) => [id, ...(ds.orgs[id]?.owners ?? []).map((l) => l.org)]));
  const orgs = [...used].flatMap((id) => ds.orgs[id] ?? []);
  const listed = orgs.filter((o) => o.sanctions?.length || o.restrictions?.length);
  const regimes = new Set(
    listed.flatMap((o) => [...(o.sanctions ?? []), ...(o.restrictions ?? [])]).map((l) => l.regime),
  );
  return {
    orgs: orgs.map(slimOrg).filter((o) => JSON.stringify(o) !== JSON.stringify(known[o.id])),
    listings: Object.fromEntries(
      listed.map((o) => [
        o.id,
        {
          ...(o.sanctions?.length ? { s: o.sanctions.map((l) => l.regime) } : {}),
          ...(o.restrictions?.length ? { r: o.restrictions.map((l) => l.regime) } : {}),
        },
      ]),
    ),
    regimes: Object.values(ds.sanctionRegimes)
      .filter((r) => regimes.has(r.id))
      .map(({ id, jurisdiction, global }) => ({ id, jurisdiction, global })),
    encrypted: Object.values(ds.products)
      .filter((p) => p.encryption === 'e2e' || p.encryption === 'zero-access')
      .map((p) => p.id),
    laws: Object.values(ds.laws).map(({ id, short, jurisdiction, triggers, covers }) => ({
      id,
      short,
      jurisdiction,
      triggers,
      covers,
    })),
  };
}
