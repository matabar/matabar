import {defineConfig} from 'fumadocs-mdx/config';

import {remarkRepoDocs} from './lib/docs-markdown';

// The global options of Fumadocs MDX; the docs collection itself is declared
// with the macro API in lib/docs-source.ts. The docs/ Markdown is plain .md
// with no frontmatter (markdownlint and Prettier check it, and GitHub reads
// it), so remarkRepoDocs takes the title from the first heading and rewrites
// relative links for the site; see lib/docs-markdown.ts.
export default defineConfig({
  mdxOptions: {
    remarkPlugins: [remarkRepoDocs],
  },
});
