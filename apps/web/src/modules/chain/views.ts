import type { Fault } from "./errors";

/**
 * READ VIEWS — SPEC-0004's "Reads — synchronous, from Postgres only".
 *
 * Every field here is answerable by a SELECT. That is the constraint the spec
 * sets and it is load-bearing rather than stylistic: a read that reaches the
 * sidecar is a read that can hang, and C25's "no app request blocks on chain
 * I/O" would then be false for exactly the requests that render a page.
 *
 * THE ONE EXCEPTION IS `serviceHealth`, and it is exceptional on purpose. Its
 * whole job is to report whether the sidecar is answering, which cannot be
 * learned from Postgres. It is the seam's only outbound call, it is never on a
 * page's critical path, and it is the only place a `Fault` reaches a caller.
 *
 * ⚠ WHAT THESE VIEWS DELIBERATELY DO NOT CARRY. The spec names
 * `ChainAssetView`, `SettlementView`, `HoldingsView` and `ServiceHealth` but
 * specifies no fields; the concrete field list is C48, which belongs to PR 5.
 * So these carry what PR 2 can answer from the tables PR 1 created, and no
 * more. Inventing a richer view now would be inventing PR 5's design without
 * PR 5's screen in front of it.
 */

/** `chainAssetFor(assetRef)` — the chain identity of a domain asset. */
export interface ChainAssetView {
  /** `chain_assets.id`, this system's stable handle. */
  readonly id: string;
  /** The neutral on-chain code (C12). Public, so safe to render. */
  readonly code: string;
  /** The chain's own u32 asset id — null until the burst registers it. */
  readonly onChainAssetId: number | null;
  /** Token count, never a currency amount. `bigint` because C26. */
  readonly supply: bigint;
  /** Always 0 (C13). Present so a reader sees it rather than assumes it. */
  readonly decimals: number;
  readonly burstState:
    | "pending"
    | "registering"
    | "creating"
    | "minting"
    | "complete"
    | "failed";
  readonly completedAt: Date | null;
}

/** `settlementFor(orderRef)` — what became of an order on-chain. */
export interface SettlementView {
  readonly id: string;
  /** `platform` when we raised it, `external` when a stranger did (C36a). */
  readonly origin: "platform" | "external";
  /**
   * The DOMAIN state, which is not the chain's state.
   *
   * `Executed` on-chain maps to `pending` here (C37) — the sender is debited
   * and the receiver has not claimed, so nothing is settled. The mapping is the
   * watcher's, in PR 8; this view reports what the watcher wrote.
   */
  readonly domainState: "pending" | "settled" | "rejected" | "reverted";
  /** The settlement-time verdict, when one has been reached. */
  readonly verdictId: string | null;
  readonly createdAt: Date;
  readonly settledAt: Date | null;
  readonly rejectedAt: Date | null;
  readonly revertedAt: Date | null;
}

/**
 * `holdingsFor(participationRef)` — derived from the projection, never stored.
 *
 * C19: the holdings projection is append-only and current holdings are a
 * derived read. A `balance` column would be a fourth copy of a number the
 * events already determine, and the first time it disagreed with them nobody
 * would know which was right.
 */
export interface HoldingsView {
  readonly participationId: string;
  readonly positions: readonly HoldingPosition[];
}

export interface HoldingPosition {
  readonly chainAssetId: string;
  readonly code: string;
  /** Sum of the projection's deltas. `bigint`: a token count (C26). */
  readonly tokens: bigint;
  /** How many events were summed — so a reader can tell 0-from-nothing apart. */
  readonly eventCount: number;
}

/**
 * `serviceHealth()` — the panel's system row, and the seam's only outbound call.
 *
 * QUEUE FACTS COME FROM POSTGRES; SIDECAR FACTS COME FROM THE SIDECAR. Both are
 * reported even when the second is unavailable, because "the queue has 40 jobs
 * and the sidecar is down" is a far more useful sentence than either half.
 */
export interface ServiceHealth {
  /** Jobs in `queued`. Postgres. */
  readonly queued: number;
  /** Jobs in `failed`. Postgres. */
  readonly failed: number;
  /** Age of the oldest `queued` job in seconds, or null when the queue is empty. */
  readonly oldestQueuedAgeSeconds: number | null;
  /** The pinned DART revision the sidecar reports (C59). Null when unreachable. */
  readonly dartRev: string | null;
  /** The runtime specVersion the sidecar last saw (C59). Null when unreachable. */
  readonly runtimeSpecVersion: number | null;
  /** Replica root age in seconds (C31). Null when unreachable. */
  readonly replicaRootAgeSeconds: number | null;
  /**
   * The reason the system cannot answer, or null when it can.
   *
   * THE ONLY PLACE A FAULT REACHES A CALLER at this stage of the slice, and it
   * is a FIELD rather than a thrown error or an alternative return type so that
   * the queue numbers survive alongside it. C27's discipline is that the UI
   * renders this as a system state and never as a domain "no"; making it a field
   * on a value that is always returned is what makes rendering it that way the
   * easy path.
   */
  readonly fault: Fault | null;
}

/**
 * WATCHER AND VERSION FACTS THIS VIEW DOES NOT CARRY, stated rather than
 * silently omitted.
 *
 * The spec describes `ServiceHealth` as "replica, watcher, queue, versions", and
 * the panel sketch adds a watcher heartbeat. There is **no heartbeat table
 * among the seven PR 1 created**, and reads are Postgres-only, so a heartbeat
 * would be a number this view invented. The queue facts are real, the sidecar
 * facts are real, and the watcher's liveness arrives with the watcher (PR 3+),
 * along with whatever table records it. Recorded here so it reads as a
 * deferral rather than an oversight.
 */
