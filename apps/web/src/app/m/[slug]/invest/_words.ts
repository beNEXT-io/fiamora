/**
 * THE INVESTOR'S HOLDINGS LINE, in plain words (PR 11, item 3; C52).
 *
 * Three frames and nothing else. The translation happens ON THE SERVER, in
 * the page, before anything reaches a component: a server component's props
 * are published in the RSC payload whether or not they render (rule 19), so
 * the component below takes finished sentences and the chain's vocabulary —
 * a chain code, an account key, a row count — never crosses. The smoke sweeps
 * the rendered page for exactly those words with holdings planted.
 *
 * The frames live here, as literals, so a test can read them from their one
 * home (rule 15) — `settlement-verdict.test.ts` reads `SETTLEMENT_WORDS` the
 * same way — and `holdingLine` is the one function that fills them.
 */
import type { OwnHolding } from "@/modules/platform";

export const HOLDINGS_WORDS = {
  held: "You hold {n} {name}",
  returned: "You hold no {name} — delivered and returned",
  none: "No tokens delivered yet",
} as const;

/**
 * One holding, one sentence. The count is the projection's `bigint` rendered
 * as digits — never through `Number`, which is a float past 2^53 (C26). Zero
 * over some rows is a fact with its own frame: delivered, then returned; a
 * dropped branch would say "You hold 0", which is why the test starts there.
 */
export function holdingLine(h: OwnHolding): string {
  if (h.tokens < 0n) {
    // An investor's account cannot send what it never received — the chain
    // refuses the proof — so a negative sum is the projection's fault, and a
    // page that said "no tokens" of it would be telling a second untruth.
    throw new Error(`the projection sums ${h.assetName} to ${h.tokens} for an investor account`);
  }
  // Replacer FUNCTIONS: a string replacement reads `$&`, `$$`, `` $` `` and
  // `$'` as patterns, and the name is an operator's free text.
  if (h.tokens > 0n) {
    return HOLDINGS_WORDS.held.replace("{n}", () => h.tokens.toString()).replace("{name}", () => h.assetName);
  }
  return HOLDINGS_WORDS.returned.replace("{name}", () => h.assetName);
}
