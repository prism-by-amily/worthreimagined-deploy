import { auth } from "@/lib/auth/server";

export default auth.middleware({
  loginUrl: "/auth/sign-in",
  // JSON API handlers enforce sessions and permissions themselves.
  // Skip the page-oriented redirect so API clients receive those responses.
  // Container pages also enforce auth in their DAL, retaining the QR target
  // through sign-in rather than the middleware's generic login redirect.
  publicRoutes: ["/", "/inventory/containers", "/api/health", "/api/account", "/api/organisations", "/api/products", "/api/suppliers", "/api/expected-deliveries", "/api/restaurant-locations", "/api/active-location", "/api/storage-locations", "/api/stock", "/api/stock-registrations", "/api/stock-imports", "/api/expiry-actions", "/api/redistribution", "/api/inventory", "/api/team", "/api/notifications", "/manifest.webmanifest", "/icons", "/word-texture.svg", "/sw.js", "/offline.html"],
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
