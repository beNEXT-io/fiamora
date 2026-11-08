import type { ReactNode } from "react";
import { AttestationsCard, AuditCard, ExceptionsCard } from "./audit-cards";
import { Card } from "./shared";
import { AUDIT_CARD_WORDS, AUDIT_WORDS, POLICY_REPORT_WORDS, type AttestationRowView, type AuditCardView, type ExceptionRowView, type ToneLine } from "./words";

/** R2a (stop 5 (d)): THE ONE LINE ABOVE THE CARDS — *The policy report: how the referral policy is working out — the report.* — every reader of the tab is one of the report's. */
function ReportLine({ href }: { href: string }): ReactNode {
  return (
    <p className="text-sm">
      {POLICY_REPORT_WORDS.auditLine}{" "}
      <a href={href} className="text-neutral-900 underline underline-offset-4">
        {POLICY_REPORT_WORDS.link}
      </a>
      .
    </p>
  );
}

/** The Audit tab as it draws, made on the server so only the reader's words cross (rule 19): the four cards and the two tables — or the one sentence. */
export type AuditTabView = (
  | { tokenised: false }
  | {
      tokenised: true;
      cards: { capTable: AuditCardView; supply: AuditCardView; coverage: AuditCardView; evidence: AuditCardView };
      exceptions: { aside: ToneLine; rows: readonly ({ key: string } & ExceptionRowView)[]; history: readonly string[]; recordHref: string };
      attestations: { aside: ToneLine; rows: readonly ({ key: string } & AttestationRowView)[]; attest: { href: string } | { refusal: string } };
    }
) & {
  /** R2a (stop 5 (d); F10): the policy report's address — every reader of this tab is one of the report's. */
  reportHref: string;
};

/**
 * THE AUDIT TAB (SPEC-0005 C3, with W2's hands; desk chore 8b, §3.4; rulings
 * 6.5–6.7; addendum 1, §0.8): two stacks side by side — *Cap table* over
 * *Supply check*, *Verdict coverage* over *Evidence* — each card its own
 * height, as drawn: two flex columns at `gap-5`, not a 2×2 grid whose rows
 * would stretch the shorter card (chore 6's 5c, one level up); then
 * *Exceptions* and *Attestations* full width, each a table with its act's link
 * in its head. NO FORM (rule 2): every auditor's act is a page of its own.
 * Not tokenised: the one sentence in the Cap table's card, and no other card.
 *
 * THE TAB IS NO SECTION OF ITS OWN: each card is one, labelled by its title,
 * and the page is read by them — a section around them would be a seventh
 * label holding six.
 */
export function AuditTab({ view }: { view: AuditTabView }): ReactNode {
  if (!view.tokenised) {
    return (
      <div className="flex flex-col gap-5 text-sm">
        <ReportLine href={view.reportHref} />
        <Card title={AUDIT_CARD_WORDS.cards.capTable}>
          <p className="text-neutral-600">{AUDIT_WORDS.notTokenised}</p>
        </Card>
      </div>
    );
  }
  const { cards } = view;
  return (
    <div className="flex flex-col gap-5 text-sm">
      <ReportLine href={view.reportHref} />
      <div className="grid items-start gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-5">
          <AuditCard card={cards.capTable} />
          <AuditCard card={cards.supply} />
        </div>
        <div className="flex flex-col gap-5">
          <AuditCard card={cards.coverage} />
          <AuditCard card={cards.evidence} />
        </div>
      </div>
      <ExceptionsCard {...view.exceptions} />
      <AttestationsCard {...view.attestations} />
    </div>
  );
}
