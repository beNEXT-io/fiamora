import type { ReactNode } from "react";
import type { TermsCardView } from "./words";

/**
 * THE TERMS CARD (SPEC-0005 desk chore 7, §3.3) — commit 1's stub, with its
 * real signature: the card arrives at commit 4.
 */
export function TermsCard({ view }: { view: TermsCardView }): ReactNode {
  void view;
  throw new Error("desk chore 7: the Terms card arrives at commit 4");
}
