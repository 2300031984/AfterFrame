import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  async redirects() {
    return ["/studio", "/studio/screenshotstudio"].map(source => ({
      source, destination: "/imagestudio/screenshotstudio", permanent: true,
    }));
  },
};

export default nextConfig;
