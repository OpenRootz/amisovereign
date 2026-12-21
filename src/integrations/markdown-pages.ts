// Writes the markdown version of every built page next to it (see src/lib/markdown.ts). Pages that already have one
// from an endpoint (the directory at /index.md) keep it. Fails the build when a markdown page is longer than agents
// can read in one go (MARKDOWN_LIMIT).
import type { AstroIntegration } from 'astro';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { MARKDOWN_LIMIT, markdownPath } from '../lib/markdown.ts';

async function files(dir: string, match: (name: string) => boolean): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries.filter((e) => e.isFile() && match(e.name)).map((e) => join(e.parentPath, e.name));
}

/** Pages converted per thread: fewer are not worth starting one. */
const PER_THREAD = 200;
const MAX_THREADS = 8;

/** Converts the pages in several threads and returns how many markdown pages were written. */
async function convert(jobs: Array<{ file: string; target: string }>): Promise<number> {
  const threads = Math.max(1, Math.min(MAX_THREADS, availableParallelism() - 1, Math.ceil(jobs.length / PER_THREAD)));
  const written = await Promise.all(
    Array.from({ length: threads }, (_, i) => {
      // Every n-th page, so that long pages, which stand together, are spread over the threads.
      const workerData = jobs.filter((_, k) => k % threads === i);
      return new Promise<number>((resolve, reject) => {
        const worker = new Worker(new URL('./markdown-worker.ts', import.meta.url), { workerData });
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', (code) => reject(new Error(`markdown worker stopped early (exit code ${code})`)));
      });
    }),
  );
  return written.reduce((sum, n) => sum + n, 0);
}

export function markdownPages(): AstroIntegration {
  return {
    name: 'markdown-pages',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const jobs: Array<{ file: string; target: string }> = [];
        for (const file of await files(root, (n) => n === 'index.html')) {
          const pagePath = `/${relative(root, file).split(sep).slice(0, -1).join('/')}/`.replace(/^\/\/$/, '/');
          const target = join(root, markdownPath(pagePath));
          if (!existsSync(target)) jobs.push({ file, target });
        }
        logger.info(`${await convert(jobs)} markdown pages written`);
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
