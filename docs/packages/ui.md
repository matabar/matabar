# ui

The shadcn/ui components shared by the apps, imported as `@workspace/ui`. It
follows shadcn's [monorepo layout](https://ui.shadcn.com/docs/monorepo):
components in `src/components`, helpers in `src/lib`, the theme and Tailwind
setup in `src/styles/globals.css`, and a `components.json` so the shadcn CLI can
add components here. Commit scope: `ui`. The theme file becomes the one home of
the site's colour tokens and font stacks, which the planned docs read too; see
[Docs theme and navigation](../apps/docs-theme.md).

## Use it

An app lists `"@workspace/ui": "workspace:*"` in its `package.json` and imports
`@workspace/ui/components/<name>`, `@workspace/ui/lib/utils` and
`@workspace/ui/globals.css`. Bun workspaces (`apps/*`, `packages/*` in the root
`package.json`) link it; nothing is published. Next.js apps must list it in
`transpilePackages`.

## Add a component

Run the shadcn CLI from `packages/ui` through Bun (never Node):
`bunx --bun shadcn@latest add <component>`. Commit the generated file under
`src/components`. The CLI writes imports such as `@workspace/ui/lib/utils`;
change them to relative paths (`../lib/utils`), because the
`@nx/enforce-module-boundaries` lint rule forbids a project importing itself by
package name. The lockfile pins the `shadcn` package (the theme imports
`shadcn/tailwind.css`), but `bunx shadcn@latest` fetches the CLI itself fresh,
so review what it generates.

## Checks

Targets (`packages/ui/project.json`), run as `bun --bun nx run ui:<target>` and
by the `fmt`, `lint` and `typecheck` jobs of the PR checks:

- `fmt` runs `prettier --check` on the TypeScript and CSS files (settings in the
  root `.prettierrc.json`); `fmt-fix` formats in place.
- `lint` runs ESLint with the shared root `eslint.config.mjs`.
- `typecheck` runs `tsc --noEmit` against the shared root
  `tsconfig.common.json`.

TypeScript stays on 6.x until typescript-eslint supports 7 (Dependabot ignores
the major bump). Dependencies come from the root `bun.lock`; Dependabot covers
this workspace.
