import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, filesMatching } from "@/test/source-scan";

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
 * ADR-0011 §1: "no literal ×100, /100, or 'two decimal places' exists anywhere
 * outside the currency registry."
 *
 * That is a claim about the whole codebase, so no unit test can hold it — and a
 * claim held only by review decays on the first busy afternoon. It is asserted
 * here for the same reason the auth seam is (auth/__tests__/seam-boundary): the
 * property is cheap to keep and expensive to recover, because retrofitting it
 * once real amounts exist is data surgery rather than a patch.
 *
 * WHAT THESE SCANS DO NOT CATCH — read this before trusting them.
 *
 * They match literal *shapes*, so any scale routed through a name defeats them:
 * `const SCALE = 100; amount * SCALE`, a factor read from config, or an exponent
 * computed at runtime all pass clean. No regex can close that, and pretending
 * otherwise is worse than the gap, because a test believed to be exhaustive
 * stops anyone looking.
 *
 * So this is a tripwire on the careless version of the mistake, not a proof of
 * the ADR clause. The real guarantee is behavioural and lives in money.test.ts,
 * where one input string parses to three different amounts depending on the
 * currency — that is what a hardcoded scale cannot survive.
 */

const REGISTRY = path.join("modules", "ledger", "money.ts");
const THIS_TEST = path.join("modules", "ledger", "__tests__", "money-boundary.test.ts");
/** Coerces a session expiry timestamp, not an amount. The one float excusable. */
const SESSION_EXPIRY = path.join("auth", "session.ts");

/** This file is a literal match for most of its own patterns. */
const self = (file: string) => file === THIS_TEST;

describe("money boundary", () => {
  it("scales money nowhere but the currency registry", async () => {
    // Covers the operator on either side (`amount * 100`, `100n * amount`),
    // the bigint spelling (`100n`, `BigInt(100)`) and the power forms
    // (`10 ** 2`, `Math.pow(10, 2)`). Anchoring on an operator or a call keeps
    // Tailwind's `bg-neutral-100` and friends out of it.
    const offenders = await filesMatching(
      /[*/]\s*100n?\b|\b100n?\s*[*/]|\b10n?\s*\*\*|BigInt\(\s*100\b|Math\.pow\(\s*10\b/,
      { excluding: (file) => file === REGISTRY || self(file) },
    );

    expect(offenders, "files converting money by a hardcoded factor of 100").toEqual([]);
  });

  it("hardcodes a decimal-place count nowhere — the registry included", async () => {
    // The other half of ADR-0011 §1, and the one a ×100 scan misses entirely:
    // a grammar that writes down "two decimal places" as `\d{1,2}`. Deliberately
    // *not* exempting the registry, because the registry derives its quantifier
    // from the exponent too — `\d{1,${exponent}}` has no literal to match, so it
    // needs no exemption, and asserting that is a stronger statement.
    const offenders = await filesMatching(/\\d\{1,\d\}/, { tracked: true, excluding: self });

    expect(offenders, "files hardcoding a fractional-digit count in a regex").toEqual([]);
  });

  it("pads money to a literal width nowhere in modules/", async () => {
    // `padEnd(2, "0")` is the same bug wearing different clothes. Scoped to
    // `modules/` rather than all of src because padding to a fixed width is
    // perfectly legitimate outside the money path — auth pads a one-time code —
    // and a scan that cries wolf there is a scan someone eventually deletes.
    const offenders = await filesMatching(/pad(?:Start|End)\(\s*\d/, {
      within: path.join(SRC, "modules"),
      excluding: self,
    });

    expect(offenders, "module files padding to a hardcoded width").toEqual([]);
  });

  it("keeps floats off the money path — all of src, not just the ledger", async () => {
    // SPEC-0002 B3 names `ledger`'s money path and `platform`'s offering path.
    // Scanning all of src covers both without waiting for the second to exist,
    // and reaches the place a float is likeliest to appear: the offering *form*
    // in src/app, where a price arrives as a string and `Number(field)` is the
    // obvious wrong reflex.
    //
    // `Number(` earns its place: it is the quiet route back to a float, and
    // `Number(someBigint)` silently loses precision above 2^53 — which a price
    // in minor units reaches sooner than it looks.
    //
    // One exclusion, named rather than scoped: auth/session.ts coerces a session
    // expiry timestamp, which is not money. Naming it keeps the scan honest
    // everywhere else — and if a second file ever needs excusing, that is a
    // prompt to think about why, not a line to add without reading.
      //
      // THE SECOND EXCUSE ARRIVED, AND IT BECAME A RULE RATHER THAN A LIST —
      // which is what the paragraph above asked for. Widening this scan to the
      // whole tracked repository (it reached only `src` before, so the harness
      // driving every money form was invisible to it) surfaced two more
      // `Number(` sites: both parse a PORT from the environment, and one does
      // arithmetic on it, so neither can simply drop the coercion.
      //
      // `Number(process.env…)` is excluded BY SHAPE, not by filename, because
      // money never arrives from the environment here — no price, no limit, no
      // amount is read from a variable. A third port needs no edit; a `Number(`
      // on anything else still fails, in any file.
    const offenders = await filesMatching(
      /\bparseFloat\b|\btoFixed\b|\bNumber\s*\((?!\s*process\.env)|\bMath\.round\b/,
      { tracked: true, excluding: (file) => self(file) || file === SESSION_EXPIRY },
    );

    expect(offenders, "files reaching for float arithmetic").toEqual([]);
  });

  it("formats money nowhere with toFixed", async () => {
    // Overlaps the scan above but keeps its own test, because this is the one
    // with no exclusions at all: `Number(` has an honest non-money use, and
    // `toFixed` has none anywhere in this codebase. Its appearance in any file,
    // auth included, means an amount became a float on the way to the screen.
    const offenders = await filesMatching(/\btoFixed\b/, { tracked: true, excluding: self });

    expect(offenders, "files formatting with toFixed").toEqual([]);
  });
});
