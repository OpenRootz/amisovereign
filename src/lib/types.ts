/** ISO 3166-1 alpha-2 country code (e.g. "DE") or a bloc id from data/jurisdictions.yaml (e.g. "EU"). */
export type Code = string;

export interface Source {
  url: string;
  /** ISO date (YYYY-MM-DD) when the source was last looked up. */
  updated_at?: string;
  note?: string;
}

export interface Ownership {
  org: string;
  /** Free text, e.g. "100%", "majority", "joint control with Hg", "41%". */
  share?: string;
  /**
   * Whether this owner controls (alone or jointly) the company. Controlling owners pass on legal reach;
   * minority stakes (control: false) are shown but do not. Default: true.
   */
  control?: boolean;
  /**
   * confirmed (default): sources state this ownership as fact.
   * presumed: sources point to it but do not confirm it. Needs its own `sources`; shown and scored as uncertain.
   */
  certainty?: 'confirmed' | 'presumed';
  sources?: Source[];
}

export interface SanctionListing {
  /** Regime id from data/sanctions.yaml (a `kind: restriction` list for `restrictions:`). */
  regime: string;
  since?: string;
  program?: string;
  /** Listing id on the official list. */
  reference?: string;
  sources: Source[];
}

export interface SanctionRegime {
  id: string;
  name: string;
  /** Short label for compact displays. */
  short?: string;
  /** `restriction`: an export-control, procurement or investment list, not a sanctions regime. Default: sanctions. */
  kind?: 'sanctions' | 'restriction';
  /** Whose law makes the listing binding. */
  jurisdiction?: Code;
  /** Binding on every UN member state. */
  global?: boolean;
  url: string;
  screening?: 'un-xml' | 'ofac-sdn' | 'eu-fsf' | 'uk' | 'ch-seco' | 'opensanctions';
  /** For `screening: opensanctions`: the OpenSanctions dataset name (screening input only, never published). */
  dataset?: string;
  /** For `screening: opensanctions`: keep only entries whose program text contains this (e.g. one list of a combined export). */
  filter?: string;
}

export interface Org {
  id: string;
  name: string;
  /** Other names, including non-Latin spellings; used for sanctions screening. */
  aliases?: string[];
  /** Country of incorporation / legal seat. Omitted when no source states it: shown and scored as unknown. */
  country?: Code;
  kind?: 'company' | 'foundation' | 'nonprofit' | 'public-body' | 'cooperative' | 'individual';
  /** Direct owners. Omit or leave empty for an ultimate owner (no controlling shareholder). */
  owners?: Ownership[];
  sanctions?: SanctionListing[];
  /** Listings on export-control, procurement or investment lists (regimes with `kind: restriction`). */
  restrictions?: SanctionListing[];
  /** Sanctions-list entries a person reviewed and found to be a different entity (silences the screener). */
  screening_cleared?: Array<{ regime: string; reference: string; note: string }>;
  website?: string;
  wikidata?: string;
  notes?: string;
  sources: Source[];
}

export type DataAccess = 'content' | 'metadata' | 'none';

export interface Dependency {
  org: string;
  role:
    | 'hosting'
    | 'cdn'
    | 'dns'
    | 'email-delivery'
    | 'payments'
    | 'analytics'
    | 'support'
    | 'ai'
    | 'sync'
    | 'development'
    | 'other';
  /** What user data this dependency can access in the clear (before considering product encryption). */
  data: DataAccess;
  notes?: string;
  sources?: Source[];
}

/** A scheme whose official register lists assessed or certified services (data/assurance.yaml). */
export interface AssuranceScheme {
  id: string;
  name: string;
  issuer: string;
  jurisdiction: Code;
  /** One word shown instead of a level, for schemes without levels. */
  status?: string;
  /** Lowest first. Omitted when the scheme has only one level. */
  levels?: string[];
  /** The levels are kinds that are not ranked (C5 Type 1 and Type 2): shown as words, without a step bar. */
  ranked?: false;
  /** For a scheme without an official register: one sentence saying so and what its entries rest on instead. */
  no_register?: string;
  /** What an entry says about a service, in a few words. */
  covers: string;
  /** One plain sentence for visitors: what an entry says about the listed services. */
  means: string;
  /** The official register, or the issuer's page on the scheme if there is none. */
  url: string;
  /** ISO date when the register was last looked up. */
  updated_at: string;
}

/** An entry in an official register. A sourced fact that never changes a verdict. */
export interface AssuranceEntry {
  scheme: string;
  /** Name of the service exactly as in the register. */
  service: string;
  /** product: covers this product. edition: a separate edition. part: only some of its services or regions. */
  scope: 'product' | 'edition' | 'part';
  level?: string;
  since?: string;
  until?: string;
  /** Stays valid after `until` while a renewal is decided, according to the register. */
  renewal_pending?: boolean;
  reference?: string;
  /** For schemes without a register: the audited period as the provider's report states it. */
  audited?: { from?: string; to: string; report?: string };
  sources: Source[];
}

/** Whether the tool is still maintained. A sourced fact that never changes a verdict (maintenance.ts). */
export interface Maintenance {
  /** active: updates are documented. ending: its maker has announced an end. discontinued: it has ended. */
  status: 'active' | 'ending' | 'discontinued';
  /** Newest documented update: YYYY-MM or YYYY. */
  last_update?: string;
  /** YYYY, YYYY-MM or YYYY-MM-DD, as precise as the source. */
  end_date?: string;
  /** Product id of the replacement its maker names. */
  successor?: string;
  sources: Source[];
}

export type Encryption = 'e2e' | 'zero-access' | 'at-rest' | 'transport' | 'unknown';

export interface Product {
  id: string;
  name: string;
  /** Other names the product is known or sold under (searchable), e.g. brands of a hosting group. */
  brands?: string[];
  categories: string[];
  /** What it is for, narrower than the category: tools that share a type are alternatives. Most important first. */
  types?: string[];
  /** "service": someone operates it for you. "software": you run it yourself. */
  kind: 'service' | 'software';
  /** Org that runs or develops it. Omitted when no source names one: shown and scored as unknown. */
  operator?: string;
  website: string;
  description?: string;
  /** Countries where user data is stored. Empty = unknown, or "wherever you host it" for software you run yourself. */
  hosting: Code[];
  /**
   * fixed: the provider decides where data is stored (default).
   * customer-choice: the customer picks a region; `hosting` lists the countries on offer.
   */
  hosting_mode?: 'fixed' | 'customer-choice';
  dependencies: Dependency[];
  encryption: Encryption;
  /** full: everything needed to run it is open source. open-core: a functional open edition plus proprietary parts. */
  open_source: 'full' | 'open-core' | 'clients' | 'none';
  license?: string;
  self_hostable: boolean;
  data_export: 'open-format' | 'proprietary' | 'none' | 'unknown';
  /** Platforms this is an add-on for (plugin, app or extension): product ids, e.g. wordpress or shopify. */
  extends?: string[];
  /** Hosted/self-hosted counterparts or closely related products (e.g. wordpress <-> wordpress-com). */
  related?: string[];
  /** Entries in official assurance and certification registers. */
  assurance?: AssuranceEntry[];
  /** Omitted when nothing is documented. */
  maintenance?: Maintenance;
  notes?: string;
  sources: Source[];
}

export interface Law {
  id: string;
  name: string;
  short: string;
  jurisdiction: Code;
  year: number;
  citation?: string;
  url: string;
  /**
   * control:  applies to organisations incorporated in (or controlled from) the jurisdiction, wherever the data is.
   * location: applies to data stored in the jurisdiction, whoever operates it.
   */
  triggers: Array<'control' | 'location'>;
  covers: 'content' | 'metadata' | 'both';
  summary: string;
  notes?: string;
  sources: Source[];
}

export interface Bloc {
  id: Code;
  name: string;
  members: Code[];
}

export interface Perspective {
  id: string;
  label: string;
  /** Jurisdictions this perspective trusts (countries or blocs). */
  trust: Code[];
  /** Visitors whose guessed country is in this list get this perspective by default. Blocs allowed. */
  default_for?: Code[];
}

export interface CategoryGroup {
  id: string;
  name: string;
}

export interface Category {
  id: string;
  /** Parent group, used for the category tree in the directory filters. */
  group: string;
  name: string;
  description?: string;
}

export interface ToolType {
  id: string;
  category: string;
  name: string;
}

export interface Dataset {
  orgs: Record<string, Org>;
  products: Record<string, Product>;
  laws: Record<string, Law>;
  blocs: Record<string, Bloc>;
  perspectives: Perspective[];
  categoryGroups: CategoryGroup[];
  categories: Category[];
  toolTypes: ToolType[];
  countries: Record<Code, string>;
  sanctionRegimes: Record<string, SanctionRegime>;
  assuranceSchemes: Record<string, AssuranceScheme>;
}

// ---------- derived (perspective-independent, computed at build time) ----------

export interface Step {
  kind: 'product' | 'org' | 'country' | 'law';
  id: string;
  label: string;
  /** Relation from the previous step, e.g. "operated by", "owned by", "hosted on", "stores data in". */
  rel?: string;
}

export interface Reach {
  law: string;
  lawShort: string;
  jurisdiction: Code;
  via: 'operator' | 'hosting' | 'dependency' | 'vendor';
  strength: 'direct' | 'indirect';
  /** What the compelled party could actually hand over. */
  exposes: 'content' | 'metadata' | 'software-supply';
  path: Step[];
  /** The path relies on at least one presumed (unconfirmed) ownership link. */
  presumed?: boolean;
}

export interface ProductView {
  product: Product;
  operator: Org | undefined;
  /** Operator and every org that controls it (directly or indirectly), operator first, breadth-first. */
  chain: Org[];
  /** Controllers with no controlling owner of their own. */
  ultimate: Org[];
  /** Non-controlling stakes anywhere in the chain. `presumed`: the stake, or the control above it, is not confirmed. */
  minority: Array<{ owner: Org; of: Org; share?: string; presumed?: true }>;
  /** Ids of chain orgs reached only through a presumed (unconfirmed) ownership link. */
  presumed: string[];
  /** Sanctions and restriction listings of the operator, its controlling owners and data-holding dependencies. */
  sanctions: SanctionHit[];
  /** Ownership chain of each dependency, aligned with product.dependencies. */
  dependencyChains: Org[][];
  /** Ids reached only through a presumed ownership link, per dependency chain. */
  dependencyPresumed: string[][];
  reaches: Reach[];
  /** The platforms of product.extends, resolved. */
  hosts?: Array<{ id: string; name: string }>;
  /** Newest `updated_at` among the sources the tool page lists (freshness.ts). */
  checked?: string;
}

export interface SanctionHit {
  kind: 'sanctions' | 'restriction';
  org: { id: string; name: string; country?: Code };
  role: 'operator' | 'owner' | 'dependency';
  regime: string;
  regimeName: string;
  jurisdiction?: Code;
  global: boolean;
  program?: string;
  since?: string;
  /** The listed org is reached only through a presumed ownership link. */
  presumed?: boolean;
}
