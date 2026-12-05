# ui

The shadcn/ui components shared by the apps, imported as `@workspace/ui`. It
follows shadcn's [monorepo layout](https://ui.shadcn.com/docs/monorepo):
components in `src/components`, helpers in `src/lib`, the theme and Tailwind
setup in `src/styles/globals.css`, and a `components.json` so the shadcn CLI can
add components here. Commit scope: `ui`. The theme file is the one home of the
site's colour tokens, which the planned docs read too; see
[Docs theme and navigation](../apps/docs-theme.md).

## Theme

Every colour token has a light value in `:root` and a dark value in `.dark`; the
dark set applies when an ancestor carries the `dark` class (the `home` layout
sets it on `<html>` from the system preference), and so do Tailwind's `dark:`
variants. The values are the site's terminal palette: green on paper in light
mode, green on near-black in dark mode. Text pairs reach WCAG 2.2 AA (4.5:1) and
the input boundary and the focus ring 3:1 in both schemes, including the
Button's primary and destructive variants at rest and on hover.
`tests/contrast.test.ts` computes those ratios from the theme file and fails
when a token change drops one below its minimum; add a pair there when a
component draws text on a new token. Keyboard focus is one global rule:
`:focus-visible` draws a 2px `--ring` outline (the brand green) offset 2px, for
links, buttons and form controls alike, and shows only for keyboard focus. The
Button adds no ring of its own. The font stacks belong to
[#190](https://github.com/matabar/matabar/issues/190), and the chart tokens are
stock shadcn (no chart is drawn).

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
by the `fmt`, `lint`, `typecheck` and `test` jobs of the PR checks:

- `fmt` runs `prettier --check` on the TypeScript and CSS files (settings in the
  root `.prettierrc.json`); `fmt-fix` formats in place.
- `lint` runs ESLint with the shared root `eslint.config.mjs`.
- `typecheck` runs `tsc --noEmit` against the shared root
  `tsconfig.common.json`.
- `test` runs `bun test` on `tests/`: the contrast guard of the theme tokens
  (see Theme).

TypeScript stays on 6.x until typescript-eslint supports 7 (Dependabot ignores
the major bump). Dependencies come from the root `bun.lock`; Dependabot covers
this workspace.
