import { spawnSync } from "node:child_process";
import withSerwistInit from "@serwist/next";

// Using `git rev-parse HEAD` to determine a revision for cache busting.
const revision = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout?.trim() ?? crypto.randomUUID();

const withSerwist = withSerwistInit({
  additionalPrecacheEntries: [{ url: "/~offline", revision }],
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
});

// Optional: serve /brand/* from an external location (e.g. a CDN folder)
// instead of the neutral defaults in public/brand.
const brandAssetsUrl = process.env.BRAND_ASSETS_URL?.replace(/\/+$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    if (!brandAssetsUrl) return [];
    return {
      beforeFiles: [{ source: "/brand/:file", destination: `${brandAssetsUrl}/:file` }],
    };
  },
  images: {
    unoptimized: true,
  },
  // Empty turbopack config to silence the warning in dev mode
  // Serwist uses webpack for service worker compilation
  turbopack: {},
};

export default withSerwist(nextConfig);
