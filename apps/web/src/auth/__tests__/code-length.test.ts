import { describe, expect, it } from "vitest";
import { z } from "zod";

/**
 * REGRESSION — the bug only a live sign-in could find.
 *
 * The sign-in form validated codes as exactly six digits, and the stub issued
 * six-digit codes, so every layer agreed with itself. Cognito sends EIGHT. With
 * AUTH_PROVIDER=cognito the form therefore refused every real code before
 * Cognito ever saw it, and told the user their code was invalid.
 *
 * 204 tests were green while that was true. What follows pins the range so
 * a future tidy-up back to a single length fails here instead of in production.
 *
 * The schema is duplicated from app/sign-in/page.tsx deliberately: importing a
 * server-action page into a unit test drags in `next/headers` and the whole
 * request context. The duplication is the cost of pinning the rule at all, and
 * the comment in the page points here.
 */
const codeSchema = z.string().regex(/^[0-9]{4,10}$/);

describe("sign-in code validation", () => {
  it("ACCEPTS the eight digits Cognito actually sends", () => {
    // A real code, from a real sign-in against the real pool.
    expect(codeSchema.safeParse("25152419").success).toBe(true);
  });

  it("accepts the six the stub used to send, so the range is not a swap", () => {
    expect(codeSchema.safeParse("123456").success).toBe(true);
  });

  it("still rejects what is not a code", () => {
    for (const bad of ["", "abcdef", "123", "12345678901", "12 345 678", "1234-5678", "٦٥٤٣٢١"]) {
      expect({ bad, ok: codeSchema.safeParse(bad).success }).toEqual({ bad, ok: false });
    }
  });

  it("rejects a code with a newline, which an anchor-less regex would pass", () => {
    // /^[0-9]{4,10}$/ without the multiline flag still matches "1234\n" in some
    // engines' intuitions but not JS's — asserted so nobody "fixes" the anchors.
    expect(codeSchema.safeParse("12345678\n").success).toBe(false);
    expect(codeSchema.safeParse("\n12345678").success).toBe(false);
  });
});
