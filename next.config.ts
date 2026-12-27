import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Native and legacy CommonJS packages that must not be bundled by the server build.
  serverExternalPackages: ['sharp', 'potrace', 'svg2ttf'],
  // sharp resolves its native binary at runtime, so file tracing cannot see it.
  outputFileTracingIncludes: {
    '/api/process': ['node_modules/@img/**/*'],
  },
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
