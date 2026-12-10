import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Leitura do PDF do cardápio: carregado direto do node_modules no servidor.
  serverExternalPackages: ["unpdf"],
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
