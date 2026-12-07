import type { NextConfig } from "next";

function inventoryDevOrigins(): string[] {
  if (process.env.WORTH_INVENTORY_DEV !== "1") return [];
  try { return [new URL(process.env.WORTH_APP_URL ?? "").hostname]; }
  catch { return []; }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: inventoryDevOrigins(),
  // Keep the isolated inventory preview independent of other dev/build servers.
  distDir: process.env.WORTH_INVENTORY_DEV === "1" ? ".next-inventory" : ".next",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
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
