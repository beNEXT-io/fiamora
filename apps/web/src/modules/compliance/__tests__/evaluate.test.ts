import { describe, expect, it } from "vitest";
import type { CurrencyCode } from "@/modules/ledger";
import {
  type EvaluationRequest,
  InvalidRulesetError,
  type ReasonCode,
  type RulesetDefinition,
  evaluate,
} from "../index";

/**
 * SPEC-0003 step 1 — `compliance.evaluate`: B14, B16, B19, B5b.
 *
 * Pure unit tests, no Postgres: this function reads a definition it is handed
 * and writes nothing. Persistence is step 5, and keeping the judgment separable
 * from the record of it is what makes replaying an old verdict possible at all.
 *
 * This is beat 5 — the regulator slide. The same investor is admitted by one
 * offering and refused by another, and the refusal has to be TRUE and legible.
 * So the tests here care as much about WHICH reason comes back as about
 * allowed/refused: a refusal for the wrong stated reason is worse than a bug,
 * because it looks like the system working.
 */

const GBP: CurrencyCode = "GBP";
const JPY: CurrencyCode = "JPY";
const KWD: CurrencyCode = "KWD";

/** A definition permitting GB professionals between £5.00 and £1,000.00. */
function definition(overrides: Partial<RulesetDefinition> = {}): RulesetDefinition {
  return {
    allowedJurisdictions: ["GB"],
    investorCategories: ["professional"],
    minInvestment: { minor: "500", currency: GBP },
    maxInvestment: { minor: "100000", currency: GBP },
    ...overrides,
  };
}

/**
 * Every fixture below is a VERIFIED subject, because that is the state these
 * tests were written to exercise — a ruleset's own judgment, not the gate in
 * front of it. `SUBJECT_NOT_VERIFIED` gets its own tests rather than being
 * folded into every existing assertion.
 */
const VERIFIED = new Date("2026-08-19T00:00:00Z");

function request(overrides: Partial<EvaluationRequest> = {}): EvaluationRequest {
  return {
    action: "INVEST",
    subject: { investorCategory: "professional", jurisdiction: "GB", verifiedAt: VERIFIED },
    amount: { amount: 5000n, currency: GBP },
    definition: definition(),
    rulesetVersion: "2026-08-18.1",
    ...overrides,
  };
}

describe("evaluate — the happy path exists", () => {
  it("admits a permitted subject inside the limits", () => {
    // First, so every refusal below is known to be discriminating rather than a
    // function that refuses everything.
    const result = evaluate(request());

    expect(result.allowed).toBe(true);
    expect(result.reasons).toEqual([]);
    expect(result.rulesetVersion).toBe("2026-08-18.1");
  });

  it("carries the version it judged against, unchanged", () => {
    // The pinned version is what a verdict is replayed against years later, so
    // evaluate must return the one it was handed rather than resolving its own.
    const result = evaluate(request({ rulesetVersion: "2019-01-01.7" }));
    expect(result.rulesetVersion).toBe("2019-01-01.7");
  });
});

describe("B19 / B5b: the three category outcomes are three distinct codes", () => {
  /*
   * The distinction this whole block exists for. Collapsing any two of these
   * would still produce a plausible-looking refusal, which is exactly why it
   * would survive review — and on the demo's closing slide, a vocabulary bug
   * would read as a lawful exclusion.
   */
  it("undeclared: the investor has not said what they are", () => {
    const result = evaluate(request({ subject: { investorCategory: null, jurisdiction: "GB", verifiedAt: VERIFIED } }));

    expect(result.allowed).toBe(false);
    expect(result.reasons).toEqual(["SUBJECT_CATEGORY_UNDECLARED"]);
  });

  it("not permitted: they said, and this deal excludes it", () => {
    const result = evaluate(
      request({ subject: { investorCategory: "retail", jurisdiction: "GB", verifiedAt: VERIFIED } }),
    );

    expect(result.allowed).toBe(false);
    expect(result.reasons).toEqual(["SUBJECT_CATEGORY_NOT_PERMITTED"]);
  });

  it("unknown to the ruleset: a vocabulary regression, which is a BUG", () => {
    // Not a category this platform knows. Reported apart from "not permitted"
    // because nobody can fix it by changing their circumstances — it means the
    // category list and a compiled definition have drifted, and a developer has
    // to look. B19a's scan exists to stop this happening; this is what it looks
    // like if it ever does.
    const result = evaluate(
      request({ subject: { investorCategory: "day_trader", jurisdiction: "GB", verifiedAt: VERIFIED } }),
    );

    expect(result.allowed).toBe(false);
    expect(result.reasons).toEqual(["SUBJECT_CATEGORY_UNKNOWN_TO_RULESET"]);
  });

  it("keeps all three apart, so no two can be conflated", () => {
    // Asserted as a set rather than case by case: if any two codes were merged,
    // the individual tests above could be made to pass by renaming, while this
    // one still fails.
    const codes = new Set<ReasonCode>();
    for (const category of [null, "retail", "day_trader"]) {
      const result = evaluate(request({ subject: { investorCategory: category, jurisdiction: "GB", verifiedAt: VERIFIED } }));
      for (const reason of result.reasons) codes.add(reason);
    }

    expect(codes.size, "three causes must produce three codes").toBe(3);
  });

  it("admits a newly-widened category when the ruleset names it", () => {
    // `high_net_worth` and `sophisticated` joined the vocabulary in this step.
    // A participation stamped with one had previously been unmatched by any
    // compilable ruleset, which is the collision the widening resolves.
    const result = evaluate(
      request({
        subject: { investorCategory: "high_net_worth", jurisdiction: "GB", verifiedAt: VERIFIED },
        definition: definition({ investorCategories: ["high_net_worth"] }),
      }),
    );

    expect(result.allowed).toBe(true);
  });
});

describe("jurisdiction", () => {
  it("refuses one the ruleset does not allow", () => {
    const result = evaluate(
      request({ subject: { investorCategory: "professional", jurisdiction: "FR", verifiedAt: VERIFIED } }),
    );

    expect(result.reasons).toEqual(["SUBJECT_JURISDICTION_NOT_PERMITTED"]);
  });

  it("refuses an undeclared jurisdiction distinctly", () => {
    const result = evaluate(
      request({ subject: { investorCategory: "professional", jurisdiction: null, verifiedAt: VERIFIED } }),
    );

    expect(result.reasons).toEqual(["SUBJECT_JURISDICTION_UNDECLARED"]);
  });

  it("matches case-insensitively, because the definition is canonicalised", () => {
    // `canonicalise` upper-cases and sorts jurisdictions at compile time, so a
    // subject carrying "gb" is the same jurisdiction rather than a different
    // one. Without this, a lower-cased snapshot would refuse an eligible
    // investor and the reason code would say the wrong thing.
    const result = evaluate(
      request({ subject: { investorCategory: "professional", jurisdiction: "gb", verifiedAt: VERIFIED } }),
    );

    expect(result.allowed).toBe(true);
  });
});

describe("B16: money comparison is registry-driven, in every currency shape", () => {
  /*
   * A same-currency bigint comparison is exponent-agnostic BY CONSTRUCTION,
   * which is precisely why these fixtures matter: they prove no path divides,
   * pads, or assumes two decimals on the way in. GBP alone could not tell a
   * correct implementation from one that silently multiplied by 100.
   */
  const shapes: Array<[CurrencyCode, string, string, string]> = [
    // currency, min minor, max minor, description of the scale
    [GBP, "500", "100000", "2-dp: £5.00 – £1,000.00"],
    [JPY, "500", "100000", "0-dp: ¥500 – ¥100,000"],
    [KWD, "500", "100000", "3-dp: 0.500 – 100.000 KWD"],
  ];

  for (const [currency, min, max, shape] of shapes) {
    describe(shape, () => {
      const limits = definition({
        minInvestment: { minor: min, currency },
        maxInvestment: { minor: max, currency },
      });
      const at = (amount: bigint) =>
        evaluate(request({ definition: limits, amount: { amount, currency } }));

      it("refuses one minor unit below the minimum", () => {
        expect(at(BigInt(min) - 1n).reasons).toEqual(["AMOUNT_BELOW_MINIMUM"]);
      });

      it("admits exactly the minimum", () => {
        expect(at(BigInt(min)).allowed).toBe(true);
      });

      it("admits exactly the maximum", () => {
        expect(at(BigInt(max)).allowed).toBe(true);
      });

      it("refuses one minor unit above the maximum", () => {
        expect(at(BigInt(max) + 1n).reasons).toEqual(["AMOUNT_ABOVE_MAXIMUM"]);
      });
    });
  }

  it("refuses a mismatched currency rather than converting it", () => {
    // No FX exists (ADR-0011 §3), so a GBP amount against a JPY limit has no
    // answer. Inventing one by ignoring the currency is how a limit silently
    // becomes 100x wrong — and the refusal names the currency, not the amount,
    // so nobody goes looking for a limit that was never the problem.
    const result = evaluate(
      request({
        definition: definition({
          minInvestment: { minor: "500", currency: JPY },
          maxInvestment: { minor: "100000", currency: JPY },
        }),
        amount: { amount: 5000n, currency: GBP },
      }),
    );

    expect(result.allowed).toBe(false);
    expect(result.reasons).toEqual(["AMOUNT_CURRENCY_MISMATCH"]);
  });

  it("does not compare amounts at all once the currencies disagree", () => {
    // An amount far below a mismatched limit must NOT also report
    // BELOW_MINIMUM: comparing across currencies is the thing being refused, so
    // producing a magnitude verdict alongside would assert the very comparison
    // the refusal says is impossible.
    const result = evaluate(
      request({
        definition: definition({
          minInvestment: { minor: "999999", currency: KWD },
          maxInvestment: { minor: "9999999", currency: KWD },
        }),
        amount: { amount: 1n, currency: GBP },
      }),
    );

    expect(result.reasons).toEqual(["AMOUNT_CURRENCY_MISMATCH"]);
  });

  it("evaluates an action carrying no amount", () => {
    // VIEW_OFFERING has no amount, and the limits must simply not apply rather
    // than refusing for a missing value.
    const result = evaluate(
      request({ action: "VIEW_OFFERING", amount: undefined }),
    );

    expect(result.allowed).toBe(true);
  });
});

describe("B14: determinism", () => {
  it("returns identical results for identical input, every time", () => {
    const input = request({
      subject: { investorCategory: "retail", jurisdiction: "FR", verifiedAt: VERIFIED },
      amount: { amount: 1n, currency: GBP },
    });

    const runs = Array.from({ length: 20 }, () => evaluate(input));
    for (const run of runs) {
      expect(run).toEqual(runs[0]);
    }
  });

  it("accumulates every failing ground, in a fixed order", () => {
    // Nothing short-circuits. An investor refused on three grounds is told all
    // three, and the audit record shows every one rather than whichever the
    // control flow reached first.
    //
    // The exact array is pinned, not just its contents: B14's claim is about
    // ORDER, and a set comparison would pass while the order drifted with the
    // next refactor.
    const result = evaluate(
      request({
        subject: { investorCategory: "retail", jurisdiction: "FR", verifiedAt: VERIFIED },
        amount: { amount: 1n, currency: GBP },
      }),
    );

    expect(result.allowed).toBe(false);
    expect(result.reasons).toEqual([
      "SUBJECT_CATEGORY_NOT_PERMITTED",
      "SUBJECT_JURISDICTION_NOT_PERMITTED",
      "AMOUNT_BELOW_MINIMUM",
    ]);
  });

  describe("SUBJECT_NOT_VERIFIED (SPEC-0003 step 4)", () => {
    it("refuses an unverified subject", () => {
      const result = evaluate(
        request({
          subject: { investorCategory: "professional", jurisdiction: "GB", verifiedAt: null },
        }),
      );

      expect(result.allowed).toBe(false);
      expect(result.reasons).toEqual(["SUBJECT_NOT_VERIFIED"]);
    });

    it("admits a subject whose verification cleared", () => {
      // The other half, so the check discriminates rather than always refusing.
      expect(evaluate(request()).allowed).toBe(true);
    });

    it("is DISTINCT from the category and jurisdiction refusals", () => {
      // Three different problems needing three different answers: declare
      // something, be verified, or be in a permitted place. Collapsing any pair
      // would send someone to fix the wrong thing.
      const result = evaluate(
        request({
          subject: { investorCategory: null, jurisdiction: null, verifiedAt: null },
        }),
      );

      expect(new Set(result.reasons).size, "three causes, three codes").toBe(3);
      expect(result.reasons).toContain("SUBJECT_CATEGORY_UNDECLARED");
      expect(result.reasons).toContain("SUBJECT_JURISDICTION_UNDECLARED");
      expect(result.reasons).toContain("SUBJECT_NOT_VERIFIED");
    });

    it("is reported LAST, which is the append contract holding", () => {
      // It reads oddly — a subject fact after the amount facts — and that is the
      // point. `REASON_ORDER` is a replay contract: a stored verdict must report
      // its reasons in the order it originally did, so a new code goes on the
      // end even when the tidy place is the middle. Pinned here so "tidying" it
      // fails a test rather than silently re-ordering history.
      const result = evaluate(
        request({
          subject: { investorCategory: null, jurisdiction: null, verifiedAt: null },
          amount: { amount: 999999n, currency: GBP },
        }),
      );

      expect(result.reasons).toEqual([
        "SUBJECT_CATEGORY_UNDECLARED",
        "SUBJECT_JURISDICTION_UNDECLARED",
        "AMOUNT_ABOVE_MAXIMUM",
        "SUBJECT_NOT_VERIFIED",
      ]);
    });
  });

  it("orders reasons by the declared order, not by the order checks run", () => {
    // Subject facts before amount facts, whichever failed. The array is a
    // property of the RULES rather than of evaluate's internal shape, so
    // reordering the checks cannot reorder the audit record.
    const result = evaluate(
      request({
        subject: { investorCategory: null, jurisdiction: null, verifiedAt: VERIFIED },
        amount: { amount: 999999n, currency: GBP },
      }),
    );

    expect(result.reasons).toEqual([
      "SUBJECT_CATEGORY_UNDECLARED",
      "SUBJECT_JURISDICTION_UNDECLARED",
      "AMOUNT_ABOVE_MAXIMUM",
    ]);
  });

  it("never reports the same reason twice", () => {
    const result = evaluate(
      request({ subject: { investorCategory: "retail", jurisdiction: "FR", verifiedAt: VERIFIED } }),
    );

    expect(new Set(result.reasons).size).toBe(result.reasons.length);
  });
});

describe("the boundary refuses malformed input", () => {
  it("rejects a request that is not a request", () => {
    expect(() => evaluate({ action: "INVEST" })).toThrow(InvalidRulesetError);
    expect(() => evaluate(null)).toThrow(InvalidRulesetError);
  });

  it("rejects an unknown action rather than evaluating it as something else", () => {
    expect(() => evaluate(request({ action: "TELEPORT" as never }))).toThrow(InvalidRulesetError);
  });
});
