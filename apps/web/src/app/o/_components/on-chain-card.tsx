import type { ReactNode } from "react";
import type { OnChainCardView } from "./words";

/**
 * THE ON CHAIN CARD (SPEC-0005 desk chore 7, §3.1) — commit 1's stub, with
 * its real signature: the card arrives at commit 3.
 */
export function OnChainCard({ view }: { view: OnChainCardView }): ReactNode {
  void view;
  throw new Error("desk chore 7: the On chain card arrives at commit 3");
}
