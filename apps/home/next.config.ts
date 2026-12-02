import path from "node:path"
import type { NextConfig } from "next"

// www.matabar.online is served by the same Cloud Run service (a second domain
// mapping) and sent to the apex here, keeping path and query.
const wwwRedirect = {
  source: "/:path*",
  has: [{ type: "host" as const, value: "www.matabar.online" }],
  destination: "https://matabar.online/:path*",
  permanent: true,
}

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, run by Bun in the container.
  output: "standalone",
  // Trace files from the workspace root so @workspace/ui is included.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: ["@workspace/ui"],
  // Image optimisation needs sharp (a native module); the page has no images.
  images: { unoptimized: true },
  poweredByHeader: false,
  redirects: async () => [wwwRedirect],
}

export default nextConfig
