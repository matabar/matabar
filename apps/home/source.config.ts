import {defineConfig, defineDocs} from 'fumadocs-mdx/config';
import {pageSchema} from 'fumadocs-core/source/schema';

import {remarkRepoDocs, titleOf} from './lib/docs-markdown';

// The repository's docs/ folder is the one source: the same Markdown files are
// read on GitHub and rendered at /docs. They are plain .md with no frontmatter
// (markdownlint and Prettier check them), so the title comes from the first
// heading and relative links are rewritten for the site; see
// lib/docs-markdown.ts.
export const docs = defineDocs({
  dir: '../../docs',
  docs: {
    schema: ({source}) =>
      pageSchema.extend({
        title: pageSchema.shape.title.default(titleOf(source) ?? ''),
      }),
  },
});

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [remarkRepoDocs],
  },
});
