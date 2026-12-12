import assert from "node:assert/strict";
import { test } from "node:test";

// Exercise the installed SDK itself: a mocked getSession method would miss the
// independent in-memory cache that caused the verified -> sign-in -> verify loop.
test("verification and sign-in refresh bypass stale SDK sessions and fail closed", async () => {
  const nativeFetch = globalThis.fetch;
  const previousAuthUrl = process.env.BETTER_AUTH_URL;
  process.env.BETTER_AUTH_URL = "https://auth-session-test.invalid";
  const now = new Date().toISOString();
  let currentUser = { id: "first-user", name: "Session test", email: "session-test@example.invalid", emailVerified: false, createdAt: now, updatedAt: now };
  let errorStatus = null;
  const requests = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), headers: new Headers(init?.headers), cache: init?.cache });
    if (errorStatus) return Response.json({ message: "Auth temporarily unavailable" }, { status: errorStatus });
    return Response.json({
      session: { id: `session-${currentUser.id}`, userId: currentUser.id, token: "synthetic-test-token", createdAt: now, updatedAt: now, expiresAt: new Date(Date.now() + 3600000).toISOString() },
      user: { ...currentUser },
    });
  };

  try {
    const { authClient, getFreshSession } = await import("../../src/lib/auth/client.ts");
    const before = await authClient.getSession();
    assert.equal(before.data.user.emailVerified, false);
    assert.equal(requests.length, 1);

    // Neon has accepted the code; an ordinary client read still sees old state.
    currentUser = { ...currentUser, emailVerified: true };
    const stale = await authClient.getSession({ query: { disableCookieCache: true } });
    assert.equal(stale.data.user.emailVerified, false);
    assert.equal(requests.length, 1);

    const verified = await getFreshSession();
    assert.equal(verified.data.user.emailVerified, true);
    assert.equal(requests.length, 2);
    assert.equal(new URL(requests.at(-1).url).searchParams.get("disableCookieCache"), "true");
    assert.equal(requests.at(-1).cache, "no-store");
    assert.equal(requests.at(-1).headers.has("X-Force-Fetch"), false);

    // Signing in as another account must not reuse the earlier user's session.
    currentUser = { ...currentUser, id: "second-user", email: "second-user@example.invalid" };
    const signedIn = await getFreshSession();
    assert.equal(signedIn.data.user.id, "second-user");
    assert.equal(requests.length, 3);

    // An outage must surface as an error instead of returning cached success.
    errorStatus = 503;
    await assert.rejects(getFreshSession, /Auth temporarily unavailable/);
    assert.equal(requests.length, 4);
  } finally {
    globalThis.fetch = nativeFetch;
    if (previousAuthUrl === undefined) delete process.env.BETTER_AUTH_URL;
    else process.env.BETTER_AUTH_URL = previousAuthUrl;
  }
});
