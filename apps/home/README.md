# home

The site for `matabar.online`: a Next.js app built with shadcn/ui (`@workspace/ui`) and run by Bun in a container, with no Node anywhere. Commit scope: `home`.

`matabar.online` is **still served from GitHub Pages** until phase 2 of [#64](https://github.com/matabar/matabar/issues/64). Until then this app is a build and a container image only; the app runs as the Cloud Run service `home` (europe-west4) and, once its domain mapping is applied, answers on the preview address `home.matabar.online` ([#65](https://github.com/matabar/matabar/issues/65)).

## Layout

- `app/`: the App Router routes and `globals.css` (the shadcn theme tokens set to the page's terminal colours).
- `tests/`: `bun test` tests.
- `next.config.ts`: `output: "standalone"`, a permanent redirect from `www.matabar.online` to the apex (host match, path and query kept; `image-smoke.sh` checks it), `@workspace/ui` transpiled, image optimisation off (it needs `sharp`, a native module, and the page has no images).
- `Dockerfile`: two Bun stages (`oven/bun:1.4.0-slim`, the same Bun as the root `.tool-versions`); the build context is the repository root. The image listens on `PORT` (8080) and runs as the non-root `bun` user.
- `legacy/index.html`: the frozen static page that GitHub Pages still serves. Phase 2 deletes it, the `pages` workflow and the `build-pages` target.
- `scripts/image-smoke.sh`: what the `image` target runs.

## Develop

From the repository root, after `bun install --frozen-lockfile --ignore-scripts`:

```bash
bun --bun nx run home:build        # production build
cd apps/home && bun --bun run next dev
```

Always run Next.js with `bun --bun` (or through Nx): without `--bun` the `#!/usr/bin/env node` shebang would look for a real Node.

## Checks

Nx targets (`apps/home/project.json`), run in jobs with read-only permissions and no cloud credentials. See the root [README](../../README.md#nx-and-pull-request-checks) for affected detection and the aggregate `ci` check.

| Target | Job | What it does |
| --- | --- | --- |
| `lint` | `lint` | ESLint with the shared root config and the Next.js rules |
| `typecheck` | `typecheck` | `next typegen`, then `tsc --noEmit` |
| `test` | `test` | `bun test`: the page renders, every internal link points to an existing route |
| `build` | `build` | `next build` (standalone output) |
| `image` | `image` | builds the container, starts it, requests `/`, and fails if the image holds a `node` that is not the symlink to Bun (needs Docker) |
| `links-external` | `links` (advisory) | lychee over the prerendered HTML; never fails the job |

These replace the old `html` and `links` targets: the HTML is now generated, so html-validate has nothing hand-written to check, and internal links are covered by `test`. Lychee is pinned in `apps/home/.tool-versions` (install with `mise run install`); bun is the root pin. The base image tag in `Dockerfile` is bumped by Dependabot (`docker` ecosystem); bump `.tool-versions` with it.

Why no Node, and what was proven: Next.js 16 builds and serves in production mode on Bun 1.4 in this image. The only `node` in the image is the symlink to `bun` that the official Bun image ships for scripts with a node shebang. The `image` job keeps proving it.

## Deploy

`.github/workflows/deploy-home.yml` deploys on every push to `main` that changes the app, `packages/ui`, the root `package.json`, `bun.lock` or `tsconfig.common.json` (not `legacy/` or this README), and on manual dispatch from the Actions tab (use it for the first deploy and to redeploy; run it from `main`, a dispatch from another branch is skipped). It builds the image from the Dockerfile, pushes it to Artifact Registry tagged with the commit SHA, and deploys it as a new Cloud Run revision of the service `home` in `europe-west4`. All of it uses published, SHA-pinned actions (`google-github-actions/auth`, `docker/login-action`, `docker/setup-buildx-action`, `docker/build-push-action`, `google-github-actions/deploy-cloudrun`) with no custom code and no Nx, so the job holds credentials but runs no repository code beyond the Docker build.

- **No long-lived keys.** The job authenticates with Workload Identity Federation as the service account `github-deploy-home` (repository variables `WIF_DEPLOY_PROVIDER` and `WIF_DEPLOY_SERVICE_ACCOUNT`). Google trusts only tokens from `refs/heads/main` whose workflow is exactly `.github/workflows/deploy-home.yml`; renaming the file means applying `infra/modules/gcp/github-wif` again. The service account can push to one repository and deploy one service, nothing else.
- **No approval gate.** Unlike infrastructure applies, a deploy does not wait for the `production` environment: a merge to `main` is the approval.
- **Who owns the image.** OpenTofu creates the service with a placeholder image and ignores later image changes; this workflow sets the image (see [`infra/README.md`](../../infra/README.md#cloud-run-service-home)). To roll back, re-run the workflow on an older commit from the Actions tab, or deploy an older image tag with `gcloud run deploy`.
- The workflow never uses `pull_request_target`, and it runs only in this repository on `main`.

## Legacy page on GitHub Pages

The `pages` workflow (`.github/workflows/pages.yml`) publishes `apps/home/legacy/` to GitHub Pages on every push to `main` that changes it or the workflow, and on manual dispatch. It runs `nx run home:build-pages` and uploads `apps/home/dist`. The custom domain and HTTPS setting are managed by the GitHub unit and the DNS records by the DNS unit, both under [`infra/`](../../infra/README.md).
