import type { ReactNode } from "react";
import { Card } from "./shared";
import { Table, type TableColumn } from "./table";
import { Toned } from "./toned";
import { MEDIATE_WORDS, SETTLEMENTS_TABLE_WORDS, type QueueRowView, type ToneLine } from "./words";

/**
 * THE TABLE'S COLUMNS (desk chore 8a, §3.1; the order §2, §5): each its
 * longest content's measured width and 8 px (WebKit, Tailwind's sans stack,
 * 14 px, tabular figures; the pill at 12 px inside its 8 px sides) — Raised 100
 * (`28 Sep 2026`, 85); Settlement 150 (`issuance → Tom R.`, 122 — an
 * external's parties wrap); Tokens 55 and Amount 85, the drawing's, which hold
 * its longest (`1,050`, 39; `£1,312.50`, 69) — a number has no break to wrap
 * at; Verdict 290, a sentence that wraps as the drawing's do; Status 75
 * (`reverted`, 64); Age 53 (`59 min`, 45 — past the brief's 45, which held the
 * drawing's `22 d` and would break a minute's count at its space). Unchanged
 * by desk chore 8c: the one tab keeps 8a's seven columns.
 */
const COLUMNS: readonly TableColumn[] = SETTLEMENTS_TABLE_WORDS.columns.map((label, i) => ({
  label,
  width: ["100px", "150px", "55px", "85px", "290px", "75px", "53px"][i],
}));

/**
 * THE SETTLEMENTS TAB (SPEC-0005 C2; desk chore 8a, §3.1; desk chore 8c, §3.1;
 * the charter's M-1): THE ONE TAB for everyone who may read the asset's
 * settlements — the operator's owner or an admin, the mediator seat, the
 * auditor seat — the Mediate tab's table under the one name, and the
 * operator's two tables retired. ONE CARD titled *Settlements* — its aside the
 * order, the expired holds and the open exceptions, muted while none is open
 * and amber when one is; the lead for its three readers beneath its head
 * (ruling 6.7); and a table of the asset's settlements, oldest first as
 * `listMediationQueue` returns them, each Settlement cell a link to the case's
 * own page (rule 1: summary first, detail one step away). The Verdict cell in
 * its tone, by its reader — amber the one state that needs THIS reader (rule
 * 5): a referred case for a mediator, a stranger's settlement awaiting our
 * verdict for the operator; the Status cell the settlement's stored word, a
 * pill. NO FORM (rule 2): every act is a page of its own, reached from the
 * case — the mediator's by their seat, the operator's *Refuse* by theirs.
 */
export function SettlementsTab({ aside, rows }: { aside: ToneLine; rows: readonly ({ key: string } & QueueRowView)[] }): ReactNode {
  return (
    <Card title={SETTLEMENTS_TABLE_WORDS.title} aside={<Toned line={aside} />}>
      <p className="text-neutral-600">{SETTLEMENTS_TABLE_WORDS.lead}</p>
      {rows.length === 0 ? (
        <p className="text-neutral-600">{MEDIATE_WORDS.empty}</p>
      ) : (
        <Table
          cols={COLUMNS}
          rows={rows.map((row) => ({
            key: row.key,
            cells: [row.raised, row.settlement, row.tokens, row.amount, <Toned key="verdict" line={row.verdict} />, { pill: row.status }, row.age],
          }))}
        />
      )}
    </Card>
  );
}
