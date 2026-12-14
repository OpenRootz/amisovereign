/** JSON safe to inline inside <script type="application/json">. */
export const inlineJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
