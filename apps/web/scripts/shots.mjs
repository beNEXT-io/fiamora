/**
 * THE DESKS, PER PERSONA, AS PICTURES — and as a check (SPEC-0005 C1a).
 *
 *   pnpm shots        # after: FIXTURE_DATABASE=<name> pnpm fixture:desk
 *
 * # What it does
 *
 * Boots the dev server, signs in as each of the fixture's four people THROUGH
 * THE SIGN-IN PAGE, in a browser — the address typed, the code read from the
 * server's own terminal, which is the stub provider's delivery channel, and
 * typed back — opens both operators' desks as each of them, and saves one PNG
 * per line of the brief's checklist that has a screen, under `docs/gates/c1a/`.
 *
 * THE STUB IS NOT WEAKENED to make this possible: no fixed code, no bypass, no
 * cookie forged by the script. The session each picture is taken under is one
 * the app issued to a browser that typed a code.
 *
 * # It is a check as well as a camera
 *
 * A picture of the wrong thing is worse than no picture, so every shot states
 * what the page must say and the run FAILS where it does not:
 *
 *   - the HTTP status Next sent — which the vitest suite cannot see;
 *   - the words in `<main>`, line for line, as the brief's checklist has them;
 *   - what must NOT be in the page's source: the other operator's assets. The
 *     source is the markup PLUS the Flight payload, decoded and re-joined
 *     (`pageSource`, rule 30) — a server component's props are published even
 *     where nothing renders them (rule 19);
 *   - that the refusal at an operator the person holds nothing in, and at an
 *     operator that does not exist, are the same status and the same words.
 *
 * # What it is not
 *
 * NOT PART OF THE GATE, and it never will be: it needs the fixture in the
 * developer's own database, it writes files into the tree, and it signs four
 * people in — which, as sign-in stands today, provisions a tenant for each of
 * them that has no membership (Priya and Tom). That is the app's behaviour,
 * not this script's; C1b's landing rules are where it changes.
 *
 * STOP ANY RUNNING DEV SERVER FIRST. This boots its own, because the codes
 * arrive on the server's stdout and only a parent can read a child's; two dev
 * servers over one `.next` corrupt each other.
 *
 * WebKit, because it is the engine `pnpm smoke:webkit` already requires
 * (`pnpm exec playwright install webkit`) — nothing further to install.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { webkit } from "@playwright/test";

import { assert, createHarness } from "./_harness.mjs";
import { pageSource } from "./_page-source.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");

const PORT = Number.parseInt(process.env.SHOTS_PORT ?? "3220", 10);
const ORIGIN = `http://localhost:${PORT}`;
// `SHOTS_OUT` takes the pictures somewhere else — which is how this script's own
// checks are mutation-tested without the tree's PNGs being retaken by a run
// that was meant to fail.
const OUT = process.env.SHOTS_OUT
  ? path.resolve(process.env.SHOTS_OUT)
  : path.resolve(import.meta.dirname, "..", "..", "..", "docs", "gates", "c1a");
const SHOWN = path.relative(path.resolve(import.meta.dirname, "..", "..", ".."), OUT);

const REFUSAL = ["You hold no seat here."];
const EMPTY_DESK = ["You belong to this operator but hold no seat on any of its assets."];
const HALFORD_ONLY = ["Walkthrough Ordinaries", "Riverside Loan Notes", "Halford Demo"];
const ABC_ONLY = ["Cinecity", "ABC Fintech"];
const EVERY_NAME = [...HALFORD_ONLY, ...ABC_ONLY];

/**
 * The shots, in the order of the brief's checklist. `says` is `<main>`'s text,
 * line for line; `never` is what the page's SOURCE must not contain.
 */
const PEOPLE = [
  {
    who: "priya",
    email: "priya@halford.demo",
    shots: [
      {
        click: "02",
        path: "/o/halford-demo/desk",
        status: 200,
        says: ["Walkthrough Ordinaries · mediator", "Riverside Loan Notes · mediator, auditor"],
        never: ABC_ONLY,
      },
      { click: "03", path: "/o/abc-fintech/desk", status: 200, says: ["Cinecity Fund units · mediator"], never: HALFORD_ONLY },
    ],
  },
  {
    who: "tom",
    email: "tom@halford.demo",
    shots: [
      { click: "04", path: "/o/halford-demo/desk", status: 200, says: ["Walkthrough Ordinaries · auditor"], never: ["Riverside", ...ABC_ONLY] },
      { click: "05", path: "/o/abc-fintech/desk", status: 404, says: REFUSAL, never: EVERY_NAME, refusal: true },
      { click: "06", path: "/o/nobody-here/desk", status: 404, says: REFUSAL, never: EVERY_NAME, refusal: true },
    ],
  },
  {
    who: "ade",
    email: "ade@abc.demo",
    shots: [
      { click: "07", path: "/o/abc-fintech/desk", status: 200, says: EMPTY_DESK, never: ["Cinecity", ...HALFORD_ONLY] },
      { click: "07b", path: "/o/halford-demo/desk", status: 404, says: REFUSAL, never: EVERY_NAME, refusal: true },
    ],
  },
  {
    who: "martin",
    email: "martin@halford.demo",
    shots: [
      {
        click: "08",
        path: "/o/halford-demo/desk",
        status: 200,
        says: ["Walkthrough Ordinaries · issuer, mediator", "Riverside Loan Notes · mediator"],
        never: ABC_ONLY,
      },
      { click: "08b", path: "/o/abc-fintech/desk", status: 404, says: REFUSAL, never: EVERY_NAME, refusal: true },
      // The legacy path, as it always has: only that it opens, and for whom.
      { click: "08c", path: "/signed-in/issuance", status: 200, contains: ["Halford Demo Ltd"], never: ABC_ONLY },
    ],
  },
];

const log = (message) => console.log(`  ${message}`);

let output = "";
const server = spawn("pnpm", ["exec", "next", "dev", "-p", String(PORT)], {
  env: { ...process.env, AUTH_URL: ORIGIN, AUTH_PROVIDER: "stub" },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", (chunk) => (output += chunk));
server.stderr.on("data", (chunk) => (output += chunk));

const { waitForBoot, waitForCode } = createHarness({
  origin: ORIGIN,
  readOutput: () => output,
  isAlive: () => (server.exitCode === null ? true : server.exitCode),
});

let browser;
const shutdown = () => {
  if (!server.killed) server.kill("SIGTERM");
};
process.on("exit", shutdown);
process.on("SIGINT", () => process.exit(130));

/**
 * Signs in through the page, as a person does, and closes that page.
 *
 * A server action's redirect is a CLIENT navigation: the address changes to
 * `/signed-in` before the page behind it has arrived. A `goto` issued then is
 * interrupted by the navigation still in flight — so this waits for the
 * landing to settle, and every shot is taken in a page of its own, in the same
 * context, where the session cookie already is.
 */
async function signIn(context, email) {
  const page = await context.newPage();
  await page.goto(`${ORIGIN}/sign-in`);
  const from = output.length;
  await page.fill('input[name="email"]', email);
  await page.click('button:has-text("Email me a sign-in code")');
  await page.waitForURL("**/sign-in?sent=1**");
  const code = await waitForCode(from);
  await page.fill('input[name="code"]', code);
  await page.click('button:has-text("Sign in")');
  await page.waitForURL("**/signed-in**");
  await page.waitForLoadState("networkidle");
  await page.close();
}

const words = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

try {
  mkdirSync(OUT, { recursive: true });
  log(`booting \`next dev\` on ${ORIGIN}`);
  await waitForBoot();
  browser = await webkit.launch();

  const refusals = [];
  let taken = 0;

  for (const person of PEOPLE) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await signIn(context, person.email);
    log(`signed in as ${person.email}, through the page`);

    for (const shot of person.shots) {
      const page = await context.newPage();
      const response = await page.goto(`${ORIGIN}${shot.path}`, { waitUntil: "networkidle" });
      const status = response?.status();
      const said = words(await page.locator("main").innerText());
      const source = pageSource(await page.content(), "dev");
      const where = `${person.who} at ${shot.path}`;

      assert(
        status === shot.status,
        `${where}: status ${status}, expected ${shot.status}` +
          (status === 404 && shot.status === 200
            ? " — is the fixture planted in the database the dev server reads? (FIXTURE_DATABASE=<name> pnpm fixture:desk)"
            : ""),
      );
      if (shot.says) {
        assert(
          JSON.stringify(said) === JSON.stringify(shot.says),
          `${where}: the page says ${JSON.stringify(said)}, expected ${JSON.stringify(shot.says)}`,
        );
      }
      for (const phrase of shot.contains ?? []) {
        assert(said.some((line) => line.includes(phrase)), `${where}: "${phrase}" is not on the page`);
      }
      for (const phrase of shot.never) {
        assert(!source.includes(phrase), `${where}: "${phrase}" is in the page's source, and must not be`);
      }
      if (shot.refusal) refusals.push({ where, status, said: JSON.stringify(said) });

      const file = `${shot.click}-${person.who}-${shot.path.replace(/^\//, "").replace(/\//g, "-")}.png`;
      await page.screenshot({ path: path.join(OUT, file), fullPage: true });
      await page.close();
      taken += 1;
      log(`✓ ${shot.click} ${where} — ${status} — ${said.slice(0, 3).join(" | ")} → ${SHOWN}/${file}`);
    }
    await context.close();
  }

  // ONE REFUSAL. Every one taken above — another operator's desk, nobody's
  // desk, as four different people — is the same status and the same words.
  const [first, ...rest] = refusals;
  for (const other of rest) {
    assert(
      other.status === first.status && other.said === first.said,
      `the refusal at ${other.where} (${other.status} ${other.said}) is not the refusal at ${first.where} (${first.status} ${first.said})`,
    );
  }
  log(`✓ ${refusals.length} refusals, one answer: ${first.status} ${first.said}`);
  console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/\n`);
} catch (cause) {
  console.error(`\n✗ SHOTS FAILED: ${cause instanceof Error ? cause.message : cause}\n`);
  console.error(output.trimEnd().split("\n").slice(-15).join("\n"));
  process.exitCode = 1;
} finally {
  await browser?.close();
  shutdown();
}
