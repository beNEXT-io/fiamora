import type { ReactNode } from "react";
import { Card, RecordList } from "./shared";
import { Toned } from "./toned";
import { ON_CHAIN_WORDS, type OnChainCardView } from "./words";

/**
 * THE ON CHAIN CARD (SPEC-0005 desk chore 7, §3.1; addendum 1, A3, A4, A6):
 * the Overview's second cell, for everyone the page admits. What the chain
 * holds for the asset in four rows — the chain asset, the supply and whether
 * the chain agrees, the burst and its clock, the settlements' count — and
 * the evidence one step away, a page of its own (the charter's §2a rule 1).
 *
 * SILENT IN THE NORMAL STATE (rule 7): its aside says the block it is as of
 * and the heartbeat's age, muted, and nothing more. It SPEAKS only when
 * something needs a person — in amber, after the block, each fact and the
 * step to take — and its supply row goes amber where the chain disagrees.
 * Nothing else colours; nothing is red: the auditor's tab states results.
 *
 * NOT ON CHAIN: one row, *not tokenised*; in its head, while the burst is in
 * flight, the burst's own word and any finding, for everyone (A6); with no
 * chain row, for a holder of the operator, *Tokenize*, a link to the act's own
 * page (§2a rule 2) — and for a seat, nothing.
 *
 * Handed finished words (rule 19): the translation is `onChainCardView`'s, on
 * the server. The panel it replaces said thirty-odd lines; they are on the
 * evidence page, whole.
 */
export function OnChainCard({ view }: { view: OnChainCardView }): ReactNode {
  const { aside } = view;
  return (
    <Card
      title={ON_CHAIN_WORDS.title}
      aside={
        aside === null ? null : "href" in aside ? (
          // DRAWN DARK (desk chore 6, the reading's C): the card's aside is muted, a link is not.
          <a href={aside.href} className="text-neutral-900 underline underline-offset-4">
            {aside.text}
          </a>
        ) : (
          <Toned line={aside} />
        )
      }
    >
      <RecordList rows={view.rows.map((row) => [row.key, <Toned key={row.key} line={row} />] as const)} />
      {view.evidence ? (
        <a href={view.evidence.href} className="self-start text-neutral-900 underline underline-offset-4">
          {view.evidence.text}
        </a>
      ) : null}
    </Card>
  );
}
