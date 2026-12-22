# Contributing

Thanks for helping. This project is only as good as its facts, so the main rule is: **every claim needs a
source.**

## How to contribute

Contributions come in as issues. openrootz maintains the repository and makes every change to it itself, so pull
requests are not accepted.

- **Facts:** [open an issue](../../issues/new/choose) with one of the templates (add a tool, correction or
  ownership change, add a law) and include your sources.
- **Security problems:** report them privately, never in an issue; see [SECURITY.md](SECURITY.md).

## How entries are written

This section describes how the data is kept. It helps you see what an issue needs to contain (an exact entry id, the
field that is wrong, a source per fact).

1. Each entry is a file in `data/`. For a new one, copy a template from [`examples/`](examples/) and replace every
   value: [service](examples/product-service.yaml), [software](examples/product-software.yaml),
   [organization](examples/org.yaml) or [law](examples/law.yaml). The file name must equal
   the `id` (`data/orgs/proton-ag.yaml` → `id: proton-ag`).
2. Use ids in lowercase kebab-case. Countries are ISO 3166-1 alpha-2 codes (`DE`, `US`). Write Norway as `"NO"`
   in quotes to be safe.
3. `pnpm validate` checks every file against the schemas and references (`pnpm check` also runs the code checks,
   the tests and the production build).

The schemas in [`schema/`](schema/) list every field and its allowed values.

### Organizations (`data/orgs/`)

Template: [`examples/org.yaml`](examples/org.yaml). `owners` lists the direct owners:

- No controlling shareholder: leave `owners` out.
- Joint control: list every controlling owner.
- Minority stake: add `control: false`. It is shown but passes on no legal reach.

Chains end at companies, foundations or public bodies. If a person controls the top company, say so in `notes` and
leave `owners` out.

Model the **whole ownership chain** up to the ultimate owners. If a company is acquired, changing its
`owners` updates every product it runs. Every controlling owner passes on the laws of its jurisdiction.

Only record an owner that a source names. If you are not sure who controls the company (deal only announced,
database entries only, conflicting reports), mark the link as presumed and give the sources that make the claim:

```yaml
owners:
  - org: hearst
    share: "presumed 100% (deal announced 2024; closing not confirmed)"
    certainty: presumed
    sources:
      - url: https://…
```

Presumed owners are shown and scored as uncertain, never as fact. If no source even claims control (a lead
investor, a growth round), leave `owners` out and explain in `notes`.

### Products (`data/products/`)

Templates: [`examples/product-service.yaml`](examples/product-service.yaml) and
[`examples/product-software.yaml`](examples/product-software.yaml). Key fields:

- `categories`: one or more category ids from `data/categories.yaml`. If the tool has `types`, these are exactly the
  categories its types belong to, in the same order (`pnpm validate` checks this).
- `types`: what the tool is for, as ids from `data/types.yaml`, most important first. Tools that share a type are shown
  as alternatives to each other, so ask: could someone replace one with the other? List every use that passes this
  test, for example both `cms` and `online-shop` for a CMS with a built-in shop. Leave `types` out if nothing in the
  directory could replace the tool.
- `kind`: `service` (someone runs it for you) or `software` (you run it). If a tool exists both as
  self-hosted software and as a hosted service (WordPress / WordPress.com), create two entries and link them
  with `related:` in both directions.
- `brands`: other names it is sold under (e.g. Bluehost and HostGator for Newfold Digital).
- `extends`: for a plugin, app or extension, the product ids of the platforms it runs on (`[wordpress]`,
  `[shopify]`). Cards and pages then show it as an add-on for that platform. Add-ons belong in the directory only if
  they send data to a service (their own or a third party's), or if they are the self-hosted alternative to a service
  listed here (a consent plugin instead of a hosted consent platform). Add-ons that only work inside the site, such as
  sliders, caching or page builders, are left out: there is nothing to judge beyond the platform itself.
- `operator`: the org that runs the service, or that develops the software. Leave it out if no source names one, and
  say in `notes` what is documented. The same goes for an org's `country`. Both then show as unknown, never as good.
- `hosting`: countries where **user data** is stored, or a bloc (`EU`, `EEA`) if the source names only the region.
  Use `[]` if unknown, and for software people run themselves. A provider's head office, or wording such as "may be stored in", is not a
  storage location.
- `hosting_mode: customer-choice`: for clouds where the customer picks the region; `hosting` then lists the
  countries on offer.
- `dependencies`: infrastructure and sub-processors, with `data: content | metadata | none` describing what
  they can access in the clear. A payment processor that never sees user content is `none`. Use
  `role: development` for a contracted developer that builds the software (it can affect updates even with
  `data: none`). `hosting`, `cdn`, `dns`, `email-delivery`, `ai`, `sync` and `payments` are infrastructure the
  product runs on; `support`, `analytics`, `development` and `other` are back-office sub-processors. Name the
  provider the tool actually uses (AWS, not Amazon).
- `encryption`: `e2e` and `zero-access` limit what any compelled party can hand over to metadata.
- `open_source`: `full` (everything needed to run it), `open-core` (open edition plus proprietary parts),
  `clients` (only apps are open), `none`. Add the licence under `license` if a source states it.
- `self_hostable`: `true` if customers can run it on their own infrastructure. An installed app counts when its core
  works on the user's own machine without the vendor's servers, even with optional cloud features or a licence or
  activation check; name those dependencies in `notes`. Thin clients, web wrappers and apps that need an online
  account to work stay `false`. For a service, set `true` only if customers can run the same product themselves.
- `data_export`: `open-format`, `proprietary`, `none` or `unknown`.
- `notes`: short facts and caveats from the sources. They are shown on the site.

### Sanctions

Regimes are defined in `data/sanctions.yaml`. A listing is recorded on the org it names:

```yaml
aliases: [ООО 1С-Битрикс]      # other spellings help the screener
sanctions:
  - regime: ua
    since: 2023-04-15
    program: Presidential decree enacting an NSDC decision
    reference: "…"            # listing id on the official list, if any
    sources:
      - url: https://…
```

Restriction lists (`kind: restriction` in `data/sanctions.yaml`: the US Entity List, OFAC non-SDN lists, FCC
Covered List, DoD 1260H list and Japan's End User List) are export-control, procurement or investment lists, not
sanctions. Record them the same way under `restrictions:` instead of `sanctions:`. They count as partial at most.

Record a listing only on the exact legal entity the list names (compare INN/OGRN or other registry numbers where
the list gives them). A listed parent, subsidiary or namesake goes in `notes`. Sources link to the official list or
decision, never to a downloaded copy.

`pnpm screen-sanctions` downloads the official UN, US (OFAC SDN), EU, UK and Swiss lists, plus the
[OpenSanctions](https://www.opensanctions.org/) exports of the other lists (`screening: opensanctions`, screening
input only), into the git-ignored `.cache/sanctions/`. If the EU address fails, it reads the copy of the EU file that
OpenSanctions keeps and says so. A list that is empty, far too short or has other columns than expected is reported as
not screened. It then prints matches against all orgs: by name, and for
OpenSanctions lists also by registry numbers that appear in an org's notes. It never edits data. A name match is not
proof of identity, so review each one: record confirmed listings as above, and look-alikes so they stop showing up:

```yaml
screening_cleared:
  - { regime: us-ofac, reference: "41976", note: "Russian JSC Proton; unrelated to the Swiss Proton AG" }
```

### Official registers

Schemes whose official registers list assessed or certified services are defined in `data/assurance.yaml`. An entry is
recorded on the product it covers:

```yaml
assurance:
  - scheme: secnumcloud
    service: Scaleway Cloud # exactly as in the register
    scope: part # product, edition or part
    since: 2026-12-04
    until: 2029-12-04 # only if the register states it
    reference: "4358"
    sources:
      - url: https://…
        updated_at: 2026-12-20
```

- The source is the official register, never a vendor's badge or press release.
- One exception: C5 (Germany) has no register, because the BSI keeps no list of attestations. A C5 entry needs the
  provider's own report or page, and only if it states the type (Type 1 or Type 2) or the audited period; record
  whichever it states (the site then says "type not stated" or "audited period not stated"). Record the period
  in `audited` (`from` and `to`, plus `report` for the date of the report; a Type 1 audit has only `to`), not in
  `since` and `until`. Lists kept by third parties are not a source. `pnpm validate` warns 18 months after the period
  ended.
- `scope`: `product` if the entry covers this product, `edition` for a separate edition (for governments, for example),
  `part` if it covers only some of its services or regions.
- A tool that runs on a listed cloud gets no entry of its own.
- If one entry covers a suite, record it on a tool of that suite only if the register names the tool.
- If a register describes the scope in free text (ENS), `service` is the service as the certificate names it, kept short.
- If a register lists more than five services of one provider with the same level and dates, one entry may cover them:
  give the number and a few names, and leave out `reference`.
- Remove an entry that the register no longer lists. `pnpm validate` warns when `until` has passed.
- Entries never change a verdict, and a missing entry says nothing about a tool.

### Maintenance

`maintenance` on a product says whether it is still maintained. Leave it out if nothing is documented.

```yaml
maintenance:
  status: ending # active, ending or discontinued
  last_update: "2026-12" # newest documented update, YYYY-MM or YYYY; required for active
  end_date: "2027-09-30" # YYYY, YYYY-MM or YYYY-MM-DD, as precise as the source; required for ending
  successor: splunk # optional: product id of the replacement its maker names
  sources:
    - url: https://…
      updated_at: 2026-12-21
```

- `active`: the source shows a dated update of the tool itself: a release, a changelog entry or a commit. If the last
  one is more than a year older than the day it was looked up, the site shows its date on the card.
- `ending`: its maker has announced an end that has not come yet. `discontinued`: it has ended, or its maker has stopped
  support. Use the maker's own notice, or reputable reporting if there is none. An archived repository is not enough:
  the project may have moved.
- Leave the field out for open-weight models, and if only a companion app or a related product was updated.
- Discontinued tools stay listed, marked as such, but are not suggested as alternatives. Verdicts do not change.
- `pnpm validate` warns when an announced end has passed.

### Laws (`data/laws/`)

Template: [`examples/law.yaml`](examples/law.yaml).

Each file names the law, its `jurisdiction`, what it `covers` (`content`, `metadata` or `both`) and a link to the legal
text. `triggers` decides whom it reaches:

- `control`: organisations incorporated in (or owned from) the jurisdiction, wherever the data is.
- `location`: data stored in the jurisdiction, whoever runs it.

## Sources

Good sources, roughly in order: company registers and annual reports, the provider's own privacy policy and
sub-processor list, official legal texts, reputable reporting. Link the normal web page. Set `updated_at: YYYY-MM-DD`
to the day the source was last looked up; for an archived copy, use the date of the snapshot. `pnpm validate` warns
about sources without a date or older than a year.

## Neutrality

The data describes facts. It does not judge which jurisdiction is good or bad: that is the visitor's choice
through their perspective. Please keep descriptions factual. Discussions follow the
[code of conduct](CODE_OF_CONDUCT.md).

## Licence of contributions

By opening an issue, you agree that what you submit may be used in the data (`data/`) under
[CC BY-SA 4.0](data/LICENSE) and in everything else under [MIT](LICENSE).
