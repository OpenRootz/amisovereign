// Country flags (SVG from flag-icons, so they render on every OS). Served as cached files, never inlined:
// inlined data URIs repeat the same flag on every card and bloat the client bundle.
const FLAGS = import.meta.glob<string>('/node_modules/flag-icons/flags/4x3/*.svg', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
});

export const flagUrl = (code: string): string | undefined =>
  FLAGS[`/node_modules/flag-icons/flags/4x3/${code.toLowerCase()}.svg`];
