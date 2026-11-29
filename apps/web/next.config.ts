import type { NextConfig } from "next";

// The browser always talks to its own origin; /api/* is proxied to the Hono API.
// In production Caddy does the same routing, so cookies stay first-party everywhere.
const API_ORIGIN = process.env.API_ORIGIN ?? "http://localhost:8787";

const config: NextConfig = {
  transpilePackages: ["@arise/shared"],
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` }];
  },
};

export default config;
