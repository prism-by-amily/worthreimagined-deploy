import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

function inventoryDevOrigins(): string[] {
  if (process.env.WORTH_INVENTORY_DEV !== "1") return [];
  try { return [new URL(process.env.WORTH_APP_URL ?? "").hostname]; }
  catch { return []; }
}

// Directives that hold without per-request nonces. script-src/style-src are
// left open until a nonce-based policy exists: Next only adds nonces to
// dynamically rendered pages, and the Neon Auth proxy would need wrapping.
const contentSecurityPolicy = [
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: inventoryDevOrigins(),
  // Keep the isolated inventory preview independent of other dev/build servers.
  distDir: process.env.WORTH_INVENTORY_DEV === "1" ? ".next-inventory" : ".next",
  webpack(config, { dev, isServer }) {
    if (dev && !isServer) {
      config.module ??= {};
      config.module.rules ??= [];
      config.module.rules.push({
        test: /[\\/]mini-css-extract-plugin[\\/]hmr[\\/]hotModuleReplacement\.js$/,
        enforce: "pre",
        use: [fileURLToPath(new URL("./scripts/loaders/safe-css-hmr.cjs", import.meta.url))],
      });
    }
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};
export default nextConfig;
