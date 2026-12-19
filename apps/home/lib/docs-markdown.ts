import {readdirSync} from 'node:fs';
import path from 'node:path';

import type {Nodes, Root} from 'mdast';

// The repository and the folders the docs live in. Fumadocs runs this plugin
// with the home app as the working directory (the Nx targets and the image
// build both run `next` from apps/home), so the repository root is two levels
// up.
const GITHUB_BLOB = 'https://github.com/matabar/matabar/blob/main/';
const DOCS_BASE = '/docs';
const repoRoot = path.resolve(process.cwd(), '../..');
const docsRoot = path.join(repoRoot, 'docs');

/**
 * The page title of a docs/ Markdown file: its first `#` heading, as plain
 * text (inline code marks dropped). Every file starts with one; the docs carry
 * no frontmatter, so they read the same on GitHub.
 */
export function titleOf(markdown: string): string | undefined {
  const heading = /^# (.+)$/m.exec(markdown);
  return heading?.[1]?.replaceAll('`', '').trim();
}

/**
 * The /docs URL of a Markdown file under docs/, or undefined for any other
 * file. `index.md` is its folder's page, as in Fumadocs' own routing.
 */
export function docsUrl(file: string): string | undefined {
  const relative = path.relative(docsRoot, file);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return undefined;
  if (!relative.endsWith('.md')) return undefined;
  const parts = relative.slice(0, -'.md'.length).split(path.sep);
  if (parts.at(-1) === 'index') parts.pop();
  return [DOCS_BASE, ...parts].join('/');
}

/**
 * The /docs URL of every Markdown file under docs/, sorted. The sitemap lists
 * them, so a new docs page is in the sitemap as soon as its file exists.
 */
export function docsPages(): string[] {
  const pages: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
        continue;
      }
      const url = docsUrl(file);
      if (url) pages.push(url);
    }
  };
  walk(docsRoot);
  return pages.sort();
}

/**
 * Rewrite one link target, written relative to the Markdown file `from` (the
 * form that works on GitHub), into the form that works on the site: a page of
 * the docs becomes its /docs URL, and any other repository file its GitHub
 * page. Absolute URLs, site paths and same-page anchors are left alone.
 */
export function rewriteHref(href: string, from: string): string {
  if (/^[a-z][a-z\d+.-]*:/i.test(href)) return href;
  if (href.startsWith('#') || href.startsWith('/')) return href;
  const hashAt = href.indexOf('#');
  const target = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : href.slice(hashAt);
  const resolved = path.resolve(path.dirname(from), target);
  const page = docsUrl(resolved);
  if (page) return page + hash;
  const inRepo = path.relative(repoRoot, resolved).split(path.sep).join('/');
  const trailing = target.endsWith('/') ? '/' : '';
  return GITHUB_BLOB + inRepo + trailing + hash;
}

/**
 * The parts of the VFile that remarkRepoDocs reads and writes. `data` is the
 * VFile's data map, where Fumadocs MDX keeps the frontmatter it exports; vfile
 * is not a dependency of the app, so its type is not named here.
 */
type DocsFile = {path?: string; value?: unknown; data?: object};
type DocsData = {frontmatter?: Record<string, unknown>};

/**
 * A remark plugin for the docs/ Markdown: the page title comes from titleOf
 * (set as the frontmatter `title`, which Fumadocs MDX exports and renders
 * itself), the first `#` heading is removed from the body, and relative links
 * are rewritten by rewriteHref.
 */
export function remarkRepoDocs() {
  return (tree: Root, file: DocsFile) => {
    if (file.data) {
      const data = file.data as DocsData;
      const frontmatter = (data.frontmatter ??= {});
      const title = titleOf(String(file.value ?? ''));
      if (title && frontmatter.title === undefined) frontmatter.title = title;
    }
    const index = tree.children.findIndex(
      node => node.type === 'heading' && node.depth === 1,
    );
    if (index !== -1) tree.children.splice(index, 1);
    const from = file.path;
    if (!from) return;
    const visit = (node: Nodes) => {
      if (node.type === 'link' || node.type === 'definition') {
        node.url = rewriteHref(node.url, from);
      }
      if ('children' in node) node.children.forEach(visit);
    };
    visit(tree);
  };
}
