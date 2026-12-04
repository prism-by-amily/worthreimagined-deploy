// Runs against a started production build and real Neon services.
// Creates two temporary accounts and an organisation, then removes only those fixtures.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { config } from "dotenv";
import { Pool } from "@neondatabase/serverless";

config({ path: [".env.local", ".env"], quiet: true });
const base = process.env.WORTH_TEST_URL ?? "http://localhost:3100";
assert(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Tests require a local app server");
assert.equal(process.env.WORTH_E2E_ALLOW_WRITES, "1", "Set WORTH_E2E_ALLOW_WRITES=1 to create temporary fixtures");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const runId = randomUUID();
const userIds: string[] = [];
const organisationIds: string[] = [];

function client(initialCookies = new Map<string, string>()) {
  const cookies = new Map(initialCookies);
  return {
    cookies,
    async request(path: string, method = "GET", body?: unknown, origin = base) {
      const response = await fetch(`${base}${path}`, {
        method, redirect: "manual",
        headers: { Origin: origin, Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; "), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      for (const header of response.headers.getSetCookie()) {
        const pair = header.split(";", 1)[0];
        const separator = pair.indexOf("=");
        const name = pair.slice(0, separator);
        const value = pair.slice(separator + 1);
        if (!value || /max-age=0/i.test(header)) cookies.delete(name);
        else cookies.set(name, value);
      }
      const raw = await response.text();
      let data;
      try { data = JSON.parse(raw); } catch { data = null; }
      return { status: response.status, headers: response.headers, data, raw };
    },
  };
}

async function main() {
  const anonymous = client();
  const health = await anonymous.request("/api/health");
  assert.equal(health.status, 200);
  const session = await anonymous.request("/api/auth/get-session");
  assert.equal(session.status, 200);
  assert.equal(session.data, null);
  console.log("PASS Auth proxy: GET /api/auth/get-session → 200 JSON (signed out)");

  const protectedPage = await anonymous.request("/dashboard");
  assert([302, 307].includes(protectedPage.status));
  assert(protectedPage.headers.get("location")?.includes("/auth/sign-in"));
  const protectedApi = await anonymous.request("/api/organisations");
  assert.equal(protectedApi.status, 401);
  const protectedWrite = await anonymous.request("/api/organisations", "POST", { name: "Denied" });
  assert.equal(protectedWrite.status, 401);
  console.log("PASS Protected access: signed-out dashboard redirects; API reads/writes → 401");

  for (const path of ["sign-in", "sign-up", "forgot-password", "reset-password"]) {
    assert.equal((await anonymous.request(`/auth/${path}`)).status, 200);
  }
  console.log("PASS Public authentication and password reset pages → 200");

  const owner = client();
  const outsider = client();
  const password = `${randomBytes(24).toString("base64url")}aA1!`;
  const email = `worth-e2e-${runId}@example.com`;
  const secondEmail = `worth-e2e-other-${runId}@example.com`;
  for (const [agent, accountEmail] of [[owner, email], [outsider, secondEmail]] as const) {
    const result = await agent.request("/api/auth/sign-up/email", "POST", { name: "Worth integration test", email: accountEmail, password });
    if (result.data?.user?.id) userIds.push(result.data.user.id);
    assert.equal(result.status, 200, `Signup failed: ${JSON.stringify(result.data?.message)}`);
    assert(result.data?.user?.id);
    assert((await agent.request("/api/auth/get-session")).data?.user?.id);
  }
  console.log("PASS Neon Auth: two users signed up and received authenticated sessions");

  const name = `Worth E2E ${runId}`;
  const submissions = await Promise.all(Array.from({ length: 6 }, () => owner.request("/api/organisations", "POST", { name })));
  for (const result of submissions) {
    if (result.data?.organisation?.id && !organisationIds.includes(result.data.organisation.id)) organisationIds.push(result.data.organisation.id);
  }
  assert.equal(organisationIds.length, 1, "Concurrent submissions must create exactly one organisation");
  assert.equal(submissions.filter((result) => result.status === 201).length, 1);
  assert(submissions.every((result) => result.status === 200 || result.status === 201));
  const created = submissions.find((result) => result.status === 201)!;
  assert.equal(created.status, 201);
  const id = created.data.organisation.id;
  const repeated = await owner.request("/api/organisations", "POST", { name: `  ${name.toUpperCase()}  ` });
  assert.equal(repeated.status, 200);
  assert.equal(repeated.data.organisation.id, id);
  assert.equal(repeated.data.created, false);
  const count = await pool.query('SELECT count(*)::int AS total FROM organisations WHERE lower(name) = lower($1)', [name]);
  assert.equal(count.rows[0].total, 1);
  console.log("PASS Duplicate protection: six concurrent creates and a repeated name with different case/whitespace → one organisation");
  const records = await pool.query('SELECT o.name, m.role, m.user_id FROM organisations o JOIN memberships m ON m.organisation_id = o.id WHERE o.id = $1', [id]);
  assert.equal(records.rows.length, 1);
  assert.equal(records.rows[0].name, name);
  assert.equal(records.rows[0].role, "OWNER");
  assert.equal(records.rows[0].user_id, userIds[0]);
  console.log("PASS Postgres: app created organisation + OWNER membership; independent SQL read verified both");

  const restored = client(owner.cookies);
  const restoredSession = await restored.request("/api/auth/get-session");
  assert.equal(restoredSession.data?.user?.id, userIds[0]);
  const dashboard = await restored.request("/dashboard");
  assert.equal(dashboard.status, 200);
  assert(dashboard.raw.includes("Your inventory at a glance."));
  assert(!dashboard.raw.includes('name="name"'), "Dashboard should not include the organisation creation form");
  assert.equal((await restored.request(`/api/organisations/${id}`)).status, 200);
  console.log("PASS Session restoration: fresh client with cookies loads dashboard and can read its stored organisation");

  assert.equal((await outsider.request(`/api/organisations/${id}`)).status, 404);
  assert.deepEqual((await outsider.request("/api/organisations")).data.memberships, []);
  const forgedOrigin = await owner.request("/api/organisations", "POST", { name: "Denied" }, "https://untrusted.example");
  assert.equal(forgedOrigin.status, 403);
  assert.equal((await owner.request("/api/organisations", "POST", { name: "x" })).status, 400);
  console.log("PASS Tenant isolation and validation: other user → 404/empty list, foreign origin → 403, invalid name → 400");

  assert.equal((await owner.request("/api/auth/sign-out", "POST", {})).status, 200);
  assert.equal((await owner.request("/api/auth/get-session")).data, null);
  assert.equal((await owner.request("/api/organisations")).status, 401);
  const wrongPassword = await owner.request("/api/auth/sign-in/email", "POST", { email, password: "wrong-password" });
  assert.equal(wrongPassword.status, 401);
  assert.match(wrongPassword.data.message, /invalid.*(email|password|credentials)/i);
  assert.equal((await owner.request("/api/auth/sign-in/email", "POST", { email, password })).status, 200);
  assert.equal((await owner.request("/api/auth/get-session")).data?.user?.id, userIds[0]);
  console.log("PASS Neon Auth: sign-out revokes access, wrong password → 401, correct sign-in restores session");
}

try {
  await main();
} finally {
  try {
    for (const id of organisationIds) {
      await pool.query('DELETE FROM organisations WHERE id = $1 AND name = $2', [id, `Worth E2E ${runId}`]);
    }
    for (const id of userIds) {
      const result = spawnSync("neon", ["neon-auth", "user", "delete", id, "--branch", process.env.NEON_BRANCH ?? "production"], { encoding: "utf8" });
      assert.equal(result.status, 0, "Temporary auth user cleanup failed; use Neon Console to remove Worth integration test users");
    }
    console.log(`CLEANUP Removed ${organisationIds.length} temporary organisation(s) and ${userIds.length} auth users`);
  } finally { await pool.end(); }
}
