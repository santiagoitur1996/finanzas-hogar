import type { NextConfig } from "next";

// cacheComponents desactivado: toda la app es dinámica y por usuario (ver docs/PROGRESS.md).
const nextConfig: NextConfig = {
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
