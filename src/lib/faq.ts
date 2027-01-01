// The questions and answers at the end of every tool page, written from the record. A fact that no source states is
// always named as missing: it never turns into a yes or a no.
import { rankAlternatives, type Alternative } from './alternatives.ts';
import { alternativesOf } from './directory-data.ts';
import { basedInside, basedInsideRule, evaluate, expandTrust } from './evaluate.ts';
import { formatDate } from './freshness.ts';
import { confirmedUltimate, noControllerNote } from './graph.ts';
import { youHost } from './kind.ts';
import { article } from './text.ts';
import type { Bloc, Code, Dataset, Org, Product, ProductView, Reach } from './types.ts';

/** Plain text, or a link to another page of this site. */
export type Part = string | { text: string; href: string };

export interface FaqItem {
  id: string;
  question: string;
  /** The answer in a few words. */
  lead: string;
  /** Reasons and gaps behind it. */
  details: Part[];
}

export interface FaqContext {
  blocs: Record<string, Bloc>;
  countryName: (code: Code) => string;
  /** How many laws the directory records. */
  lawCount: number;
  /** Products of `product.related`, resolved. */
  related: Product[];
  /** Tools that share a type with this one. */
  peers: Alternative[];
}

/** What the answers about one tool need from the rest of the data. */
export const faqContext = (
  { product: p }: ProductView,
  ds: Dataset,
  views: Record<string, ProductView>,
): FaqContext => ({
  blocs: ds.blocs,
  countryName: (c) => ds.countries[c] ?? ds.blocs[c]?.name ?? c,
  lawCount: Object.keys(ds.laws).length,
  related: (p.related ?? []).flatMap((id) => ds.products[id] ?? []),
  peers: (p.types ?? []).flatMap((type) => alternativesOf(type, views)),
});

const MAX_NAMED = 3;
const MAX_ALTERNATIVES = 5;

const and = new Intl.ListFormat('en-GB', { type: 'conjunction' });
/** Names the first few and counts the rest. */
const names = (all: string[], max = MAX_NAMED) => {
  const unique = [...new Set(all)];
  return and.format(unique.length > max ? [...unique.slice(0, max), `${unique.length - max} more`] : unique);
};
/** Joins the sentences that apply; a name ending in a full stop ("Inc.") does not get a second one. */
const sentences = (parts: Array<string | false | undefined>) =>
  parts
    .filter((s) => !!s)
    .join(' ')
    .replace(/\.\.(?= |$)/g, '.');

const makerOf = (p: Product) => (p.kind === 'software' ? 'developer' : 'operator');

/**
 * The fixed caveat for software you host that still sends data to someone else: that data goes to the
 * recipient's servers. Same sentence everywhere the unqualified "you decide" claim would otherwise stand.
 * Goes through `sentences` so a name ending in a full stop ("s.r.o.") does not get a second one.
 */
export const sentToSentence = (to: string[]): string =>
  sentences([`It also sends data to the servers of ${names(to)}.`]);

function sentToNote(view: ProductView): string | undefined {
  const { product: p } = view;
  if (!youHost(p)) return undefined;
  const to = view.dependencyChains.filter((_, i) => p.dependencies[i]!.data !== 'none').map((c) => c[0]!.name);
  return to.length > 0 ? sentToSentence(to) : undefined;
}

const NO_LOCATION = 'Where it stores data is not documented.';
const NO_HOST = 'No hosting provider is documented.';

/** What the record of a tool run by someone else leaves open about who can reach the data. */
function gaps(view: ProductView): string[] {
  const { product: p } = view;
  const unplaced = view.dependencyChains
    .filter((_, i) => p.dependencies[i]!.data !== 'none')
    .flat()
    .filter((o) => !o.country)
    .map((o) => o.name);
  return [
    ...(!youHost(p) && p.hosting.length === 0 ? [NO_LOCATION] : []),
    ...(!youHost(p) && !p.dependencies.some((d) => d.role === 'hosting')
      ? [p.dependencies.length === 0 ? 'Its infrastructure providers are not documented.' : NO_HOST]
      : []),
    ...(unplaced.length > 0 ? [`No country is documented for ${names(unplaced)}, behind its infrastructure.`] : []),
  ];
}

const addonNote = (view: ProductView) =>
  view.hosts?.length
    ? `This covers the add-on only: it runs inside ${names(view.hosts.map((h) => h.name))}, whose own exposure applies as well.`
    : '';

/** The party a law applies to on this path, with its part in the tool. */
function target(r: Reach, p: Product): string {
  const orgs = r.path.filter((s) => s.kind === 'org');
  const last = orgs.at(-1)!.label;
  if (r.via !== 'dependency') return orgs.length > 1 ? `its owner ${last}` : `its ${makerOf(p)} ${last}`;
  const provider = orgs[0]!.rel?.startsWith('development') ? 'contracted developer' : 'provider';
  return orgs.length > 1 ? `${last}, owner of its ${provider} ${orgs[0]!.label}` : `its ${provider} ${last}`;
}

const laws = (reaches: Reach[]) => names(reaches.map((r) => r.lawShort));
const targets = (reaches: Reach[], p: Product) => {
  const stored = reaches.filter((r) => r.via === 'hosting').map((r) => article(r.path[1]!.label));
  const unique = [
    ...new Set(reaches.filter((r) => r.via !== 'hosting').map((r) => target(r, p))),
    ...(stored.length > 0 ? [`data stored in ${names(stored)}`] : []),
  ];
  return unique.length > MAX_NAMED
    ? `${unique.slice(0, MAX_NAMED).join('; ')}; and ${unique.length - MAX_NAMED} more`
    : unique.join('; ');
};

/** Most serious first. */
const LEVELS: Reach['exposes'][] = ['content', 'metadata', 'software-supply'];
const level = (r: Reach) => LEVELS.indexOf(r.exposes);

/** Paths through an unconfirmed owner that would let a law reach more than its confirmed paths do. */
const possibleReaches = (reaches: Reach[]) =>
  reaches.filter((r) => r.presumed && !reaches.some((c) => !c.presumed && c.law === r.law && level(c) <= level(r)));

const orgName = (o: Org, ctx: FaqContext) =>
  `${o.name} (${o.country ? ctx.countryName(o.country) : 'country not documented'})`;
const unconfirmedNote = (view: ProductView, ctx: FaqContext) => {
  const owners = view.chain.filter((o) => view.presumed.includes(o.id));
  return owners.length > 0
    ? `Sources point to ${names(owners.map((o) => orgName(o, ctx)))} as owner but do not confirm it.`
    : '';
};

function control(view: ProductView, ctx: FaqContext, subject = 'It'): string {
  const { product, chain, presumed } = view;
  const operator = chain[0];
  if (!operator) return `No source names the ${makerOf(product)}.`;
  const org = (o: Org) => orgName(o, ctx);
  const top = confirmedUltimate(chain, presumed);
  const owners = top.filter((o) => o !== operator);
  const between = chain.filter((o) => o !== operator && !top.includes(o) && !presumed.includes(o.id));
  return sentences([
    `${subject} is ${product.kind === 'software' ? 'developed' : 'run'} by ${org(operator)}` +
      (owners.length > 0 ? `, ultimately controlled by ${names(owners.map(org))}` : '') +
      (between.length > 0 ? ` through ${names(between.map(org))}` : '') +
      '.',
    unconfirmedNote(view, ctx),
  ]);
}

/** "Who owns X?": the confirmed top of the chain, or the operator itself if no owner above it is recorded. */
function owner(view: ProductView, ctx: FaqContext): FaqItem {
  const { product: p, chain, presumed, minority } = view;
  const item = { id: 'owner', question: `Who owns ${p.name}?` };
  const stakes = (unconfirmed: boolean) =>
    minority.filter((m) => !!m.presumed === unconfirmed).map((m) => orgName(m.owner, ctx));
  const operator = chain[0];
  if (!operator) return { ...item, lead: 'Not documented.', details: [`No source names the ${makerOf(p)}.`] };
  const owners = confirmedUltimate(chain, presumed).filter((o) => o !== operator);
  const lead =
    owners.length > 0
      ? `${names(owners.map((o) => o.name))}.`
      : presumed.length > 0
        ? 'Not confirmed.'
        : `${operator.name}, as far as documented.`;
  return {
    ...item,
    lead: sentences([lead]),
    details: [
      sentences([
        control(view, ctx),
        owners.length === 0 && noControllerNote(view),
        stakes(false).length > 0 && `Minority stakes: ${names(stakes(false))}.`,
        stakes(true).length > 0 && `Sources point to minority stakes but do not confirm them: ${names(stakes(true))}.`,
      ]),
    ],
  };
}

/** "Is X sovereign for …?" from the same four checks as the verdicts above it (evaluate.ts). */
function sovereign(view: ProductView, code: 'EU' | 'US', ctx: FaqContext): FaqItem {
  const { product: p, reaches } = view;
  const trust = expandTrust([code], ctx.blocs);
  const e = evaluate(view, trust);
  const choice = p.hosting_mode === 'customer-choice';
  const inside = p.hosting.filter((c) => trust.codes.has(c));
  const data = e.data.light;
  const lights = [e.ownership.light, e.operations.light, data, e.legal.light];
  const missing = gaps(view);

  const answer =
    !youHost(p) && (e.ownership.light === 'bad' || e.operations.light === 'bad')
      ? 'no'
      : lights.some((l) => l === 'bad' || l === 'partial')
        ? 'part'
        : lights.includes('unknown') || missing.length > 0
          ? 'unclear'
          : 'yes';

  const where = p.hosting.map((c) => article(ctx.countryName(c)));
  const recipients = view.dependencyChains.filter((_, i) => p.dependencies[i]!.data !== 'none').map((c) => c[0]!);
  let location = '';
  if (youHost(p))
    location =
      recipients.length > 0
        ? `You host it, but it sends data to ${names(recipients.map((o) => o.name))}.`
        : 'You host it, so you decide where its data is.';
  else if (choice && inside.length > 0)
    location =
      answer === 'no'
        ? `You can choose a storage region in the ${code}, but that does not change who controls it.`
        : `You can choose a storage region in the ${code}.`;
  else if (choice && data === 'bad') location = `No storage region in the ${code} is documented.`;
  else if (p.hosting.length > 0)
    location = `Data is stored in ${names(where)}${data === 'unknown' ? '; the exact countries are not documented' : ''}.`;

  const foreign = e.foreignReaches.filter((r) => !r.presumed);
  const content = foreign.filter((r) => r.exposes === 'content');
  const metadata = foreign.filter((r) => r.exposes === 'metadata');
  const worst = content.length > 0 ? content : metadata;
  const possible = possibleReaches(e.foreignReaches);
  const possibleWorst = possible.filter((r) => level(r) === Math.min(...possible.map(level)));
  const possibleLegal =
    possibleWorst.length > 0 &&
    `${laws(possibleWorst)} ${{ content: 'may reach its content', metadata: 'may reach its metadata', 'software-supply': 'may apply to who supplies it' }[possibleWorst[0]!.exposes]} through an unconfirmed owner.`;
  const legal =
    worst.length > 0 &&
    `Laws from outside the ${code} can reach its ${content.length > 0 ? 'content' : 'metadata'}: ${laws(worst)}` +
      `${worst.every((r) => r.via === 'dependency') ? `, through ${targets(worst, p)}` : ''}.`;

  return {
    id: `sovereign-${code.toLowerCase()}`,
    question: `Is ${p.name} sovereign for the ${code}?`,
    lead: {
      yes: choice ? `Yes, as far as documented, if you choose a region in the ${code}.` : 'Yes, as far as documented.',
      part: 'Only in part.',
      no: 'No.',
      unclear: 'Not clear from the documented facts.',
    }[answer],
    details: [
      sentences([
        control(view, ctx),
        location,
        legal,
        possibleLegal,
        answer === 'part' &&
          youHost(p) &&
          p.open_source === 'full' &&
          (e.ownership.light === 'partial' || e.operations.light === 'partial') &&
          reaches.every((r) => r.exposes === 'software-supply') &&
          'It is fully open source, so you can run it without the developer.',
        ...missing,
        addonNote(view),
      ]),
    ],
  };
}

const CONTENT_NOTE: Record<Product['encryption'], string> = {
  unknown: 'Content counts as reachable because no end-to-end encryption is documented.',
  'at-rest': 'Data is encrypted at rest, but the provider holds the keys.',
  transport: 'Encryption is documented in transit only.',
  e2e: '',
  'zero-access': '',
};

function authorities(view: ProductView, ctx: FaqContext): FaqItem {
  const { product: p, chain, reaches } = view;
  const missing = gaps(view);
  const sealed = p.encryption === 'e2e' || p.encryption === 'zero-access';
  const hostNote = youHost(p) && 'It also depends on where, and with which provider, you host it.';
  const regionNote =
    p.hosting_mode === 'customer-choice' && 'Laws of the region you choose can apply to the data there as well.';

  // Each law once, with the most it can reach; paths through an unconfirmed owner only where they add something.
  const best = (list: Reach[]) =>
    LEVELS.map((_, i) => {
      const higher = new Set(list.filter((r) => level(r) < i).map((r) => r.law));
      return list.filter((r) => level(r) === i && !higher.has(r.law));
    });
  const [content, metadata, supply] = best(reaches.filter((r) => !r.presumed)) as [Reach[], Reach[], Reach[]];
  const [maybeContent, maybeMetadata, maybeSupply] = best(possibleReaches(reaches)) as [Reach[], Reach[], Reach[]];
  const maybeData = [...maybeContent, ...maybeMetadata];
  /** One sentence per jurisdiction. */
  const apply = (list: Reach[], verb: string) =>
    [...Map.groupBy(list, (r) => r.jurisdiction).values()]
      .map((own) => `${laws(own)} ${verb} ${targets(own, p)}.`)
      .join(' ');
  const maybe = (list: Reach[]) =>
    list.length > 0 && `${apply(list, 'would apply to')} Sources point to this owner but do not confirm it.`;

  let lead: string;
  let details: Array<string | false | undefined>;
  if (content.length > 0) {
    lead = 'Yes, possibly, including content.';
    details = [
      apply(content, 'can apply to'),
      CONTENT_NOTE[p.encryption],
      metadata.length > 0 && `For metadata only: ${apply(metadata, 'can apply to')}`,
      metadata.length > 0 && maybeContent.length > 0 ? `For content: ${maybe(maybeContent)}` : maybe(maybeData),
      regionNote,
    ];
  } else if (metadata.length > 0) {
    lead = maybeContent.length > 0 ? 'Metadata, and possibly content.' : 'Metadata only, as far as documented.';
    details = [
      apply(metadata, 'can apply to'),
      sealed
        ? `${p.encryption === 'e2e' ? 'End-to-end' : 'Zero-access'} encryption keeps the content itself out of reach.`
        : 'The confirmed access covers metadata, not content.',
      maybeContent.length > 0 ? `For content: ${maybe(maybeContent)}` : maybe(maybeMetadata),
      regionNote,
      ...missing,
    ];
  } else if (maybeData.length > 0) {
    lead = 'Possibly, but not confirmed.';
    details = [maybe(maybeData), regionNote, ...missing];
  } else if (supply.length > 0 || maybeSupply.length > 0) {
    lead = 'No path to your data is documented, but laws can reach those who supply the software.';
    details = [apply(supply, 'can apply to'), maybe(maybeSupply), hostNote, ...missing];
  } else {
    const unplaced = chain.filter((o) => !o.country);
    // An unconfirmed owner is named as such and never counts as a place the tool is run or owned from.
    const based = chain.filter((o) => !view.presumed.includes(o.id)).flatMap((o) => o.country ?? []);
    const home = [...new Set(based)].map((c) => article(ctx.countryName(c)));
    const open = chain.length === 0 || unplaced.length > 0;
    lead = open ? 'Not clear from the documented facts.' : 'No path is documented under the laws recorded here.';
    details = [
      chain.length === 0 && `No source names the ${makerOf(p)}.`,
      unplaced.length > 0 && `No country is documented for ${names(unplaced.map((o) => o.name))}.`,
      home.length > 0 &&
        `That does not rule it out: authorities in ${names(home)}, where its ${makerOf(p)} or owners are based, may have powers under other laws.`,
      unconfirmedNote(view, ctx),
      regionNote,
      hostNote,
      ...missing,
    ];
  }
  return {
    id: 'authorities',
    question: `Can any authorities demand data from ${p.name}?`,
    lead,
    details: [
      `${sentences([...details, addonNote(view)])} This answer covers the `,
      { text: `${ctx.lawCount} laws recorded here`, href: '/laws/' },
      '; others may apply.',
    ],
  };
}

/** "Does X store data in the EU?": the location only, whoever runs the tool. */
function storedInEu(view: ProductView, ctx: FaqContext): FaqItem {
  const { product: p } = view;
  const item = { id: 'eu-storage', question: `Does ${p.name} store data in the EU?` };
  if (youHost(p)) {
    return {
      ...item,
      lead: 'You host it, so you decide.',
      details: [
        sentences([
          'Its data is where you run it, on your own hardware or with a provider you pick.',
          sentToNote(view),
        ]),
      ],
    };
  }
  if (p.hosting.length === 0) return { ...item, lead: 'Not documented.', details: [NO_LOCATION] };
  const trust = expandTrust(['EU'], ctx.blocs);
  const named = (codes: Code[]) =>
    names(
      codes.map((c) => article(ctx.countryName(c))),
      MAX_ALTERNATIVES,
    );
  const inside = p.hosting.filter((c) => trust.codes.has(c));
  // Given only as a bloc that reaches beyond the EU, such as the EEA.
  const unclear = p.hosting.some((c) => trust.partial.has(c));
  const limit =
    'This is about storage only: it does not say from where the data is accessed or which laws apply to it.';
  if (p.hosting_mode === 'customer-choice')
    return {
      ...item,
      lead:
        inside.length > 0
          ? 'Yes, if you choose a region there.'
          : unclear
            ? 'Not clear from the documented facts.'
            : 'No region in the EU is documented.',
      details: [`Storage regions are documented in ${named(inside.length > 0 ? inside : p.hosting)}. ${limit}`],
    };
  return {
    ...item,
    lead:
      inside.length === p.hosting.length
        ? 'Yes, as far as documented.'
        : inside.length > 0
          ? 'Only in part.'
          : unclear
            ? 'Not clear from the documented facts.'
            : 'No.',
    details: [`Data is stored in ${named(p.hosting)}. ${limit}`],
  };
}

const CLOUD_ACT = 'us-cloud-act';

/** "Is X subject to the US CLOUD Act?" with the party it applies to. A gap in the record never reads as a no. */
function cloudAct(view: ProductView): FaqItem {
  const { product: p, chain } = view;
  const item = { id: 'cloud-act', question: `Is ${p.name} subject to the US CLOUD Act?` };
  const all = view.reaches.filter((r) => r.law === CLOUD_ACT);
  const confirmed = all.filter((r) => !r.presumed);
  const toData = confirmed.filter((r) => r.exposes !== 'software-supply');
  // The operator, or the developer of software, and their owners.
  const own = confirmed.filter((r) => r.via === 'operator' || r.via === 'vendor');
  const sealed = p.encryption === 'e2e' || p.encryption === 'zero-access';
  const missing = gaps(view);
  const law: Part[] = [
    ' What the law says and which other tools it can reach: ',
    { text: 'US CLOUD Act', href: `/laws/${CLOUD_ACT}/` },
    '.',
  ];
  const answer = (lead: string, parts: Array<string | false | undefined>): FaqItem => ({
    ...item,
    lead,
    details: [sentences([...parts, addonNote(view)]), ...law],
  });
  const reach = (list: Reach[]) => `It can apply to ${targets(list, p)}.`;

  if (toData.length > 0)
    return answer(
      own.length === 0
        ? 'Not itself as far as documented, but a provider behind it is.'
        : own.some((r) => r.path.filter((s) => s.kind === 'org').length === 1)
          ? `Yes, through its ${makerOf(p)}.`
          : 'Yes, through its owner.',
      [
        reach([...own, ...toData.filter((r) => !own.includes(r))]),
        toData.some((r) => r.exposes === 'content')
          ? CONTENT_NOTE[p.encryption]
          : sealed
            ? `${p.encryption === 'e2e' ? 'End-to-end' : 'Zero-access'} encryption keeps the content itself out of reach.`
            : 'The confirmed access covers metadata, not content.',
        p.hosting.length > 0 && !youHost(p) && 'The law applies wherever the data is stored.',
      ],
    );
  if (confirmed.length > 0)
    return answer(
      confirmed.some((r) => r.via === 'vendor')
        ? 'Its developer is, but no path to your data is documented.'
        : 'A contracted developer is, but no path to your data is documented.',
      [reach(confirmed), youHost(p) && 'It also depends on where, and with which provider, you host it.', ...missing],
    );
  if (all.length > 0)
    return answer('Possibly, but not confirmed.', [
      `It would apply to ${targets(all, p)}. Sources point to this owner but do not confirm it.`,
      ...missing,
    ]);
  const unplaced = chain.filter((o) => !o.country);
  const open = chain.length === 0 || unplaced.length > 0 || missing.length > 0;
  return answer(open ? 'Not clear from the documented facts.' : 'No path is documented.', [
    chain.length === 0 && `No source names the ${makerOf(p)}.`,
    unplaced.length > 0 && `No country is documented for ${names(unplaced.map((o) => o.name))}.`,
    chain.length > 0 &&
      unplaced.length === 0 &&
      `No documented ${makerOf(p)}, owner or provider with access to data is based in the United States of America.`,
    youHost(p) && 'It also depends on where, and with which provider, you host it.',
    ...missing,
  ]);
}

/**
 * The record in a few sentences at the top of a tool page: who runs and owns the tool, where its data is, whose
 * infrastructure it runs on and which laws reach the data, with the date of the last check. Reads on its own.
 */
export function inShort(view: ProductView, ctx: FaqContext): string {
  const { product: p, chain } = view;
  const places = names(
    p.hosting.map((c) => article(ctx.countryName(c))),
    MAX_ALTERNATIVES,
  );
  const hosts = view.dependencyChains.filter((_, i) => p.dependencies[i]!.role === 'hosting').map((c) => c[0]!.name);
  const confirmed = view.reaches.filter((r) => !r.presumed);
  const content = confirmed.filter((r) => r.exposes === 'content');
  const metadata = confirmed.filter((r) => r.exposes === 'metadata');
  const open = chain.length === 0 || chain.some((o) => !o.country) || gaps(view).length > 0;
  return sentences([
    chain.length > 0 ? control(view, ctx, p.name) : `No source names the ${makerOf(p)} of ${p.name}.`,
    youHost(p)
      ? 'You host it yourself, so you decide where its data is.'
      : p.hosting.length === 0
        ? NO_LOCATION
        : p.hosting_mode === 'customer-choice'
          ? `Customers choose where data is stored; documented regions: ${places}.`
          : `Its data is stored in ${places}.`,
    sentToNote(view),
    hosts.length > 0 && `Documented hosting: ${names(hosts)}.`,
    content.length > 0
      ? `Laws that can reach its content: ${laws(content)}.`
      : metadata.length > 0
        ? `Laws that can reach its metadata, but not its content as far as documented: ${laws(metadata)}.`
        : youHost(p)
          ? 'No law recorded here is documented as reaching the data you host.'
          : open
            ? 'Which laws reach its data is not clear from the documented facts.'
            : 'No law recorded here is documented as reaching its data.',
    !!view.checked && `Last checked on ${formatDate(view.checked)}.`,
  ]);
}

function storageCountry(view: ProductView, ctx: FaqContext): FaqItem {
  const { product: p } = view;
  const where = names(
    p.hosting.map((c) => article(ctx.countryName(c))),
    MAX_ALTERNATIVES,
  );
  let lead = 'Not documented.';
  let details = 'Neither a storage location nor a choice of region is documented.';
  if (youHost(p)) {
    lead = 'You host it, so you decide.';
    details = sentToNote(view) ?? 'Its data is where you run it, on your own hardware or with a provider you pick.';
  } else if (p.hosting_mode === 'customer-choice' && p.hosting.length > 0) {
    const single = p.hosting.length === 1 && !ctx.blocs[p.hosting[0]!];
    lead = single ? 'You can choose a region, but only one country is documented.' : 'Yes.';
    details = `${single ? 'That country is' : 'Storage regions are documented in'} ${where}. Laws that bind the provider itself apply in every region.`;
  } else if (p.hosting.length > 0) {
    lead = 'No choice is documented.';
    details = `Data is stored in ${where}. Whether you can pick the country is not documented.`;
  }
  return {
    id: 'storage-country',
    question: `Can I choose the country where ${p.name} stores my data?`,
    lead,
    details: [details],
  };
}

function selfHost({ product: p }: ProductView, ctx: FaqContext): FaqItem {
  const item = { id: 'self-host', question: `Can I host ${p.name} myself?` };
  const licence = p.license ? ` (${p.license})` : '';
  if (p.self_hostable) {
    if (p.open_source === 'full')
      return {
        ...item,
        lead: 'Yes.',
        details: [`It is fully open source${licence}, so you can also keep running it without the vendor.`],
      };
    const limit = {
      'open-core': 'parts of it are proprietary, so some functions depend on the vendor',
      clients: 'only its apps are recorded as open source, so you depend on the vendor for the rest',
      none: 'it is not recorded as open source, so you depend on the vendor for licences and updates',
    }[p.open_source];
    return { ...item, lead: 'Yes, with limits.', details: [`You can run it on your own systems, but ${limit}.`] };
  }
  const own = ctx.related.filter((r) => r.kind === 'software' && r.self_hostable);
  if (own.length > 0)
    return {
      ...item,
      lead: 'Not this version, but a related one.',
      details: ['You can host ', ...links(own), ` yourself. For ${p.name}, no self-hosted version is documented.`],
    };
  return {
    ...item,
    lead: 'No self-hosted version is documented.',
    details: [
      p.open_source === 'full' || p.open_source === 'open-core'
        ? `${p.open_source === 'full' ? 'It is open source' : 'Parts of it are open source'}${licence}, but running it yourself is not documented. That does not rule it out.`
        : 'The record names no version you can run on your own systems. That does not rule one out.',
    ],
  };
}

const links = (tools: Array<{ id: string; name: string }>): Part[] =>
  tools.flatMap((t, i) => [
    ...(i === 0 ? [] : [i === tools.length - 1 ? ' and ' : ', ']),
    { text: t.name, href: `/products/${t.id}/` },
  ]);

function alternativesIn(view: ProductView, code: 'EU' | 'US', ctx: FaqContext): FaqItem {
  const { product: p } = view;
  const trust = expandTrust([code], ctx.blocs);
  const exclude = new Set([p.id, ...(p.related ?? []), ...(p.extends ?? [])]);
  const peers = [...new Map(ctx.peers.filter((a) => !a.ends && !exclude.has(a.id)).map((a) => [a.id, a])).values()];
  const fits = peers.filter((a) => basedInside(a.view, trust));
  const shown = rankAlternatives(fits, p.kind, trust, exclude, MAX_ALTERNATIVES).map((r) => r.alt);
  const item = {
    id: `${code.toLowerCase()}-alternatives`,
    question: `Which alternatives to ${p.name} are based in the ${code}?`,
  };
  const rule = basedInsideRule(code);
  const similar = `${peers.length} similar ${peers.length === 1 ? 'tool' : 'tools'}`;
  if (peers.length === 0)
    return {
      ...item,
      lead: 'None recorded here.',
      details: ['The directory lists no other tool for the same purpose.'],
    };
  if (shown.length === 0)
    return {
      ...item,
      lead: 'None documented here.',
      details: [`The directory lists ${similar}, but none is documented as meeting all of this: ${rule}.`],
    };
  return {
    ...item,
    lead:
      fits.length === 1
        ? 'One is documented here:'
        : `${fits.length} are documented here${fits.length > shown.length ? ', for example' : ''}:`,
    details: [
      ...links(shown),
      `. Of ${similar} in the directory, ${fits.length === 1 ? 'this one meets' : 'these meet'} all of this as far as documented: ${rule}.`,
    ],
  };
}

export const toolFaq = (view: ProductView, ctx: FaqContext): FaqItem[] => [
  owner(view, ctx),
  sovereign(view, 'EU', ctx),
  sovereign(view, 'US', ctx),
  storedInEu(view, ctx),
  cloudAct(view),
  authorities(view, ctx),
  storageCountry(view, ctx),
  selfHost(view, ctx),
  alternativesIn(view, 'EU', ctx),
  alternativesIn(view, 'US', ctx),
];

/** The whole answer as plain text. */
export const answerText = (item: FaqItem) =>
  `${item.lead} ${item.details.map((d) => (typeof d === 'string' ? d : d.text)).join('')}`;

/** FAQPage (schema.org) with the questions and answers exactly as shown. */
export const faqJsonLd = (pageUrl: string, items: FaqItem[]) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': `${pageUrl}#faq`,
  isPartOf: { '@id': pageUrl },
  inLanguage: 'en',
  mainEntity: items.map((i) => ({
    '@type': 'Question',
    name: i.question,
    acceptedAnswer: { '@type': 'Answer', text: answerText(i) },
  })),
});
