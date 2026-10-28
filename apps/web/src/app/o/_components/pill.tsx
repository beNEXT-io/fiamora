import type { ReactNode } from "react";
import type { SettlementState } from "@/modules/chain";
import type { RulesetSummary } from "@/modules/compliance";
import type { AssetOffering, ExceptionStatus, OwnOrder, SeatRole, StripInvitation, VerificationStatus } from "@/modules/platform";

/** A stored word as a reader is shown it: every underscore a space (`in_progress` → `in progress`). */
export type Shown<S extends string> = S extends `${infer Head}_${infer Tail}` ? `${Head} ${Shown<Tail>}` : S;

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

/**
 * ONE PILL, ONE STYLE (desk chore 5, §3.3; §6.2): the stored word, lower-case
 * as stored, in one grey — the word carries the meaning, so *live* and
 * *draft*, *available* and *archived* look alike. The Offerings tab's status,
 * the ruleset library's, an entity's verification, a page head's status,
 * the Desk's seat roles and the evidence page's settlements all draw this —
 * the chain panel's badge went with the panel (desk chore 7). No script, no
 * state.
 */
export function Pill({ word }: { word: PillWord }): ReactNode {
  return <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-900">{word}</span>;
}
