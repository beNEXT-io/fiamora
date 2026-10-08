import type { AttestationFacts } from "@/modules/platform";

/**
 * THE ATTESTATION'S DOCUMENT (SPEC-0005 W2 §4.8, addendum 1 ruling 3) — the
 * auditor's statement as a Markdown file, rendered from the read the row
 * freezes, beside `auditLines` and built on it, so the file says what the tab
 * said. `attest` takes this function and calls it once, inside the insert's
 * transaction; the row stores what it returned and the sum of its bytes.
 *
 * COMMITTED RED (W2 commit 1): built in W2 commit 5.
 */
export function renderAttestation(facts: AttestationFacts): string {
  void facts;
  throw new Error("renderAttestation is not built yet — W2 commit 5");
}
