import { describe, expect, it } from "vitest";
import type { CurrencyCode, Money } from "../index";
import {
  CurrencyNotOfferableError,
  InvalidAmountError,
  UnknownCurrencyError,
  assertCurrency,
  currencyLabel,
  formatMoney,
  isOfferable,
  minorUnitExponent,
  MixedCurrencyError,
  assertRepresentable,
  moneyFromMinorUnits,
  multiplyMoney,
  offerableCurrencies,
  parseMoney,
  sumMoney,
  toDecimalString,
} from "../index";

/**
 * SPEC-0002 step 1 — money in `ledger`, registry-driven (ADR-0011).
 *
 * Imported through `index.ts` rather than `../money`, because that is the only
 * path a consumer is allowed to use (modules/README rule 1) — a test that
 * reaches past the public interface proves something no caller can rely on.
 *
 * Pure unit tests: no Postgres. Everything here is arithmetic on strings.
 *
 * Every case is stated for three currency *shapes*, not three currencies:
 * GBP (2 minor-unit digits), JPY (0) and KWD (3). Only GBP is sellable today,
 * but a suite that only ever sees 2dp cannot tell a registry lookup from a
 * hardcoded 2 — and that is precisely the bug ADR-0011 exists to prevent.
 */

const GBP = "GBP";
const JPY = "JPY";
const KWD = "KWD";

describe("currency registry (B1)", () => {
  it("knows each currency's minor-unit exponent", () => {
    expect(minorUnitExponent(GBP)).toBe(2);
    expect(minorUnitExponent(JPY)).toBe(0);
    expect(minorUnitExponent(KWD)).toBe(3);
  });

  it("rejects a currency it does not know", () => {
    expect(() => minorUnitExponent("XYZ")).toThrow(UnknownCurrencyError);
    expect(() => parseMoney("1.00", "XYZ")).toThrow(UnknownCurrencyError);
    // Cast on purpose: the type stops this being written by accident, and this
    // asserts the runtime guard still refuses it when someone forces it past.
    expect(() => formatMoney({ amount: 1n, currency: "XYZ" as CurrencyCode })).toThrow(
      UnknownCurrencyError,
    );
  });

  it("treats the code as an identifier, so case is not meaningful", () => {
    expect(parseMoney("12.50", "gbp")).toEqual({ amount: 1250n, currency: GBP });
    expect(minorUnitExponent("kwd")).toBe(3);
  });

  it("separates what it can represent from what the platform will settle", () => {
    // The whole point of the split (ADR-0011): knowing JPY's shape costs
    // nothing, offering JPY is a bank account and a reconciliation process.
    expect(parseMoney("100", JPY).amount).toBe(100n);
    expect(isOfferable(JPY)).toBe(false);
    expect(isOfferable(KWD)).toBe(false);
    expect(isOfferable("USD")).toBe(false);

    expect(isOfferable(GBP)).toBe(true);
    expect(isOfferable("gbp")).toBe(true);
    expect(offerableCurrencies()).toEqual([GBP]);
  });

  it("names the currency on a not-offerable refusal", () => {
    const error = new CurrencyNotOfferableError(JPY);
    expect(error.currency).toBe(JPY);
    expect(error.name).toBe("CurrencyNotOfferableError");
  });

  it("labels a currency the same way formatMoney does", () => {
    // The point of `currencyLabel` is that a form reading "Minimum investment
    // (£)" and an amount reading "KWD 12.345" can never disagree, so it is
    // asserted against `formatMoney` rather than against a hardcoded glyph —
    // a copy of the symbol table here would be the second source of truth the
    // helper exists to remove.
    expect(currencyLabel(GBP)).toBe("£");
    expect(currencyLabel(KWD)).toBe(KWD);
    expect(currencyLabel("gbp")).toBe("£");

    for (const currency of [GBP, JPY, KWD] as const) {
      expect(formatMoney({ amount: 0n, currency }).startsWith(currencyLabel(currency))).toBe(true);
    }
  });

  it("refuses to label a currency the registry has never heard of", () => {
    expect(() => currencyLabel("XYZ")).toThrow(UnknownCurrencyError);
  });
});

describe("the gates into Money", () => {
  // `Money.currency` is a CurrencyCode rather than a string, which is only worth
  // having if every construction path validates. These are those paths.

  it("narrows a string to a code, or refuses it", () => {
    expect(assertCurrency("GBP")).toBe(GBP);
    expect(assertCurrency("  kwd  ")).toBe(KWD);
    expect(() => assertCurrency("XYZ")).toThrow(UnknownCurrencyError);
    expect(() => assertCurrency("")).toThrow(UnknownCurrencyError);
  });

  it("does not mistake an inherited property for a currency", () => {
    // `code in CURRENCIES` would answer yes to these, because `in` walks the
    // prototype chain. Uppercasing hides it today; the guard should not depend
    // on that.
    for (const impostor of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
      expect(() => assertCurrency(impostor), impostor).toThrow(UnknownCurrencyError);
      expect(isOfferable(impostor), impostor).toBe(false);
    }
  });

  it("builds Money from database columns, validating the code", () => {
    // The offerings table stores price_per_token_minor (bigint) + currency
    // (char(3)); this is how those two columns become one value.
    expect(moneyFromMinorUnits(1250n, "GBP")).toEqual({ amount: 1250n, currency: GBP });
    expect(moneyFromMinorUnits(1n, "kwd")).toEqual({ amount: 1n, currency: KWD });
    // A type constrains what new code writes. It says nothing about a row
    // written before the type existed, so the column is checked, not trusted.
    expect(() => moneyFromMinorUnits(1250n, "XYZ")).toThrow(UnknownCurrencyError);
  });

  it("round-trips a parsed amount back out through the database path", () => {
    const parsed = parseMoney("12.345", KWD);
    expect(moneyFromMinorUnits(parsed.amount, parsed.currency)).toEqual(parsed);
  });
});

describe("parseMoney (B1, B2)", () => {
  const accepted: Array<[CurrencyCode, string, bigint]> = [
    // GBP — 2 minor-unit digits
    [GBP, "12.50", 1250n],
    [GBP, "0.01", 1n],
    [GBP, "12", 1200n],
    [GBP, "0", 0n],
    [GBP, "1000000.00", 100000000n],
    [GBP, "999999999999.99", 99999999999999n],
    // JPY — 0 minor-unit digits: ¥100 is 100 minor units, not 10000
    [JPY, "100", 100n],
    [JPY, "0", 0n],
    [JPY, "1000000", 1000000n],
    // KWD — 3 minor-unit digits: 1.000 KWD is 1000 fils
    [KWD, "12.345", 12345n],
    [KWD, "1.2", 1200n],
    [KWD, "0.001", 1n],
    [KWD, "12", 12000n],
  ];

  it.each(accepted)("%s %s parses to %s minor units", (currency, input, expected) => {
    expect(parseMoney(input, currency)).toEqual({ amount: expected, currency });
  });

  it("takes its scale from the currency, never from a literal 2", () => {
    // The assertion that fails the moment anyone reintroduces a fixed 2dp
    // grammar: one call site, one input string, three different verdicts.
    expect(parseMoney("12.345", KWD).amount).toBe(12345n);
    expect(() => parseMoney("12.345", GBP)).toThrow(InvalidAmountError);
    expect(() => parseMoney("12.34", JPY)).toThrow(InvalidAmountError);
  });

  it("never routes an amount through a float", () => {
    // parseFloat("0.29") * 100 is 28.999999999999996, which truncates to 28 —
    // a penny lost per order, silently, forever. This is iron rule #1's reason
    // for existing, so it is asserted rather than assumed.
    expect(parseMoney("0.29", GBP).amount).toBe(29n);
    expect(parseMoney("0.07", GBP).amount).toBe(7n);
    expect(parseMoney("1.10", GBP).amount).toBe(110n);
    expect(parseMoney("10.30", GBP).amount).toBe(1030n);
    expect(parseMoney("8.115", KWD).amount).toBe(8115n);
  });

  it("pads a short fraction rather than rounding it", () => {
    expect(parseMoney("1.5", GBP).amount).toBe(150n);
    expect(parseMoney("1.5", KWD).amount).toBe(1500n);
  });

  it("trims surrounding whitespace, because forms produce it", () => {
    expect(parseMoney("  12.50  ", GBP).amount).toBe(1250n);
  });

  const alwaysRejected = [
    ["", "empty"],
    ["   ", "whitespace only"],
    ["abc", "not a number"],
    ["12.5.0", "two decimal points"],
    ["1,250", "thousands separator"],
    ["1 000", "internal space"],
    ["-5", "negative"],
    ["+5", "explicit sign"],
    ["1e3", "exponent notation"],
    ["£12.50", "symbol included"],
    [".50", "no integer part"],
    ["12.", "trailing point"],
    ["1234567890123", "more than 12 integer digits"],
  ];

  describe.each([GBP, JPY, KWD])("rejections for %s", (currency) => {
    it.each(alwaysRejected)("rejects %j (%s)", (input) => {
      expect(() => parseMoney(input, currency)).toThrow(InvalidAmountError);
    });
  });

  it("rejects fractions finer than the currency allows", () => {
    expect(() => parseMoney("12.345", GBP)).toThrow(InvalidAmountError);
    expect(() => parseMoney("12.3456", KWD)).toThrow(InvalidAmountError);
    // For a 0-digit currency the decimal point is itself malformed — "100.0"
    // JPY is not a rounding question.
    expect(() => parseMoney("100.0", JPY)).toThrow(InvalidAmountError);
    expect(() => parseMoney("100.5", JPY)).toThrow(InvalidAmountError);
  });

  it("reports the rule that was broken, not the value that broke it", () => {
    // Rejected amounts reach logs, and a rejected amount is still someone's
    // financial data.
    try {
      parseMoney("99.999", GBP);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidAmountError);
      expect((error as InvalidAmountError).currency).toBe(GBP);
      expect((error as Error).message).toContain("at most 2 decimal places");
      expect((error as Error).message).not.toContain("99.999");
    }
  });
});

describe("formatMoney / toDecimalString (B10)", () => {
  const displayed: Array<[bigint, CurrencyCode, string, string]> = [
    // amount, currency, bare decimal, display form
    [1250n, GBP, "12.50", "£12.50"],
    [0n, GBP, "0.00", "£0.00"],
    [1n, GBP, "0.01", "£0.01"],
    [-1250n, GBP, "-12.50", "-£12.50"],
    [100n, JPY, "100", "¥100"],
    [0n, JPY, "0", "¥0"],
    [-100n, JPY, "-100", "-¥100"],
    [12345n, KWD, "12.345", "KWD 12.345"],
    [1n, KWD, "0.001", "KWD 0.001"],
    [0n, KWD, "0.000", "KWD 0.000"],
    [-12345n, KWD, "-12.345", "-KWD 12.345"],
  ];

  it.each(displayed)("%s %s renders as %s / %s", (amount, currency, decimal, display) => {
    expect(toDecimalString({ amount, currency })).toBe(decimal);
    expect(formatMoney({ amount, currency })).toBe(display);
  });

  it("does not invent a decimal point for a 0-digit currency", () => {
    expect(formatMoney({ amount: 1000000n, currency: JPY })).toBe("¥1,000,000");
  });

  const grouped: Array<[bigint, CurrencyCode, string]> = [
    // The boundary, from both sides — the off-by-one a grouping regex gets wrong.
    [99999n, GBP, "£999.99"],
    [100000n, GBP, "£1,000.00"],
    [99999999n, GBP, "£999,999.99"],
    [100000000n, GBP, "£1,000,000.00"],
    // 0-digit: the whole number is the integer part, so all of it groups.
    [999n, JPY, "¥999"],
    [1000n, JPY, "¥1,000"],
    [1000000n, JPY, "¥1,000,000"],
    // 3-digit: `12,345.678` — the integer half groups, the fils do not. A
    // fraction split into `12.345,678` would read as a second amount.
    [12345678n, KWD, "KWD 12,345.678"],
    [999999n, KWD, "KWD 999.999"],
    [1000000n, KWD, "KWD 1,000.000"],
    // The sign still leads, in both spellings.
    [-125000n, GBP, "-£1,250.00"],
    [-1000000n, JPY, "-¥1,000,000"],
    [-12345678n, KWD, "-KWD 12,345.678"],
  ];

  it.each(grouped)("%s %s groups thousands as %s", (amount, currency, display) => {
    expect(formatMoney({ amount, currency })).toBe(display);
  });

  it("never groups toDecimalString, whatever formatMoney does", () => {
    // The load-bearing asymmetry. `toDecimalString` round-trips through
    // `parseMoney` and pre-fills form fields; `parseMoney` refuses separators on
    // purpose, so grouping here would make every pre-filled amount unparseable
    // the moment its form was resubmitted. Asserted rather than left to the
    // round-trip table, because that table would fail with an unhelpful
    // diff — this one names the reason.
    const big: Money[] = [
      { amount: 100000000n, currency: GBP },
      { amount: 1000000n, currency: JPY },
      { amount: 1000000n, currency: KWD },
      { amount: -100000000n, currency: GBP },
    ];
    for (const money of big) {
      expect(toDecimalString(money), `${money.currency} decimal is ungrouped`).not.toContain(",");
      expect(formatMoney(money), `${money.currency} display is grouped`).toContain(",");
    }
  });

  it("still refuses to parse what it now displays", () => {
    // `formatMoney` emits separators, so copy-pasting a figure off the screen
    // into a form is a real path rather than a hypothetical one. It must fail
    // loudly: a parser that skipped commas would read "1,000" as either 1000 or
    // 1, and both are defensible, which is exactly why neither is acceptable.
    for (const input of ["1,000.00", "1,000", "100,000.00", "12,345.678"]) {
      expect(() => parseMoney(input, GBP), `parseMoney(${input})`).toThrow(InvalidAmountError);
    }
  });

  it("leads with the sign in both spellings", () => {
    // Symbol currencies and code-prefixed currencies must agree on where the
    // minus goes. `KWD -12.345` buries it mid-string, so a column of amounts
    // stops aligning on it and a reader scanning a statement can miss that a
    // line is a reversal — the line they most need to see.
    const reversals: Money[] = [
      { amount: -1250n, currency: GBP },
      { amount: -100n, currency: JPY },
      { amount: -12345n, currency: KWD },
    ];
    for (const money of reversals) {
      expect(formatMoney(money).startsWith("-"), `${money.currency} leads with the sign`).toBe(
        true,
      );
    }
  });

  const roundTrip: Array<[CurrencyCode, string]> = [
    [GBP, "0.01"],
    [GBP, "0.99"],
    [GBP, "12.50"],
    [GBP, "1000000.00"],
    [JPY, "1"],
    [JPY, "100"],
    [JPY, "1000000"],
    [KWD, "0.001"],
    [KWD, "0.999"],
    [KWD, "12.345"],
  ];

  // Non-negative by construction — see the asymmetry test below for why that is
  // a property of the table rather than a gap in it.
  it.each(roundTrip)("%s %s survives a parse/format round trip", (currency, input) => {
    const money = parseMoney(input, currency);
    expect(toDecimalString(money)).toBe(input);
    expect(parseMoney(toDecimalString(money), currency)).toEqual(money);
  });

  it("renders negatives it deliberately will not parse back", () => {
    // The round trip is not total, and that is the design rather than a bug.
    // `parseMoney` reads user input, where a minus sign is a data-entry error;
    // negative amounts arise only from ledger arithmetic — a reversing entry
    // under iron rule #3. So a reversal must be *displayable* without a
    // negative price becoming *typeable*.
    //
    // Pinned here because the tempting "fix" for the asymmetry is to allow a
    // leading `-` in the grammar, which would let a negative price through an
    // offering form. If that change is ever made deliberately, this test is
    // where the argument for it has to be had.
    const reversal: Money = { amount: -1250n, currency: GBP };
    expect(toDecimalString(reversal)).toBe("-12.50");
    expect(formatMoney(reversal)).toBe("-£12.50");
    expect(() => parseMoney(toDecimalString(reversal), GBP)).toThrow(InvalidAmountError);

    // Same asymmetry at 0 and 3 decimal places, so it cannot be mistaken for a
    // quirk of two-digit currencies.
    expect(toDecimalString({ amount: -100n, currency: JPY })).toBe("-100");
    expect(() => parseMoney("-100", JPY)).toThrow(InvalidAmountError);
    expect(toDecimalString({ amount: -1n, currency: KWD })).toBe("-0.001");
    expect(() => parseMoney("-0.001", KWD)).toThrow(InvalidAmountError);
  });
});

/**
 * SPEC-0003 step 5. The first arithmetic this module has ever done, and the
 * first ceiling that applies to an amount nobody typed.
 */
describe("arithmetic (SPEC-0003 step 5)", () => {
  const gbp = (minor: bigint): Money => moneyFromMinorUnits(minor, "GBP");

  describe("multiplyMoney", () => {
    it("multiplies exactly, with no float anywhere in the path", () => {
      // 0.29 is the canonical float trap: parseFloat("0.29") * 100 is
      // 28.999999999999996. Here it is 29n, and 29n * 7n is exact.
      expect(multiplyMoney(parseMoney("0.29", "GBP"), 7n)).toEqual(gbp(203n));
    });

    it("refuses a count whose product leaves the representable range", () => {
      // 2^53 + 1 pence is 9x10^15, well past GBP's 10^14 ceiling. Written first
      // as an assertion that bigint survives beyond double precision — which it
      // does, but the ceiling refuses the amount before that can matter, and a
      // test asserting the wrong reason is worse than no test.
      expect(() => multiplyMoney(gbp(1n), 9007199254740993n)).toThrow(InvalidAmountError);
    });

    it("keeps every representable amount inside double precision", () => {
      // A consequence of the ceiling worth pinning, because nothing states it
      // anywhere else: the largest representable amount is 10^15 - 1 (KWD, the
      // widest exponent), and 2^53 - 1 is about 9x10^15. So no amount this
      // module will construct can lose precision if it ever meets a Number —
      // the bigint discipline is what keeps arithmetic exact, and the ceiling
      // is what keeps the boundary safe as well.
      const widest = 999_999_999_999_999n;
      expect(widest).toBeLessThan(BigInt(Number.MAX_SAFE_INTEGER));
      expect(() => assertRepresentable(widest, assertCurrency("KWD"))).not.toThrow();
    });

    it("refuses a count that is not positive", () => {
      expect(() => multiplyMoney(gbp(100n), 0n)).toThrow(InvalidAmountError);
      expect(() => multiplyMoney(gbp(100n), -1n)).toThrow(InvalidAmountError);
    });

    it("keeps the unit's currency", () => {
      expect(multiplyMoney(moneyFromMinorUnits(500n, "JPY"), 3n).currency).toBe("JPY");
    });
  });

  describe("sumMoney", () => {
    it("adds within one currency", () => {
      expect(sumMoney([gbp(100n), gbp(250n), gbp(1n)])).toEqual(gbp(351n));
    });

    it("REFUSES a mixed group rather than coercing it", () => {
      // There is no exchange rate in this system. Inventing one silently is how
      // a ledger stops meaning anything (iron rule 1).
      expect(() => sumMoney([gbp(100n), moneyFromMinorUnits(100n, "USD")])).toThrow(
        MixedCurrencyError,
      );
    });

    it("refuses an empty list, because the sum of nothing has no currency", () => {
      expect(() => sumMoney([])).toThrow(InvalidAmountError);
    });
  });

  describe("assertRepresentable — one ceiling, parsed and computed alike", () => {
    /**
     * The bound is on the MAJOR part, so the minor-unit ceiling moves with the
     * currency's exponent. Twelve integer digits is 10^14 pence, 10^12 yen,
     * 10^15 fils — one idea, not three numbers.
     */
    it.each([
      // WRITTEN OUT, not computed. Deriving these with `10n ** BigInt(12 +
      // exponent)` would restate the implementation's own expression, so the
      // test would agree with a wrong formula as readily as a right one — and
      // ADR-0011's boundary guard refuses a hardcoded power of ten in any case,
      // which is the same objection wearing a different hat.
      ["GBP", 100_000_000_000_000n],
      ["JPY", 1_000_000_000_000n],
      ["KWD", 1_000_000_000_000_000n],
    ])("bounds %s at its own scale", (currency, ceiling) => {
      const code = assertCurrency(currency);
      expect(() => assertRepresentable(ceiling - 1n, code)).not.toThrow();
      expect(() => assertRepresentable(ceiling, code)).toThrow(InvalidAmountError);
    });

    it("catches a COMPUTED amount that no grammar ever saw", () => {
      // The reachable case, and the reason this function exists: a billion
      // tokens at ten thousand pounds each is 10^16 pence against a 10^14
      // ceiling. Before the ceiling moved out of the parse grammar this
      // produced a Money that formats as an amount the same module refuses to
      // parse back.
      expect(() => multiplyMoney(gbp(1_000_000n), 1_000_000_000n)).toThrow(InvalidAmountError);
    });

    it("applies to parsed amounts through the same function", () => {
      expect(() => parseMoney("1000000000000000", "GBP")).toThrow(InvalidAmountError);
    });
  });
});
