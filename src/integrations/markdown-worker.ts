// One thread of markdown-pages.ts: converts its share of the built pages and reports how many it wrote.
import { readFile, writeFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { htmlToMarkdown } from '../lib/markdown.ts';

let written = 0;
for (const { file, target } of workerData as Array<{ file: string; target: string }>) {
  const md = htmlToMarkdown(await readFile(file, 'utf8'));
  if (md === undefined) continue;
  await writeFile(target, md);
  written++;
}
parentPort!.postMessage(written);
