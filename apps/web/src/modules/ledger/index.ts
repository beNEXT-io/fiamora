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
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant, withUser } from "@/db";
import { events, ledgerAccounts, ledgerEntries } from "@/db/schema";
import type { Money } from "./money";
import { MixedCurrencyError, assertCurrency, assertRepresentable } from "./money";

/* ------------------------------------------------------------------ */
/* Money — the public surface (implementation in ./money)              */
/* ------------------------------------------------------------------ */

export type { CurrencyCode, Money } from "./money";
export {
  CurrencyNotOfferableError,
  InvalidAmountError,
  MixedCurrencyError,
  UnknownCurrencyError,
  assertCurrency,
  assertRepresentable,
  currencyLabel,
  formatMoney,
  isOfferable,
  minorUnitExponent,
  moneyFromMinorUnits,
  multiplyMoney,
  offerableCurrencies,
  parseMoney,
  sumMoney,
  toDecimalString,
} from "./money";

/**
 * Which account a leg moves, named by IDENTITY rather than by id.
 *
 * `accountId: string` is what this interface said before, and it stopped being
 * writable the moment `post` took responsibility for creating accounts: a
 * caller cannot hold the id of a row that does not exist yet. The identity is
 * the tuple the unique constraint is built on, so naming it here and upserting
 * inside `post` are the same decision seen from two sides.
 *
 * `externalRef` is opaque to this module. It points at something in `platform`
 * — an offering, a participation — and `ledger` deliberately cannot resolve it
 * (iron rule 5): the module that becomes a separate service must not hold a
 * join into another service's storage.
 */
export interface AccountRef {
  kind: "offering_subscription" | "participant_commitment";
  externalRef: string;
}

export interface PostingLeg {
  account: AccountRef;
  direction: "debit" | "credit";
  money: Money;
}

export interface PostRequest {
  tenantId: string;
  /** idempotency key — repeat posts with the same key are no-ops */
  reference: string;
  kind: string; // e.g. "order.accepted"
  legs: PostingLeg[];
}

export interface PostResult {
  /** Ties this posting's legs together. */
  groupId: string;
  /** True when a posting with this reference already existed. */
  deduplicated: boolean;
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
  const input = parseEvent(request);
  return withTenant(input.tenantId, (tx) => append(tx, input));
}

/** The executor `withTenant` hands its callback — a caller's own transaction. */
export type EventTx = Parameters<Parameters<typeof withTenant>[1]>[0];

/**
 * APPENDS ONE EVENT INSIDE THE CALLER'S TRANSACTION (SPEC-0005 R1a; addendum
 * 1, C) — `recordEvent`'s writer, taking the act's transaction instead of
 * opening one, so the act and its record land together or not at all.
 *
 * WHY IT EXISTS: `createOperator` writes the tenant, its owner membership and
 * its `TenantCreated` in ONE transaction — the register's R-1, closed: a crash
 * between provisioning's two transactions once left a tenant with no creation
 * record, and nothing ever repaired it. `platform` may not write `events`
 * itself (modules/README rule 2; `module-boundaries.test.ts` refuses the
 * import), so the ledger lends its writer instead.
 *
 * THE PRECEDENT AND ITS COST, said rather than hidden: `ChainSeam.layHand(tx,
 * …)` takes the act's transaction for the same reason. A transaction handle
 * is not a remote call's shape (rule 3), so this bends it exactly as `layHand`
 * does; at the ledger's extraction (ADR-0003) it becomes an outbox row the
 * act writes in its own transaction, drained into the Rust service.
 *
 * THE CALLER'S CONTEXT DECIDES: the row is checked by `events`' tenant policy
 * against the transaction's `app.tenant_id`, so a caller that bound another
 * tenant is refused by the database, not by this function.
 */
export async function recordEventIn(tx: EventTx, request: RecordEventRequest): Promise<RecordEventResult> {
  return append(tx, parseEvent(request));
}

function parseEvent(request: RecordEventRequest): z.infer<typeof recordEventSchema> {
  const parsed = recordEventSchema.safeParse(request);
  if (!parsed.success) {
    throw new InvalidEventError(
      parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  return parsed.data;
}

/** The one writer of `events`: the row, idempotent on its reference — both public writers call it, inside a transaction. */
async function append(tx: EventTx, input: z.infer<typeof recordEventSchema>): Promise<RecordEventResult> {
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
}

/** One operator's `TenantCreated`, as the console reads it (R1a; R1b): who created it, when, and through which door. */
export interface TenantCreation {
  tenantId: string;
  /** The person who created the operator — null where the event names nobody. */
  actorUserId: string | null;
  at: Date;
  /**
   * WHICH DOOR, TOLD BY THE PAYLOAD (SPEC-0005 R1b, stop 4; addendum 1, K;
   * R1c, stop 4): the console's event carries the slug, the owner's address
   * and the note (`createOperator`); an operator invitation's carries the same
   * and the invitation's id — the redeem's, its actor the platform person who
   * issued the link; sign-in's provisioning — retired at R1a — wrote the name
   * alone. Who owns the operator now says nothing about which door made it;
   * the event does.
   */
  origin: "console" | "invitation" | "sign-in";
}

/**
 * EVERY OPERATOR'S CREATION, FOR A PERSON WHO HOLDS A LIVE PLATFORM SEAT
 * (SPEC-0005 R1a; addendum 1, C): the earliest `TenantCreated` of each tenant
 * — its actor and its clock — read under `withUser` ALONE through 0065's
 * `events_platform_seat_read`, which admits that one type and nothing else a
 * tenant wrote. The type is in the WHERE as well as in the policy, so the read
 * says what it asks rather than leaning on the policy to narrow it. A person
 * with no live seat reads none: an empty list, never a refusal — the console
 * refuses before it asks (`resolveConsole`). `platform` never reads `events`.
 */
export async function tenantCreations(viewerUserId: string): Promise<TenantCreation[]> {
  const viewer = z.string().uuid().parse(viewerUserId);
  const rows = await withUser(viewer, (tx) =>
    tx
      .select({
        tenantId: events.tenantId,
        actorUserId: events.actorUserId,
        at: events.createdAt,
        // The console's payload names the slug; sign-in's never did (R1b; addendum 1, K). An invitation's names itself (R1c).
        fromConsole: sql<boolean>`${events.payload} ? 'slug'`,
        throughInvitation: sql<boolean>`${events.payload} ? 'invitationId'`,
      })
      .from(events)
      .where(eq(events.type, "TenantCreated"))
      .orderBy(asc(events.createdAt), asc(events.id)),
  );
  const first = new Map<string, TenantCreation>();
  for (const { fromConsole, throughInvitation, ...row } of rows) {
    if (!first.has(row.tenantId)) first.set(row.tenantId, { ...row, origin: throughInvitation ? "invitation" : fromConsole ? "console" : "sign-in" });
  }
  return [...first.values()];
}

/* ------------------------------------------------------------------ */
/* post — the double-entry writer                                      */
/* ------------------------------------------------------------------ */

/** Thrown when a posting is not a posting: unbalanced, mixed, or malformed. */
export class UnbalancedPostingError extends Error {
  readonly name = "UnbalancedPostingError";
  constructor(reason: string) {
    super(`Refusing to post: ${reason}`);
  }
}

const accountRefSchema = z.object({
  kind: z.enum(["offering_subscription", "participant_commitment"]),
  externalRef: z.string().min(1).max(200),
});

const postSchema = z.object({
  tenantId: z.string().uuid(),
  reference: z.string().min(1).max(180),
  kind: z.string().min(1).max(200),
  legs: z
    .array(
      z.object({
        account: accountRefSchema,
        direction: z.enum(["debit", "credit"]),
        money: z.object({ amount: z.bigint(), currency: z.string() }),
      }),
    )
    .min(2),
});

/**
 * Writes one balanced group of entries, or writes nothing at all.
 *
 * BALANCE IS CHECKED HERE BECAUSE IT CANNOT BE CHECKED IN THE SCHEMA. "Debits
 * equal credits" is a property of a GROUP, and a cross-row sum cannot be a row
 * constraint — the same shape as the supply invariant `publishOffering` holds
 * with a lock rather than a CHECK. So this function is the enforcement, and
 * `ledger_entries`' comment says so rather than letting a reader assume the
 * database is holding a line it is not.
 *
 * ONE LEG PER DIRECTION, enforced. Per-leg idempotency keys are derived as
 * `<reference>#debit` and `<reference>#credit` (founder ruling, Q3) because the
 * unique is per ROW: a single key across two legs could only ever admit one of
 * them. That derivation is only sound while a direction appears once, so the
 * refusal below is what keeps the naming honest rather than a limitation
 * apologised for in a comment.
 *
 * ITS OWN TRANSACTION, like `recordEvent` and `recordVerdict` and for the same
 * reason (modules/README rule 3). Both legs land inside it, so a half-posting
 * is not a state this table can reach.
 *
 * THE CALLER ORDERS IT AFTER THE THING IT ACCOUNTS FOR (founder ruling, Q6).
 * An accepted order whose posting has not landed is a recorded sale awaiting
 * its money movement — visible, and completable by retrying this call, which
 * `reference` makes a no-op if it already succeeded. The reverse is money in
 * the books for a sale that does not exist, which is the class this ordering
 * exists to make unreachable.
 */
export async function post(request: PostRequest): Promise<PostResult> {
  const parsed = postSchema.safeParse(request);
  if (!parsed.success) {
    throw new InvalidEventError(
      parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  const input = parsed.data;

  const debits = input.legs.filter((l) => l.direction === "debit");
  const credits = input.legs.filter((l) => l.direction === "credit");
  if (debits.length !== 1 || credits.length !== 1) {
    throw new UnbalancedPostingError(
      `a posting is exactly one debit and one credit; got ${debits.length} and ${credits.length}`,
    );
  }

  // Currency first, then equality. A mixed group is refused rather than
  // coerced — there is no rate in this system, and inventing one silently is
  // how a ledger stops meaning anything (iron rule 1).
  const currency = assertCurrency(input.legs[0]!.money.currency);
  for (const leg of input.legs) {
    if (assertCurrency(leg.money.currency) !== currency) {
      throw new MixedCurrencyError(currency, leg.money.currency);
    }
  }
  const debit = debits[0]!;
  const credit = credits[0]!;
  if (debit.money.amount !== credit.money.amount) {
    throw new UnbalancedPostingError(
      `debits and credits must be equal; got ${debit.money.amount} and ${credit.money.amount}`,
    );
  }
  assertRepresentable(debit.money.amount, currency);

  const legReference = (direction: "debit" | "credit") => `${input.reference}#${direction}`;

  return withTenant(input.tenantId, async (tx) => {
    // Accounts are UPSERTED on their identity tuple, so a retry finds the same
    // account rather than a second one. A mistyped `externalRef` therefore
    // opens a phantom account instead of erroring — which is why the
    // canonical-flow test asserts the account population is exactly the
    // expected tuple set, and a phantom fails that census loudly.
    const accountIdFor = async (ref: AccountRef): Promise<string> => {
      await tx
        .insert(ledgerAccounts)
        .values({
          tenantId: input.tenantId,
          kind: ref.kind,
          externalRef: ref.externalRef,
          currency,
        })
        .onConflictDoNothing({
          target: [
            ledgerAccounts.tenantId,
            ledgerAccounts.kind,
            ledgerAccounts.externalRef,
            ledgerAccounts.currency,
          ],
        });

      const found = await tx
        .select({ id: ledgerAccounts.id })
        .from(ledgerAccounts)
        .where(
          and(
            eq(ledgerAccounts.tenantId, input.tenantId),
            eq(ledgerAccounts.kind, ref.kind),
            eq(ledgerAccounts.externalRef, ref.externalRef),
            eq(ledgerAccounts.currency, currency),
          ),
        )
        .limit(1);

      const account = found[0];
      if (!account) throw new InvalidEventError("ledger account could not be read back");
      return account.id;
    };

    const groupId = randomUUID();
    const rows = [
      { leg: debit, direction: "debit" as const },
      { leg: credit, direction: "credit" as const },
    ];

    const values = [];
    for (const { leg, direction } of rows) {
      values.push({
        tenantId: input.tenantId,
        groupId,
        accountId: await accountIdFor(leg.account),
        direction,
        amountMinor: leg.money.amount,
        currency,
        reference: legReference(direction),
        kind: input.kind,
      });
    }

    const inserted = await tx
      .insert(ledgerEntries)
      .values(values)
      .onConflictDoNothing({ target: [ledgerEntries.tenantId, ledgerEntries.reference] })
      .returning({ groupId: ledgerEntries.groupId });

    if (inserted.length === values.length) return { groupId, deduplicated: false };

    /*
     * ALL OR NOTHING, AND ANYTHING ELSE IS A REFUSAL.
     *
     * A partial conflict is unreachable: the per-leg references derive from one
     * posting reference, so either both exist or neither does, and both legs
     * insert inside this transaction. But the code path existed, and it fell
     * through to the dedupe read-back below — which would have COMMITTED the one
     * leg it had just inserted and reported a successful posting. An impossible
     * state reached by a route that quietly balances the books wrong is worse
     * than the impossible state itself.
     */
    if (inserted.length !== 0) {
      throw new UnbalancedPostingError(
        `partial conflict on reference ${input.reference}: ${inserted.length} of ${values.length} legs inserted`,
      );
    }

    // Dedupe read-back, mirroring `recordEvent`'s: a conflict means this
    // posting already landed, so return the group it landed as rather than the
    // one this call invented. A PARTIAL conflict would mean a half-posting
    // existed, which the single transaction above makes unreachable — so the
    // read finds both legs or the invariant is already broken elsewhere.
    const existing = await tx
      .select({ groupId: ledgerEntries.groupId })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.tenantId, input.tenantId),
          eq(ledgerEntries.reference, legReference("debit")),
        ),
      )
      .limit(1);

    const found = existing[0];
    if (!found) throw new InvalidEventError("conflicting posting could not be read back");
    return { groupId: found.groupId, deduplicated: true };
  });
}

/**
 * What an account holds, per currency.
 *
 * Debits positive, credits negative, which is the convention this ledger reads
 * back with — an account's balance is what has been added minus what has been
 * taken. No consumer yet beyond its own test; it exists because a ledger you
 * cannot read is a write-only log, and the first person to need a number should
 * not have to invent the aggregation.
 */
export async function balances(tenantId: string, accountId: string): Promise<Money[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        currency: ledgerEntries.currency,
        direction: ledgerEntries.direction,
        amount: ledgerEntries.amountMinor,
      })
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.tenantId, tenantId), eq(ledgerEntries.accountId, accountId)));

    const totals = new Map<string, bigint>();
    for (const row of rows) {
      const signed = row.direction === "debit" ? row.amount : -row.amount;
      totals.set(row.currency, (totals.get(row.currency) ?? 0n) + signed);
    }
    return [...totals].map(([currency, amount]) => ({
      amount,
      currency: assertCurrency(currency),
    }));
  });
}

/* ------------------------------------------------------------------ */
/* Readers — SPEC-0003 step 6. Nothing here writes.                    */
/* ------------------------------------------------------------------ */

export interface PostingLegView {
  accountKind: string;
  externalRef: string;
  direction: "debit" | "credit";
  money: Money;
}

/**
 * Both legs of one posting, for the operator's evidence screen.
 *
 * NOT `balances()`, and the difference is the whole reason this exists.
 * `balances` answers "what is the net position of one account, per currency" —
 * a different key, a different cardinality and a different return type. Making
 * one function serve both would mean a second signature and a union return,
 * which is two functions wearing one name. `balances` keeps its contract and
 * keeps having no consumer, which is honest: it was written for a portfolio view
 * that does not exist yet.
 *
 * Keyed on the POSTING reference rather than the group id, because the caller
 * knows the reference it asked `post` for and would otherwise have to store a
 * group id to find its own posting again.
 */
export async function readPostingGroup(
  tenantId: string,
  reference: string,
): Promise<PostingLegView[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        accountKind: ledgerAccounts.kind,
        externalRef: ledgerAccounts.externalRef,
        direction: ledgerEntries.direction,
        amount: ledgerEntries.amountMinor,
        currency: ledgerEntries.currency,
      })
      .from(ledgerEntries)
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, ledgerEntries.accountId))
      .where(
        and(
          eq(ledgerEntries.tenantId, tenantId),
          // Both legs derive their reference from one posting reference, so this
          // is the group without needing the group id (see `post`).
          inArray(ledgerEntries.reference, [`${reference}#debit`, `${reference}#credit`]),
        ),
      )
      .orderBy(ledgerEntries.direction);

    return rows.map((row) => ({
      accountKind: row.accountKind,
      externalRef: row.externalRef,
      direction: row.direction,
      money: { amount: row.amount, currency: assertCurrency(row.currency) },
    }));
  });
}

export interface EventView {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  /** Who did it, where a person did (SPEC-0005 W1: who pinned an offering's requirement). */
  actorUserId: string | null;
  createdAt: Date;
}

/**
 * One aggregate's events, oldest first — the order they happened in.
 *
 * IT LIVES HERE BECAUSE `events` IS `ledger`'s TABLE (modules/README rule 2,
 * and `module-boundaries.test.ts` enforces it). The audit screen composes this
 * with `platform`'s order and `compliance`'s verdict rather than routing all
 * three through one module, which would have meant that module reading tables it
 * does not own to render a page.
 *
 * The RAW stream, deliberately, not a curated timeline. A curated one is a
 * second telling of the truth that has to be maintained beside the first, and an
 * order's stream is three rows — the curation would be more code than content.
 */
/**
 * WHICH OF THESE REFERENCES ARE RECORDED — one read, under the tenant (SPEC-0005
 * W2, addendum 1 ruling 7). Every event the desk checks for carries a
 * reference unique in its tenant (`events_tenant_reference_key`), so whether
 * it was recorded is one query by reference, never a stream read per subject.
 * Under the tenant's own scope, so another tenant's reference is never seen,
 * whatever the caller asks; an empty list asks nothing.
 */
export async function recordedReferences(tenantId: string, references: readonly string[]): Promise<Set<string>> {
  const tenant = z.string().uuid().parse(tenantId);
  const wanted = [...new Set(z.array(z.string().min(1)).parse(references))];
  if (wanted.length === 0) return new Set();
  const rows = await withTenant(tenant, (tx) =>
    tx
      .select({ reference: events.reference })
      .from(events)
      .where(and(eq(events.tenantId, tenant), inArray(events.reference, wanted))),
  );
  return new Set(rows.flatMap((row) => (row.reference === null ? [] : [row.reference])));
}

export async function readStream(tenantId: string, stream: string): Promise<EventView[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: events.id,
        type: events.type,
        payload: events.payload,
        actorUserId: events.actorUserId,
        createdAt: events.createdAt,
      })
      .from(events)
      .where(and(eq(events.tenantId, tenantId), eq(events.stream, stream)))
      .orderBy(events.createdAt);

    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      payload: row.payload as Record<string, unknown>,
      actorUserId: row.actorUserId,
      createdAt: row.createdAt,
    }));
  });
}
