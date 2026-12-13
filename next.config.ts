import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Flyer de até 4 MB no "colar link de post"; a Vercel corta em 4,5 MB.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default withSerwist(nextConfig);
