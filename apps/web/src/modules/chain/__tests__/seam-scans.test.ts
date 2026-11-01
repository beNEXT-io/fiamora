import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code, sourceFiles } from "@/test/source-scan";

/*
 * ⚠ These guards read the source through `code()` in `@/test/source-scan`, which
 * has a KNOWN OPEN HOLE tracked in issue #74: a string containing the two
 * characters that open a block comment shields the rest of that region from
 * every scan here. No file in the tree currently trips it (bounded by the grep
 * in #74), and the parser-based replacement lands before the guard-integrity
 * re-review. Disclosed rather than carried quietly — a known hole a docblock
 * stopped mentioning is how this one was found.
 */

/**
 * SPEC-0004 C26 and C28 — two properties of the seam, scanned rather than
 * reviewed.
 *
 * WHAT THESE SCANS ARE FOR, and it is worth being exact because a scan believed
 * exhaustive is a scan that stops anyone looking. They are tripwires on the
 * CARELESS version of each mistake — the `parseFloat` reached for while parsing
 * a form field, the `compliance` import that autocomplete offered. Neither is a
 * proof, and the reasons differ:
 *
 *   C26 matches literal shapes, so any scale routed through a name defeats it —
 *   `const SCALE = 10; tokens * SCALE` passes clean. No regex closes that. The
 *   real guarantee is the TYPES: every amount-bearing field in the seam's
 *   declared shapes is `bigint`, and the last test here asserts that positively
 *   rather than only banning the negative.
 *
 *   C28 reads import statements, so a policy question asked by raw SQL against
 *   `verdicts` would be invisible. That one is covered from the other side —
 *   `module-boundaries` forbids `chain` reading a table it does not own, and
 *   bans `db.query.` and dynamic imports outright.
 *
 * SCOPED TO `modules/chain`, deliberately. The repo-wide money boundary already
 * bans `parseFloat` and `Number(` across every tracked file, so a second
 * repo-wide scan would be a duplicate that fails in the same place. What is NOT
 * already covered is the positive claim about the seam's own shapes, and the
 * float forms the money guard scopes to `modules/` for currency reasons.
 */

const SEAM = path.join(SRC, "modules", "chain");
const SELF = "seam-scans.test.ts";

/** The seam's own source: `modules/chain`, tests excluded. */
async function seamSources(): Promise<string[]> {
  const files = await sourceFiles(SEAM);
  // Segment, not substring — a checkout under a path containing "__tests__"
  // would otherwise exempt the entire module, which is how this class of
  // scoping bug has bitten `module-boundaries` before.
  return files.filter((f) => !f.split(path.sep).includes("__tests__"));
}

describe("SPEC-0004 C26: no float crosses the seam", () => {
  it("uses no float-producing conversion the money boundary does not already ban", async () => {
    // SCOPED TO WHAT IS NOT ALREADY HELD, and that is the correction this test
    // needed. It first re-scanned `parseFloat`, `Number(` and `toFixed` — which
    // `money-boundary` already bans across every TRACKED file in the repository,
    // a strictly stronger claim than a chain-scoped copy. The duplicate bought
    // nothing and cost something: writing those literals here made this file
    // trip the very guard it was duplicating.
    //
    // So the guarantee for those three lives where it always did, one file over,
    // and this scans the two the money boundary does NOT cover — both halves of
    // the counter-exhibit the spec names.
    const offenders: string[] = [];

    for (const file of await seamSources()) {
      const contents = code(await readFile(file, "utf8"));
      for (const [label, pattern] of [
        // The second half of `toSmallestUnit()`. `money-boundary` bans
        // `Math.round` and `Math.pow` but not this, and truncating a scaled
        // float is the same bug as rounding one.
        ["Math.floor", /\bMath\.floor\s*\(/],
        // The power form, scoped here so a chain file cannot reach a scale by
        // exponent even where the repo-wide scan's own scoping shifts.
        ["power-of-ten scaling", /\b10n?\s*\*\*/],
      ] as const) {
        if (pattern.test(contents)) {
          offenders.push(`${path.relative(SRC, file)}: ${label}`);
        }
      }
    }

    expect(offenders, "float-producing conversions in the chain seam").toEqual([]);
  });

  it("declares every amount-bearing field as bigint, which is the real guarantee", async () => {
    // THE POSITIVE CLAIM, and the one a ban cannot make. C26 says "no float type
    // in any command or response shape"; TypeScript has no float type, `number`
    // IS the float type, and the seam legitimately holds integer `number`s that
    // are not amounts — `decimals`, `eventCount`, a spec version, a queue depth.
    //
    // So this asserts the property that actually matters: every field whose NAME
    // says it carries an amount is declared `bigint`. Reading the declarations
    // rather than a list of them, so a field added tomorrow is covered.
    const AMOUNT_WORDS = /(supply|tokens|amount|delta|balance|quantity|minor)/i;
    const offenders: string[] = [];

    for (const file of await seamSources()) {
      const contents = code(await readFile(file, "utf8"));
      // `readonly name: Type;` or `name: Type;` in an interface body.
      for (const m of contents.matchAll(
        /^\s*(?:readonly\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\??\s*:\s*([^;=(){}]+);/gm,
      )) {
        const [, name = "", declared = ""] = m;
        if (!AMOUNT_WORDS.test(name)) continue;
        const type = declared.trim();
        if (!/^(bigint|string)(\s*\|\s*null)?$/.test(type)) {
          offenders.push(`${path.relative(SRC, file)}: ${name}: ${type}`);
        }
      }
    }

    expect(
      offenders,
      "amount-bearing fields in the seam declared as something other than bigint or string",
    ).toEqual([]);
  });

  it("does not port the reference UI's toSmallestUnit", async () => {
    // Named in the spec as the counter-exhibit, so named here. A scan for the
    // shape would already catch it; a scan for the NAME catches the copy that
    // arrives with the float arithmetic rewritten and the bug intact.
    const offenders: string[] = [];
    for (const file of await seamSources()) {
      const contents = code(await readFile(file, "utf8"));
      if (/toSmallestUnit/.test(contents)) offenders.push(path.relative(SRC, file));
    }
    expect(offenders, "files porting toSmallestUnit").toEqual([]);
  });
});

describe("SPEC-0004 C28: the seam holds no policy", () => {
  it("imports nothing from compliance — not even a type", async () => {
    // STRICTER THAN C28 ASKS, and by an existing rule rather than by choice.
    // C28 says "nothing beyond types"; `module-boundaries` ranks `chain` and
    // `compliance` as siblings, and a sibling edge is the shape that becomes a
    // cycle as soon as the other direction looks convenient. So the answer is
    // zero, which satisfies C28 a fortiori.
    const offenders: string[] = [];

    for (const file of await seamSources()) {
      const contents = code(await readFile(file, "utf8"));
      for (const m of contents.matchAll(/from\s*["']([^"']+)["']/g)) {
        const specifier = m[1] ?? "";
        const resolved = specifier.startsWith("@/")
          ? path.join(SRC, specifier.slice(2))
          : specifier.startsWith(".")
            ? path.resolve(path.dirname(file), specifier)
            : null;
        if (!resolved) continue;
        const rel = path.relative(SRC, resolved);
        if (rel === "modules/compliance" || rel.startsWith(`modules${path.sep}compliance${path.sep}`)) {
          offenders.push(`${path.relative(SRC, file)} → ${specifier}`);
        }
      }
    }

    expect(offenders, "seam files importing compliance").toEqual([]);
  });

  it("asks no eligibility question", async () => {
    // The subtler leak, and the one an import scan misses: the seam calling
    // `evaluate`, naming a ruleset, or branching on a verdict's decision. It may
    // hold a verdict REFERENCE — `mediate` takes one and passes it — and that is
    // exactly the line: passing an id is not reading a decision.
    const offenders: string[] = [];

    for (const file of await seamSources()) {
      const contents = code(await readFile(file, "utf8"));
      for (const [label, pattern] of [
        ["evaluate(", /evaluate\s*\(/i],
        ["ruleset", /ruleset/i],
        ["eligib", /eligib/i],
        // A verdict's CONTENT, as opposed to its reference. `verdictId` and
        // `VerdictRef` are permitted; a decision, grounds or an allow/deny is
        // the seam having an opinion.
        //
        // MATCHED AS BARE WORDS, and that is a correction. This first read
        // `/verdict\w*\s*\.\s*(decision|…)/`, which required the property to be
        // reached directly off something spelled `verdict…` — so the planted
        // mutation `(verdict as { decision?: string }).decision` walked straight
        // through, because the character before `.decision` was `)`. The guard
        // passed a violation, which is what mutation testing is for.
        //
        // `outcome` is deliberately NOT here: the taxonomy's own discriminant is
        // `outcome`, so banning it would ban the seam's own vocabulary.
        //
        // AND THE QUOTED WORD IS NOT A READ (chain chore 4): a person's hand is
        // of kind `"decision"` — the vocabulary of `chain_mediation_hands`'
        // CHECK, a table this module owns, which the seam writes and never
        // judges. Only the BARE word is a decision's content reached in code
        // (`verdict.decision`, `{ decision }`), so a word between quotes passes
        // and every unquoted one is still caught.
        ["decision", /(?<!["'`])\bdecision\b(?!["'`])/i],
        ["grounds", /\bgrounds\b/i],
        ["allowed/denied", /\b(allowed|denied|permitted)\b/i],
      ] as const) {
        if (pattern.test(contents)) offenders.push(`${path.relative(SRC, file)}: ${label}`);
      }
    }

    expect(offenders, "seam files answering an eligibility question").toEqual([]);
  });

  it("holds no key material, and names none (C8)", async () => {
    // C8 belongs to the custody PRs, but the seam is the surface it would leak
    // through, and the cheapest moment to assert "no key bytes here" is before
    // any exist. Public keys are permitted — they are public, and the projection
    // is keyed on one.
    const offenders: string[] = [];
    for (const file of await seamSources()) {
      const contents = code(await readFile(file, "utf8"));
      // SUBSTRINGS, NOT WORD-BOUNDED, and that too is a correction. These read
      // `/\bmnemonic\b/i` and `/\bsigner\b/i`, and the planted mutation
      // `readonly signerMnemonic?: string` passed BOTH: there is no word
      // boundary inside camelCase, so `\bmnemonic` never matches `signerMnemonic`
      // and `signer\b` never matches it either. A key-material scan that camel
      // case defeats is a scan that only catches the spelling nobody uses in
      // TypeScript.
      for (const [label, pattern] of [
        ["mnemonic", /mnemonic/i],
        ["seed", /seed/i],
        ["private key", /private_?key/i],
        ["secret key", /secret_?key/i],
        ["signer", /signer/i],
        ["signing key", /signing_?key/i],
      ] as const) {
        if (pattern.test(contents)) offenders.push(`${path.relative(SRC, file)}: ${label}`);
      }
    }
    expect(offenders, "seam files naming key material").toEqual([]);
  });
});

/** This file is a literal match for most of its own patterns. */
export const _self = SELF;
