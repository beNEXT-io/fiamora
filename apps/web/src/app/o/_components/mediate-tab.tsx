import { ChainAnswer } from "@/app/signed-in/issuance/_components/ingested-section";
import { type ActForm, CASE_WORDS, type CaseFileView, MEDIATE_WORDS } from "./words";

/** One queue row as the tab shows it: its line, finished on the server, and the link to its case. */
export interface QueueRowLink {
  href: string;
  text: string;
}

/** An open case file: its lines, and the address that closes it. */
export interface CasePanel extends CaseFileView {
  closeHref: string;
}

/** Where the act's form posts, and what it names: the server action, the operator's slug, the asset (W1). */
export interface ActTarget {
  action: (formData: FormData) => Promise<void>;
  slug: string;
  assetId: string;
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
 * THE ACT (W1): on a case the gates admit, the case file carries one form per
 * act — Affirm · Refuse · Hold — each a plain HTML form posting to the asset
 * page's server action, no client JavaScript; anywhere else, no form, and the
 * gate's sentence in its place. On a decided case that still owes a raise or
 * the money, ONE control instead — "complete the decision" (addendum 3, #3) —
 * posting to the same action.
 */
export function MediateTab({
  rows,
  exceptionsLine,
  casePanel,
  target,
}: {
  rows: readonly QueueRowLink[];
  /** The asset's open exceptions, counted for this viewer (W2 §4.10) — a finished line, made on the server. */
  exceptionsLine: string;
  casePanel: CasePanel | null;
  target: ActTarget;
}) {
  return (
    <section aria-label="Mediate" className="flex flex-col gap-3 text-sm">
      <p className="text-neutral-600">{MEDIATE_WORDS.lead}</p>
      <p>{exceptionsLine}</p>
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
      {casePanel ? <CaseFilePanel panel={casePanel} target={target} /> : null}
    </section>
  );
}

/** One act's form: the case, the act, a reason from its own list, a note, and for a hold its hours. */
function ActFormView({ form, settlementId, target }: { form: ActForm; settlementId: string; target: ActTarget }) {
  return (
    <form action={target.action} className="flex flex-wrap items-center gap-2 rounded border border-neutral-300 p-2 text-xs">
      <input type="hidden" name="slug" value={target.slug} />
      <input type="hidden" name="assetId" value={target.assetId} />
      <input type="hidden" name="settlementId" value={settlementId} />
      <input type="hidden" name="act" value={form.act} />
      <select name="reasonCode" required defaultValue="" aria-label={`${form.label} — ${CASE_WORDS.reason}`} className="rounded border border-neutral-300 px-2 py-1">
        <option value="" disabled>
          {CASE_WORDS.reason}
        </option>
        {form.reasons.map((reason) => (
          <option key={reason.code} value={reason.code}>
            {reason.words}
          </option>
        ))}
      </select>
      <input
        name="note"
        maxLength={1000}
        aria-label={`${form.label} — ${CASE_WORDS.note}`}
        placeholder={CASE_WORDS.noteHint}
        className="w-56 rounded border border-neutral-300 px-2 py-1"
      />
      {form.hours ? (
        <input
          type="number"
          name="holdHours"
          min={1}
          max={form.hours.max}
          defaultValue={form.hours.default}
          aria-label={`${form.label} — ${CASE_WORDS.hours}`}
          className="w-16 rounded border border-neutral-300 px-2 py-1"
        />
      ) : null}
      <button type="submit" className="rounded border border-neutral-900 px-3 py-1">{form.label}</button>
    </form>
  );
}

/** "complete the decision": the case and the act, nothing to choose — `completeDecision` alone, behind the act's own gates (addendum 3, #3). */
function CompleteFormView({ complete, target }: { complete: NonNullable<CaseFileView["complete"]>; target: ActTarget }) {
  return (
    <form action={target.action} className="flex flex-wrap items-center gap-2 rounded border border-neutral-300 p-2 text-xs">
      <input type="hidden" name="slug" value={target.slug} />
      <input type="hidden" name="assetId" value={target.assetId} />
      <input type="hidden" name="settlementId" value={complete.settlementId} />
      <input type="hidden" name="act" value="complete" />
      <button type="submit" className="rounded border border-neutral-900 px-3 py-1">{complete.label}</button>
    </form>
  );
}

/** The case file (M-2), top to bottom, as `caseFileView` made it — and the act's forms beneath the evidence, where admitted. */
function CaseFilePanel({ panel, target }: { panel: CasePanel; target: ActTarget }) {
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
      {panel.act ? (
        <div className="flex flex-col gap-2">
          {panel.act.forms.map((form) => (
            <ActFormView key={form.act} form={form} settlementId={panel.act!.settlementId} target={target} />
          ))}
        </div>
      ) : null}
      {panel.complete ? <CompleteFormView complete={panel.complete} target={target} /> : null}
      <p>
        <a href={panel.closeHref} className="underline underline-offset-4">
          {CASE_WORDS.close}
        </a>
      </p>
    </section>
  );
}
