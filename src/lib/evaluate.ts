import type { Bloc, Code, ProductView, Reach } from './types.ts';
import { confirmedUltimate } from './graph.ts';
import { youHost } from './kind.ts';

export type Light = 'good' | 'partial' | 'bad' | 'unknown' | 'self';

export const DIMENSIONS = ['ownership', 'operations', 'data', 'legal', 'sanctions', 'exit'] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<Dimension, string> = {
  ownership: 'Ownership',
  operations: 'Operator',
  data: 'Data location',
  legal: 'Legal reach',
  sanctions: 'Sanctions',
  exit: 'Exit',
};

export interface Verdict {
  light: Light;
  reason: string;
}

export type Evaluation = Record<Dimension, Verdict> & {
  foreignReaches: Reach[];
  /** 0..4: fully open self-hostable > proprietary self-hostable > open SaaS > SaaS with open export > closed SaaS. */
  exitScore: number;
};

/** The trusted codes, plus the blocs that are not trusted as a whole but have trusted members. */
export interface Trust {
  codes: Set<Code>;
  partial: Set<Code>;
}

/**
 * Expand a trust list into the set of trusted codes. Trusting a bloc trusts the bloc itself
 * (for bloc-level laws) and all its members. Trusting every member of a bloc also trusts the bloc.
 * Expanding the resulting codes again gives the same trust.
 */
export function expandTrust(trust: Code[], blocs: Record<string, Bloc>): Trust {
  const codes = new Set<Code>();
  for (const code of trust) {
    codes.add(code);
    blocs[code]?.members.forEach((m) => codes.add(m));
  }
  const partial = new Set<Code>();
  for (const bloc of Object.values(blocs)) {
    if (bloc.members.every((m) => codes.has(m))) codes.add(bloc.id);
    else if (!codes.has(bloc.id) && bloc.members.some((m) => codes.has(m))) partial.add(bloc.id);
  }
  return { codes, partial };
}

/** A listing binds you under your own jurisdiction, under a bloc your country is a member of, and everywhere if global. */
export const isBinding = (h: { global?: boolean; jurisdiction?: Code }, trust: Trust): boolean =>
  !!h.global ||
  (h.jurisdiction !== undefined && (trust.codes.has(h.jurisdiction) || trust.partial.has(h.jurisdiction)));

/** Authorities of a jurisdiction you trust, or of a bloc that a country you trust belongs to. */
export const isOwnAuthority = (code: Code, trust: Trust): boolean => trust.codes.has(code) || trust.partial.has(code);

export function evaluate(view: ProductView, trust: Trust): Evaluation {
  const { product, chain, reaches, dependencyChains, dependencyPresumed } = view;
  const ok = (c: Code) => trust.codes.has(c);
  const software = product.kind === 'software';
  const op = chain[0];
  // Without a documented country an org is neither inside nor outside your trust: it can only make a verdict unknown.
  const foreign = (o: { country?: Code }) => o.country !== undefined && !ok(o.country);
  const named = (o: { name: string; country?: Code }) => `${o.name} (${o.country ?? 'country unknown'})`;
  // Fully open, self-hostable software can be run and forked without its vendor: a foreign vendor matters less.
  const independent = youHost(product) && product.open_source === 'full';
  const softened = (v: Verdict): Verdict =>
    independent && v.light === 'bad'
      ? { light: 'partial', reason: `${v.reason}; fully open source, so it can be run without them` }
      : v;

  // Ownership: who ultimately controls the operator / vendor? Always shown, also for open source.
  // Only confirmed ownership counts as fact. Presumed owners are named as such and can never make the
  // verdict look certain: a presumed foreign owner turns an otherwise good verdict into "unknown".
  let ownership: Verdict;
  const { minority } = view;
  const presumedIds = new Set(view.presumed ?? []);
  const confirmed = chain.filter((o) => !presumedIds.has(o.id));
  const ultimate = confirmedUltimate(chain, view.presumed);
  const presumedOrgs = chain.filter((o) => presumedIds.has(o.id));
  const foreignUltimate = ultimate.filter(foreign);
  const foreignControllers = confirmed.filter(foreign);
  const unplaced = confirmed.filter((o) => o.country === undefined);
  const foreignMinority = minority.filter((m) => foreign(m.owner));
  const minorityNote = foreignMinority.length
    ? `; minority stake: ${foreignMinority.map((m) => `${named(m.owner)}${m.share ? ` ${m.share}` : ''}${m.presumed ? ' (presumed)' : ''}`).join(', ')}`
    : '';
  const presumedNote = presumedOrgs.length ? `; presumed, not confirmed: ${presumedOrgs.map(named).join(', ')}` : '';
  const controlledBy = (orgs: typeof ultimate) =>
    `${presumedOrgs.length ? 'Confirmed control up to' : 'Ultimately controlled by'} ${orgs.map(named).join(' and ')}`;
  if (ultimate.length === 0) ownership = { light: 'unknown', reason: 'Owner unknown' };
  else if (foreignControllers.length === 0 && unplaced.length > 0)
    ownership = {
      light: 'unknown',
      reason: `Country not documented: ${unplaced.map((o) => o.name).join(', ')}${presumedNote}${minorityNote}`,
    };
  else if (foreignControllers.length === 0)
    ownership = presumedOrgs.some((o) => o.country === undefined || foreign(o))
      ? { light: 'unknown', reason: `Presumably controlled by ${presumedOrgs.map(named).join(', ')} (not confirmed)` }
      : { light: 'good', reason: controlledBy(ultimate) + presumedNote + minorityNote };
  else if (foreignUltimate.length > 0)
    ownership = softened({ light: 'bad', reason: controlledBy(ultimate) + presumedNote + minorityNote });
  else {
    const between = foreignControllers.filter((o) => o !== op);
    const outside = [
      ...(op && foreign(op) ? [`${software ? 'Developer' : 'Operator'} outside your trust: ${named(op)}`] : []),
      ...(between.length > 0 ? [`Intermediate owner outside your trust: ${between.map(named).join(', ')}`] : []),
    ];
    ownership = { light: 'partial', reason: `${outside.join('; ')}${presumedNote}${minorityNote}` };
  }

  // Operator: where the operating (or developing) entity is legally based.
  const operations: Verdict = !op
    ? { light: 'unknown', reason: 'Operator unknown' }
    : op.country === undefined
      ? { light: 'unknown', reason: `${op.name}: country not documented` }
      : ok(op.country)
        ? { light: 'good', reason: `${op.name} is based in ${op.country}` }
        : softened({ light: 'bad', reason: `${op.name} is based in ${op.country}` });

  // Data location.
  let data: Verdict;
  const list = product.hosting.join(', ');
  const inside = product.hosting.filter(ok);
  // Hosting given only as a bloc you trust in part: the country may or may not be one of yours.
  const unclear = product.hosting.filter((c) => trust.partial.has(c));
  if (youHost(product)) {
    const recipients = product.dependencies.flatMap((d, i) => {
      if (d.data === 'none') return [];
      const orgs = dependencyChains[i] ?? [];
      const unconfirmed = new Set(dependencyPresumed[i]);
      const confirmedOwner = orgs.find((o) => !unconfirmed.has(o.id) && foreign(o));
      const owner = confirmedOwner ?? orgs.find(foreign);
      return owner ? [{ provider: orgs[0]!, owner, presumed: !confirmedOwner }] : [];
    });
    const certain = recipients.filter((r) => !r.presumed).map((r) => named(r.owner));
    const possible = recipients
      .filter((r) => r.presumed)
      .map((r) => `${r.provider.name}, presumably controlled by ${named(r.owner)} (not confirmed)`);
    data = recipients.length
      ? {
          light: certain.length ? 'partial' : 'unknown',
          reason: `You host it, but it sends data to ${[...certain, ...possible].join('; ')}`,
        }
      : { light: 'self', reason: 'You run it: data is where you host it' };
  } else if (product.hosting.length === 0) data = { light: 'unknown', reason: 'Hosting locations not documented' };
  else if (product.hosting_mode === 'customer-choice') {
    data = inside.length
      ? { light: 'good', reason: `You choose the region; available within your trust: ${inside.join(', ')}` }
      : unclear.length
        ? {
            light: 'unknown',
            reason: `You choose the region, but the countries offered in ${unclear.join(', ')} are not documented`,
          }
        : { light: 'bad', reason: `No region within your trust (offered: ${list})` };
  } else if (inside.length === product.hosting.length) data = { light: 'good', reason: `Stored in ${list}` };
  else if (inside.length + unclear.length < product.hosting.length)
    data =
      inside.length + unclear.length > 0
        ? { light: 'partial', reason: `Stored in ${list}; partly outside your trust` }
        : { light: 'bad', reason: `Stored in ${list}` };
  else
    data = {
      light: inside.length > 0 ? 'partial' : 'unknown',
      reason: `Stored in ${list}; the countries in ${unclear.join(', ')} are not documented and may be outside your trust`,
    };

  // Legal reach: laws from jurisdictions you don't trust that can compel someone in the chain.
  // Reach that only exists through a presumed owner is reported as possible, never as fact.
  const foreignReaches = reaches.filter((r) => !ok(r.jurisdiction));
  const certainReaches = foreignReaches.filter((r) => !r.presumed);
  const certainLaws = [...new Set(certainReaches.map((r) => r.lawShort))];
  const possibleLaws = [...new Set(foreignReaches.filter((r) => r.presumed).map((r) => r.lawShort))].filter(
    (l) => !certainLaws.includes(l),
  );
  const possibleNote = possibleLaws.length ? `; possibly also ${possibleLaws.join(', ')} via a presumed owner` : '';
  let legal: Verdict;
  if (certainReaches.length === 0)
    legal = possibleLaws.length
      ? {
          light: 'unknown',
          reason: `No confirmed foreign legal reach; possibly ${possibleLaws.join(', ')} via a presumed owner`,
        }
      : !op || unplaced.length > 0
        ? {
            light: 'unknown',
            reason: `No foreign legal reach documented, but ${op ? `the country of ${unplaced.map((o) => o.name).join(', ')}` : software ? 'the developer' : 'the operator'} is unknown`,
          }
        : !youHost(product) && product.hosting.length === 0
          ? {
              light: 'unknown',
              reason: 'No foreign legal reach documented, but where it stores data is unknown',
            }
          : { light: 'good', reason: 'No known foreign legal reach' };
  else if (certainReaches.some((r) => r.exposes === 'content'))
    legal = { light: 'bad', reason: `Content reachable under ${certainLaws.join(', ')}${possibleNote}` };
  else {
    const what = certainReaches.every((r) => r.exposes === 'software-supply') ? 'Vendor' : 'Metadata only';
    legal = { light: 'partial', reason: `${what} reachable under ${certainLaws.join(', ')}${possibleNote}` };
  }

  // Sanctions: listings binding on you (your trust list's jurisdictions or the UN) can make using or paying
  // a provider unlawful; foreign listings still mean disruption and secondary-sanction risk.
  // Restriction lists (export controls, procurement bans, investment bans) never make use unlawful by themselves,
  // but they cut off supplies, updates or public contracts: at most partial, wherever they come from.
  let sanctions: Verdict;
  const describeHit = (h: (typeof view.sanctions)[number]) =>
    `${h.org.name}${h.role === 'operator' ? '' : ` (${h.presumed ? `presumed ${h.role}` : h.role})`} — ${h.global ? 'UN' : h.jurisdiction}`;
  const listed = view.sanctions.filter((h) => h.kind !== 'restriction');
  const restricted = view.sanctions.filter((h) => h.kind === 'restriction');
  const own = (h: (typeof view.sanctions)[number]) => isBinding(h, trust);
  const binding = listed.filter((h) => !h.presumed && own(h));
  const presumedBinding = listed.filter((h) => h.presumed && own(h));
  const foreignListed = listed.filter((h) => !binding.includes(h) && !presumedBinding.includes(h));
  const restrictedNote =
    restricted.length > 0
      ? `Restricted ${restricted.some(own) ? 'under your own jurisdiction' : 'elsewhere'} (export controls or procurement bans): ${restricted.map(describeHit).join('; ')}`
      : '';
  const plus = (reason: string) => (restrictedNote ? `${reason}. ${restrictedNote}` : reason);
  if (binding.length > 0)
    sanctions = {
      light: 'bad',
      reason: plus(`Sanctioned under your own jurisdiction: ${binding.map(describeHit).join('; ')}`),
    };
  else if (presumedBinding.length > 0)
    sanctions = {
      light: 'partial',
      reason: plus(`Possibly sanctioned under your own jurisdiction: ${presumedBinding.map(describeHit).join('; ')}`),
    };
  else if (foreignListed.length > 0)
    sanctions = {
      light: 'partial',
      reason: plus(`Sanctioned elsewhere: ${foreignListed.map(describeHit).join('; ')}`),
    };
  else if (restricted.length > 0) sanctions = { light: 'partial', reason: `Not sanctioned. ${restrictedNote}` };
  else if (!op) sanctions = { light: 'unknown', reason: 'Operator unknown, so sanctions lists cannot be checked' };
  else
    sanctions = {
      light: 'good',
      reason: 'No sanctions or restriction listing recorded for operator, owners or infrastructure',
    };

  // Exit: self-hosting beats SaaS, but only fully open source self-hosting is fully independent.
  let exit: Verdict;
  let exitScore: number;
  // Software that is not self-hostable is installed on your devices, so it is no service either.
  const closed = software ? 'Proprietary software, not self-hostable' : 'Service only';
  const openExport = product.data_export === 'open-format' ? ', export in open formats' : '';
  if (product.self_hostable && product.open_source === 'full') {
    exit = { light: 'good', reason: 'Fully open source and self-hostable' };
    exitScore = 4;
  } else if (product.self_hostable) {
    exit = {
      light: 'partial',
      reason:
        product.open_source === 'open-core'
          ? 'Self-hostable, but parts are proprietary'
          : 'Self-hostable, but proprietary',
    };
    exitScore = 3;
  } else if (product.open_source === 'full' || product.open_source === 'open-core') {
    exit = {
      light: 'partial',
      reason: `Open source, but ${software ? 'not self-hostable' : 'only offered as a service'}${openExport}`,
    };
    exitScore = 2;
  } else if (product.open_source === 'clients' || openExport) {
    exit = {
      light: 'partial',
      reason: `${closed}${product.open_source === 'clients' ? ', open-source clients' : ''}${openExport}`,
    };
    exitScore = 1;
  } else if (product.data_export === 'unknown') {
    exit = { light: 'unknown', reason: `${closed}; export options not documented` };
    exitScore = 0.5;
  } else {
    exit = { light: 'bad', reason: `${closed}${software ? '' : ', proprietary'}, no open export` };
    exitScore = 0;
  }

  return { ownership, operations, data, legal, sanctions, exit, foreignReaches, exitScore };
}

/** No foreign law is known to reach content. An undocumented operator or storage location or a presumed owner leaves that open. */
export const contentOutOfReach = (e: Evaluation) => e.legal.light === 'good' || e.legal.light === 'partial';

/**
 * Is the tool based in the trusted jurisdictions as far as documented? Owner and operator there, storage there or with
 * you, no binding listing and no documented access to content under laws from outside. `basedInsideRule` says it in words.
 */
export function basedInside(view: ProductView, trust: Trust): boolean {
  const e = evaluate(view, trust);
  return (
    e.ownership.light === 'good' &&
    e.operations.light === 'good' &&
    (e.data.light === 'good' || e.data.light === 'self') &&
    e.sanctions.light === 'good' &&
    contentOutOfReach(e)
  );
}

export const basedInsideRule = (code: Code) =>
  `owner and operator in the ${code}, storage there or with you, no documented access to content under laws from outside the ${code}, and no recorded sanctions or restriction listing`;

const RANK: Record<Light, number> = { good: 3, self: 3, partial: 2, unknown: 1, bad: 0 };

/** Sort key for listing products within a category for a given perspective (higher = better). */
export function sortScore(e: Evaluation): number {
  const base = DIMENSIONS.filter((d) => d !== 'exit').reduce((sum, d) => sum + RANK[e[d].light], 0) + e.exitScore;
  // Something you may not lawfully use goes last.
  return e.sanctions.light === 'bad' ? base - 100 : base;
}
