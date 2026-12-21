// Page title and description of a tool page, as search engines and link previews show them.
import type { CardData } from './card.ts';
import type { Code, Reach } from './types.ts';

export const productTitle = (card: CardData) =>
  card.kind === 'software'
    ? `${card.name}: owner, licence and legal reach`
    : `${card.name}: owner, data location and legal reach`;

const MAX_NAMED = 3;
/** Names the first few and counts the rest. */
const list = (names: string[]) =>
  names.length > MAX_NAMED
    ? `${names.slice(0, MAX_NAMED).join(', ')} and ${names.length - MAX_NAMED} more`
    : names.join(', ');

const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** The documented facts in short: who runs and owns the tool, where its data is, which laws reach it. */
export function productSummary(
  card: CardData,
  reaches: Reach[],
  countryName: (code: Code) => string,
  about?: string,
): string {
  const org = (o: { name: string; country?: Code }) => (o.country ? `${o.name} (${countryName(o.country)})` : o.name);
  const software = card.kind === 'software';
  const parts: string[] = [];

  const run = software ? 'Developed by' : 'Run by';
  const confirmed = card.owners.filter((o) => !o.presumed);
  const presumed = card.owners.filter((o) => o.presumed);
  const owners = [
    ...(confirmed.length > 0 ? [`owned by ${list(confirmed.map(org))}`] : []),
    ...(presumed.length > 0 ? [`presumably owned by ${list(presumed.map(org))}`] : []),
  ];
  parts.push(
    card.operator
      ? [`${run} ${org(card.operator)}`, ...owners].join(', ')
      : `${software ? 'Developer' : 'Operator'} not documented`,
  );

  if (software && card.selfhost) parts.push('Runs where you host it');
  else if (card.hosting.length === 0) parts.push('Data location not documented');
  else
    parts.push(
      `${card.choice ? 'You choose where data is stored:' : 'Data stored in'} ${list(card.hosting.map(countryName))}`,
    );

  // Left out, as there is no room here to explain them: laws that reach the tool only through an unconfirmed owner, and
  // those that reach the software's vendor but not the data.
  const laws = [
    ...new Set(reaches.filter((r) => !r.presumed && r.exposes !== 'software-supply').map((r) => r.lawShort)),
  ];
  if (laws.length > 0) parts.push(`Legal reach: ${list(laws)}`);

  // Facts first: search results cut a description off after about 160 characters.
  return [...parts, ...(about ? [about] : [])].map(sentence).join(' ');
}
