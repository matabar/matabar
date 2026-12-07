// Fails when a static page ships more client JavaScript than its budget.
// Run after `next build`, from apps/home. For each route it adds up the
// gzipped size of the chunks every page loads (`rootMainFiles` in the route's
// build manifest: React and the Next.js client) and of the chunks its client
// components need (the route's `entryJSFiles` in its client reference
// manifest). The legacy `polyfillFiles` are left out: browsers that run
// modules never fetch them. See docs/apps/home.md, "JavaScript budget".
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';

// Gzipped bytes per page. The floor is React and the Next.js client (about
// 132 kB, measured December 2026); the site's own client code (theme
// provider, the Radix dropdown menu and avatar behind the theme switch) adds
// about 51 kB (183 kB measured), so a new client component or dependency on
// these pages shows up here.
const budget = 190_000;
const routes = {
  '/': '(site)',
  '/privacy': '(site)/privacy',
  '/terms': '(site)/terms',
};
const app = join('.next', 'server', 'app');

/** Gzipped size of one chunk, given its path relative to `.next/`. */
function gz(file: string): number {
  return gzipSync(readFileSync(join('.next', file)), {level: 9}).length;
}

/** The client reference manifest, a script that fills `__RSC_MANIFEST`. */
function entryFiles(dir: string): Record<string, string[]> {
  const holder = {
    __RSC_MANIFEST: {} as Record<
      string,
      {entryJSFiles: Record<string, string[]>}
    >,
  };
  new Function(
    'globalThis',
    readFileSync(join(app, dir, 'page_client-reference-manifest.js'), 'utf8'),
  )(holder);
  return Object.values(holder.__RSC_MANIFEST)[0]!.entryJSFiles;
}

let failed = false;
for (const [route, dir] of Object.entries(routes)) {
  const {rootMainFiles} = JSON.parse(
    readFileSync(join(app, dir, 'page', 'build-manifest.json'), 'utf8'),
  ) as {rootMainFiles: string[]};
  const key = `[project]/apps/home/app/${dir}/page`;
  const files = entryFiles(dir)[key];
  if (!files) throw new Error(`${route}: no entryJSFiles for ${key}`);
  const chunks = new Set([...rootMainFiles, ...files]);
  const total = [...chunks].reduce((sum, f) => sum + gz(f), 0);
  const ok = total <= budget;
  failed ||= !ok;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${route}: ${chunks.size} chunks, ${total} B gzipped (budget ${budget} B)`,
  );
}
process.exit(failed ? 1 : 0);
