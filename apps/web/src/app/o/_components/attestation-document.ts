import { stamp } from "@/app/signed-in/issuance/_components/ingested-section";
import { truncate } from "@/app/signed-in/issuance/_components/shared";
import type { AttestationFacts, AuditException } from "@/modules/platform";
import { auditFileSections } from "./words";

/**
 * THE ATTESTATION'S DOCUMENT (SPEC-0005 W2 §4.8, addendum 1 ruling 3) — the
 * auditor's statement as a Markdown file, rendered from the read the row
 * freezes, beside `auditLines` and built on it, so the file says what the tab
 * said. Pure: the facts in, the bytes out — two renders of one set of facts
 * are byte-identical, and every clock in it is the one the row carries.
 * `attest` takes this function and calls it once, inside the insert's
 * transaction; the row stores what it returned and the SHA-256 of its bytes,
 * so the file served is the stored bytes, never a later rendering.
 *
 * Its parts, in order: the heading; the line naming the asset, the block,
 * the period, the auditor and the clock, and the attestation's id; the cap
 * table and the four checks as the tab prints them (`auditFileSections` —
 * without the diff's line, a comparison and no part of the statement); the
 * exceptions in scope, one line each, or none in scope; the finding in the
 * auditor's words; and a footer saying where its sum is printed.
 */
export function renderAttestation(facts: AttestationFacts): string {
  const { view } = facts;
  const clock = `${stamp(facts.at)} UTC`;
  const block = view.cursor === null ? "not recorded" : view.cursor.block.toString();
  const subject = (x: AuditException) =>
    x.settlementRef ? truncate(x.settlementRef) : x.accountKey ? `holder ${truncate(x.accountKey)}` : "the asset";
  // THE AUDITOR'S OWN WORDS, FENCED (W2 addendum 2, nit b): a note or the
  // finding goes inside a ```text block, its fence longer than any run of
  // backticks within, so a blank line or a `##` inside can forge no structure.
  // The sum is still of the bytes.
  const fenced = (text: string): string[] => {
    const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((run) => run[0].length));
    const fence = "`".repeat(Math.max(3, longest + 1));
    return [`${fence}text`, ...text.split("\n"), fence];
  };
  const inScope = (x: AuditException): string[] => [
    [x.kind, subject(x), x.status, ...(x.latest ? [`${x.latest.by} · ${stamp(x.latest.at)} UTC — note:`] : [])].join(" · "),
    ...(x.latest ? fenced(x.latest.note) : []),
  ];
  const lines = [
    `# Attestation — ${facts.assetName}`,
    "",
    `${facts.assetName} · block ${block} (the projection's cursor at the read) · period ${facts.periodFrom} – ${facts.periodTo} · attested by ${facts.attestedBy} (auditor) · ${clock} · attestation ${facts.attestationId}`,
    "",
    ...auditFileSections(view, facts.at).flatMap((section) => [`## ${section.heading}`, "", ...section.lines, ""]),
    "## Exceptions in scope",
    "",
    ...(view.exceptions.length === 0 ? ["none in scope"] : view.exceptions.flatMap(inScope)),
    "",
    "## Finding",
    "",
    ...fenced(facts.finding),
    "",
    `rendered from the record at ${clock}; the Audit tab prints this file's SHA-256`,
  ];
  return `${lines.join("\n")}\n`;
}
