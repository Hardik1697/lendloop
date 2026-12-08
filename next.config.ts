import type { NextConfig } from "next";

// Pages read live data from Convex in the browser, so Next's server caching features are off.
const nextConfig: NextConfig = { devIndicators: false };

export default nextConfig;
