// Text as it is compared in searches and name matching.

/** Lower case and without accents, so that "sante" finds "Santé". */
export const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** The words of a search, compared the same way. */
export const searchWords = (s: string) => plain(s).split(/\s+/).filter(Boolean);

/** A country or bloc as it stands in a sentence: "the Netherlands", "France". */
export const article = (name: string) =>
  /^(United|European|Netherlands|Philippines|Czech Republic|Russian|Five Eyes|Bahamas|Isle of|Virgin Islands|[A-Z][a-z]+ Islands)/.test(
    name,
  )
    ? `the ${name}`
    : name;
