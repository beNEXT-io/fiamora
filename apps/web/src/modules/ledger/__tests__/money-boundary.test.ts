import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, filesMatching } from "@/test/source-scan";

/**
 * ADR-0011 §1: "no literal ×100, /100, or 'two decimal places' exists anywhere
 * outside the currency registry."
 *
 * That is a claim about the whole codebase, so no unit test can hold it — and a
 * claim held only by review decays on the first busy afternoon. It is asserted
 * here for the same reason the auth seam is (see auth/__tests__/seam-boundary):
 * the property is cheap to keep and expensive to recover once real amounts
 * exist, because retrofitting is data surgery rather than a patch.
 */

const REGISTRY = path.join("modules", "ledger", "money.ts");
const THIS_TEST = path.join("modules", "ledger", "__tests__", "money-boundary.test.ts");

describe("money boundary", () => {
  it("scales money nowhere but the currency registry", async () => {
    // Matches `* 100` and `/ 100` — the shape of a hand-rolled minor-units
    // conversion. Anchoring on the operator keeps Tailwind's `bg-neutral-100`
    // and friends out of it.
    const offenders = await filesMatching(/[*/]\s*100\b/, {
      // This file is exempt from itself: the pattern above is a literal match
      // for its own source.
      excluding: (file) => file === REGISTRY || file === THIS_TEST,
    });

    expect(offenders, "files converting money by a hardcoded factor of 100").toEqual([]);
  });

  it("keeps floats out of the ledger entirely", async () => {
    // SPEC-0002 B3. `Number(` is included deliberately: it is the quiet route
    // back to a float, and `Number(someBigint)` silently loses precision above
    // 2^53 — which a price in minor units reaches sooner than it looks.
    const offenders = await filesMatching(/\bparseFloat\b|\btoFixed\b|\bNumber\s*\(|\bMath\.round\b/, {
      within: path.join(SRC, "modules", "ledger"),
      excluding: (file) => file === THIS_TEST,
    });

    expect(offenders, "ledger files reaching for float arithmetic").toEqual([]);
  });

  it("formats money nowhere with toFixed", async () => {
    // Wider than the ledger: `toFixed` is a float formatter, so its appearance
    // anywhere means an amount became a float on the way to the screen.
    const offenders = await filesMatching(/\btoFixed\b/, {
      excluding: (file) => file === THIS_TEST,
    });

    expect(offenders, "files formatting with toFixed").toEqual([]);
  });
});
