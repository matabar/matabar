import {createFromSource} from 'fumadocs-core/search/server';

import {source} from '@/lib/docs-source';

// Full-text search over the docs pages, served to Fumadocs' search dialog.
// The index is built once from the page source when the server first answers.
export const {GET} = createFromSource(source);
