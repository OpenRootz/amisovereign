// The tools a visitor uses. Read from a link or from this browser's storage, and saved there only when
// they ask for it. Nothing here makes a request. In links the list stands after the `#`, which browsers never send
// to a server: not with the page, and not as the referrer.

export interface ToolList {
  /** Product ids, each once, in the order added. An id may have left the directory since. */
  tools: string[];
}

/** Local storage key; the privacy page names it. */
export const TOOLS_KEY = 'amisovereign.tools';

const PARAM = 'tools';
const ID = /^[a-z0-9][a-z0-9-]*$/;

/** Links and storage can hold anything: keeps what can be a product id, each once. */
const clean = (ids: unknown[]): ToolList => ({
  tools: [...new Set(ids.filter((id): id is string => typeof id === 'string' && ID.test(id)))],
});

/** The list in an address fragment ("#tools=slack,trello"), or null if it holds none. */
export function toolsFromHash(hash: string): ToolList | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get(PARAM);
  return value === null ? null : clean(value.split(','));
}

export const toolsToHash = (list: ToolList) => `#${PARAM}=${list.tools.join(',')}`;

/** The list saved in this browser, or null if there is none or storage is off. */
export function loadTools(): ToolList | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(TOOLS_KEY) ?? 'null');
    const tools = (saved as { tools?: unknown } | null)?.tools;
    return Array.isArray(tools) ? clean(tools) : null;
  } catch {
    return null;
  }
}

/** Saves the list in this browser. False if storage is off or full. */
export function saveTools(list: ToolList): boolean {
  try {
    localStorage.setItem(TOOLS_KEY, JSON.stringify({ tools: list.tools }));
    return true;
  } catch {
    return false;
  }
}

export function deleteTools() {
  try {
    localStorage.removeItem(TOOLS_KEY);
  } catch {
    /* storage is off: nothing was saved */
  }
}

/** The same tools, in any order? */
export const sameTools = (a: ToolList, b: ToolList) =>
  a.tools.length === b.tools.length && new Set(a.tools).isSubsetOf(new Set(b.tools));
