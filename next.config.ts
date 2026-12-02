import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typescript: {
    // Kept false so a type error fails the production build.
    ignoreBuildErrors: false,
  },
  eslint: {
    // Lint runs as its own step in `npm run verify` and in CI.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
