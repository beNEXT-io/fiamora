import path from "node:path";
import { readFile } from "node:fs/promises";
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

const SELF = "verification-seam.test.ts";
const self = (file: string) => file.endsWith(SELF);

/**
 * B6 — the verification seam is vendor-neutral (invariant 8).
 *
 * A source scan rather than a review convention, for `seam-boundary.test.ts`'s
 * reason: the subtle leak is not an import but a branch. A route that behaves
 * differently for one provider's payload shape has coupled to that provider
 * without importing anything, and nothing but a scan sees it.
 *
 * The names are listed in ONE place, here, so adding a candidate to the
 * shortlist is one edit rather than a hunt. Comments are stripped before
 * matching (`code()`), so a docblock may still discuss a vendor by name — the
 * rule is about code, and a scan that punished the rationale would push out
 * exactly the documentation worth keeping.
 */
const CANDIDATE_VENDORS = [
  "sumsub",
  "onfido",
  "persona",
  "jumio",
  "veriff",
  "trulioo",
  "shufti",
  "complyadvantage",
];

describe("B6: the verification seam names no vendor", () => {
  it("has no candidate vendor name anywhere in src", async () => {
    const pattern = new RegExp(`\\b(${CANDIDATE_VENDORS.join("|")})\\b`, "i");
    const offenders = await filesMatching(pattern, { excluding: self });

    expect(offenders, "files naming a candidate KYC vendor").toEqual([]);
  });

  it("lists names to forbid, so the scan above is not vacuous", () => {
    // The companion to every constant-driven scan (B19a's precedent). An emptied
    // or renamed list would make the alternation match nothing, and the scan
    // would report success about a rule that had stopped existing. Asserting the
    // list is non-empty is what makes the green above mean something.
    expect(CANDIDATE_VENDORS.length).toBeGreaterThan(3);
    for (const name of CANDIDATE_VENDORS) expect(name).toMatch(/^[a-z]+$/);
  });

  it("exposes no vendor-shaped field on its own contract", async () => {
    // The seam file itself, read directly. Our contract is `start`, `decide` and
    // a reference we hash; a vendor's is applicant ids, inspection ids, webhook
    // types and document images. If one of those words appears here, the
    // interface has taken a provider's shape even with no name attached.
    const seam = code(await readFile(path.join(SRC, "modules/compliance/index.ts"), "utf8"));

    expect(seam).not.toMatch(/applicantId|inspectionId|documentImage|selfie|docType/i);
  });

  it("stores no identity document or media field", async () => {
    // ADR-0009: documents and media stay with the vendor, ALWAYS — whichever way
    // the parked design questions are answered. A `provider_ref` is a pointer,
    // and a pointer is not the thing it points at.
    const schema = code(await readFile(path.join(SRC, "db/schema.ts"), "utf8"));
    const kycTable = schema.slice(schema.indexOf('"kyc_cases"'), schema.indexOf('"verdicts"'));

    expect(kycTable).not.toMatch(/document|image|passport|dateOfBirth|address|selfie/i);
  });
});

/**
 * The jurisdiction shape, written once (CLAUDE.md workflow rule 9).
 *
 * It had been written by hand in THREE places — two zod schemas and an HTML
 * `pattern` attribute — which is past the threshold, and the copies had already
 * drifted: one trimmed before matching and one did not, and nobody could say
 * whether that was intent or accident. That unanswerable question is the case
 * for a single source, and this is what keeps it single.
 */
describe("one jurisdiction validator", () => {
  it("writes the two-letter shape nowhere but the validator that owns it", async () => {
    // Catches EVERY syntactic embodiment, not just the zod literal: an HTML
    // `pattern="[A-Za-z]{2}"` is the same rule in a different notation, and a
    // scan that saw only one of them would guard the instance rather than the
    // class — reporting all-clear while a copy sat in a form.
    const offenders = await filesMatching(/\[A-Za-z\]\{2\}|\[A-Z\]\{2\}/, {
      excluding: (file) =>
        self(file) ||
        file === path.join("modules", "compliance", "index.ts") ||
        // `db/schema.ts` carries the STORAGE form as a SQL CHECK, and SQL cannot
        // import. Exactly the exception the currency shape already takes, and
        // for the same reason: the database constrains the form of what is
        // stored, the module constrains what is accepted, and neither is a copy
        // of the other. Excluded explicitly rather than by a pattern that
        // happens to miss it.
        file === path.join("db", "schema.ts") ||
        // A THIRD KIND of exception, and it is not a restatement. The
        // jurisdiction CENSUS names the shape to FIND it: it sweeps
        // `pg_constraint` for every jurisdiction-named column lacking a CHECK
        // whose definition contains this substring, so the literal is its search
        // term. A census that cannot name what it looks for cannot look for it.
        // The two exclusions above express the rule in another notation; this
        // one expresses nothing, and is what keeps the three hand-written CHECKs
        // honest now that the exported constant is gone (#83).
        file === path.join("db", "__tests__", "security-substrate.test.ts"),
    });

    expect(offenders, "files restating the jurisdiction shape").toEqual([]);
  });
});
