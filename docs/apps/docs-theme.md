# Docs theme and navigation

A decision of the `home` app: how the planned Fumadocs documentation, served by
`home` at `/docs`, shares the theme, fonts, navigation and hosting of
`matabar.online`. Decided on
[#189](https://github.com/matabar/matabar/issues/189) (December 2026); the
implementation issues ([#183](https://github.com/matabar/matabar/issues/183),
[#188](https://github.com/matabar/matabar/issues/188),
[#190](https://github.com/matabar/matabar/issues/190) and the docs migration,
[#207](https://github.com/matabar/matabar/issues/207)) follow it. The dark mode
and tokens of #183 and the `/docs` route (see [home, Docs](home.md#docs)) are
built; the rest of this page is the target.

## Evidence

A throwaway prototype added Fumadocs UI and Core 16.19.10 and fumadocs-mdx
15.6.5 to `apps/home` (Next.js 16.4.6 with Turbopack, Tailwind CSS 4.3, React
19.3). `next build` passed, the `/docs` pages were prerendered as static HTML,
and Fumadocs' shadcn preset took the site's colours with no extra CSS. Check the
Fumadocs theming docs again at implementation time, since its versions move
quickly.

## Decisions

| Topic      | Decision                                                                      |
| ---------- | ----------------------------------------------------------------------------- |
| Dark mode  | A `.dark` class on `<html>`, following the system by default                  |
| Toggle     | A light, dark and system switch on the site and in the docs                   |
| Tokens     | One shadcn token set in `apps/home/app/globals.css`, read by Fumadocs' preset |
| Fonts      | Mono for brand, headings, nav, code and labels; system sans prose             |
| Navigation | One brand mark and link list for the site header and Fumadocs' nav            |
| Hosting    | A `/docs` route inside `apps/home`                                            |

### Dark mode and toggle

The site switches with a `.dark` class on `<html>`, set by `next-themes` through
Fumadocs' `RootProvider` in the root layout (`attribute: class`, default
`system`). The `prefers-color-scheme` media query in `apps/home/app/globals.css`
goes, and so does its `color-scheme: light dark` line: `next-themes` sets
`color-scheme` from the chosen theme, so native controls and scrollbars follow
the switch. Visitors get a light, dark and system switch in the site header and
in the docs sidebar; the default stays the system setting. Fumadocs'
`RootProvider` toggles the theme on the `d` key by default; it is turned off
(`theme.hotKey: false`), so a stray key press does not change the theme.

Status: [#183](https://github.com/matabar/matabar/issues/183) sets the class
with `next-themes`' own `ThemeProvider` in the root layout and removes the media
query. The `/docs` route keeps that root provider: it mounts Fumadocs'
`RootProvider` only inside `app/docs/layout.tsx`, with its own theme provider
off (so `theme.hotKey` does not apply) and the docs theme switch off. Whether
Fumadocs' provider moves to the root layout is decided with the switch, which
comes with the site header of
[#188](https://github.com/matabar/matabar/issues/188) for the site and the docs
together; until then both always follow the system.

Why: Fumadocs, the theme file in `apps/home/app/globals.css` and shadcn's
`dark:` variants all key on the class, so one mechanism serves site and docs. In
the prototype the class alone made the shadcn dark tokens apply, which gave the
"Continue with Google" button dark text on green (the contrast failure of #183).

Costs: `next-themes` adds one small inline script to `<head>` and `<html>` needs
`suppressHydrationWarning`. The site's CSP covers the script; see
[Security headers](home.md#security-headers).

Rejected: keeping the media query and turning Fumadocs' theme off. Every
Fumadocs and shadcn dark style would need a second definition, and no toggle is
possible.

### Tokens

`apps/home/app/globals.css` holds every shadcn token, light in `:root` and dark
in `.dark`, with the site's values in both schemes, including the `--sidebar-*`
tokens (the prototype's docs sidebar was still stock shadcn grey); the Fumadocs
imports below the theme override none of it. Done in
[#183](https://github.com/matabar/matabar/issues/183), which set the
contrast-checked values and a test that guards them (see [home](home.md),
"Components and theme"). The docs import Fumadocs' `fumadocs-ui/css/shadcn.css`
preset, which maps each `--color-fd-*` token to the shadcn token of the same
name, so the docs follow the site with no second copy.

Rejected: a hand-written `--color-fd-*` map (a second copy of the palette) and a
stock Fumadocs preset (the docs would not look like the site).

### Fonts

Monospace stays for the brand mark, headings, navigation, code and small UI
labels. Paragraph text uses a system sans stack on the site and in the docs
alike, as #190 describes. Both stacks live in the one theme file,
`apps/home/app/globals.css`, (`--font-sans` and `--font-mono`); the base layer
sets the body in sans and every `h1` to `h4` in `--font-heading`, which is the
mono stack, and the brand mark, header, prompt lines and the "last updated" line
add the `font-mono` utility. No web font is downloaded.

Rejected: all monospace (dense for long docs and legal text) and sans in the
docs only (the docs would look like another site).

### Navigation

The brand mark (`$ matabar.online`) and the list of top-level links live in one
shared module. The site header of #188 renders them, and the docs pass the same
mark as Fumadocs' `nav.title` and the same list as its `links`. The docs keep
Fumadocs' own sidebar, search and mobile drawer. The site header gets a **Docs**
link.

Rejected: turning Fumadocs' nav off and rendering the site header above
`DocsLayout`, which fights its sidebar and mobile drawer.

### Hosting

The docs are a `/docs` route in `apps/home`: content read from the repository's
`docs/` folder (kept there as the one source, which GitHub also renders, instead
of a copy under `apps/home/content/docs`), a `docs` layout with Fumadocs'
`DocsLayout`, and its search route under `app/api/`. One Cloud Run service, one
deploy, one set of security headers (#194) and one `robots.ts` and `sitemap.ts`
([#187](https://github.com/matabar/matabar/issues/187)), which lists the docs
pages read from the Markdown files under `docs/` (`docsPages` in
`lib/docs-markdown.ts`).

Costs: the `home` image grows by the Fumadocs and MDX dependencies, and a docs
change redeploys the site.

Rejected: a separate `apps/docs` proxied at `/docs` (two services and deploys,
and a proxy hop) and a `docs.matabar.online` subdomain (a new Cloud Run service,
domain mapping, DNS records, deploy identity, security headers and sitemap, and
the theme choice would not carry across origins).
