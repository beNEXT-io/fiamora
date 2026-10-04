import type { AuditLines } from "./words";

/**
 * THE AUDIT TAB'S BODY (SPEC-0005 C3): the read-only line, then the cap table
 * at its block and the four checks at the cursor — the supply check, verdict
 * coverage with the refusals, evidence completeness — then the exceptions,
 * newest first. It receives finished lines (`auditLines`, rule 19): the
 * translation from the audit's facts to the reader's words happens on the
 * server, so only the words reach the markup.
 *
 * READ-ONLY: no form and no button. The attestation, and an exception's
 * status, explanation and closure, are W2's. No client JavaScript — the asset
 * page's rule.
 */
export function AuditTab({ lines }: { lines: AuditLines }) {
  return (
    <section aria-label="Audit" className="flex flex-col gap-3 text-sm">
      <p className="text-neutral-600">{lines.readOnly}</p>
      {lines.sections.map((section) => (
        <div key={section.heading} className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">{section.heading}</h2>
          {section.lines.map((line, i) => (
            <p key={`${section.heading}-${i}`}>{line}</p>
          ))}
        </div>
      ))}
    </section>
  );
}
