/** @type {import('prettier').Config} */
export default {
  printWidth: 120,
  singleQuote: true,
  plugins: ['prettier-plugin-astro'],
  overrides: [
    { files: '*.astro', options: { parser: 'astro' } },
    // Facts: double quotes, and one-line entries and lists stay on one line however long they are.
    { files: ['data/**/*.yaml', 'examples/*.yaml'], options: { singleQuote: false, printWidth: 10000 } },
    // Keep the code samples in the docs as written.
    { files: '*.md', options: { embeddedLanguageFormatting: 'off' } },
  ],
};
