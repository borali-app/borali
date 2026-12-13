import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Flyer de até 5 MB anexado no "colar link de post".
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default withSerwist(nextConfig);
