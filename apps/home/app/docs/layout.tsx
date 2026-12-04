import {DocsLayout} from 'fumadocs-ui/layouts/docs';
import {RootProvider} from 'fumadocs-ui/provider/next';

import {source} from '@/lib/docs-source';

// The documentation at /docs, rendered from the repository's docs/ folder.
// The root layout provides the theme (next-themes), so Fumadocs' own theme
// provider is off. Its theme switch is off too: a choice made there would be
// saved for the whole site, which has no switch to undo it until the site
// header of #188 brings one. Search uses the default
// dialog, which asks /api/search (app/api/search/route.ts).
export default function Layout({children}: {children: React.ReactNode}) {
  return (
    <RootProvider theme={{enabled: false}}>
      <DocsLayout
        tree={source.getPageTree()}
        nav={{title: '$ matabar.online'}}
        themeSwitch={{enabled: false}}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
