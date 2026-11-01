/**
 * THE ERROR TAXONOMY — SPEC-0004 C27.
 *
 * Two kinds, and the distinction is the whole point:
 *
 *   A REFUSAL says **we decided**. The asset is already tokenized; the supply is
 *   above the ceiling; there is no verdict to mediate against. An operator reads
 *   it, understands what the system concluded, and acts. It is an ANSWER.
 *
 *   A FAULT says **we could not decide**. The sidecar is down, the replica is
 *   stale, the node is unreachable. Nothing was concluded about the domain
 *   question at all, and the right response is to look at the system, not at the
 *   deal.
 *
 * Conflating them is the failure this file exists to prevent, and it is not
 * hypothetical: rendering `SidecarUnavailable` as "we can't tokenize this asset"
 * tells an operator the deal was judged when it was not. They act on a verdict
 * nobody reached. The reverse is quieter and worse — a real refusal shown as a
 * system wobble invites a retry, and a retry of a decided "no" is a loop.
 *
 * SO THE TYPES CANNOT BE MIXED UP BY ACCIDENT. Faults carry a sentinel field and
 * refusals cannot: `Refusal` declares `sentinel?: never`, so
 * `{ outcome: "refused", code: "UnknownAsset", sentinel: FAULT_SENTINEL }` does
 * not typecheck. The compiler enforces the discipline the tests then verify at
 * runtime, because a property held only at compile time evaporates at any `as`.
 *
 * WHY A SENTINEL RATHER THAN JUST A TAG. `outcome: "fault"` would be enough for
 * this codebase to branch on. The sentinel is for everything downstream that is
 * not this codebase — a log line, a job's `last_error` column, an operator
 * grepping. `chain_jobs.last_error` holds "a typed refusal code or a fault
 * sentinel", so the string has to survive being written to a text column and
 * read back by something that never saw these types.
 */

/**
 * The marker every fault carries, and nothing else does.
 *
 * ONE STRING, ONE DEFINITION. It is deliberately NOT `SERVER_ERROR_SENTINEL`
 * from `@/log`: that one marks *a line the app printed*, and `pnpm smoke` fails
 * a run that emits it. A fault is a value the seam RETURNS — routine in tests,
 * expected whenever the sidecar is genuinely down — and stamping it with the
 * harness's alarm string would make every deliberate fault test a red smoke run.
 * Two different facts, two different markers; the confusion would only ever have
 * shown up as a mystery failure in an unrelated suite.
 */
export const FAULT_SENTINEL = "FIAMORA_CHAIN_FAULT";

/**
 * Every domain refusal, from the spec's table.
 *
 * A single `as const` array rather than a union written twice: the tests iterate
 * THIS, so a code added here is covered without anyone remembering to add it to
 * a list of codes to check. A separately-maintained test list is the mirror
 * shape iron rule 15 forbids — it would agree with itself forever.
 */
export const REFUSAL_CODES = [
  /**
   * No such domain asset in this tenant.
   *
   * DECIDED BY `platform`, NOT BY THE SEAM, and the code lives here anyway so
   * the taxonomy stays single. `chain` is rank 2 and `platform` rank 3: reading
   * `assets` from the seam would be an import up the declared layering and a
   * read of another module's table. `platform` owns the row, is already holding
   * it when it orchestrates the call, and constructs this through the exported
   * `refuse()`.
   */
  "UnknownAsset",
  /**
   * No such settlement in this tenant.
   *
   * NOT IN THE SPEC'S TABLE, and added rather than folded into `UnknownAsset`
   * because they are different facts with different owners: `UnknownAsset` is
   * about a `platform` row this module may not read, and this is about
   * `chain_settlements`, which it owns and checks itself. Collapsing them would
   * make one code mean both "you named nothing" and "we have no record", and an
   * operator could not tell which system to look in. Flagged in the PR body.
   */
  "UnknownSettlement",
  /** The asset already has a chain asset (C11). */
  "AlreadyTokenized",
  /** Above 100,000,000 — the refusal names the ceiling (C13). */
  "SupplyAboveCeiling",
  /** Zero or negative. */
  "SupplyNotPositive",
  /** Mediation asked for without a persisted verdict (C34). */
  "NoVerdict",
  /** R2's default refusal (C36). */
  "CounterpartyWithoutStanding",
  /** More than one leg requested (C33). */
  "MultiLegNotSupported",
  /**
   * A platform leg of zero or fewer tokens.
   *
   * THE SEAM'S HALF OF A PAIR. `chain_settlement_legs.amount` permits zero,
   * because an EXTERNAL settlement's legs are the chain's business and a
   * stranger may raise whatever the pallet accepts — refusing to record what the
   * chain plainly holds would make our projection a lie. But a settlement WE
   * raise for no tokens is a mistake at the point it is asked for, and the
   * typed refusal is where a caller can see it.
   *
   * Before this existed the only control was the table CHECK (`amount > 0`),
   * which fires deep inside the sidecar at insert time — after the job is
   * queued, in a process the caller cannot see. A refusal is not a constraint
   * violation two layers away.
   */
  "LegNotPositive",
  /** Provisioning has not run for the issuer. */
  "NoIssuerAccount",
  /** Provisioning has not run for the investor. */
  "NoInvestorAccount",
  /**
   * The asset's chain half is not complete — PR 7's interlock.
   *
   * A settlement moves tokens of an asset that must already exist on chain: the
   * burst must have run to `complete` and recorded an `on_chain_asset_id`. Until
   * then there is nothing to settle IN.
   *
   * ADDED RATHER THAN FOLDED INTO A NEIGHBOUR, because none of them is this
   * fact. `UnknownAsset` says the asset does not exist — it does.
   * `AlreadyTokenized` is its opposite. `NoIssuerAccount` is about a
   * confidential account, which a half-finished burst can already have recorded.
   * A vocabulary short a class forces misdeclaration, and an operator reading
   * "no issuer account" would go looking in the wrong table.
   *
   * NOT AN ERROR ON THE ORDER. The order stays accepted; only the raise is
   * refused, and C32's idempotency makes a later re-raise converge on one
   * settlement rather than a second.
   */
  "AssetNotOnChain",
  /**
   * A settle intent carrying a refusing verdict — R-14 (chain chore 4, ruling
   * 9.1), the seam's door. A rejected order raises no settlement, and a
   * settlement born with a verdict is born cleared, so no caller should write
   * this; refused before any other check, and before the enqueue, so the job
   * the gateway's door would fail never exists. The gateway refuses it too
   * (`settle_verdict`), for a job that reaches it some other way.
   */
  "RefusingVerdict",
  /**
   * A person's hand refused because the engine's own affirmation is in flight
   * — chain chore 4 (rulings 9.2, 9.4). A live `mediate` under the
   * settlement's own `<settlement>:<verdict>` — queued, running or done — means
   * the engine already has it; a person's hand laid now would race a signature
   * that is coming or has come. Decided from this module's own table, never an
   * eligibility question: whether a person may act at all is `platform`'s.
   */
  "EngineMediating",
] as const;

export type RefusalCode = (typeof REFUSAL_CODES)[number];

/**
 * Every fault, from the spec's table. Same discipline as above.
 *
 * Note what is NOT here: nothing about the DOMAIN. A fault never names an asset,
 * an order or a supply, because a fault is not about them — the system did not
 * get far enough to have an opinion.
 */
export const FAULT_CODES = [
  /** The sidecar process is down or unreachable. */
  "SidecarUnavailable",
  /** Root mismatch or expired root (C44, C31). */
  "ReplicaStale",
  /** Pinned rev and chain disagree (C60). */
  "VersionMismatch",
  /** Chain I/O failed. */
  "NodeUnreachable",
  /** Proof construction or submission failed unexpectedly. */
  "ProofFailed",
] as const;

export type FaultCode = (typeof FAULT_CODES)[number];

/** A job reference. Opaque to callers — the seam's receipt, not a chain handle. */
export interface JobRef {
  readonly id: string;
  readonly kind: JobKind;
}

/** The outbox's `kind` domain, mirroring the `chain_jobs_kind_check` CHECK. */
export const JOB_KINDS = [
  "tokenize",
  "provision_investor_account",
  "settle",
  "mediate",
  "claim",
  "revert",
  /**
   * RULING 29 — an external settlement's row and legs, recorded.
   *
   * Raised ONLY by the interpreter's external classification, never by the app:
   * the tenant is what decryption determines, so nothing upstream of that can
   * name one. It reads the chain once for a stranger's account key and records;
   * it signs nothing.
   */
  "ingest",
] as const;

export type JobKind = (typeof JOB_KINDS)[number];

/** The command succeeded in being ACCEPTED — not in being done (C25). */
export interface Accepted {
  readonly outcome: "accepted";
  readonly job: JobRef;
  /**
   * True when this call found the work already enqueued rather than enqueuing it
   * (C24). The command still succeeded and still returns the same job — the flag
   * exists so a caller can tell a first submission from a replay when it wants
   * to, and so the idempotency tests can assert convergence on ONE job rather
   * than merely on two successful calls.
   */
  readonly deduplicated: boolean;
}

/** A decision. The operator should read it and act. */
export interface Refusal {
  readonly outcome: "refused";
  readonly code: RefusalCode;
  readonly message: string;
  /**
   * Structurally impossible, not merely absent. Without this the runtime test
   * "no refusal carries the sentinel" would be the only thing standing between
   * a copy-paste and a fault wearing a refusal's clothes.
   */
  readonly sentinel?: never;
}

/** A non-decision. The system could not answer; do not render it as a "no". */
export interface Fault {
  readonly outcome: "fault";
  readonly code: FaultCode;
  readonly message: string;
  readonly sentinel: typeof FAULT_SENTINEL;
}

/**
 * What every command returns — and note what is NOT in it.
 *
 * The spec writes the signature as `-> Accepted | Refused`, and that is a
 * ruling rather than shorthand. A command validates the domain and enqueues a
 * job; it does not talk to the sidecar, so it has nothing to be faulted by.
 *
 * THAT IS THE OUTBOX EARNING ITS KEEP. A queue that refuses work while the
 * downstream is down is not a queue — it is a synchronous call with extra
 * tables. `tokenize` succeeds with the sidecar dead, the job sits `queued`, and
 * the work happens when the process comes back. Making a command return
 * `SidecarUnavailable` would have quietly converted every outbox into a
 * pass-through and nobody would have noticed until an operator retried by hand.
 *
 * Faults therefore surface where the system actually reaches out: `serviceHealth`
 * (which asks the sidecar) and, from PR 3, the worker that drains the queue and
 * writes the fault into `chain_jobs.last_error`.
 */
export type CommandResult = Accepted | Refusal;

/** Anything the taxonomy can produce, for the code that renders either kind. */
export type TaxonomyResult = Accepted | Refusal | Fault;

/**
 * THE ONLY WAY TO BUILD A REFUSAL.
 *
 * A factory rather than object literals at call sites, for the reason rule 9
 * gives: the shape is written once, so widening it later widens every refusal
 * rather than the six somebody remembered. A source guard asserts no literal
 * `outcome: "refused"` exists outside this file.
 */
export function refuse(code: RefusalCode, message: string): Refusal {
  return { outcome: "refused", code, message };
}

/**
 * THE ONLY WAY TO BUILD A FAULT, and the only place the sentinel is written.
 *
 * That is what makes "every fault carries the sentinel" a structural fact rather
 * than a habit. If a fault could be assembled by hand, the invariant would hold
 * only for the faults whose authors remembered — and the one that forgot is
 * exactly the one that would be rendered to an operator as a domain "no".
 */
export function fault(code: FaultCode, message: string): Fault {
  return { outcome: "fault", code, message, sentinel: FAULT_SENTINEL };
}

/** True for a decision. */
export function isRefusal(result: TaxonomyResult): result is Refusal {
  return result.outcome === "refused";
}

/** True for a non-decision. The UI branches on this, never on a message. */
export function isFault(result: TaxonomyResult): result is Fault {
  return result.outcome === "fault";
}

/** True when the command was taken on. */
export function isAccepted(result: TaxonomyResult): result is Accepted {
  return result.outcome === "accepted";
}

/**
 * What `chain_jobs.last_error` stores: "a typed refusal code or a fault
 * sentinel" (the column's own note).
 *
 * A fault stores the SENTINEL AND the code, because the sentinel is what a
 * reader outside these types can recognise. A refusal stores its code alone,
 * which is what makes the column readable as the taxonomy: a `last_error` with
 * the sentinel in it is a system problem, one without is a decision.
 */
export function toJobError(result: Refusal | Fault): string {
  return isFault(result) ? `${FAULT_SENTINEL} ${result.code}` : result.code;
}
