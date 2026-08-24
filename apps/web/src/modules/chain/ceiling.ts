/**
 * THE SUPPLY CEILING — SPEC-0004 C13, and its only home in TypeScript.
 *
 * 100,000,000 tokens per asset. The reason is decryption cost, not caution:
 * confidential-leg decryption is flat to roughly 10^8 and then doubles per bit,
 * and with `decimals = 0` no leg can exceed supply — so a ceiling here keeps
 * every possible leg inside the flat (~1 ms) zone. Above it the mediator pays
 * superlinearly on every settlement, forever, and the cost is invisible until
 * volume arrives.
 *
 * IT IS ALSO A DATABASE CHECK, and that is a second copy of one number
 * (`chain_assets_supply_within_ceiling`, migration 0026). Rule 9 says a fact in
 * more than two places is a flagged item; two is where this stops, and the
 * second is kept honest rather than merely tolerated: a test reads the live
 * constraint out of `pg_constraint` and asserts it holds THIS value. So the
 * copies cannot drift silently — one of them changing turns the other red.
 *
 * The refusal names it (C13), which is why it is a value and not a comment: an
 * operator told "too large" has to go and find the number, and an operator told
 * "above 100,000,000" has a decision to make.
 */
export const SUPPLY_CEILING = 100_000_000n;
