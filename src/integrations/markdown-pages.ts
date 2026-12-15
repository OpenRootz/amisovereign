// Writes the markdown version of every built page next to it (see src/lib/markdown.ts). Pages that already have one
// from an endpoint (the directory at /index.md) keep it. Fails the build when a markdown page is longer than agents
// can read in one go (MARKDOWN_LIMIT).
import type { AstroIntegration } from 'astro';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { htmlToMarkdown, MARKDOWN_LIMIT, markdownPath } from '../lib/markdown.ts';

async function files(dir: string, match: (name: string) => boolean): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries.filter((e) => e.isFile() && match(e.name)).map((e) => join(e.parentPath, e.name));
}

export function markdownPages(): AstroIntegration {
  return {
    name: 'markdown-pages',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        let written = 0;
        for (const file of await files(root, (n) => n === 'index.html')) {
          const pagePath = `/${relative(root, file).split(sep).slice(0, -1).join('/')}/`.replace(/^\/\/$/, '/');
          const target = join(root, markdownPath(pagePath));
          if (existsSync(target)) continue;
          const md = htmlToMarkdown(await readFile(file, 'utf8'));
          if (md === undefined) continue;
          await writeFile(target, md);
          written++;
        }
        logger.info(`${written} markdown pages written`);
        const tooLong: string[] = [];
        for (const file of await files(root, (n) => n.endsWith('.md'))) {
          const length = (await readFile(file, 'utf8')).length;
          if (length > MARKDOWN_LIMIT) tooLong.push(`/${relative(root, file).split(sep).join('/')} (${length})`);
        }
        if (tooLong.length > 0)
          throw new Error(`markdown pages longer than ${MARKDOWN_LIMIT} characters: ${tooLong.join(', ')}`);
      },
    },
  };
}
