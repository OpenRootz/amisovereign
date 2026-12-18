// The questions and answers at the end of every tool page, written from the record. A fact that no source states is
// always named as missing: it never turns into a yes or a no.
import { rankAlternatives, type Alternative } from './alternatives.ts';
import { contentOutOfReach, evaluate, expandTrust, type Light } from './evaluate.ts';
import { confirmedUltimate } from './graph.ts';
import type { Bloc, Code, Org, Product, ProductView, Reach } from './types.ts';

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

const MAX_NAMED = 3;
const MAX_ALTERNATIVES = 5;

const and = new Intl.ListFormat('en-GB', { type: 'conjunction' });
/** Names the first few and counts the rest. */
const names = (all: string[], max = MAX_NAMED) => {
  const unique = [...new Set(all)];
  return and.format(unique.length > max ? [...unique.slice(0, max), `${unique.length - max} more`] : unique);
};
const article = (name: string) =>
  /^(United|European|Netherlands|Philippines|Czech Republic|Russian|Five Eyes)/.test(name) ? `the ${name}` : name;
/** Joins the sentences that apply; a name ending in a full stop ("Inc.") does not get a second one. */
const sentences = (parts: Array<string | false | undefined>) =>
  parts
    .filter((s) => !!s)
    .join(' ')
    .replace(/\.\.(?= |$)/g, '.');

/** Software you run yourself. Installed software that is not self-hostable depends on its vendor like a service. */
const youHost = (p: Product) => p.kind === 'software' && p.self_hostable;
const makerOf = (p: Product) => (p.kind === 'software' ? 'developer' : 'operator');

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

function control(view: ProductView, ctx: FaqContext): string {
  const { product, chain, presumed } = view;
  const operator = chain[0];
  if (!operator) return `No source names the ${makerOf(product)}.`;
  const org = (o: Org) => orgName(o, ctx);
  const top = confirmedUltimate(chain, presumed);
  const owners = top.filter((o) => o !== operator);
  const between = chain.filter((o) => o !== operator && !top.includes(o) && !presumed.includes(o.id));
  return sentences([
    `It is ${product.kind === 'software' ? 'developed' : 'run'} by ${org(operator)}` +
      (owners.length > 0 ? `, ultimately controlled by ${names(owners.map(org))}` : '') +
      (between.length > 0 ? ` through ${names(between.map(org))}` : '') +
      '.',
    unconfirmedNote(view, ctx),
  ]);
}

/** "Is X sovereign for …?" from the same four checks as the verdicts above it (evaluate.ts). */
function sovereign(view: ProductView, code: 'EU' | 'US', ctx: FaqContext): FaqItem {
  const { product: p, reaches } = view;
  const trust = expandTrust([code], ctx.blocs);
  const e = evaluate(view, trust);
  const choice = p.hosting_mode === 'customer-choice';
  const inside = p.hosting.filter((c) => trust.codes.has(c));
  // Without a documented location there is nothing to judge, unless the software is yours to host.
  const data: Light = !youHost(p) && p.hosting.length === 0 && e.data.light === 'self' ? 'unknown' : e.data.light;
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

function storageCountry({ product: p, dependencyChains }: ProductView, ctx: FaqContext): FaqItem {
  const where = names(
    p.hosting.map((c) => article(ctx.countryName(c))),
    MAX_ALTERNATIVES,
  );
  const recipients = dependencyChains.filter((_, i) => p.dependencies[i]!.data !== 'none').map((c) => c[0]!.name);
  let lead = 'Not documented.';
  let details = 'Neither a storage location nor a choice of region is documented.';
  if (youHost(p)) {
    lead = 'You host it, so you decide.';
    details =
      recipients.length > 0
        ? `It also sends data to ${names(recipients)}, which your choice of location does not cover.`
        : 'Its data is where you run it, on your own hardware or with a provider you pick.';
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
  const peers = [...new Map(ctx.peers.filter((a) => !exclude.has(a.id)).map((a) => [a.id, a])).values()];
  const fits = peers.filter((a) => {
    const e = evaluate(a.view, trust);
    return (
      e.ownership.light === 'good' &&
      e.operations.light === 'good' &&
      (e.data.light === 'good' || (e.data.light === 'self' && a.view.product.self_hostable)) &&
      e.sanctions.light === 'good' &&
      contentOutOfReach(e)
    );
  });
  const shown = rankAlternatives(fits, p.kind, trust, exclude, MAX_ALTERNATIVES).map((r) => r.alt);
  const item = {
    id: `${code.toLowerCase()}-alternatives`,
    question: `Which alternatives to ${p.name} are based in the ${code}?`,
  };
  const rule = `owner and operator in the ${code}, storage there or with you, and no documented access to content under laws from outside the ${code}`;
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
  sovereign(view, 'EU', ctx),
  sovereign(view, 'US', ctx),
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
