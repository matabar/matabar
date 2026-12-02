import path from "node:path"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, run by Bun in the container.
  output: "standalone",
  // Trace files from the workspace root so @workspace/ui is included.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: ["@workspace/ui"],
  // Image optimisation needs sharp (a native module); the page has no images.
  images: { unoptimized: true },
  poweredByHeader: false,
}

export default nextConfig
