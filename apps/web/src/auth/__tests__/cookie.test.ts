import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HARDENED_COOKIES } from "@/app/_lib/hardened-cookies";
import { filesMatching } from "@/test/source-scan";
import { resetAuthEnvForTests } from "../env";

/*
 * ⚠ This guard reads the source through `code()` in `@/test/source-scan`, which
 * has a KNOWN OPEN HOLE tracked in issue #74: a string containing the two
 * characters that open a block comment shields the rest of that region from
 * every scan here. No file in the tree currently trips it (bounded by the grep
 * in #74), and the parser-based replacement lands before the guard-integrity
 * re-review. Disclosed rather than carried quietly — a known hole a docblock
 * stopped mentioning is how this one was found.
 */

/**
 * Every cookie that claims `__Host-`, asserted as a SET.
 *
 * `session.test.ts` and `pending.test.ts` already prove their own cookies, and
 * that was the problem: the third one, `inviteCookie`, shipped in SPEC-0003
 * step 2 carrying a comment that said it mirrored `pendingCookie()` exactly.
 * It did not — it omitted the production guard, so in production over http the
 * session and the pending sign-in refused loudly while an invitation token
 * quietly downgraded to a cookie with no `Secure`. Nothing was asserting the
 * property across all of them, so nothing could notice.
 *
 * These tests are therefore table-driven on purpose — and the table is no
 * longer written here. It is `HARDENED_COOKIES`, the same list `sign-out`
 * clears, so the set this file proves and the set that route clears cannot
 * disagree. That was the second half of the same failure: sign-out knew about
 * two of the five, and nothing said the two lists were meant to be one.
 *
 * The two scans at the bottom are what make skipping it impossible: nothing
 * hardens a cookie outside the registry, and nothing joins the registry without
 * a refusal written down.
 */
const ORIGIN_HTTPS = "https://app.fiamora.example";
const ORIGIN_HTTP = "http://localhost:3000";

/**
 * How each cookie's production refusal names itself.
 *
 * Keyed on the base name and asserted against the registry's own key set below,
 * so a sixth cookie cannot be added to `HARDENED_COOKIES` and quietly skipped
 * here — it fails until its refusal is written down.
 */
const REFUSALS: Record<string, RegExp> = {
  fiamora_session: /session cookies/,
  fiamora_pending: /a pending sign-in cookie/,
  fiamora_invite: /an invitation cookie/,
  fiamora_kyc_ref: /a verification reference cookie/,
  fiamora_invite_link: /an issued-invitation cookie/,
  // SPEC-0005 W3 (addendum 1, ruling 3): the seat invitation's two — the
  // invitee's hop and the inviter's link — each a credential, each cleared at
  // sign-out by being here. Red until both join `HARDENED_COOKIES`.
  fiamora_seat_hop: /a seat-invitation hop cookie/,
  fiamora_seat_link: /an issued seat-invitation link cookie/,
  // SPEC-0005 R1c (stop 4): the operator invitation's two, the seat's one level up.
  fiamora_operator_hop: /an operator-invitation hop cookie/,
  fiamora_operator_link: /an issued operator-invitation link cookie/,
  // SPEC-0005 R1c (stop 8; the reading, F7): what a refused form keeps — an address, cleared at sign-out.
  fiamora_form_draft: /a refused form's draft cookie/,
};

/**
 * THE BASE NAME IS DERIVED, NOT LISTED. Over http the getter returns the
 * unprefixed name, so this asks each cookie what it is called rather than
 * keeping a second copy of five strings that would agree with themselves
 * forever.
 */
function readBaseNames(): string[] {
  const saved = process.env.AUTH_URL;
  process.env.AUTH_URL = ORIGIN_HTTP;
  resetAuthEnvForTests();
  try {
    return HARDENED_COOKIES.map((get) => get().name);
  } finally {
    // Restored, because this runs at collection time — before any `beforeEach`
    // exists to undo it.
    if (saved === undefined) delete process.env.AUTH_URL;
    else process.env.AUTH_URL = saved;
    resetAuthEnvForTests();
  }
}

const BASES = readBaseNames();

const COOKIES = HARDENED_COOKIES.map((get, i) => ({
  get,
  base: BASES[i] as string,
  refusal: REFUSALS[BASES[i] as string] as RegExp,
}));

describe("every hardened cookie, as one set", () => {
  const original = process.env.AUTH_URL;

  beforeEach(() => resetAuthEnvForTests());
  afterEach(() => {
    process.env.AUTH_URL = original;
    resetAuthEnvForTests();
    vi.unstubAllEnvs();
  });

  for (const { base, get, refusal } of COOKIES) {
    describe(base, () => {
      it("claims the prefix over https, and satisfies the contract it claims", () => {
        process.env.AUTH_URL = ORIGIN_HTTPS;
        resetAuthEnvForTests();

        const cookie = get();
        expect(cookie.name).toBe(`__Host-${base}`);
        // `__Host-` is a browser-enforced contract, not a naming convention: it
        // REQUIRES Secure and Path=/, and FORBIDS Domain. Claiming it without
        // satisfying it makes a browser discard the cookie entirely — which is
        // the failure that reached a real Safari and looked like a bad password.
        expect(cookie.options).toMatchObject({ secure: true, httpOnly: true, path: "/" });
        expect(cookie.options).not.toHaveProperty("domain");
      });

      it("drops the prefix AND Secure together over http", () => {
        process.env.AUTH_URL = ORIGIN_HTTP;
        resetAuthEnvForTests();

        const cookie = get();
        // Both or neither. Dropping Secure while keeping the name would violate
        // the prefix contract, and keeping Secure over http means WebKit stores
        // nothing at all.
        expect(cookie.name).toBe(base);
        expect(cookie.options).toMatchObject({ secure: false, httpOnly: true, path: "/" });
      });

      it("REFUSES to issue the relaxed form in production", () => {
        process.env.AUTH_URL = "http://app.fiamora.example";
        resetAuthEnvForTests();
        vi.stubEnv("NODE_ENV", "production");

        // The relaxation is a development affordance. In production it puts a
        // credential in clear text, so it fails closed rather than degrading.
        expect(() => get()).toThrow(refusal);
      });

      it("allows the hardened form in production", () => {
        process.env.AUTH_URL = ORIGIN_HTTPS;
        resetAuthEnvForTests();
        vi.stubEnv("NODE_ENV", "production");

        expect(get().name).toBe(`__Host-${base}`);
      });
    });
  }

  it("names the prefix in exactly one file, so a fourth cookie cannot hand-copy it", async () => {
    // CLAUDE.md workflow rule 9: this branch was applied by hand in three
    // places and the third drifted. The derivation now lives in `cookie.ts`
    // alone — and this is what keeps it there, because the next person to need
    // a cookie will copy whatever the nearest one does.
    const offenders = await filesMatching(/__Host-/, {
      excluding: (file) => file.includes("__tests__"),
    });

    expect(offenders).toEqual(["auth/cookie.ts"]);
  });

  it("hardens no cookie outside the registry, so sign-out cannot miss one", async () => {
    /*
     * THE COMPLETENESS CHECK, and it is what makes the registry a fact rather
     * than a list someone maintains. Sign-out clears exactly what is in
     * `HARDENED_COOKIES`; this says nothing hardens a cookie without being in
     * it. A sixth cookie in a new file reddens here before it can ship as a
     * credential that survives signing out.
     *
     * `auth/cookie.ts` is excluded because it DEFINES the helper rather than
     * calling it.
     *
     * ITS LIMIT, STATED: this counts FILES, so two cookies hardened in one file
     * would evade it. One cookie per module is what every caller does today,
     * and if that stops being true this assertion is what needs rewriting —
     * not the number quietly raised to match.
     */
    const callers = await filesMatching(/hardenedCookie\(/, {
      excluding: (file) => file.includes("__tests__") || file === "auth/cookie.ts",
    });

    expect(callers, "files hardening a cookie").toHaveLength(HARDENED_COOKIES.length);
  });

  it("writes a refusal for every cookie in the registry", () => {
    // The refusal map is the one hand-written thing left in this file, so it is
    // pinned to the registry rather than trusted. A cookie added to
    // `HARDENED_COOKIES` with no refusal here would otherwise assert
    // `toThrow(undefined)` — which passes for ANY error, including the wrong
    // one, and would have hidden exactly the omission this file exists to catch.
    expect(Object.keys(REFUSALS).sort()).toEqual([...BASES].sort());
  });
});
