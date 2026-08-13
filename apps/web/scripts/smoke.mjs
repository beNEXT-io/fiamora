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
import { randomUUID } from "node:crypto";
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
  // The provisioned tenant slug is the email local-part plus a random suffix.
  assert(
    /smoke-[0-9a-f]{6}/.test(signedInHtml),
    "/signed-in rendered no tenant slug — provisioning did not run",
  );
  log("/signed-in renders the identity and a provisioned tenant");

  // 7. Create a marketplace through the form, exactly as a browser with no
  //    JavaScript would (SPEC-0001 step 6). The server action is reachable no
  //    other way, so nothing else in the suite covers it.
  const slug = `smoke-market-${randomUUID().slice(0, 8)}`;
  const branding = { logoUrl: "https://cdn.example.com/logo.svg", primaryColor: "#0b6e4f" };
  const created = await submitCreateForm(signedInHtml, cookie, {
    name: "Smoke Market",
    slug,
    ...branding,
  });
  assert(
    created.location.endsWith("/signed-in?created=1"),
    `creating a marketplace redirected to ${created.location || "(nothing)"} instead of ?created=1`,
  );

  const listed = await fetch(`${ORIGIN}/signed-in`, { headers: { cookie } });
  const listedHtml = await listed.text();
  assert(listedHtml.includes(slug), "the created marketplace is not listed on /signed-in");
  log(`marketplace created and listed: /m/${slug}`);

  // 8. A10 at the surface: a clean redirect with a banner, not a 500.
  const invalid = await submitCreateForm(listedHtml, cookie, {
    name: "Bad",
    slug: "Not A Slug!",
    ...branding,
  });
  assert(
    invalid.location.endsWith("/signed-in?error=invalid"),
    `an invalid slug redirected to ${invalid.location || "(nothing)"} instead of ?error=invalid`,
  );

  // The caller's own slug is idempotent in the module and a duplicate at the UI.
  const ownDuplicate = await submitCreateForm(listedHtml, cookie, {
    name: "Smoke Market Again",
    slug,
    ...branding,
  });
  assert(
    ownDuplicate.location.endsWith("/signed-in?error=slug_exists"),
    `re-submitting an own slug redirected to ${ownDuplicate.location} instead of ?error=slug_exists`,
  );

  // 9. A9 proper — a slug held by ANOTHER tenant. This needs a second signed-in
  //    user, because one sign-in yields one tenant and the cross-tenant path is
  //    the one that goes through the unique constraint.
  const other = await signInAs("smoke-other@example.com");
  const otherHtml = await (await fetch(`${ORIGIN}/signed-in`, { headers: { cookie: other } })).text();
  const taken = await submitCreateForm(otherHtml, other, {
    name: "Squatter",
    slug,
    ...branding,
  });
  assert(
    taken.location.endsWith("/signed-in?error=slug_taken"),
    `another tenant's slug redirected to ${taken.location || "(nothing)"} instead of ?error=slug_taken`,
  );
  assert(taken.status < 500, `a taken slug returned ${taken.status} — A9 forbids a 500`);

  // The response actually produced by the refusal, not a hardcoded banner URL:
  // a leak would appear here, in the error page or the rendered banner.
  const refusal = await fetch(`${ORIGIN}${taken.location}`, { headers: { cookie: other } });
  const refusalHtml = await refusal.text();
  assert(refusal.status === 200, `the refusal page returned ${refusal.status}`);
  assert(
    !/duplicate key|marketplaces_slug_unique|23505|DatabaseError/i.test(refusalHtml),
    "the refusal leaked a Postgres constraint message to the page",
  );
  log("a slug held by another tenant is refused cleanly, with nothing from Postgres");

  // 10. Unvalidated query params must not reach an object index — `__proto__`
  //     and `toString` both 500'd the page before they were parsed.
  for (const hostile of ["__proto__", "toString", "constructor", "nope"]) {
    const response = await fetch(`${ORIGIN}/signed-in?error=${hostile}`, { headers: { cookie } });
    assert(response.status === 200, `/signed-in?error=${hostile} returned ${response.status}`);
  }
  log("hostile ?error values render rather than crash");

  // 11. Demo beat 2: the public page, fetched with NO cookie at all. This is
  //     the assertion that the RLS widening in migration 0005 actually works
  //     end to end — an anonymous visitor reading tenant-scoped data.
  const publicPage = await fetch(`${ORIGIN}/m/${slug}`);
  assert(publicPage.status === 200, `/m/${slug} returned ${publicPage.status} anonymously`);
  const publicHtml = await publicPage.text();
  assert(publicHtml.includes("Smoke Market"), "the public page did not render the marketplace name");
  assert(publicHtml.includes("#0b6e4f"), "the public page did not render the primary colour");
  assert(
    publicHtml.includes("https://cdn.example.com/logo.svg"),
    "the public page did not render the logo",
  );
  // The negative A8 rests on: internal identifiers must not reach the wire.
  // The unit test pins the returned object; this checks what is actually sent,
  // including the RSC payload embedded in the same document.
  assert(
    !/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(publicHtml),
    "a UUID reached the public page — tenant or marketplace ids must not be published",
  );
  log(`/m/${slug} renders branding for an anonymous visitor, with no ids on the wire`);

  // A8's other half: an unknown slug is a clean 404, not a crash — and a
  // malformed one is the same answer, so the page cannot be used to probe.
  for (const missing of ["no-such-market", "Not-A-Slug", "..%2f..%2fetc"]) {
    const absent = await fetch(`${ORIGIN}/m/${missing}`);
    assert(absent.status === 404, `/m/${missing} returned ${absent.status} instead of 404`);
  }
  const notFoundHtml = await (await fetch(`${ORIGIN}/m/no-such-market`)).text();
  assert(
    notFoundHtml.includes("No such marketplace"),
    "the 404 did not render the marketplace not-found page",
  );
  log("unknown and malformed slugs both give a clean 404");

  // 12. Without the cookie the private page must bounce. Proves it is genuinely
  //     gated rather than rendering for anyone.
  const anonymous = await fetch(`${ORIGIN}/signed-in`, { redirect: "manual" });
  assert(
    anonymous.status >= 300 && anonymous.status < 400,
    `/signed-in returned ${anonymous.status} without a session instead of redirecting`,
  );
  log("/signed-in redirects when signed out");

  // 13. Links are single-use — a magic link sits in an inbox.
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

/**
 * Submits the create-marketplace server action the way a browser with
 * JavaScript disabled does: multipart POST back to the same URL, carrying the
 * hidden `$ACTION_ID_…` field React renders into the form.
 *
 * Driving it this way rather than calling the module directly is the point —
 * it exercises the session, the tenant derivation and the redirect, none of
 * which the unit tests touch.
 */
async function submitCreateForm(html, cookie, fields) {
  const match = html.match(/name="(\$ACTION_ID_[a-z0-9]+)"/);
  if (!match) throw new Error("no server-action field found in the create form");

  const body = new FormData();
  body.set(match[1], "");
  for (const [key, value] of Object.entries(fields)) body.set(key, value);

  const response = await fetch(`${ORIGIN}/signed-in`, {
    method: "POST",
    headers: { cookie },
    body,
    redirect: "manual",
  });

  // A server action's redirect arrives as a header on the 303 for the no-JS
  // path; on the RSC path it is in the streamed payload instead.
  const header = response.headers.get("location");
  if (header) return { status: response.status, location: header };

  const text = await response.text();
  const inline = text.match(/\/signed-in\?[a-z_0-9=&]+/);
  if (inline) return { status: response.status, location: inline[0] };
  throw new Error(`create form returned ${response.status} with no redirect`);
}

/**
 * `from` is where in the captured output to start looking. Without it a second
 * sign-in would match the FIRST user's link, redeem it, and silently assert
 * everything about the wrong session.
 */
async function waitForLink(from = 0) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const match = output
      .slice(from)
      .match(new RegExp(`${ORIGIN}/api/auth/callback\\?token=[A-Za-z0-9_-]+`));
    if (match) return match[0];
    await sleep(250);
  }
  throw new Error("no sign-in link appeared in the server output within 30s");
}

/** Requests, redeems and returns a session cookie for `address`. */
async function signInAs(address) {
  const from = output.length;
  const requested = await fetch(`${ORIGIN}/api/auth/request-link`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: address }),
  });
  assert(requested.ok, `request-link for ${address} returned ${requested.status}`);

  const issued = await waitForLink(from);
  const callback = await fetch(issued, { redirect: "manual" });
  const cookie = (callback.headers.get("set-cookie") ?? "").split(";")[0];
  assert(cookie !== "", `no session cookie issued for ${address}`);
  return cookie;
}
