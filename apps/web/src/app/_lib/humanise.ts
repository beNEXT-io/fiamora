/**
 * `elective_professional` → `Elective professional`.
 *
 * Extracted from `ruleset-section.tsx` when the investor's declaration form
 * needed the same thing. It exists so that neither form holds a label MAP:
 * `investor-categories.test.ts` asserts the category strings appear only inside
 * `compliance`, and `{ retail: "Retail" }` would defeat that while looking like
 * it had solved the problem. Generating the label from the value keeps the
 * vocabulary singular.
 *
 * A second copy would have been the fix-applied-by-hand shape (workflow rule 9)
 * one step from the threshold, so it moved here at two rather than at three.
 */
export function humanise(value: string): string {
  const spaced = value.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
