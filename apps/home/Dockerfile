# Build context: the repository root (the build reads the root workspace files and docs/).
#   docker build -f apps/home/Dockerfile -t home .
# Bun runs both the build and the server; there is no Node in either stage.
# The Bun tag equals the Bun of the dev shell (flake.lock); apps/home/scripts/check-bun-tag.sh
# fails the `image` check on a difference, and Dependabot does not bump it.
FROM oven/bun:1.4.5-slim AS build
WORKDIR /app
COPY package.json bun.lock tsconfig.common.json ./
COPY apps/home/package.json apps/home/package.json
RUN bun install --frozen-lockfile --ignore-scripts --filter home
COPY apps/home apps/home
# The Markdown that /docs renders (apps/home/lib/docs-source.ts reads ../../docs).
COPY docs docs
RUN cd apps/home && bun --bun run next build

FROM oven/bun:1.4.5-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1
# The standalone output keeps the workspace layout: server.js is in apps/home.
COPY --from=build --chown=bun:bun /app/apps/home/.next/standalone ./
COPY --from=build --chown=bun:bun /app/apps/home/.next/static apps/home/.next/static
USER bun
EXPOSE 8080
CMD ["bun", "--bun", "apps/home/server.js"]
