# Am I sovereign?

**Sovereign for whom?** An open directory of digital tools that shows who operates them, who owns the
operator, where your data is stored, which infrastructure providers are involved, and which laws (such as the
US CLOUD Act) can force any of them to hand over data. All of this is judged from the perspective **you**
choose.

A German service hosted on a US cloud counts as European from one point of view and is exposed to the CLOUD
Act from another. A US company is sovereign for a US agency and foreign for a Swiss one. This project keeps the
**facts** (sourced, versioned, in this repository) apart from the **judgement** (computed in your browser from
the jurisdictions you trust).

Website: [amisovereign.org](https://amisovereign.org)

Licence: data in [`data/`](data/) under [CC BY-SA 4.0](data/LICENSE), code under [MIT](LICENSE).

## How it works

```
product ──operated by──▶ org ──owned by──▶ org ──▶ … ultimate owner
   │                                         │
   ├──stores data in──▶ country or bloc      └── incorporated in a jurisdiction
   │                                                    │
   └──hosting / sub-processor──▶ org ──owned by──▶ …     ▼
                                                  laws with "control" or "location" triggers
```

At build time, every path by which a law reaches a product is derived from the data. In the browser, the
visitor's trust list (e.g. `EU`, `US`, or `DE,CH,NO`) turns those facts into six verdicts: **Ownership,
Operator, Data location, Legal reach, Sanctions, Exit**. There is deliberately no overall score.

The site suggests a perspective from the visitor's timezone or browser language and applies it once they confirm.
This happens entirely in the browser: no cookies, no requests to third parties. Page views are counted with a
self-hosted Plausible, anonymously and without the perspective (`src/lib/analytics.ts`). A chosen perspective is
kept in the URL (`?view=eu`, `?trust=DE,CH`), so shared links show the same view, and in the browser's local storage.

Entries in official registers of assessed or certified services are shown as facts and never change a verdict.
The same goes for whether a tool is still maintained (`src/lib/maintenance.ts`); discontinued tools stay listed and are
marked.

What no source documents (an operator, a country, a storage location) is shown as unknown, never as good. Owners that
sources only point to are marked as presumed and never count as fact.

## Pages

- **Directory** (home page): every tool, A–Z, with its verdicts from your perspective; one page per tool with the
  record in a few sentences, the full ownership chain, hosting, dependencies and the legal paths that reach it, and
  answers to common questions, such as who owns it, whether it stores data in the EU and whether it is subject to the US
  CLOUD Act (`src/lib/faq.ts`). The category filter is a tree of groups,
  categories and subcategories (`src/lib/category-filter.ts`); other filters include the providers a tool uses, or is
  documented without, entries in official registers, and whether it has ended or will
  (`src/lib/directory-filters.ts`).
- **Categories**: every category at a glance with its subcategories, a page for each category (`/categories/<id>/`)
  and one for each subcategory (`/categories/<id>/<type>/`), with their tools, facts in short, and figures that are the
  same from every perspective (open source, self-hostable, reach of each law), and lists of those based in the EU and in
  the US by one fixed rule (`basedInside` in `src/lib/evaluate.ts`). A subcategory is a type from
  `data/types.yaml`; a category has subcategories only if two or more of its types have tools. The introductions are
  in `src/lib/category-intros.ts`.
- **Companies**: every organisation behind three or more tools, with a page for each (`/companies/<id>/`): its owner, the
  tools it runs or owns and the tools that use it as a provider (`src/lib/companies.ts`).
- **Laws**: the laws that let a government compel access to data, whom they reach (`control` or `location`
  triggers) and whether they count as foreign from your perspective; one page per law with the tools it can reach,
  the path that leads to each and whether content or only metadata is exposed. The tools can be filtered by category
  and by the list saved on "Check my tools" (`src/lib/law-filter.ts`).
- **Sanctions**: organisations on sanctions and restriction lists, grouped by the tools they affect.
- **Check my tools**: one report on all the tools you use, put together in the browser. The list of tools is never
  sent anywhere; it can be saved in the browser or shared as a link. A saved list shows which records changed since your
  last visit (`src/lib/last-visit.ts`).
- **What-if scenarios** (`/what-if/`, linked from "Check my tools"): which tools, in the saved list or in the whole
  directory, are affected if a provider becomes unavailable, a country cuts off access or a vendor is bought from another
  country. Direct links (operator, owner) are kept apart from those through a provider; ownership does not count for an
  outage. Tools with missing facts are listed as unknown. For a takeover, the tools are judged again with the changed
  owner (`src/lib/what-if.ts`). Everything
  runs in the browser on `/directory.json`; the event stands after the `#` of the address, the tools never do unless the
  visitor copies a link with them.
- **About**: how the verdicts work, their limits and the site's own providers.

For AI agents and other tools that read text, every page also exists as markdown, with the facts and, on tool
pages, short answers for the EU and the US, but without the verdicts for your own perspective: `/about/` at
`/about.md`, a tool at `/products/<id>.md`, and the whole directory at `/index.md`.
[`/llms.txt`](https://amisovereign.org/llms.txt) lists them, and `/directory.json` holds the directory's data. The
build writes the markdown from the finished HTML (`src/lib/markdown.ts`), and the web server returns it for
`Accept: text/markdown`.

The pages that list tools (category, subcategory, law and company pages) get a preview image for shared links, drawn at
build time (`src/lib/preview.ts`).

Changes to the records are listed on each tool page and in Atom feeds: `/feed.xml` for the whole directory,
`/products/<id>/feed.xml` for a tool with its operator and owners, and `/laws/<id>/feed.xml` for the tools a law can
reach. The build derives them from the git history of `data/`:

- **What counts** (`src/lib/record-diff.ts`): names, operators, owners with control and certainty, countries, storage
  locations, providers with role and access, encryption, open source status and licence, self-hosting, data export,
  an announced or past end of a tool, sanctions and restriction listings, and what a law covers. Entries in official registers, sources and their dates,
  notes, descriptions, websites, categories and types do not.
- **When** (`src/lib/changes.ts`): the commit date on `main`. All changes to a record on one day are one entry. They say
  when the record changed, not when something happened in the world.
- **Large updates**: a part that changes in 25 or more records on one day is one entry in the feeds of the directory and
  the laws. From 200 records on, it is left off the tools' own lists too, except for new tools.
- **History needed**: a build without the full git history (a shallow clone, a downloaded archive) works, but prints a
  warning and has empty feeds.

## Data

Everything lives in [`data/`](data/) as YAML, validated against [`schema/`](schema/):

| Path                      | Contents                                                                                                                                                          |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data/products/*.yaml`    | Services and software: operator, hosting countries, dependencies, encryption, licence, exit options                                                               |
| `data/orgs/*.yaml`        | Companies, foundations and public bodies: country of incorporation, owners, sanctions and restriction listings                                                    |
| `data/laws/*.yaml`        | Laws that compel data access, with their jurisdiction and triggers                                                                                                |
| `data/jurisdictions.yaml` | Blocs such as EU, EEA, Five Eyes                                                                                                                                  |
| `data/perspectives.yaml`  | Perspective presets offered in the picker                                                                                                                         |
| `data/categories.yaml`    | Product categories                                                                                                                                                |
| `data/types.yaml`         | Types within a category, shown as subcategories; tools of the same type are shown as alternatives to each other                                                   |
| `data/sanctions.yaml`     | Sanctions regimes (UN, US, EU, UK, CH, UA, CA, AU, JP, NZ) and restriction lists (US Entity List, OFAC non-SDN, FCC Covered List, DoD 1260H, Japan End User List) |
| `data/assurance.yaml`     | Schemes with official registers of assessed or certified services (SEAL, SecNumCloud, FedRAMP, ISMAP, ACN, ENS, C5, IT-Grundschutz, HCF, CSAP, HDS)               |

To suggest an entry, open an issue; [CONTRIBUTING.md](CONTRIBUTING.md) describes how entries are written, and [`examples/`](examples/) holds the templates.

The data is licensed under [CC BY-SA 4.0](data/LICENSE), the code under [MIT](LICENSE).

## Development

Requires Node.js 22.18+ (TypeScript scripts run natively) and pnpm (`corepack enable` picks the pinned version).

```sh
pnpm install
pnpm dev        # local site at http://localhost:4321
pnpm validate   # schema + reference checks for data/
pnpm test       # engine tests
pnpm format     # format data, code and docs with Prettier
pnpm lint       # ESLint (pnpm lint:fix also fixes what it can)
pnpm typecheck  # type checks, including .astro files
pnpm check      # everything CI runs: format check, lint, types, validate, test, build
pnpm screen-sanctions   # match all orgs against the sanctions and restriction lists (needs network)
```

## Contributing

Contributions come in as [issues](../../issues/new/choose); openrootz makes all changes to the repository itself,
so pull requests are not accepted. The most valuable contributions are **sourced facts**: ownership changes,
sub-processor lists and hosting locations. See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately
([SECURITY.md](SECURITY.md)).

## Licence

This repository holds two kinds of work under two licences:

| What                         | Licence                      |
| ---------------------------- | ---------------------------- |
| The data in [`data/`](data/) | [CC BY-SA 4.0](data/LICENSE) |
| Everything else (code, site) | [MIT](LICENSE)               |

If you reuse the data, credit "openrootz / amisovereign.org" with a link to [amisovereign.org](https://amisovereign.org)
and share adapted data under CC BY-SA 4.0.
