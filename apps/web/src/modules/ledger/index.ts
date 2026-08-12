/**
 * LEDGER MODULE — future Financial Core service (Rust, ADR-0003).
 * Double-entry postings over append-only events (ADR-0005). In phase 0a it
 * RECORDS value (orders, test-mode payments, token movements); it does not
 * hold client money — that arrives in phase 2 with the licence.
 *
 * Iron rules:
 *  - Amounts are bigint minor units + ISO currency code. No floats. Ever.
 *  - Every posting balances: sum(debits) === sum(credits) per transaction.
 *  - Events are INSERT-only. Corrections are reversing entries, not updates.
 */

export interface Money {
  /** integer minor units, e.g. pence, cents */
  amount: bigint;
  /** ISO 4217, e.g. "GBP" */
  currency: string;
}

export interface PostingLeg {
  accountId: string;
  direction: "debit" | "credit";
  money: Money;
}

export interface PostRequest {
  tenantId: string;
  /** idempotency key — repeat posts with the same key are no-ops */
  reference: string;
  kind: string; // e.g. "order.payment.recorded"
  legs: PostingLeg[];
  metadata?: Record<string, string>;
}

// Implemented in the first ledger slice:
// export async function post(req: PostRequest): Promise<{ entryId: string }>
// export async function balances(tenantId: string, accountId: string): Promise<Money[]>
export {};
