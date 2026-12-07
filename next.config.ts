import type { NextConfig } from "next";

const basePath = process.env.NEXT_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  basePath: basePath || undefined,
  reactStrictMode: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
