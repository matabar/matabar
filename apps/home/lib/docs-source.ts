import {loader} from 'fumadocs-core/source';

import {docs} from '@/.source/server';

// The docs/ folder as Fumadocs pages under /docs; the sidebar tree follows
// its folders.
export const source = loader({
  baseUrl: '/docs',
  source: docs.toFumadocsSource(),
});
