import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: __dirname }, // the repo root has its own lockfile (the agent); this app stands alone
};

export default nextConfig;
