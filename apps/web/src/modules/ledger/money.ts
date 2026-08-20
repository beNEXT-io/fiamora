/**
 * MONEY — parsing, formatting, and the currency registry (ADR-0005, ADR-0011).
 *
 * Iron rule #1 puts one rounding policy in `ledger`; ADR-0011 puts one source of
 * currency *scale* here too. Every minor-unit exponent in the system comes from
 * the registry below. A literal `100`, a `toFixed(2)`, or a `\.\d{1,2}` regex
 * anywhere else is the bug this file exists to prevent — GBP has 2 minor-unit
 * digits, but JPY has 0 (¥100 is 100 minor units) and KWD has 3 (1.000 KWD is
 * 1000 fils), so "assume 2dp" silently corrupts amounts by a factor of 10 or 100.
 *
 * Framework-free on purpose (modules/README rule 4) — this is Rust-bound
 * (ADR-0003), so it holds plain TypeScript and no framework types.
 */

interface CurrencyInfo {
  /** ISO 4217 minor-unit exponent. Held as a number, not a 0|2|3 union: CLF and
   *  UYW are 4, and a union would have to be reopened rather than extended. */
  readonly exponent: number;
  /** Display symbol where a Latin one exists; otherwise the ISO code is shown. */
  readonly symbol?: string;
}

/**
 * Known currencies — what the code can *represent*. Deliberately wider than what
 * the platform will *settle*: knowing JPY's exponent costs nothing and keeps the
 * non-2dp paths exercised, while actually offering a currency is an operational
 * commitment (a bank account that holds it, FX liquidity, reconciliation), which
 * is what OFFERABLE below records. ADR-0011: "not a dropdown entry".
 *
 * `satisfies` rather than an annotation, so each entry is still checked against
 * CurrencyInfo while the key literals survive into `CurrencyCode` below.
 */
const CURRENCIES = {
  GBP: { exponent: 2, symbol: "£" },
  USD: { exponent: 2, symbol: "$" },
  EUR: { exponent: 2, symbol: "€" },
  JPY: { exponent: 0, symbol: "¥" },
  KWD: { exponent: 3 },
  BHD: { exponent: 3 },
} as const satisfies Readonly<Record<string, CurrencyInfo>>;

/** The registry's keys, as a type: "GBP" | "USD" | "EUR" | "JPY" | "KWD" | "BHD". */
export type CurrencyCode = keyof typeof CURRENCIES;

/**
 * An amount and the currency it is denominated in — the pair is the unit, and
 * neither half means anything alone (ADR-0011).
 *
 * `currency` is a `CurrencyCode`, not a `string`, so a `Money` cannot be built
 * from a code the registry has never heard of without an explicit cast. The
 * gate is `parseMoney` for user input and `moneyFromMinorUnits` for values read
 * back out of the database; both validate and narrow. Runtime checks stay in
 * the formatters regardless, because a `char(3)` column can hold anything and a
 * type is not a constraint on data already at rest.
 */
export interface Money {
  /** integer minor units, e.g. pence, cents, fils */
  amount: bigint;
  /** ISO 4217, normalised uppercase */
  currency: CurrencyCode;
}

/** GBP is the phase 0a operating default — an entry in this set, never an
 *  assumption baked into parsing or formatting code. */
const OFFERABLE: ReadonlySet<CurrencyCode> = new Set<CurrencyCode>(["GBP"]);

/** Beyond this, an amount is a data-entry accident rather than a price. */
const MAX_INTEGER_DIGITS = 12;

/**
 * The ceiling, as a count of MINOR units for a given currency.
 *
 * `MAX_INTEGER_DIGITS` bounds the MAJOR part, so the minor-unit ceiling depends
 * on the currency's exponent: twelve integer digits of GBP is 10^14 pence, of
 * JPY 10^12 yen, of KWD 10^15 fils. Deriving it keeps the bound one idea rather
 * than three numbers.
 */
function ceilingFor(currency: CurrencyCode): bigint {
  return 10n ** BigInt(MAX_INTEGER_DIGITS + CURRENCIES[currency].exponent);
}

/**
 * THE ONE PLACE AN AMOUNT'S MAGNITUDE IS JUDGED.
 *
 * It exists because the bound used to live only in `parseMoney`'s grammar — a
 * regex over a STRING — so anything that arrived as a bigint bypassed it
 * entirely. `moneyFromMinorUnits` checked the currency and nothing else, which
 * was harmless while every amount in the system had been typed by a person, and
 * stopped being harmless the moment one was COMPUTED: tokens × price is
 * reachable at 10^9 × 10^6 = 10^15, comfortably past a 10^12 ceiling, and would
 * have produced a `Money` that formats as an amount the same module refuses to
 * parse back.
 *
 * So the grammar no longer bounds the integer digits — it constrains decimal
 * places, which is a question about the CURRENCY — and this function bounds the
 * value, which is a question about the AMOUNT. One constant, one enforcement,
 * and a computed amount cannot take a route around it.
 */
export function assertRepresentable(amount: bigint, currency: CurrencyCode): void {
  if (amount < 0n) {
    throw new InvalidAmountError(currency, "negative amounts are not representable");
  }
  if (amount >= ceilingFor(currency)) {
    throw new InvalidAmountError(
      currency,
      `exceeds ${MAX_INTEGER_DIGITS} digits before the decimal point`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* Errors — typed, and carrying no raw user input                      */
/* ------------------------------------------------------------------ */

export class UnknownCurrencyError extends Error {
  readonly name = "UnknownCurrencyError";
  readonly currency: string;
  constructor(currency: string) {
    super(`Unknown currency: ${currency}`);
    this.currency = currency;
  }
}

/**
 * Carries the rule that was broken, never the value that broke it. Rejected
 * amounts end up in logs, and a rejected amount is still someone's financial
 * data.
 */
export class InvalidAmountError extends Error {
  readonly name = "InvalidAmountError";
  readonly currency: string;
  constructor(currency: string, reason: string) {
    super(`Invalid ${currency} amount: ${reason}`);
    this.currency = currency;
  }
}

/**
 * Two currencies met where one was required.
 *
 * `ledger`'s own, not `compliance`'s `CurrencyMismatchError`. The two describe
 * the same mistake in different places, and importing that one here would make
 * the module scheduled to become a Rust service depend on the module scheduled
 * to become a different Rust service (iron rule 5). A duplicated four-line class
 * is the cheaper of the two prices.
 */
export class MixedCurrencyError extends Error {
  readonly name = "MixedCurrencyError";
  readonly expected: string;
  readonly found: string;
  constructor(expected: string, found: string) {
    super(`Cannot combine ${found} with ${expected}: amounts sum only within one currency.`);
    this.expected = expected;
    this.found = found;
  }
}

/** Representable, but not something this platform settles in (yet). */
export class CurrencyNotOfferableError extends Error {
  readonly name = "CurrencyNotOfferableError";
  readonly currency: string;
  constructor(currency: string) {
    super(`Not available for settlement: ${currency}`);
    this.currency = currency;
  }
}

/* ------------------------------------------------------------------ */
/* Registry access                                                     */
/* ------------------------------------------------------------------ */

/** A currency code is an identifier, not an amount, so case is not meaningful. */
function normalise(currency: string): string {
  return currency.trim().toUpperCase();
}

/**
 * Registry entry for a code that is already narrowed. Widened to `CurrencyInfo`
 * on the way out so `symbol` reads as optional-and-absent rather than as a
 * property that does not exist on KWD — `as const` keeps each entry's exact
 * shape, which is what makes `CurrencyCode` possible and what makes this
 * one-line widening necessary.
 */
function info(code: CurrencyCode): CurrencyInfo {
  return CURRENCIES[code];
}

function isCurrencyCode(code: string): code is CurrencyCode {
  // `Object.hasOwn`, not `in`: `in` walks the prototype chain, which would make
  // "CONSTRUCTOR" and "TOSTRING" answer yes. Uppercasing happens to dodge that
  // today — every prototype key is lowercase — but resting a money guarantee on
  // a coincidence of casing is not a guarantee.
  return Object.hasOwn(CURRENCIES, code);
}

/**
 * Narrows an arbitrary string to a code the registry knows, or refuses it.
 *
 * The single gate between untyped data — form fields, `char(3)` columns, RPC
 * payloads — and a `Money`. Everything that builds a `Money` goes through here,
 * which is what makes `Money.currency`'s type worth having.
 */
export function assertCurrency(currency: string): CurrencyCode {
  const code = normalise(currency);
  if (!isCurrencyCode(code)) throw new UnknownCurrencyError(currency);
  return code;
}

/** The only place scale comes from. */
export function minorUnitExponent(currency: string): number {
  return info(assertCurrency(currency)).exponent;
}

/** Unknown currencies are simply not offerable — this asks a question rather
 *  than asserting a precondition, so it answers instead of throwing. */
export function isOfferable(currency: string): boolean {
  const code = normalise(currency);
  return isCurrencyCode(code) && OFFERABLE.has(code);
}

/** For UI that must not hardcode "GBP" in a dropdown. */
export function offerableCurrencies(): CurrencyCode[] {
  return [...OFFERABLE];
}

/**
 * How a currency is named in a form label: `"£"` for GBP, `"KWD"` where the
 * registry has no Latin symbol.
 *
 * Exists so `Minimum investment (£)` in JSX becomes a lookup rather than a
 * literal glyph. The same symbol-or-code rule `formatMoney` applies, and
 * deliberately the same function's worth of logic — a label reading `£` above a
 * field whose values render as `KWD 12.345` is worse than either alone.
 */
export function currencyLabel(currency: string): string {
  const code = assertCurrency(currency);
  return info(code).symbol ?? code;
}

/**
 * The database path: a `bigint` minor-units column and a `char(3)` currency
 * column become a `Money`.
 *
 * Validates the code rather than trusting the column. A type constrains what
 * new code can write; it says nothing about rows already at rest, and this is
 * the boundary where those two meet.
 */
export function moneyFromMinorUnits(amount: bigint, currency: string): Money {
  return { amount, currency: assertCurrency(currency) };
}

/* ------------------------------------------------------------------ */
/* Parsing — string in, bigint out, no float in between                */
/* ------------------------------------------------------------------ */

/**
 * The grammar is derived from the currency's exponent rather than written down.
 * For a 0-digit currency a decimal point is itself invalid — "100.0" JPY is not
 * a rounding question, it is a malformed amount.
 */
function grammar(exponent: number): RegExp {
  // Unbounded integer digits ON PURPOSE — see `assertRepresentable`, which
  // `parseMoney` calls once the bigint exists. The grammar's job is the decimal
  // places, which the currency decides; the magnitude is judged in one place for
  // parsed and computed amounts alike.
  return exponent === 0
    ? new RegExp(`^\\d+$`)
    : new RegExp(`^\\d+(\\.\\d{1,${exponent}})?$`);
}

/**
 * What the GRAMMAR wants — no longer what the ceiling wants.
 *
 * It used to promise "up to 12 digits", which was true while the regex counted
 * them. It does not any more: magnitude is `assertRepresentable`'s question and
 * it raises its own message. Leaving the old wording here would have told
 * someone who typed too many digits that their input was malformed, when what
 * it actually was is too large — the same wrong-cause misdirection that cost a
 * CI round on `git config core.hooksPath`.
 */
function expectation(exponent: number): string {
  if (exponent === 0) return "expected digits and no decimal point";
  const places = exponent === 1 ? "place" : "places";
  return `expected digits with at most ${exponent} decimal ${places}`;
}

/**
 * `"12.50"` GBP becomes `1250n` by string manipulation alone.
 *
 * The arithmetic route is what iron rule #1 exists to forbid:
 * `parseFloat("0.29") * 100` is `28.999999999999996`, which truncates to 28 —
 * a penny lost per order, silently, forever. Here `"0.29"` is exactly `29n`
 * because no float is ever constructed.
 *
 * Surrounding whitespace is trimmed (forms produce it); nothing else is
 * coerced. Thousands separators and exponent notation reject.
 *
 * A leading sign rejects too, and that is a decision rather than an omission:
 * this function reads *user input*, where a minus is a data-entry error, not an
 * intention — a negative price is never a thing anyone means to type. Negative
 * amounts do exist downstream (a reversing entry under iron rule #3), but they
 * are produced by ledger arithmetic and never typed. The consequence is that
 * `toDecimalString` is not a total inverse of this function; see its note.
 */
export function parseMoney(input: string, currency: string): Money {
  const code = assertCurrency(currency);
  const { exponent } = info(code);
  const trimmed = input.trim();

  if (trimmed === "") {
    throw new InvalidAmountError(code, "an amount is required");
  }
  if (!grammar(exponent).test(trimmed)) {
    throw new InvalidAmountError(code, expectation(exponent));
  }

  const [whole, fraction = ""] = trimmed.split(".");
  // Right-pad, never round: the grammar already capped the fraction at this
  // currency's exponent, so there is nothing left here to round away.
  const amount = BigInt(`${whole}${fraction.padEnd(exponent, "0")}`);
  // The magnitude check the grammar no longer does. Same function the computed
  // path calls, so a typed amount and a calculated one are bounded identically.
  assertRepresentable(amount, code);
  return { amount, currency: code };
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

/**
 * The bare decimal, for display and for pre-filling form fields: `1250n` GBP is
 * `"12.50"`, `100n` JPY is `"100"`, `1n` KWD is `"0.001"`.
 *
 * Inverse of `parseMoney` for every amount `parseMoney` can produce — but NOT a
 * total inverse. Negatives render (`-12.50`) and will not parse back, because
 * `parseMoney` refuses signs on purpose. A reversing entry has to be
 * *displayable* without a negative price becoming *typeable*, and those two
 * requirements pull in opposite directions; this is where the seam sits.
 *
 * Pinned by test, because the tempting "fix" is to allow `-` in the grammar.
 */
export function toDecimalString(money: Money): string {
  // Re-validated rather than trusted: `Money` can still be forged with a cast,
  // and this is money.
  const { exponent } = info(assertCurrency(money.currency));
  const negative = money.amount < 0n;
  const digits = (negative ? -money.amount : money.amount).toString();
  const sign = negative ? "-" : "";

  if (exponent === 0) return `${sign}${digits}`;

  // padStart guarantees at least one integer digit, so 1n KWD reads "0.001"
  // rather than ".001".
  const padded = digits.padStart(exponent + 1, "0");
  return `${sign}${padded.slice(0, -exponent)}.${padded.slice(-exponent)}`;
}

/**
 * Thousands separators for the integer part: `100000` becomes `100,000`.
 *
 * The comma is an **en-GB operating default, not a property of the currency** —
 * it does not belong in the registry beside the exponent. A German reader
 * writes `1.000.000,00` for USD and an Indian reader groups in lakhs, so
 * grouping is a fact about who is reading, while the exponent is a fact about
 * the money. Conflating them would put six speculative guesses in the registry
 * and still be wrong for the first non-en-GB audience. That audience is the
 * trigger for making this a parameter (ADR-0009).
 *
 * Written out rather than delegated to `toLocaleString`: its output varies with
 * the host's ICU build and locale, and these strings are asserted exactly.
 */
function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * The display form: `£12.50`, `¥1,000,000`, `KWD 12,345.678`, `-£1,250.00`.
 *
 * Currencies with no Latin symbol print their ISO code instead — "KWD 12.345"
 * is unambiguous to a reader in a way a transliterated symbol is not.
 *
 * The sign always leads, in both spellings. `KWD -12.345` would bury the minus
 * mid-string, where a column of amounts no longer aligns on it and a reader
 * scanning a statement can miss that a line is a reversal — which is exactly
 * the line they most need to see.
 *
 * Grouped, while `toDecimalString` is not, and the split is load-bearing rather
 * than stylistic. This function's output is *read*; that one's is round-tripped
 * back through `parseMoney` to pre-fill form fields, and `parseMoney` refuses a
 * separator on purpose. Grouping there would make every pre-filled amount
 * unparseable the moment its form was resubmitted.
 */
export function formatMoney(money: Money): string {
  const code = assertCurrency(money.currency);
  const decimal = toDecimalString(money);
  const negative = decimal.startsWith("-");
  const magnitude = negative ? decimal.slice(1) : decimal;
  const sign = negative ? "-" : "";
  const { symbol } = info(code);

  // Only the integer half is grouped. `KWD 12,345.678` — the fraction is a
  // count of fils, and splitting it would read as a second amount.
  const [whole = "", fraction] = magnitude.split(".");
  const grouped = fraction === undefined ? group(whole) : `${group(whole)}.${fraction}`;

  return symbol ? `${sign}${symbol}${grouped}` : `${sign}${code} ${grouped}`;
}

/* ------------------------------------------------------------------ */
/* Arithmetic — bigint end to end, and nothing here rounds             */
/* ------------------------------------------------------------------ */

/**
 * A unit price times a whole count of units.
 *
 * NOTHING ROUNDS HERE, and that is why this is not a rounding-policy decision.
 * Both operands are integers — minor units and a token count — so the product
 * is exact. Iron rule 1's "one rounding policy, in `ledger`" is about division
 * and percentages, which this slice has none of; saying so plainly is better
 * than leaving a reader to wonder which policy applied.
 *
 * `count` is a plain bigint rather than a `Money`, deliberately. Money times
 * money is not money — it has no meaning and no unit — and typing it that way
 * makes the meaningless expression unwritable rather than merely unlikely.
 */
export function multiplyMoney(unit: Money, count: bigint): Money {
  if (count <= 0n) {
    throw new InvalidAmountError(unit.currency, "a count must be a positive whole number");
  }
  const amount = unit.amount * count;
  assertRepresentable(amount, unit.currency);
  return { amount, currency: unit.currency };
}

/**
 * Adds amounts that are all in one currency.
 *
 * THE CURRENCY IS LOAD-BEARING, NOT DECORATION (iron rule 1): a group mixing
 * currencies is REFUSED, never coerced, because there is no exchange rate in
 * this system and inventing one silently is how a ledger stops meaning
 * anything. An empty list is refused too — the sum of nothing has no currency,
 * so returning a zero would require guessing one.
 */
export function sumMoney(amounts: readonly Money[]): Money {
  const first = amounts[0];
  if (!first) throw new InvalidAmountError("???", "cannot sum an empty list of amounts");

  let total = 0n;
  for (const money of amounts) {
    if (money.currency !== first.currency) {
      throw new MixedCurrencyError(first.currency, money.currency);
    }
    total += money.amount;
  }
  assertRepresentable(total, first.currency);
  return { amount: total, currency: first.currency };
}
