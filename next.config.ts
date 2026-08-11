import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { remotePatterns: [{ protocol: "https", hostname: "navidrome.exemplo.com" }] },
};

export default nextConfig;
