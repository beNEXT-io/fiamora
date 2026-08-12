/**
 * COMPLIANCE MODULE — future Compliance Engine service (Rust, ADR-0003).
 * Rules-as-data eligibility + KYC orchestration. Every decision is recorded
 * with its inputs and ruleset version (ADR-0005) — replayable later.
 *
 * Iron rule: NOTHING in the product gates an investor action directly.
 * All gates go through `evaluate`, and every call writes a verdict row.
 */

export type Action = "VIEW_OFFERING" | "INVEST" | "SELL" | "WITHDRAW";

export interface EvaluationContext {
  tenantId: string;
  subjectId: string; // user or institution
  action: Action;
  offeringId?: string;
  amount?: { amount: bigint; currency: string };
}

export interface Verdict {
  allowed: boolean;
  reasons: string[]; // machine-readable reason codes
  rulesetVersion: string;
  verdictId: string; // persisted — the audit trail
}

// Implemented in the KYC/eligibility slices:
// export async function evaluate(ctx: EvaluationContext): Promise<Verdict>
export {};
