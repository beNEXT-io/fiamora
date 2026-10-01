/**
 * ONE FORMATTER FOR A TOKEN QUANTITY — (amount, decimals) → the reader's digits
 * (SPEC-0005 C1b; charter I-13's first line of code).
 *
 * A quantity on the chain is a count of minor units with the asset's exponent
 * beside it (`chain_assets.decimals`; F-2): the point goes in HERE, at the
 * edge, and nowhere else. Integer arithmetic on `bigint` and strings only —
 * no float is constructed on the way, and no digit count is assumed: exactly
 * `decimals` places are printed, zero of them when the exponent is zero. A
 * count past 2^53 is rendered digit for digit, which a float would round.
 *
 * REFUSED, NEVER GUESSED: a negative quantity (a supply or a holding is never
 * one — the chain refuses the proof, so a negative here is a projection
 * fault), an exponent that is not a whole number of places, and a `number`
 * where a `bigint` belongs — the latter is the one way a float could arrive,
 * and the signature alone cannot stop a caller who cast.
 *
 * The money side has its own formatter and rounding policy in `ledger`
 * (ADR-0011): this one never meets a currency, and rounds nothing — a token
 * count has no fractional minor unit to round.
 */
import { z } from "zod";

const decimalsSchema = z.number().int().nonnegative();

/** Digit grouping on the whole part, three at a time from the right. */
function grouped(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatTokenAmount(amount: bigint, decimals: number): string {
  if (typeof amount !== "bigint") {
    throw new TypeError(`a token amount is a bigint of minor units; received ${typeof amount}`);
  }
  if (amount < 0n) throw new RangeError(`a token amount is never negative; received ${amount}`);
  const places = decimalsSchema.parse(decimals);

  // The digits of the count, then the point put in `places` from the right —
  // padded on the left so a count smaller than one unit still has a whole
  // part to print ("0.000005").
  const digits = amount.toString();
  if (places === 0) return grouped(digits);
  const padded = digits.padStart(places + 1, "0");
  const whole = padded.slice(0, padded.length - places);
  const fraction = padded.slice(padded.length - places);
  return `${grouped(whole)}.${fraction}`;
}
