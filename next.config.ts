import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Keep the dev badge clear of the sidebar's bottom bar.
  devIndicators: { position: "bottom-right" },
  typescript: {
    // Cloud CI containers (e.g. Render) have strict memory ceilings; run `tsc --noEmit` locally before push.
    ignoreBuildErrors: process.env.CI === "true" || process.env.RENDER === "true",
  },
  experimental: {
    cpus: 1,
    memoryBasedWorkersCount: true,
    workerThreads: false,
    webpackMemoryOptimizations: true,
  },
  // Mastra and its runtimes (LibSQL, QuickJS, agent-browser) use Node-only
  // features, so they load with plain Node `require` instead of being bundled.
  serverExternalPackages: [
    "@mastra/core",
    "@mastra/memory",
    "@mastra/libsql",
    "@mastra/tavily",
    "@mastra/quickjs",
    "@mastra/agent-browser",
    "@libsql/client",
    "@tavily/core",
    "agent-browser",
    "quickjs-emscripten",
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
