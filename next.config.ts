import type { NextConfig } from "next";

// cacheComponents desactivado: toda la app es dinámica y por usuario (ver docs/PROGRESS.md).
const nextConfig: NextConfig = {
  // Importación de estados de cuenta: hasta 5,000 filas ya normalizadas por el navegador.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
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
