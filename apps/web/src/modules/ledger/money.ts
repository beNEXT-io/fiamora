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

export interface Money {
  /** integer minor units, e.g. pence, cents, fils */
  amount: bigint;
  /** ISO 4217, e.g. "GBP" — normalised uppercase */
  currency: string;
}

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
 */
const CURRENCIES: Readonly<Record<string, CurrencyInfo>> = {
  GBP: { exponent: 2, symbol: "£" },
  USD: { exponent: 2, symbol: "$" },
  EUR: { exponent: 2, symbol: "€" },
  JPY: { exponent: 0, symbol: "¥" },
  KWD: { exponent: 3 },
  BHD: { exponent: 3 },
};

/** GBP is the phase 0a operating default — an entry in this set, never an
 *  assumption baked into parsing or formatting code. */
const OFFERABLE: ReadonlySet<string> = new Set(["GBP"]);

/** Beyond this, an amount is a data-entry accident rather than a price. */
const MAX_INTEGER_DIGITS = 12;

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

function lookup(currency: string): CurrencyInfo {
  const entry = CURRENCIES[normalise(currency)];
  if (!entry) throw new UnknownCurrencyError(currency);
  return entry;
}

/** The only place scale comes from. */
export function minorUnitExponent(currency: string): number {
  return lookup(currency).exponent;
}

export function isOfferable(currency: string): boolean {
  return OFFERABLE.has(normalise(currency));
}

/** For UI that must not hardcode "GBP" in a dropdown. */
export function offerableCurrencies(): string[] {
  return [...OFFERABLE];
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
  return exponent === 0
    ? new RegExp(`^\\d{1,${MAX_INTEGER_DIGITS}}$`)
    : new RegExp(`^\\d{1,${MAX_INTEGER_DIGITS}}(\\.\\d{1,${exponent}})?$`);
}

function expectation(exponent: number): string {
  if (exponent === 0) {
    return `expected up to ${MAX_INTEGER_DIGITS} digits and no decimal point`;
  }
  const places = exponent === 1 ? "place" : "places";
  return `expected up to ${MAX_INTEGER_DIGITS} digits with at most ${exponent} decimal ${places}`;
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
  const { exponent } = lookup(currency);
  const code = normalise(currency);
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
  return { amount: BigInt(`${whole}${fraction.padEnd(exponent, "0")}`), currency: code };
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
  const { exponent } = lookup(money.currency);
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
 * The display form: `£12.50`, `¥100`, `KWD 12.345`, `-£12.50`, `-KWD 12.345`.
 *
 * Currencies with no Latin symbol print their ISO code instead — "KWD 12.345"
 * is unambiguous to a reader in a way a transliterated symbol is not.
 *
 * The sign always leads, in both spellings. `KWD -12.345` would bury the minus
 * mid-string, where a column of amounts no longer aligns on it and a reader
 * scanning a statement can miss that a line is a reversal — which is exactly
 * the line they most need to see.
 */
export function formatMoney(money: Money): string {
  const entry = lookup(money.currency);
  const decimal = toDecimalString(money);
  const negative = decimal.startsWith("-");
  const magnitude = negative ? decimal.slice(1) : decimal;
  const sign = negative ? "-" : "";

  return entry.symbol
    ? `${sign}${entry.symbol}${magnitude}`
    : `${sign}${normalise(money.currency)} ${magnitude}`;
}
