import { ChainAnswer } from "@/app/signed-in/issuance/_components/ingested-section";
import { CASE_WORDS, type CaseFileView, MEDIATE_WORDS } from "./words";

/** One queue row as the tab shows it: its line, finished on the server, and the link to its case. */
export interface QueueRowLink {
  href: string;
  text: string;
}

/** An open case file: its lines, and the address that closes it. */
export interface CasePanel extends CaseFileView {
  closeHref: string;
}

/**
 * THE MEDIATE TAB'S BODY (SPEC-0005 C2): the read-only line, the order, the
 * asset's queue — one row per settlement, each a plain link to its case (no
 * client JavaScript, the asset page's rule) — and, when `?case=` names one of
 * this asset's settlements, its case file beneath the queue. It receives
 * finished lines and addresses (`words.ts`, rule 19); the one exception is the
 * chain's witness for a settlement raised by others, which it hands to the
 * operator's own `ChainAnswer` so the two surfaces say it the same way.
 *
 * READ-ONLY: no form and no button. The mediator's own act is W1's.
 */
export function MediateTab({ rows, casePanel }: { rows: readonly QueueRowLink[]; casePanel: CasePanel | null }) {
  return (
    <section aria-label="Mediate" className="flex flex-col gap-3 text-sm">
      <p className="text-neutral-600">{MEDIATE_WORDS.readOnly}</p>
      <p>{MEDIATE_WORDS.queue}</p>
      {rows.length === 0 ? (
        <p>{MEDIATE_WORDS.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.href}>
              <a href={row.href} className="underline underline-offset-4">
                {row.text}
              </a>
            </li>
          ))}
        </ul>
      )}
      {casePanel ? <CaseFilePanel panel={casePanel} /> : null}
    </section>
  );
}

/** The case file (M-2), top to bottom, as `caseFileView` made it. */
function CaseFilePanel({ panel }: { panel: CasePanel }) {
  return (
    <section aria-label="Case file" className="flex flex-col gap-2 rounded border border-neutral-300 p-3">
      <h2 className="text-base font-semibold">{panel.heading}</h2>
      {panel.facts.map((line, i) => (
        <p key={`fact-${i}`}>{line}</p>
      ))}
      {panel.legs.length === 0 ? (
        <p>{CASE_WORDS.legsNotRead}</p>
      ) : (
        <>
          <h3 className="font-medium">{CASE_WORDS.legs}</h3>
          <ul className="flex flex-col gap-1">
            {panel.legs.map((line, i) => (
              <li key={`leg-${i}`}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {panel.evidence.length === 0 ? (
        <p>{CASE_WORDS.noEvidence}</p>
      ) : (
        <>
          <h3 className="font-medium">{CASE_WORDS.evidence}</h3>
          <ul className="flex flex-col gap-1">
            {panel.evidence.map((row, i) => (
              <li key={`evidence-${i}`}>
                <span className="font-mono text-xs">{row.text}</span>{" "}
                {/* THE INDEPENDENT WITNESS, BY BLOCK NUMBER — as the panels build every link. */}
                <a href={row.href} className="underline" rel="noreferrer noopener" target="_blank">
                  {CASE_WORDS.subscan}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {panel.answer ? (
        <>
          <h3 className="font-medium">{CASE_WORDS.chainAnswer}</h3>
          <p>{panel.answer.ours}</p>
          {panel.answer.witness ? (
            <p>
              <ChainAnswer settlement={panel.answer.witness} />
            </p>
          ) : (
            <p>{panel.answer.chain}</p>
          )}
        </>
      ) : null}
      {panel.closing.map((line, i) => (
        <p key={`closing-${i}`}>{line}</p>
      ))}
      <p>
        <a href={panel.closeHref} className="underline underline-offset-4">
          {CASE_WORDS.close}
        </a>
      </p>
    </section>
  );
}
