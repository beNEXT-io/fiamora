import type { ReactNode } from "react";
import type { SettlementState } from "@/modules/chain";
import type { RulesetSummary } from "@/modules/compliance";
import type { AssetOffering, ExceptionStatus, OwnOrder, SeatRole, StripInvitation, VerificationStatus } from "@/modules/platform";

/** A stored word as `entityStatus` shows it: every underscore a space (`in_progress` → `in progress`). */
type Shown<S extends string> = S extends `${infer Head}_${infer Tail}` ? `${Head} ${Shown<Tail>}` : S;

/**
 * THE PILL'S CLOSED VOCABULARY (SPEC-0005 desk chore 5, §3.3; the charter's
 * §2a rule 5): the stored state words, as the tree types them — never a copy.
 * An offering's four, an order's five, a settlement's four, a ruleset's two,
 * the three seat roles, a seat invitation's four as the strip derives them,
 * an exception's three and an entity's verification as shown. A sentence, a
 * count or a result is not one of these, so it cannot be a pill; a status the
 * schema gains fails the type until the vocabulary names it.
 */
export type PillWord =
  | AssetOffering["status"]
  | OwnOrder["status"]
  | SettlementState
  | RulesetSummary["status"]
  | SeatRole
  | StripInvitation["state"]
  | ExceptionStatus
  | Shown<VerificationStatus>;

/** ONE PILL, ONE STYLE — the stored word, lower-case as stored (desk chore 5, commit 3). */
export function Pill({ word }: { word: PillWord }): ReactNode {
  void word;
  throw new Error("desk chore 5: the pill arrives at commit 3");
}
