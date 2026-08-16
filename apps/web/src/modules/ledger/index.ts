/**
 * LEDGER MODULE — future Financial Core service (Rust, ADR-0003).
 * Double-entry postings over append-only events (ADR-0005). In phase 0a it
 * RECORDS value (orders, test-mode payments, token movements); it does not
 * hold client money — that arrives in phase 2 with the licence.
 *
 * Iron rules:
 *  - Amounts are bigint minor units + ISO currency code. No floats. Ever.
 *  - Minor-unit scale comes from the currency registry in ./money (ADR-0011),
 *    never from a literal. GBP is 2 digits; JPY is 0 and KWD is 3.
 *  - Every posting balances: sum(debits) === sum(credits) per transaction,
 *    within a single currency — mixed-currency groups are rejected (ADR-0011).
 *  - Events are INSERT-only. Corrections are reversing entries, not updates.
 */
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db";
import { events } from "@/db/schema";
import type { Money } from "./money";

/* ------------------------------------------------------------------ */
/* Money — the public surface (implementation in ./money)              */
/* ------------------------------------------------------------------ */

export type { CurrencyCode, Money } from "./money";
export {
  CurrencyNotOfferableError,
  InvalidAmountError,
  UnknownCurrencyError,
  assertCurrency,
  currencyLabel,
  formatMoney,
  isOfferable,
  minorUnitExponent,
  moneyFromMinorUnits,
  offerableCurrencies,
  parseMoney,
  toDecimalString,
} from "./money";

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

/* ------------------------------------------------------------------ */
/* recordEvent — the append-only writer                                */
/* ------------------------------------------------------------------ */

/**
 * Shaped as a remote call on purpose (modules/README rule 3): one request
 * object in, one response out, no shared handles. `recordEvent` opens its OWN
 * transaction rather than joining the caller's, because a live database handle
 * cannot cross a gRPC boundary — accepting one would make the eventual
 * extraction to a Rust service a rewrite instead of a move.
 *
 * The cost of that choice is real and worth naming: a caller can commit its own
 * work and then fail before the event lands. `reference` is the answer. Retry
 * the whole operation and the event is written once, because append-only means
 * a duplicate audit entry could never be deleted — only compensated by another
 * entry, which is a worse outcome than a retry that no-ops.
 */
export interface RecordEventRequest {
  tenantId: string;
  /** Aggregate this event belongs to, e.g. `tenant:<id>` or `order:<id>`. */
  stream: string;
  /** Event name in past tense, e.g. `TenantCreated`. */
  type: string;
  payload: Record<string, unknown>;
  /** The user who caused it, where there is one. */
  actorUserId?: string;
  /**
   * Idempotency key, unique per tenant. Repeat calls return the original event
   * rather than appending a second one. Strongly recommended for anything a
   * caller might retry.
   */
  reference?: string;
}

export interface RecordEventResult {
  eventId: string;
  /** True when an event with this reference already existed. */
  deduplicated: boolean;
}

const recordEventSchema = z.object({
  tenantId: z.string().uuid(),
  stream: z.string().min(1).max(200),
  type: z.string().min(1).max(200),
  payload: z.record(z.unknown()),
  actorUserId: z.string().uuid().optional(),
  reference: z.string().min(1).max(200).optional(),
});

/** Thrown when a request fails validation at the module boundary. */
export class InvalidEventError extends Error {
  readonly name = "InvalidEventError";
  constructor(detail: string) {
    super(`Invalid event: ${detail}`);
  }
}

/**
 * Appends one event. Never updates, never deletes — the runtime role holds only
 * SELECT and INSERT on this table (ADR-0010), so that is enforced by the
 * database rather than by this function's good behaviour.
 */
export async function recordEvent(request: RecordEventRequest): Promise<RecordEventResult> {
  const parsed = recordEventSchema.safeParse(request);
  if (!parsed.success) {
    throw new InvalidEventError(
      parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  const input = parsed.data;

  return withTenant(input.tenantId, async (tx) => {
    const inserted = await tx
      .insert(events)
      .values({
        tenantId: input.tenantId,
        stream: input.stream,
        type: input.type,
        payload: input.payload,
        actorUserId: input.actorUserId ?? null,
        reference: input.reference ?? null,
      })
      // Infers the unique index on (tenant_id, reference). Rows with a NULL
      // reference never conflict — Postgres treats NULLs as distinct — so
      // unreferenced events always append.
      .onConflictDoNothing({ target: [events.tenantId, events.reference] })
      .returning({ id: events.id });

    const row = inserted[0];
    if (row) return { eventId: row.id, deduplicated: false };

    // Conflict: the reference has been used before, so return the original.
    // Reaching here without a reference would mean the insert was silently
    // dropped, which should be impossible — fail loudly rather than invent an id.
    if (!input.reference) {
      throw new InvalidEventError("insert appended no row and no reference was supplied");
    }

    const existing = await tx
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.tenantId, input.tenantId), eq(events.reference, input.reference)))
      .limit(1);

    const found = existing[0];
    if (!found) {
      throw new InvalidEventError("conflicting event could not be read back");
    }
    return { eventId: found.id, deduplicated: true };
  });
}

// Implemented in the first ledger slice:
// export async function post(req: PostRequest): Promise<{ entryId: string }>
// export async function balances(tenantId: string, accountId: string): Promise<Money[]>
