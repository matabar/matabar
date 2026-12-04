import {DocsLayout} from 'fumadocs-ui/layouts/docs';
import {RootProvider} from 'fumadocs-ui/provider/next';

import {source} from '@/lib/docs-source';

// The documentation at /docs, rendered from the repository's docs/ folder.
// The root layout already provides the theme (next-themes), so Fumadocs' own
// theme provider is off; search is added in a later change.
export default function Layout({children}: {children: React.ReactNode}) {
  return (
    <RootProvider theme={{enabled: false}} search={{enabled: false}}>
      <DocsLayout tree={source.getPageTree()} nav={{title: '$ matabar.online'}}>
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
