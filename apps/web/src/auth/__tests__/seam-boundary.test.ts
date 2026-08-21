import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code, filesMatching } from "@/test/source-scan";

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
 * The seam is only worth having if nothing routes around it.
 *
 * ADR-0008's fallback — switch to Auth0 EU if the Cognito magic-link work
 * overruns — is only cheap while every caller depends on the interface rather
 * than a provider. That property degrades silently: one convenient import from
 * a route handler, and the swap quietly becomes a rewrite. So it is asserted,
 * not reviewed by eye.
 */

const outsideAuth = (relative: string) => relative.startsWith(`auth${path.sep}`);

describe("auth seam boundary", () => {
  it("nothing outside src/auth imports a provider implementation", async () => {
    const offenders = await filesMatching(/from\s+["'].*auth\/providers\//, {
      excluding: outsideAuth,
    });

    expect(offenders, "files outside src/auth importing auth/providers/*").toEqual([]);
  });

  it("no provider name appears outside src/auth", async () => {
    // Catches the subtler leak: a route or component branching on "cognito",
    // which is provider coupling even without an import.
    const offenders = await filesMatching(/\bcognito\b|\bauth0\b/i, { excluding: outsideAuth });

    expect(offenders, "files outside src/auth naming a specific provider").toEqual([]);
  });

  it("the seam exposes no provider-specific types", async () => {
    const seam = code(await readFile(path.join(SRC, "auth/seam.ts"), "utf8"));
    expect(seam).not.toMatch(/\bcognito\b/i);
    expect(seam).not.toMatch(/id_token|access_token|refresh_token|jwks/i);
  });
});
