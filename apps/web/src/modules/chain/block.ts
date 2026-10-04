import type { BlockChoice } from "./views";

/** C3's stub: committed red, built in the commits that follow. */
const C3_NOT_BUILT = "C3: not built";

/**
 * WHICH BLOCK THE REGISTER IS READ AT — SPEC-0005 C3, the addendum's pure
 * function: the interpreter's cursor by default; a block asked for when it is
 * at or below the cursor; a refusal above it, and with no cursor at all.
 */
export function blockFor(cursor: bigint | null, requested: bigint | null): BlockChoice {
  void cursor;
  void requested;
  throw new Error(C3_NOT_BUILT);
}
