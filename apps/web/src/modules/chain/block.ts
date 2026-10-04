import type { BlockChoice } from "./views";

/**
 * WHICH BLOCK THE REGISTER IS READ AT — SPEC-0005 C3, the addendum's pure
 * function.
 *
 * The default is the interpreter's cursor: the last block whose events the
 * projection has applied, so the cap table there is the register complete. A
 * block asked for is answered when it is AT OR BELOW the cursor — the cursor's
 * own block included, since the projection has read it — and REFUSED above it:
 * the projection cannot answer past what it has read, and a sum over rows not
 * yet interpreted would be a guess dressed as a position. With no cursor at
 * all, nothing has been read, and every block is refused alike.
 */
export function blockFor(cursor: bigint | null, requested: bigint | null): BlockChoice {
  if (cursor === null) return { refused: "no-cursor" };
  if (requested === null) return { block: cursor, basis: "cursor" };
  if (requested > cursor) return { refused: "above-cursor", requested, cursor };
  return { block: requested, basis: "chosen" };
}
