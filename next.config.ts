import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Up to 4 MB of images in "paste post link"; Vercel cuts requests at 4.5 MB.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default withSerwist(nextConfig);
