import {DocsLayout} from 'fumadocs-ui/layouts/docs';
import {RootProvider} from 'fumadocs-ui/provider/next';

import {source} from '@/lib/docs-source';

// The documentation at /docs, rendered from the repository's docs/ folder.
// The root layout provides the theme (next-themes), so Fumadocs' own theme
// provider is off; its theme switch changes that same shared theme, as the
// switch in the site header does. Search uses the default dialog, which asks
// /api/search (app/api/search/route.ts).
export default function Layout({children}: {children: React.ReactNode}) {
  return (
    <RootProvider theme={{enabled: false}}>
      <DocsLayout
        tree={source.getPageTree()}
        nav={{title: <span className="font-mono">$ matabar.online</span>}}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
