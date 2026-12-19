import {loader} from 'fumadocs-core/source';
import {defineDocs} from 'fumadocs-mdx/macro';

// The repository's docs/ folder is the one source: the same Markdown files are
// read on GitHub and rendered at /docs (dir is relative to apps/home).
// - async: false compiles every page in full up front: the title that
//   remarkRepoDocs sets from the first heading (source.config.ts) is only in
//   the compiled page, not in the frontmatter-only head of an async one.
// - No processed Markdown: nothing reads getText('processed'), and its export
//   imports fumadocs-core from the compiled page, which lives under docs/ at
//   the repository root, where fumadocs-core does not resolve.
const docs = defineDocs({
  dir: '../../docs',
  docs: {async: false, postprocess: {includeProcessedMarkdown: false}},
});

// The docs/ folder as Fumadocs pages under /docs; the sidebar tree follows
// its folders.
export const source = loader({
  baseUrl: '/docs',
  source: docs.toFumadocsSource(),
});
