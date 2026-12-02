# Build context: the repository root (the app imports packages/ui and packages/auth).
#   docker build -f apps/home/Dockerfile -t home .
# Bun runs both the build and the server; there is no Node in either stage.
# Keep the Bun tag in step with the root .tool-versions.
FROM oven/bun:1.4.5-slim AS build
WORKDIR /app
COPY package.json bun.lock tsconfig.common.json ./
COPY apps/home/package.json apps/home/package.json
COPY packages/ui/package.json packages/ui/package.json
COPY packages/auth/package.json packages/auth/package.json
RUN bun install --frozen-lockfile --ignore-scripts --filter home
COPY apps/home apps/home
COPY packages/ui packages/ui
COPY packages/auth packages/auth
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
