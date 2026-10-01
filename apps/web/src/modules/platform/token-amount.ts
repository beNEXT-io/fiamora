/**
 * ONE FORMATTER FOR A TOKEN QUANTITY — (amount, decimals) → the reader's digits
 * (SPEC-0005 C1b; charter I-13's first line of code).
 *
 * A quantity on the chain is a count of minor units with the asset's exponent
 * beside it (`chain_assets.decimals`; F-2): the point goes in here, at the
 * edge, and nowhere else. Integer arithmetic on `bigint` and strings only —
 * no float is constructed, and no digit count is assumed: exactly `decimals`
 * places are printed, zero of them when the exponent is zero.
 *
 * Built in C1b commit 2. Until then this throws, so the tests that import it
 * are red for their own reason while `typecheck` stays green (the order's
 * ground rule for a red test commit).
 */
export function formatTokenAmount(amount: bigint, decimals: number): string {
  throw new Error(`C1b: not built — formatTokenAmount(${typeof amount}, ${typeof decimals})`);
}
