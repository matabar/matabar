# home

The site for `matabar.online`: a Next.js app built with shadcn/ui
(`@workspace/ui`) and run by Bun in a container on Cloud Run. Commit scope:
`home`.

```bash
bun --bun nx run home:build        # production build
cd apps/home && bun --bun run next dev
```

Layout, sign-in, checks, deploy and roll back are documented in
[docs/apps/home.md](../../docs/apps/home.md).
