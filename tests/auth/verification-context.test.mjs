import assert from "node:assert/strict";
import { test } from "node:test";
import { verificationContext } from "../../src/lib/auth/verification-context.ts";

const signupEmail = "new-owner@example.com";

test("verification keeps the signup recipient when an old unverified session is present", () => {
  const target = verificationContext(signupEmail, { email: "hari@test.com", emailVerified: false });
  assert.equal(target.email, signupEmail);
  assert.equal(target.readOnly, true);
  assert.equal(target.verified, false);
});

test("a verified session for another account cannot skip signup verification", () => {
  const target = verificationContext(signupEmail, { email: "hari@test.com", emailVerified: true });
  assert.equal(target.email, signupEmail);
  assert.equal(target.verified, false);
});

test("a successful signup without a session still has its recipient ready for the code", () => {
  assert.deepEqual(verificationContext(signupEmail, null), { email: signupEmail, readOnly: true, verified: false });
});

test("only verification of the intended account can continue to its workspace", () => {
  assert.equal(verificationContext(signupEmail, { email: signupEmail, emailVerified: true }).verified, true);
  assert.equal(verificationContext(signupEmail, { email: signupEmail, emailVerified: false }).verified, false);
});

test("email matching accepts provider case normalization and surrounding whitespace", () => {
  const target = verificationContext(" New-Owner@Example.COM ", { email: "new-owner@example.com", emailVerified: true });
  assert.equal(target.email, "New-Owner@Example.COM");
  assert.equal(target.verified, true);
});

test("without a signup in progress, an unverified signed-in user verifies their own email", () => {
  assert.deepEqual(verificationContext(null, { email: "staff@example.com", emailVerified: false }), {
    email: "staff@example.com", readOnly: true, verified: false,
  });
});

test("a direct signed-out visit lets the user enter their registered email", () => {
  assert.deepEqual(verificationContext(null, null), { email: "", readOnly: false, verified: false });
});

test("an absent verification flag cannot qualify the intended account as verified", () => {
  assert.equal(verificationContext(signupEmail, { email: signupEmail }).verified, false);
});
