import { AUDIT_WORDS, type AuditAttestationsBlock, type AuditExceptionItem, type AuditLines } from "./words";

/** Where the auditor's forms post, and what they name: the server action, the operator's slug, the asset (W2). */
export interface AuditTarget {
  action: (formData: FormData) => Promise<void>;
  slug: string;
  assetId: string;
}

/**
 * THE AUDIT TAB'S BODY (SPEC-0005 C3, with W2's hands): the cap table at its
 * block with the diff's line, the four checks at the cursor, then the
 * exceptions — each with its status, who acted last and why, its history,
 * and the acts its status admits (explain · close · reopen) — the keys the
 * checks no longer raise, the form that records a finding, and the
 * attestations, newest first, each with its file and sum, above the form that
 * attests. It receives finished lines (`auditLines`, `auditAttestations`,
 * rule 19): the translation from the audit's facts to the reader's words
 * happens on the server, so only the words reach the markup.
 *
 * Every form posts to ONE module-level server action, unbound (Framework
 * traps): what it needs travels in the form — the operator, the asset, the
 * act, the exception's key — and none of it is trusted there. No client
 * JavaScript — the asset page's rule. No section inside the tab's own: the
 * page is read by its sections, and a nested one would end the tab's early.
 */
export function AuditTab({
  lines,
  attestations,
  target,
}: {
  lines: AuditLines;
  attestations: AuditAttestationsBlock | null;
  target: AuditTarget;
}) {
  const exceptions = lines.exceptions;
  return (
    <section aria-label="Audit" className="flex flex-col gap-3 text-sm">
      {lines.sections.map((section) => (
        <div key={section.heading} className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">{section.heading}</h2>
          {section.lines.map((line, i) => (
            <p key={`${section.heading}-${i}`}>{line}</p>
          ))}
        </div>
      ))}
      {exceptions ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">{exceptions.heading}</h2>
          <p>{exceptions.summary}</p>
          {exceptions.items.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {exceptions.items.map((item) => (
                <li key={item.key} className="flex flex-col gap-1">
                  <p>{item.line}</p>
                  {item.history ? <p className="text-xs text-neutral-600">{item.history}</p> : null}
                  <div className="flex flex-wrap gap-2">
                    {item.acts.map((act) => (
                      <StatusForm key={act.act} item={item} act={act} target={target} />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {exceptions.history.length > 0 ? (
            <>
              <h3 className="font-medium">{AUDIT_WORDS.noLongerRaised}</h3>
              <ul className="flex flex-col gap-1 text-neutral-600">
                {exceptions.history.map((line, i) => (
                  <li key={`history-${i}`}>{line}</li>
                ))}
              </ul>
            </>
          ) : null}
          <form action={target.action} className="flex flex-wrap items-center gap-2 rounded border border-neutral-300 p-2 text-xs">
            <input type="hidden" name="slug" value={target.slug} />
            <input type="hidden" name="assetId" value={target.assetId} />
            <input type="hidden" name="act" value="record" />
            <select name="subject" required defaultValue="" aria-label={AUDIT_WORDS.subject} className="rounded border border-neutral-300 px-2 py-1">
              <option value="" disabled>
                {AUDIT_WORDS.subject}
              </option>
              {exceptions.subjects.map((subject) => (
                <option key={subject.value} value={subject.value}>
                  {subject.label}
                </option>
              ))}
            </select>
            <input
              name="note"
              required
              maxLength={2000}
              aria-label={`${AUDIT_WORDS.record} — ${AUDIT_WORDS.detail}`}
              placeholder={AUDIT_WORDS.detail}
              className="w-56 rounded border border-neutral-300 px-2 py-1"
            />
            <button type="submit" className="rounded border border-neutral-900 px-3 py-1">
              {AUDIT_WORDS.record}
            </button>
          </form>
        </div>
      ) : null}
      {attestations ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">{attestations.heading}</h2>
          {attestations.empty ? <p>{attestations.empty}</p> : null}
          {attestations.items.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {attestations.items.map((item) => (
                <li key={item.href}>
                  {`${item.line} · `}
                  <a href={item.href} className="underline underline-offset-4">
                    {AUDIT_WORDS.file}
                  </a>
                  {" · sha256 "}
                  <span className="font-mono text-xs">{item.sha256}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {"refusal" in attestations.form ? (
            <p>{attestations.form.refusal}</p>
          ) : (
            <form action={target.action} className="flex flex-wrap items-center gap-2 rounded border border-neutral-300 p-2 text-xs">
              <input type="hidden" name="slug" value={target.slug} />
              <input type="hidden" name="assetId" value={target.assetId} />
              <input type="hidden" name="act" value="attest" />
              <label className="flex items-center gap-1">
                {AUDIT_WORDS.from}
                <input type="date" name="periodFrom" required defaultValue={attestations.form.from} className="rounded border border-neutral-300 px-2 py-1" />
              </label>
              <label className="flex items-center gap-1">
                {AUDIT_WORDS.to}
                <input type="date" name="periodTo" required defaultValue={attestations.form.to} className="rounded border border-neutral-300 px-2 py-1" />
              </label>
              <textarea
                name="finding"
                required
                maxLength={4000}
                aria-label={`${AUDIT_WORDS.attest} — ${AUDIT_WORDS.finding}`}
                placeholder={AUDIT_WORDS.finding}
                className="w-full rounded border border-neutral-300 px-2 py-1"
              />
              <span className="text-neutral-600">{attestations.form.cursor}</span>
              <button type="submit" className="rounded border border-neutral-900 px-3 py-1">
                {AUDIT_WORDS.attest}
              </button>
            </form>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** One act on one exception: its key, the act, a note — required — and its button. */
function StatusForm({ item, act, target }: { item: AuditExceptionItem; act: AuditExceptionItem["acts"][number]; target: AuditTarget }) {
  return (
    <form action={target.action} className="flex flex-wrap items-center gap-2 rounded border border-neutral-300 p-2 text-xs">
      <input type="hidden" name="slug" value={target.slug} />
      <input type="hidden" name="assetId" value={target.assetId} />
      <input type="hidden" name="act" value={act.act} />
      <input type="hidden" name="key" value={item.key} />
      <input
        name="note"
        required
        maxLength={2000}
        aria-label={`${act.label} — ${AUDIT_WORDS.note}`}
        placeholder={AUDIT_WORDS.note}
        className="w-56 rounded border border-neutral-300 px-2 py-1"
      />
      <button type="submit" className="rounded border border-neutral-900 px-3 py-1">
        {act.label}
      </button>
    </form>
  );
}
