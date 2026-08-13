#!/usr/bin/env node
/**
 * End-to-end smoke check: boot the app for real and sign in.
 *
 * WHY THIS EXISTS
 *
 * `typecheck`, `lint`, `test` and `build` were all green while each of the
 * following was broken:
 *
 *  1. `pnpm dev` failed outright for several PRs — instrumentation.ts guarded a
 *     Node-only import in a shape webpack could not eliminate, so the edge
 *     compile followed it into `pg` and could not resolve "fs". Only dev
 *     compiles for the edge runtime, so only dev broke.
 *  2. `db` threw at module load without APP_DATABASE_URL, which turned a
 *     database URL into a *build* requirement the moment a page imported it.
 *  3. The stub provider kept pending tokens in module scope, and Next gives
 *     each route its own module instance in dev — so every link was issued
 *     into one store and looked up in another, and every real sign-in failed.
 *     The unit tests passed because each held a single instance.
 *  4. The session cookie was unconditionally `Secure`, which some clients
 *     discard over http, so sign-in bounced back to /sign-in.
 *
 * Every one of those is invisible to a test that never starts a server and
 * never follows a redirect. This script starts the server the same way a
 * developer does and drives one complete sign-in through HTTP.
 *
 * Deliberately dependency-free: node built-ins only.
 */

import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const PORT = Number(process.env.SMOKE_PORT ?? 3210);
const ORIGIN = `http://localhost:${PORT}`;
const MODE = process.argv.includes("--start") ? "start" : "dev";
const BOOT_TIMEOUT_MS = 120_000;

const log = (message) => console.log(`  ${message}`);
const fail = (message) => {
  console.error(`\n✗ SMOKE FAILED: ${message}\n`);
  process.exitCode = 1;
};

let output = "";
const server = spawn("pnpm", ["exec", "next", MODE, "-p", String(PORT)], {
  env: { ...process.env, AUTH_URL: ORIGIN, AUTH_PROVIDER: "stub" },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", (chunk) => (output += chunk));
server.stderr.on("data", (chunk) => (output += chunk));

const shutdown = () => {
  if (!server.killed) server.kill("SIGTERM");
};
process.on("exit", shutdown);
process.on("SIGINT", () => process.exit(130));

try {
  log(`booting \`next ${MODE}\` on ${ORIGIN}`);
  await waitForBoot();

  // 1. The sign-in page renders at all. Catches compile failures that only
  //    surface when a route is actually requested.
  const signIn = await fetch(`${ORIGIN}/sign-in`);
  assert(signIn.ok, `/sign-in returned ${signIn.status}`);
  const signInHtml = await signIn.text();
  assert(signInHtml.includes("sign-in link"), "/sign-in did not render its form");
  log("/sign-in renders");

  // 2. Request a link. Always 200 — the endpoint must not reveal whether an
  //    account exists.
  const email = "smoke@example.com";
  const requested = await fetch(`${ORIGIN}/api/auth/request-link`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  assert(requested.ok, `request-link returned ${requested.status}`);
  log("request-link accepted");

  // 3. The stub delivers to the console, so the link must appear in output.
  //    This is what proves the token store is shared across route instances.
  const link = await waitForLink();
  log(`link issued: ${link.slice(0, 52)}...`);

  // 4. Redeem it. `redirect: manual` so the Set-Cookie on the redirect itself
  //    can be inspected — following it would hide the header under test.
  const callback = await fetch(link, { redirect: "manual" });
  const location = callback.headers.get("location") ?? "";
  const setCookie = callback.headers.get("set-cookie") ?? "";

  assert(
    location.endsWith("/signed-in"),
    `callback redirected to ${location || "(nothing)"} instead of /signed-in`,
  );
  assert(setCookie !== "", "callback set no session cookie");
  log("callback redirects to /signed-in and sets a cookie");

  // 5. The cookie's security attributes, asserted rather than assumed.
  assert(/HttpOnly/i.test(setCookie), "session cookie is not HttpOnly");
  assert(/SameSite=lax/i.test(setCookie), "session cookie is not SameSite=Lax");
  const secure = /;\s*Secure/i.test(setCookie);
  assert(
    ORIGIN.startsWith("https://") === secure,
    `Secure=${secure} does not match the ${ORIGIN.split(":")[0]} origin — this is ` +
      `the mismatch that made the cookie unstorable in Safari and curl`,
  );
  assert(
    !setCookie.startsWith("__Host-") || secure,
    "__Host- prefix claimed without Secure; browsers reject the whole cookie",
  );
  log(`cookie attributes correct (Secure=${secure} for an http origin)`);

  // 6. The session actually round-trips. This is the step that fails when the
  //    client would have refused the cookie, or when provisioning threw.
  const cookie = setCookie.split(";")[0];
  const signedIn = await fetch(`${ORIGIN}/signed-in`, {
    headers: { cookie },
    redirect: "manual",
  });
  assert(signedIn.status === 200, `/signed-in returned ${signedIn.status} with a session`);
  const signedInHtml = await signedIn.text();
  assert(signedInHtml.includes(email), "/signed-in did not render the signed-in identity");
  assert(/Tenant/i.test(signedInHtml), "/signed-in rendered no tenant — provisioning did not run");
  log("/signed-in renders the identity and a provisioned tenant");

  // 7. Without the cookie it must bounce. Proves the page is genuinely gated
  //    rather than rendering for anyone.
  const anonymous = await fetch(`${ORIGIN}/signed-in`, { redirect: "manual" });
  assert(
    anonymous.status >= 300 && anonymous.status < 400,
    `/signed-in returned ${anonymous.status} without a session instead of redirecting`,
  );
  log("/signed-in redirects when signed out");

  // 8. Links are single-use — a magic link sits in an inbox.
  const replay = await fetch(link, { redirect: "manual" });
  assert(
    (replay.headers.get("location") ?? "").includes("error=invalid_link"),
    "a redeemed link could be replayed",
  );
  log("replayed link is rejected");

  console.log("\n✓ smoke passed\n");
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
  console.error("--- server output ---");
  console.error(output.split("\n").slice(-40).join("\n"));
} finally {
  shutdown();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForBoot() {
  const deadline = Date.now() + BOOT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`server exited with code ${server.exitCode}`);
    try {
      const response = await fetch(`${ORIGIN}/sign-in`);
      // Any HTTP answer means it is listening; status is checked by the caller.
      if (response) return;
    } catch {
      await sleep(500);
    }
  }
  throw new Error(`server did not become ready within ${BOOT_TIMEOUT_MS}ms`);
}

async function waitForLink() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const match = output.match(new RegExp(`${ORIGIN}/api/auth/callback\\?token=[A-Za-z0-9_-]+`));
    if (match) return match[0];
    await sleep(250);
  }
  throw new Error("no sign-in link appeared in the server output within 30s");
}
