/**
 * The Safari check — sign-in over HTTPS, in WebKit, with the hardened cookie.
 *
 * WHY THIS EXISTS. `sessionCookie()` derives its name and attributes from
 * AUTH_URL's scheme, and the comment justifying that says Safari drops what
 * Chrome and Firefox accept on http://localhost. That claim came from a real
 * incident — sign-in appearing to succeed and bouncing straight back with
 * nothing in the logs — but it was a claim in a comment, tested by nobody, and
 * `pnpm smoke` runs over plain http where the hardened path never executes.
 *
 * So the branch that only production takes had no coverage in the browser
 * engine it exists for. This is that coverage.
 *
 * MEASURED, 2026-08-16, WebKit 26.5 (the engine behind Safari 26) — see
 * `assertSecureCookiePolicy` below for the probe that produces this:
 *
 *     over http://localhost   __Host- + Secure  DROPPED
 *                             Secure, no prefix DROPPED
 *                             plain             stored
 *     over https://localhost  all three         stored
 *
 * The issue REPRODUCES on current Safari, and the probe isolates why: WebKit
 * refuses the `Secure` ATTRIBUTE over plain http, whatever the cookie is
 * called. The `__Host-` prefix is not the trigger — it merely requires `Secure`
 * and so inherits the refusal. Chrome and Firefox treat http://localhost as a
 * secure context and store it; WebKit does not, and nothing in this repo can
 * change that. The origin-derived branching is therefore correct and stays.
 *
 * Run: `pnpm smoke:webkit` (needs `pnpm exec playwright install webkit`).
 */
import { spawn } from "node:child_process";
import { sweepFixtures } from "./sweep-fixtures.mjs";
import { createServer } from "node:http";
import { createServer as createTlsServer } from "node:https";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { webkit } from "@playwright/test";

// Same mechanism smoke.mjs uses, for the same reason it needed it: without this
// the cleanup below finds no MIGRATION_DATABASE_URL and silently skips, and
// every run leaves another tenant behind. A no-op that reports success is the
// failure mode this whole sweep keeps running into.
if (existsSync(".env")) process.loadEnvFile(".env");

const PORT = Number(process.env.SMOKE_WEBKIT_PORT ?? 3310);
const ORIGIN = `https://localhost:${PORT}`;
const CERT_DIR = path.resolve(import.meta.dirname, "..", "certificates");
// Next generates a self-signed localhost certificate for --experimental-https,
// so nothing in this process can chain it to a real root. Needed by the readiness
// gate, which asks the serving surface over TLS. Scoped to a harness talking to
// its own child on localhost — the same allowance, for the same reason, that
// `smoke.mjs` makes. WebKit is told separately via `ignoreHTTPSErrors`.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

let output = "";
let browser;
let server;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function log(message) {
  console.log(`  ${message}`);
}

/* ------------------------------------------------------------------ */
/* The browser-behaviour probe — the evidence, re-measured every run   */
/* ------------------------------------------------------------------ */

/**
 * Serves three cookies and reports which ones come back.
 *
 * Deliberately a bare node server rather than the app: this measures the
 * BROWSER, and routing it through Next would leave the result open to being
 * explained by our own code. The control cookie is the load-bearing part — if
 * it goes missing, the harness is broken and every other conclusion here is
 * worthless.
 */
async function cookiesAccepted(origin, server) {
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  await page.goto(`${origin}/set`);
  await page.goto(`${origin}/echo`);
  const received = (await page.textContent("body")) ?? "";
  await page.close();
  await new Promise((resolve) => server.close(resolve));

  return {
    hardened: received.includes("__Host-probe_hardened=yes"),
    secureOnly: received.includes("probe_secure_only=yes"),
    plain: received.includes("probe_plain=yes"),
  };
}

function probeHandler(req, res) {
  if (req.url === "/set") {
    res.setHeader("Set-Cookie", [
      "__Host-probe_hardened=yes; Path=/; Secure; HttpOnly; SameSite=Lax",
      "probe_secure_only=yes; Path=/; Secure; HttpOnly; SameSite=Lax",
      "probe_plain=yes; Path=/; HttpOnly; SameSite=Lax",
    ]);
    res.end("set");
    return;
  }
  res.setHeader("content-type", "text/plain");
  res.end(req.headers.cookie ?? "");
}

async function assertSecureCookiePolicy() {
  const plainServer = createServer(probeHandler);
  await new Promise((resolve) => plainServer.listen(PORT + 91, resolve));
  const overHttp = await cookiesAccepted(`http://localhost:${PORT + 91}`, plainServer);

  assert(overHttp.plain, "the control cookie was dropped over http — the probe itself is broken");
  assert(
    !overHttp.hardened,
    "WebKit now STORES a __Host- cookie over plain http. The measurement in this " +
      "file's header is out of date — re-record it, and re-decide whether the " +
      "origin-derived branching in sessionCookie() is still earning its keep.",
  );
  assert(
    !overHttp.secureOnly,
    "WebKit now stores a Secure cookie over plain http. Same as above: the " +
      "reason for the branching has changed, so the comment must change with it.",
  );
  log("http://localhost — WebKit drops Secure cookies, prefixed or not (control stored)");

  const tlsServer = createTlsServer(
    {
      key: readFileSync(path.join(CERT_DIR, "localhost-key.pem")),
      cert: readFileSync(path.join(CERT_DIR, "localhost.pem")),
    },
    probeHandler,
  );
  await new Promise((resolve) => tlsServer.listen(PORT + 92, resolve));
  const overHttps = await cookiesAccepted(`https://localhost:${PORT + 92}`, tlsServer);

  assert(
    overHttps.hardened && overHttps.secureOnly && overHttps.plain,
    "WebKit refused a cookie over https — the hardened form the app ships in " +
      "production would not survive Safari",
  );
  log("https://localhost — WebKit stores all three, including __Host-");
}

/* ------------------------------------------------------------------ */
/* The flow — real sign-in, real forms, real browser                   */
/* ------------------------------------------------------------------ */

async function waitForCode(from) {
  for (let i = 0; i < 60; i += 1) {
    const match = output.slice(from).match(/\[auth:stub\] sign-in code for \S+\s+([0-9]{4,10})/);
    if (match) return match[1];
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("no sign-in code appeared in the server output within 30s");
}

/** Fills `field` and submits the form that contains it — never a sibling form. */
async function submitForm(page, field, value) {
  await page.fill(field, value);
  await page.locator(`form:has(${field}) button[type="submit"]`).first().click();
}

/**
 * The provisioned operator's address, learned from where sign-in landed
 * (desk chore 1): the landing is `/o/<slug>/desk`, and the tree's pages sit
 * beside it (desk chore 4).
 */
let operatorPath = "";

async function signIn() {
  const page = await browser.newPage({ ignoreHTTPSErrors: true });

  // The root is a signpost: an anonymous visitor lands on the sign-in form.
  await page.goto(`${ORIGIN}/`);
  assert(
    page.url().includes("/sign-in"),
    `/ sent an anonymous visitor to ${page.url()} instead of /sign-in`,
  );

  const cursor = output.length;
  // Each click is scoped to the form that owns the field. The code step renders
  // THREE forms — submit, resend, use-a-different-address — so a bare
  // `button[type="submit"]` is ambiguous, and the ambiguity is silent: the
  // first version of this script resent the code instead of submitting it, and
  // reported a dropped session cookie.
  await submitForm(page, 'input[name="email"]', `webkit-${Date.now()}@example.invalid`);
  await page.waitForURL(/sent=1/);

  await submitForm(page, 'input[name="code"]', await waitForCode(cursor));
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: 15_000 });
  // Settle before navigating away: sign-in lands on the provisioned
  // operator's desk via a redirect (desk chore 1), and a `goto` issued while
  // that is still in flight is cancelled by it.
  await page.waitForLoadState("networkidle");

  assert(
    /^\/o\/[^/]+\/desk$/.test(new URL(page.url()).pathname),
    `after the code, WebKit was at ${page.url()} rather than its desk — ` +
      "the session cookie was almost certainly dropped",
  );
  operatorPath = new URL(page.url()).pathname.replace(/\/desk$/, "");
  log("signed in end to end, in WebKit, over https");
  return page;
}

async function assertHardenedSessionCookie(page) {
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name.includes("fiamora_session"));

  assert(session, "no session cookie was stored at all");
  // The point of running over https: this is the branch production takes, and
  // until now nothing exercised it in any browser.
  assert(
    session.name === "__Host-fiamora_session",
    `the session cookie is "${session.name}" — over https it must carry the ` +
      "__Host- prefix, which is what forbids a Domain and stops the cookie " +
      "being shared across a tenant's subdomains",
  );
  assert(session.secure, "the __Host- session cookie is not marked Secure");
  assert(session.httpOnly, "the session cookie is not HttpOnly");
  assert(session.path === "/", `__Host- requires Path=/, got "${session.path}"`);
  log("session cookie is __Host-fiamora_session; Secure; HttpOnly; Path=/");
}

/**
 * THE PROFILE BLOCK OPENS BY ITS SUMMARY, with no script (desk chore 3 §4,
 * §8): a native `<details>`, so only an engine can show it opening — `pnpm
 * smoke` reads its rows from the markup, where they sit open or closed. On
 * the Desk sign-in lands on: closed at first, Sign out hidden; one click on
 * the summary, and it is open with this operator ticked and Sign out inside.
 *
 * AND IT FLOATS (addendum 2): the menu's current word, *Desk*, measured where
 * the engine lays it out before the click and after — it must not move — and
 * the open panel's box must lie over it, layered on the menu rather than
 * pushing it down.
 */
async function assertProfileOpens(page) {
  // THE TICK, READ FROM ITS HOME (rule 30): a renamed constant fails here rather than matching nothing.
  const tick = /^export const PROFILE_TICK = "([^"]+)";$/m.exec(
    readFileSync(new URL("../src/app/o/_components/words.ts", import.meta.url), "utf8"),
  )?.[1];
  assert(tick, "no PROFILE_TICK in the words' home");
  const menu = page.locator('nav[aria-label="Menu"]');
  const summary = menu.locator('summary[aria-label="Profile"]');
  await summary.waitFor({ timeout: 15_000 });
  const details = menu.locator("details");
  const signOut = menu.locator('form[action="/api/auth/sign-out"] button');
  assert(!(await details.evaluate((element) => element.open)), "the profile block is open before anyone opens it");
  assert(!(await signOut.isVisible()), "Sign out shows with the profile block closed");
  const here = menu.locator('[aria-current="page"]').first();
  const before = await here.boundingBox();
  assert(before, "the menu's current word has no box on the Desk");
  await summary.click();
  assert(await details.evaluate((element) => element.open), "clicking the profile's summary did not open it in WebKit");
  const current = details.locator('[aria-current="true"]');
  assert(await current.isVisible(), "the open profile block shows no current operator");
  assert(((await current.textContent()) ?? "").endsWith(tick), "the open profile block's current operator carries no tick");
  assert(await signOut.isVisible(), "the open profile block shows no Sign out");
  const after = await here.boundingBox();
  assert(
    after && Math.abs(after.y - before.y) < 0.5 && Math.abs(after.x - before.x) < 0.5,
    `the menu moved when the profile block opened: its current word was at y=${before.y}, now y=${after?.y}`,
  );
  const panel = await details.locator(":scope > div").boundingBox();
  assert(
    panel && panel.y < before.y + before.height && panel.y + panel.height > before.y,
    "the open profile panel does not lie over the menu's words — it is not layered on the menu",
  );
  log("the profile block opens in WebKit by its summary, no script — this operator ticked, Sign out inside, laid over the menu, nothing moved");
}

/**
 * A `goto` THAT THE PAGE'S OWN HISTORY WRITES CANNOT CANCEL. A page keeps
 * navigating after it renders: the post-sign-in redirect can still be in
 * flight; `ClearFlash` takes the code out of the URL; and Next then re-syncs
 * its router with one more `history.replaceState` to the same address, after
 * the URL already reads clean (measured in desk chore 4: "Navigation to
 * …/rulesets/new is interrupted by another navigation to …/entities", twice,
 * once with `ClearFlash` awaited). Each counts as a navigation, and one
 * landing mid-`goto` cancels it rather than failing on its own merits. So the
 * `goto` is retried on THAT error alone, a few times; any other failure is the
 * page's and throws at once. One helper for every `goto` here (rule 9).
 */
async function gotoSettled(page, url) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await page.goto(url, { waitUntil: "domcontentloaded" });
    } catch (error) {
      if (attempt >= 4 || !String(error).includes("is interrupted by another navigation")) throw error;
      log(`(${new URL(url).pathname}: the page's own history write cancelled the goto — retried)`);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

async function assertSignedInSurface(page) {
  await gotoSettled(page, `${ORIGIN}${operatorPath}/entities`);
  // THE ENTITIES LIST, the tree's first page since desk chore 4: its heading and its act.
  const body = (await page.textContent("body")) ?? "";
  for (const word of ["Legal entities", "New legal entity"]) {
    assert(body.includes(word), `the entities list did not render "${word}" in WebKit`);
  }
  log("the entities list renders in WebKit behind a __Host- session");
}

/**
 * P41 — THE FLASH IS SHOWN ONCE, in an engine, because only an engine runs the
 * script that clears it.
 *
 * Every desk form's action redirects with `?msg=<code>` and the banner renders
 * from the URL; `ClearFlash` then takes the code back out with
 * `history.replaceState`.
 * `pnpm smoke` runs no JavaScript, so it can assert the redirect carries the
 * code and nothing about what happens next. This is what happens next.
 *
 * Three claims, each of which fails on its own: the URL loses the code AND the
 * banner stays (shown once, not zero times); the real path, a form's
 * soft-navigation redirect, clears it on each of two redirects in a row back to
 * one page with the same code; and a reload shows no banner (the property —
 * the old page re-showed it forever). The library without its `ClearFlash`
 * goes red at the first compile (desk chore 4, MW1).
 *
 * WHAT IT DOES NOT PROVE, MEASURED (desk chore 4, MW2): that a mount-only
 * effect would miss the second flash. With `ClearFlash`'s dependency `[msg]`
 * mutated to `[]`, both archives still cleared and this stayed green — an
 * effect that runs only on mount ran after each redirect, so on Next 15.5 each
 * `?msg=` redirect remounts the page. The case `[msg]` was written for does
 * not arise here; the dependency stays as the defence for the day the
 * framework keeps the page mounted, and this step does not claim to guard it.
 */
async function assertFlashClears(page) {
  const banner = "Legal entity recorded.";
  // The URL losing its code — and a failure that says where, never a bare timeout.
  const cleared = (where) =>
    page.waitForFunction(() => !window.location.search.includes("msg="), null, { timeout: 15_000 }).catch(() => {
      throw new Error(`${where}: the flash code stayed in the URL: ${page.url()}`);
    });

  await gotoSettled(page, `${ORIGIN}${operatorPath}/entities?msg=entity_created`);
  await page.getByText(banner).waitFor({ timeout: 15_000 });
  await cleared("the entities list");
  assert(
    ((await page.textContent("body")) ?? "").includes(banner),
    "clearing the URL took the banner with it — the flash must show once, not zero times",
  );

  // THE REAL PATH, TWICE, ON ONE PAGE — two versions archived in a row from the
  // library, two `ruleset_archived` redirects back to it, each cleared. Desk
  // chore 4 moved the entity's form to a page of its own, so the case lives
  // where a form still redirects to its own page (what it does not prove is in
  // the docblock above, MW2). The two versions are compiled first, on the
  // compiler's page; the count of *archived* pills is what says each navigation
  // landed before the URL is looked at — the stored word in the one pill since
  // desk chore 5, counted as pills, since the banner says "archived" too. Each
  // `goto` through `gotoSettled`, and the reload last.
  for (const [jurisdiction, from] of [["GB", null], ["IE", "GB"]]) {
    await gotoSettled(page, `${ORIGIN}${operatorPath}/rulesets/new`);
    if (from) {
      await page.uncheck(`input[name="allowedJurisdictions"][value="${from}"]`);
      await page.check(`input[name="allowedJurisdictions"][value="${jurisdiction}"]`);
    }
    await page.fill('input[name="label"]', `WebKit ${jurisdiction}`);
    await page.locator('form:has(input[name="label"]) button[type="submit"]').first().click();
    await page.getByText(`WebKit ${jurisdiction}`).waitFor({ timeout: 15_000 });
    await cleared(`the library, after compiling WebKit ${jurisdiction}`);
  }
  const archived = "Ruleset archived. Offerings already pinned to it are unaffected.";
  for (const count of [1, 2]) {
    await page.getByRole("button", { name: "Archive", exact: true }).first().click();
    await page.waitForFunction((n) => [...document.querySelectorAll("span")].filter((el) => el.textContent === "archived").length === n, count, {
      timeout: 15_000,
    });
    await page.getByText(archived).waitFor({ timeout: 15_000 });
    await cleared(`the library, after archiving version ${count}`);
  }

  // …AND GONE ON RELOAD: the property — the old page re-showed it forever. The
  // address as it now reads, loaded again through `gotoSettled`: a bare
  // `reload` races Next's last history write exactly as a `goto` does.
  await gotoSettled(page, page.url());
  await page.waitForLoadState("networkidle");
  assert(
    !((await page.textContent("body")) ?? "").includes(archived),
    "the flash re-showed on reload — the URL was not cleared",
  );
  log("the ?msg= flash shows once: cleared after render, twice in a row through a form on one page, gone on reload");
}

/* ------------------------------------------------------------------ */

/**
 * Removes the users and tenants this run provisioned.
 *
 * Each run signs in with a fresh address, so without this every run leaves a
 * tenant behind — three had already accumulated before anyone looked. Matched
 * on the `webkit-` email prefix rather than on ids, because a run that dies
 * mid-flight never gets to report what it created.
 *
 * FK order matters and is the same one `smoke.mjs` learned: offerings before
 * assets before legal_entities, and marketplaces after offerings.
 */
async function cleanUp() {
  await sweepFixtures({
    url: process.env.MIGRATION_DATABASE_URL,
    deleteEmailLike: "webkit-%@example.invalid",
    checkEmailLike: "webkit-%",
    checkLabelLike: "webkit-%",
    log,
  });
}


/**
 * Blocks until the server is STABLY SERVING, or fails loud. Same gate as
 * `smoke.mjs`, and here it replaces something weaker in kind.
 *
 * The previous version scraped the server's own log for `Ready in`. That is a
 * mirror: it believes what the process SAYS about itself instead of asking the
 * serving surface whether it answers. It also could not distinguish "compiled"
 * from "accepting connections", which is the exact gap `fetch failed` fell
 * through in #81.
 *
 * Three consecutive answers, one probe interval apart, `Connection: close` so the
 * gate leaves no probe socket behind for the first real request to inherit. The
 * claim is precisely "stably serving across three probe intervals" — nothing
 * stronger. The dev-server residual is the same one `smoke.mjs` records.
 */
const READY_PROBES = 3;
const PROBE_INTERVAL_MS = 500;
const BOOT_TIMEOUT_MS = 120_000;

async function waitForBoot() {
  const started = Date.now();
  const deadline = started + BOOT_TIMEOUT_MS;
  let consecutive = 0;

  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`server exited with code ${server.exitCode}`);
    try {
      await fetch(`${ORIGIN}/sign-in`, { headers: { connection: "close" } });
      if (++consecutive >= READY_PROBES) return;
    } catch {
      consecutive = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, PROBE_INTERVAL_MS));
  }

  const elapsed = Date.now() - started;
  throw new Error(
    `server did not serve ${READY_PROBES} consecutive probes within ${BOOT_TIMEOUT_MS}ms ` +
      `(gave up after ${elapsed}ms, ${consecutive} consecutive at the end). ` +
      `Last of its own output:\n${output.trimEnd().split("\n").slice(-12).join("\n")}`,
  );
}

async function main() {
  server = spawn("pnpm", ["exec", "next", "dev", "--experimental-https", "-p", String(PORT)], {
    cwd: path.resolve(import.meta.dirname, ".."),
    env: { ...process.env, AUTH_URL: ORIGIN, AUTH_PROVIDER: "stub" },
  });
  server.stdout.on("data", (d) => (output += d.toString()));
  server.stderr.on("data", (d) => (output += d.toString()));

  log(`booting \`next dev --experimental-https\` on ${ORIGIN}`);
  await waitForBoot();

  browser = await webkit.launch();
  log(`WebKit ${browser.version()}`);

  await assertSecureCookiePolicy();
  const page = await signIn();
  await assertHardenedSessionCookie(page);
  await assertProfileOpens(page);
  await assertSignedInSurface(page);
  await assertFlashClears(page);
}

try {
  await main();
  // Deliberately NOT printed here — see the note in smoke.mjs.
} catch (error) {
  console.error(`\n✗ WEBKIT SMOKE FAILED: ${error.message}`);
  console.error(output.slice(-2000));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await cleanUp();
  server?.kill("SIGTERM");
}

if (!process.exitCode) console.log("\n✓ webkit smoke passed");
