import { describe, expect, it } from "vitest";
import { REPO_ROOT, code, filesMatching } from "@/test/source-scan";
import { readFile } from "node:fs/promises";
import path from "node:path";

/*
 * ⚠ This guard reads the source through `code()` in `@/test/source-scan`, which
 * has a KNOWN OPEN HOLE tracked in issue #74: a string containing the two
 * characters that open a block comment shields the rest of that region from
 * every scan here. The parser-based replacement lands before the guard-integrity
 * re-review. Disclosed rather than carried quietly.
 */

/**
 * EVERY BANNER CODE THIS APP EMITS CAN BE RENDERED BY SOMETHING.
 *
 * `declaration_failed` was redirected to, was in the investor page's message
 * map, and was missing from that page's zod enum. One bad member makes zod
 * reject the whole object, so `msg` came out `undefined` and the banner rendered
 * NOTHING — a failed write reported as silence.
 *
 * THAT PARTICULAR SHAPE IS NOW UNREPRESENTABLE rather than guarded. All four
 * surfaces derive their enum from their map with
 * `z.enum(Object.keys(MAP) as …)`, so map and enum cannot disagree: there is no
 * second list to drift. The first assertion below is what keeps that true.
 *
 * WHAT DERIVATION CANNOT MAKE IMPOSSIBLE is a code that is emitted and declared
 * NOWHERE — a typo in a `redirect()`, or a new refusal someone forgot to write
 * a sentence for. It parses to `undefined` exactly as `declaration_failed` did,
 * and the screen is silent in exactly the same way. That is the second
 * assertion, and it is the one with teeth.
 */

/**
 * `?msg=` / `?error=` literals, as emitted in a redirect.
 *
 * The trailing lookahead is load-bearing, and both halves of it were found by
 * this test failing rather than by reasoning.
 * `?msg=order_${outcome.status}` starts with a literal, so a bare match captured
 * `order_` and reported a code nothing declares. Excluding only `$` was not
 * enough either: the engine simply BACKTRACKS to `order`, whose next character
 * is `_`, and matches that instead. The terminator therefore has to exclude
 * every character a code can contain. A prefix is not a code, and half-matching
 * one is worse than skipping it — it invents a finding and hides a real emitter
 * behind it.
 */
const EMITTED = /[?&](?:msg|error)=([a-z][a-z0-9_]*)(?![a-z0-9_$])/g;

/** A `key: "text"` or `key: { tone: …` entry inside a banner map. */
const DECLARED = /^ {2}([a-z][a-z0-9_]*):\s*(?:\n\s*)?(?:"|\{)/gm;

/**
 * INTERPOLATED EMITTERS, counted rather than resolved.
 *
 * A literal-only scan silently skips `?msg=order_${outcome.status}` — which is
 * the ONLY producer of `order_accepted`, `order_refused` and `order_unfilled`,
 * the three most load-bearing codes on the investor surface — and, since
 * SPEC-0005 W1, of `order_returned` (addendum 4, #3). Skipping it while
 * forty trivial literals keep the check green is the vacuity this whole slice
 * exists to stop.
 *
 * They cannot be resolved by a regex, so the number is pinned instead: a new
 * interpolating emitter changes the count and forces a decision about it here.
 * The three `order_*` codes are covered end to end by `pnpm smoke` instead;
 * the fourth, `order_returned`, by `order-words.test.tsx` (the key parses and
 * says its sentence) and the returned-order resume in `orders.test.ts`.
 */
const INTERPOLATED = /[?&](?:msg|error)=[a-z0-9_]*\$\{/g;

/**
 * Four whole-value interpolations — the entity's, the asset's and the
 * compiler's `created ? … : …` in their form pages' actions, and the
 * library's `shelve`, all moved from the issuance page's sections by desk
 * chore 4, unchanged — plus ONE partial —
 * `?msg=order_${outcome.status}` on the investor page, the sole producer of
 * `order_accepted`, `order_refused`, `order_unfilled` and `order_returned`.
 *
 * That fifth one is why the pattern allows a literal prefix before `${`: a
 * count that missed it would have been a count of the easy ones.
 *
 * THE SIXTH, AND THE DECISION FOR IT (SPEC-0005 W1): the asset page's act —
 * `?msg=${message}` in `o/[slug]/assets/[assetId]/actions.ts`. The value is
 * typed `ActMessage`, a key of `ACT_MESSAGES`, the very map the page reads
 * with `actMessageOf`, so a code nothing can render does not compile; and
 * `decision-words.test.tsx` renders every refusal's key through the page and
 * finds its sentence.
 *
 * THE SEVENTH, AND THE DECISION FOR IT (SPEC-0005 W2; addendum 1, ruling
 * 15(b)): the auditor's forms — `?tab=audit&msg=${message}` in the same
 * `actions.ts`. The value is typed `AuditMessage`, a key of `AUDIT_MESSAGES`,
 * the map the page reads with `auditMessageOf` on the Audit tab; and
 * `audit-words.test.tsx` renders every key through the page and finds its
 * sentence.
 *
 * THE EIGHTH, AND THE DECISION FOR IT (SPEC-0005 W3; addendum 1, ruling
 * 14; desk chore 6, §3.7): the seats' acts — `?msg=${message}` in
 * `actOnSeats`, the same `actions.ts`, still ONE emitter: its target decided
 * before it — the seats page, or for `seat_reason` and `seat_failed` the act
 * page the form was on. The value is typed `SeatMessage`, a key of the seats'
 * own list in `words.ts`, read back by `seatMessageOf` into `SEAT_WORDS` on
 * the seats page and the two act pages; and `seats-page.test.tsx` posts each
 * refusal through the action and finds its sentence on the page it lands on.
 *
 * THE NINTH, AND THE DECISION FOR IT (gate chore 3, R-36; the order §0.5): a
 * seat invitation's redeem — `/o?msg=${KEYS[cause.reason]}` in
 * `o/join/_redeem.ts`, the decision spelled once for the route and for
 * sign-in's action. Not new: it was the route's `searchParams.set("msg", …)`,
 * which this scan could not see, and spelling the decision once made it
 * visible — the point of counting. The value is `KEYS[…]`, typed
 * `RedeemMessage`, a member of `REDEEM_MESSAGES` in `words.ts`, which the
 * chooser reads back with `redeemMessageOf` into `SEAT_WORDS[…]`
 * (`w3-words.test.ts` holds the chooser to reading by key), so a code nothing
 * can render does not compile.
 *
 * THE TENTH, AND THE DECISION FOR IT (SPEC-0005 R1a, stop 5): New operator's
 * act — `?msg=${message}` in `console/operators/new/actions.ts`, a refusal by
 * name. The value is typed `ConsoleMessage`, a key of `CONSOLE_MESSAGES` in
 * `console/_components/words.ts`, the map the form page reads back with
 * `consoleMessageOf`; `CONSOLE_MESSAGES` is itself typed to hold a sentence for
 * every `OperatorRefusalCode`, so a code nothing can render does not compile;
 * and `console-pages.test.tsx` posts refusals through the action and finds
 * their sentences on the form page.
 *
 * THE ELEVENTH, AND THE DECISION FOR IT (SPEC-0005 R1c): `messageHref` in
 * `console/_components/words.ts` — `${page}?msg=${message}`, the ONE place
 * every R1c act builds its address (the platform seats' grant and revoke, the
 * operator invitation's issue and withdraw), so R1c adds one emitter, not one
 * per act. `message` is typed `ConsoleMessage`, a key of `CONSOLE_MESSAGES`,
 * which is typed to hold a sentence for every `PlatformSeatRefusalCode` (and
 * the invitation's) as well, so a code nothing can render does not compile;
 * and `console-pages.test.tsx` posts each refusal through its action and finds
 * its sentence on the page it lands on.
 *
 * THE TWELFTH, AND THE DECISION FOR IT (SPEC-0005 R1c, stop 4): an operator
 * invitation's redeem — `/o?msg=${KEYS[cause.reason]}` in
 * `o/join/_operator-redeem.ts`, the decision spelled once for its route and
 * sign-in's action, the ninth's shape one level up. The value is `KEYS[…]`,
 * typed `RedeemMessage`, a member of `REDEEM_MESSAGES` (its six
 * `operator_link_…` keys), which the chooser reads back with
 * `redeemMessageOf` into `SEAT_WORDS[…]`, so a code nothing can render does
 * not compile.
 */
const EXPECTED_INTERPOLATED = 12;

/** Every source file under `src/app` — the only place banners live or travel. */
async function appSources(): Promise<string[]> {
  return filesMatching(/./, {
    excluding: (file) => !file.startsWith("app/") || file.includes("__tests__"),
  });
}

async function bodyOf(relative: string): Promise<string> {
  return code(await readFile(path.join(REPO_ROOT, "apps/web/src", relative), "utf8"));
}

describe("banner codes", () => {
  it("derives every surface's enum from its map, so the two cannot drift", async () => {
    // The mechanism, asserted as a property of the tree rather than trusted.
    // A surface that spells its enum out by hand is the `declaration_failed`
    // shape waiting to happen, and this is what refuses it.
    const handWritten: string[] = [];
    for (const file of await appSources()) {
      const body = await bodyOf(file);
      if (!/\bz\.enum\(\[/.test(body)) continue;
      // `z.enum([...])` with literal members, in a file that also declares a
      // banner map, is the two-lists shape.
      if (/^ {2}[a-z][a-z0-9_]*:\s*(?:\n\s*)?(?:"|\{)/m.test(body)) handWritten.push(file);
    }
    expect(handWritten, "surfaces spelling out an enum beside their own map").toEqual([]);
  });

  it("emits no banner code that nothing can render", async () => {
    const files = await appSources();

    const declared = new Set<string>();
    const emitted = new Map<string, string>();

    for (const file of files) {
      const body = await bodyOf(file);
      for (const [, key] of body.matchAll(DECLARED)) declared.add(key as string);
      for (const [, key] of body.matchAll(EMITTED)) emitted.set(key as string, file);
    }

    // A floor, so a scan that silently stopped matching reads as broken rather
    // than as clean.
    expect(declared.size, "banner codes declared across the app").toBeGreaterThan(30);
    expect(emitted.size, "banner codes emitted across the app").toBeGreaterThan(15);

    const orphans = [...emitted.entries()]
      .filter(([key]) => !declared.has(key))
      .map(([key, file]) => `${key} (emitted in ${file})`)
      .sort();

    expect(orphans, "codes redirected to that no surface declares").toEqual([]);
  });

  it("counts the interpolated emitters it cannot resolve, rather than ignoring them", async () => {
    let interpolated = 0;
    for (const file of await appSources()) {
      interpolated += [...(await bodyOf(file)).matchAll(INTERPOLATED)].length;
    }
    expect(
      interpolated,
      "interpolated ?msg=/?error= emitters — a new one needs a decision, not a bigger number",
    ).toBe(EXPECTED_INTERPOLATED);
  });
});
