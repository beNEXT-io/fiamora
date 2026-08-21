import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inviteCookie } from "@/app/_lib/invite-cookie";
import { inviteLinkCookie } from "@/app/_lib/invite-link-cookie";
import { verificationRefCookie } from "@/app/_lib/verification-ref-cookie";
import { filesMatching } from "@/test/source-scan";
import { resetAuthEnvForTests } from "../env";
import { pendingCookie } from "../pending";
import { sessionCookie } from "../session";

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
 * These tests are therefore table-driven on purpose: a fourth cookie is added
 * to the table, not to a new file, and the scan at the bottom is what makes
 * skipping the table impossible.
 */
const ORIGIN_HTTPS = "https://app.fiamora.example";
const ORIGIN_HTTP = "http://localhost:3000";

const COOKIES = [
  { base: "fiamora_session", get: () => sessionCookie(), refusal: /session cookies/ },
  { base: "fiamora_pending", get: () => pendingCookie(), refusal: /a pending sign-in cookie/ },
  { base: "fiamora_invite", get: () => inviteCookie(), refusal: /an invitation cookie/ },
  // The fourth, added by SPEC-0003 step 3 — a ROW, not a new file, which is what
  // the table was for. It inherited the production guard by construction rather
  // than by anyone remembering to copy it, which is the whole point of the
  // helper it goes through.
  {
    base: "fiamora_kyc_ref",
    get: () => verificationRefCookie(),
    refusal: /a verification reference cookie/,
  },
  // The fifth. It replaced a query parameter that had been carrying a live
  // invitation token in the operator's URL — and going through `hardenedCookie`
  // is what makes the production refusal true for it without anyone writing
  // that refusal a fifth time.
  {
    base: "fiamora_invite_link",
    get: () => inviteLinkCookie(),
    refusal: /an issued-invitation cookie/,
  },
];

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
});
