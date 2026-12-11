import type { NextConfig } from "next";

const config: NextConfig = {
  output: process.env.ANALYTICS_STANDALONE_BUILD === "true" ? "standalone" : undefined,
  trailingSlash: true,
  poweredByHeader: false,
};

export default config;
