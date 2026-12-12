"use client";

import { createAuthClient } from "@neon/auth/next";

export const authClient = createAuthClient();

// The installed SDK caches getSession in memory independently of its cookie
// cache. X-Force-Fetch bypasses that adapter cache (the SDK strips the header
// before sending); the query flag also bypasses the proxy/provider cookie cache.
// Both are needed immediately after verification, sign-in, or account changes.
export function getFreshSession() {
  return authClient.getSession({
    query: { disableCookieCache: true },
    fetchOptions: { headers: { "X-Force-Fetch": "true" }, cache: "no-store" },
  });
}
