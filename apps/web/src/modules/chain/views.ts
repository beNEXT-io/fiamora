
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
import type { Refusal } from "./errors";
import type { VerdictOutcome } from "./refs";

/** `chainAssetFor(assetRef)` — the chain identity of a domain asset. */
/**
 * THE FOUR DOMAIN STATES, named once.
 *
 * Was written inline in two places, which is two copies of one fact — and two
 * copies agree with each other forever. `Executed` IS NOT `settled`: the chain's
 * four states collapse to these four, and the collapse is where the honesty
 * lives (C38).
 */
export type SettlementState = "pending" | "settled" | "rejected" | "reverted";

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
  /** What the chain says the supply is — read back, never derived (#108). */
  readonly chainTotalSupply: bigint | null;
  /** How many auditor/mediator seats the chain permits. Null until read back. */
  readonly maxSeats: number | null;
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
   * `Executed` on-chain maps to `pending` here (C38) — the sender is debited
   * and the receiver has not claimed, so nothing is settled. The mapping is the
   * watcher's, in PR 8; this view reports what the watcher wrote.
   */
  readonly domainState: SettlementState;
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
  /**
   * THE DOMAIN ASSET'S ID (PR 11, item 3) — `chain_assets.asset_id`, the
   * opaque key `platform` resolves a NAME by. The seam never reads `assets`
   * (module rule 2: it is `platform`'s table); it hands back the reference and
   * `platform` composes the name where both halves are legal, as it composes
   * the queue's grounds. The investor's line shows the name and never `code`.
   */
  readonly assetId: string;
  /** The neutral on-chain code (C12). Public — the operator's panel renders it. */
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
  /**
   * What the service last observed about itself and the chain — or `null`,
   * because it has nowhere to write it (issue #108).
   *
   * ONE FIELD RATHER THAN FOUR NULLS. The version pair, the replica's
   * root-match and ages, and the watcher's heartbeat are all the same kind of
   * fact — "what the service last saw" — and they are all missing for the same
   * reason. Four independently-null fields would invite a reader to think three
   * of them worked.
   *
   * `null` here means **not recorded**, and the panel says so in those words.
   * It does not mean unhealthy, and it must never render as a zero or a tick.
   */
  readonly observed: ServiceObservation | null;
}

/**
 * ONE GATEWAY INSTANCE, AS THE CONSOLE DRAWS IT (SPEC-0005 R1a; addendum 1,
 * D): what one continuous worker last said of itself, with the instance's
 * name — `gateway` today. A one-shot's row is never one of these.
 */
export interface GatewayInstance extends ServiceObservation {
  readonly instance: string;
}

/**
 * THE QUEUE ACROSS EVERY OPERATOR (SPEC-0005 R1a; R1b, stop 2): the console's
 * queue card, counted in the request that draws it.
 */
export interface QueueAcross {
  readonly queued: number;
  readonly running: number;
  /** Failed with a retry scheduled — failing, and the gateway will try again. */
  readonly failed: number;
  /**
   * STOPPED (console chore 1, stop 1 (d)): failed with no retry scheduled, and
   * not a `mediate` — jobs the gateway will not try again and no mediator
   * answers; written by no code in the tree, so a person's to look at.
   */
  readonly stopped: number;
  /**
   * AWAITING A MEDIATOR (R1b; R1c, stop 1 (d); console chore 1): the distinct
   * settlements whose `mediate` stepped aside for a person's hand — `failed`
   * with no retry, the KIND NAMED rather than trusted (`jobs::yielded` is
   * reached from `run_mediate_job` alone; an `affirm` failed with no retry is
   * `stopped`) — and on which no person's DECISION is laid
   * (`chain_mediation_hands`, kind `decision`, 0066's console read). A hold is
   * a person who has not yet decided: still awaiting.
   */
  readonly awaitingMediator: number;
  /**
   * FAILURES, LAST 24 H (R1b; addendum 1, G): jobs attempted within the last
   * 24 hours that were tried more than once or are failing now — a yield never
   * a failure. The jobs page's `?failures=24h` lists exactly these.
   */
  readonly failuresLast24h: number;
  /** When the oldest `queued` job was raised, or null when nothing is queued. */
  readonly oldestQueuedAt: Date | null;
  /** The soonest retry among the failing jobs, or null when none is failing. */
  readonly nextRetryAt: Date | null;
}

/**
 * A JOB'S STANDING, AS THE CONSOLE NAMES IT (R1b, stop 6; addendum 1, N;
 * console chore 1; chain chore 5): its act first — a stopped job a platform
 * seat RETIRED, or RETRIED as a new row — then its state, with the yield told
 * apart — `failed` with a retry scheduled is failing; with none, a `mediate`
 * stepped aside for a person, awaiting them or decided, and any other kind is
 * stopped.
 */
export type JobStanding = "queued" | "running" | "failed" | "stopped" | "awaiting" | "decided" | "done" | "retired" | "retried";

/**
 * A PLATFORM SEAT'S ACT ON A STOPPED JOB (chain chore 5; 0069): retry or retire, who (their user id — `platform`
 * names them), when, why, and the job a retry made.
 */
export interface JobAct {
  readonly act: "retry" | "retire";
  readonly byUserId: string;
  readonly at: Date;
  readonly reason: string;
  /** The job a retry made — null on a retirement. */
  readonly retriedAs: string | null;
}

/** One job as the console's jobs page and an operator's page read it (R1b, stop 6). */
export interface JobRead {
  readonly id: string;
  readonly tenantId: string;
  readonly kind: string;
  readonly domainRef: string;
  /** The settlement the job serves, where it names one — the column the hands are keyed on (R1c). */
  readonly settlementId: string | null;
  /**
   * WHAT THE JOB IS ABOUT (R1c, stop 1 (a)): its settlement where it names one,
   * else `domain_ref`'s first part — a `tokenize`'s asset, a `settle`'s order
   * before its settlement exists, a `provision_investor_account`'s
   * participation. The jobs page's Subject and its `?subject=` filter.
   */
  readonly subject: string;
  /**
   * THE ASSET ITS SETTLEMENT NAMES (console chore 1, addendum 3, D; 0067): the domain asset's id, from the
   * settlement's own `chain_asset_id` — null where the job serves no settlement. `platform` names it.
   */
  readonly settlementAssetId: string | null;
  readonly standing: JobStanding;
  readonly attempts: number;
  readonly lastAttemptAt: Date | null;
  readonly nextAttemptAt: Date | null;
  /** The gateway's own words, as written — on a queued row a wait's reason, on a failed row its failure. */
  readonly lastError: string | null;
  readonly createdAt: Date;
  /** The platform seat's act on it, where one stands (chain chore 5). */
  readonly act: JobAct | null;
}

/** What the jobs page asks for (R1b, stop 6; R1c): a standing (never `decided` — it has no filter), a kind, an operator, the 24 hours' failures, a subject. */
export interface JobsFilter {
  readonly standing?: Exclude<JobStanding, "decided">;
  readonly kind?: string;
  readonly tenantId?: string;
  readonly failures24h?: boolean;
  /** A subject's id — a uuid, as the Subject column carries it; anything else matches nothing. */
  readonly subject?: string;
  /**
   * THE SUBJECT SEARCH (console chore 1, addendum 1, D): a subject whose id
   * begins with `text`, whatever its case, or one of `assetIds` — the assets
   * `platform` found by name, which the chain's tables do not carry (rule 5).
   */
  readonly search?: { readonly text: string; readonly assetIds: readonly string[] };
}

/** A page of jobs, newest first, how many the filter matched, and how many distinct subjects — on a `mediate`, its settlement (R1c). */
export interface JobsRead {
  readonly rows: JobRead[];
  readonly total: number;
  readonly subjects: number;
}

/**
 * THE JOBS PAGE'S COUNTS (console chore 1, stop 1 (c)): over the whole of a
 * filter — an operator, a kind, a subject — every number the page's sentence,
 * its *Show* row and its standing links say, and an operator's Jobs card.
 */
export interface JobCounts {
  readonly jobs: number;
  readonly queued: number;
  readonly running: number;
  /** Failed with a retry scheduled. */
  readonly failing: number;
  readonly stopped: number;
  readonly awaiting: number;
  readonly done: number;
  /** A platform seat retired them (chain chore 5) — with the done and the retried, the jobs that will not move again. */
  readonly retired: number;
  /** A platform seat retried them as a new row (chain chore 5). */
  readonly retried: number;
  /** Queued, running or failing — the gateway's still to do; the Operators register's Jobs column's count. */
  readonly open: number;
  readonly failures24h: number;
  /** The distinct subjects the jobs stand on — a settlement, an asset, an order, a participation. */
  readonly subjects: number;
  /** Those with a step not settled: queued, running, failing, stopped or awaiting. */
  readonly attentionSubjects: number;
  readonly awaitingSubjects: number;
  readonly stoppedSubjects: number;
  /** Those with a step stopped or awaiting — a person's to answer; counted once where a subject has both. */
  readonly personSubjects: number;
  /** The subjects the done jobs stand on (the reading, F2) — and, since chain chore 5, the retired and the retried: the done row's. */
  readonly doneSubjects: number;
  /** The last clock among them — a job's last attempt, or its creation where none is recorded. */
  readonly lastAt: Date | null;
  readonly lastDoneAt: Date | null;
  /**
   * THE SOONEST RETRY AMONG THE FAILING (console chore 1, addendum 3, B): the jobs page's *moving* row says it, and turns
   * amber once it has passed unclaimed — the queue card's `nextRetryAt`, over the page's own filter. Null where none fails.
   */
  readonly nextRetryAt: Date | null;
  /** The oldest job a person has to answer, by its last clock — its operator, its kind and its subject, unnamed. */
  readonly oldest: {
    /** The job's own id (chain chore 5): where it stands stopped, its Retry and Retire pages are by it. */
    id: string;
    tenantId: string;
    kind: string;
    settlementId: string | null;
    subject: string;
    /** The asset its settlement names, as `JobRead`'s (addendum 3, D). */
    settlementAssetId: string | null;
    standing: "awaiting" | "stopped";
    since: Date;
  } | null;
}

/** One subject's jobs, first to last (console chore 1, stop 1 (b)): its operator and its id, the steps as the jobs read reads each. */
export interface SubjectRead {
  readonly tenantId: string;
  readonly subject: string;
  readonly steps: readonly JobRead[];
}

/** A page of subjects, and how many the filter matched. */
export interface SubjectsRead {
  readonly rows: readonly SubjectRead[];
  readonly total: number;
}

/** An asset's chain half as an operator's page reads it (R1b, stop 5): the id where it has one, the code, the burst's state. */
export interface ChainHalfRead {
  readonly onChainAssetId: number | null;
  readonly code: string;
  readonly burstState: string;
}

/**
 * WHAT THE PLATFORM HOLDS, AS ROWS (SPEC-0005 R1c, stop 2; the brief's 2.3):
 * every operator's confidential accounts and the platform's seat on each of
 * its assets, read by a person who holds a live platform seat through 0066's
 * console policies. PUBLIC KEYS ONLY — the tables hold no seed, no secret, no
 * key material of any kind (C8); every key here is `0x`-hex.
 */
export interface CustodyRead {
  /** One per legal entity: its account key, its derivation label, and when the chain registered it — null where it has not. */
  readonly issuers: readonly { tenantId: string; legalEntityId: string; accountKey: string; label: string; registeredAt: Date | null }[];
  /** One per participation, the same columns. */
  readonly investors: readonly { tenantId: string; participationId: string; accountKey: string; label: string; registeredAt: Date | null }[];
  /**
   * SEAT 0 ON EACH ASSET — the platform's Tier-0 key, mediator and auditor at
   * index 0 (`create_asset`'s shape, ADR-0019), read back from the chain: the
   * domain asset it is on, the asset's chain id where it has one, its roles
   * and its key.
   */
  readonly platformSeats: readonly {
    tenantId: string;
    assetId: string;
    onChainAssetId: number | null;
    isMediator: boolean;
    isAuditor: boolean;
    encryptionKey: string;
  }[];
}

/**
 * What the service knows and cannot yet write down.
 *
 * Declared now, unpopulated until #108 is ruled, so the panel's shape does not
 * change when the storage arrives — only its data.
 */
export interface ServiceObservation {
  /**
   * EVERY FIELD IS NULLABLE EXCEPT THE HEARTBEAT, and that asymmetry is the
   * design. The pulse is written every drain cycle and costs nothing; the
   * chain-derived fields refresh on a slower cadence and can fail on their own.
   *
   * So a live worker that cannot reach the node has a fresh heartbeat and stale
   * — or absent — chain facts, and the panel can say exactly that. Making them
   * all non-null would have forced the worker to either fake them or write
   * nothing, and both lose the distinction an operator needs.
   */
  readonly runtimeSpecVersion: number | null;
  readonly dartRev: string | null;
  readonly lastSyncedBlock: bigint | null;
  readonly rootMatches: boolean | null;
  readonly accountRootAgeSeconds: number | null;
  readonly assetRootAgeSeconds: number | null;
  /** Rewritten every drain cycle. Its AGE is the signal, not its presence. */
  readonly heartbeatAt: Date;
  /**
   * The spec the binary's vendored metadata was taken at (PR 9b, §3). Beside
   * `runtimeSpecVersion`: equal is the pair, unequal is a MISMATCH in words —
   * the runtime boundary a hand drive could not see. Null for rows written
   * before the column existed.
   */
  readonly vendoredSpecVersion: number | null;
  /** The pair's own clock: when it was last written. Not the worker's pulse. */
  readonly versionPairAt: Date | null;
  /** Which command wrote the pair — a hand command's name, or `serve`. */
  readonly versionPairBy: string | null;
  /**
   * WHEN THE WATCHER HALTED (chain chore 3, R-46's second half) — the three
   * are set exactly while a running `serve` knows its watcher to be halted:
   * written at the halt, nulled at `serve`'s start and when the watch resumes.
   * A `serve` that is not running leaves them as they were, and the pulse is
   * then the first finding.
   */
  readonly watchHaltedAt: Date | null;
  /** The block the watcher's cursor rests on at the halt. */
  readonly watchHaltBlock: bigint | null;
  /** The halt's own sentence, as the watcher raised it. */
  readonly watchHaltText: string | null;
}

/**
 * The health of the sidecar process itself, as it reports it.
 *
 * KEPT AS A TYPE, UNUSED FOR NOW. `Sidecar` retired with the wire protocol
 * (#105) and nothing dials the service any more — so this shape describes what
 * the service will WRITE (issue #108), not what the app will ask for.
 */
export interface SidecarHealth {
  readonly reachable: boolean;
  readonly dartRev: string;
  readonly runtimeSpecVersion: number;
  readonly replicaRootAgeSeconds: number;
  readonly degraded: string | null;
}

/**
 * ONE ASSET'S WHOLE CHAIN STORY — the panel's read (C48).
 *
 * Assembled in the module rather than by the page, because the panel is an
 * AUDIT that happens to be a page: what it shows and what it cannot show are
 * both facts about the system, and deciding them in a component would put that
 * judgement in the render.
 */
export interface ChainPanelView {
  readonly identity: ChainAssetView;
  /** The domain's own supply, for the comparison C49 asks for. */
  readonly domainSupply: bigint;
  /**
   * The chain's own `totalSupply`, or null because nothing records it (#108).
   *
   * NULL IS THE POINT. `chain_assets.supply` is the figure the operator
   * REQUESTED; rendering it in both columns would produce an agreement
   * indicator that agrees with itself. An audit that cannot fail is not an
   * audit, so the second column says "not recorded" until there is a second
   * source.
   */
  readonly chainReportedSupply: bigint | null;
  /** Every confirmed extrinsic, oldest first — C14, "fills link by link". */
  readonly evidence: readonly EvidenceRow[];
  /** The issuer's registered confidential account, if provisioning has run. */
  readonly issuerKeys: { accountKey: string; encryptionKey: string } | null;
  /** The auditor/mediator seats the chain reports, by index (#108). */
  readonly seats: readonly SeatView[];
  /**
   * The settlements raised for this asset's orders — PR 7b, pending only.
   *
   * PASSED IN AS ORDER IDS BY THE CALLER, not joined here. `chain_settlements`
   * keys on the order and orders belong to `platform`, so the seam has no way to
   * ask "which settlements are this asset's" without reading another module's
   * tables. The page knows — it already holds the offerings and their asset —
   * so it resolves the orders and the seam answers about them.
   */
  readonly settlements: readonly SettlementSummary[];
  /** How many seats the chain permits, so "free" is a count and not a belief. */
  readonly maxSeats: number | null;
  readonly health: ServiceHealth;
}

export interface EvidenceRow {
  readonly step: string;
  /** Hex, `0x`-prefixed. Null when the chain reported no extrinsic hash. */
  readonly extrinsicHash: string | null;
  readonly blockNumber: bigint;
  readonly blockHash: string;
  readonly events: string;
  /**
   * THE ACT'S FIRST OBSERVATION (PR 11, 9(a)): the earliest `observed_at`
   * among the step's rows — a row recorded at inclusion is seconds after the
   * block, so this is the nearest thing the table holds to the act's clock
   * (`chain_evidence` has no block time; shape A, R3). Equal to `observedAt`
   * when nothing was superseded.
   */
  readonly firstObservedAt: Date;
  /** The LATEST row's observation — a correction's clock, when there was one. */
  readonly observedAt: Date;
  /**
   * HOW MANY EARLIER ROWS OF THE SAME STEP THIS ONE SUPERSEDES (PR 10, 3(b)).
   * `evidence-correct` writes a new row rather than rewriting the old one;
   * the panel shows the latest per step and says the count in words.
   */
  readonly superseded: number;
}

/** One auditor/mediator slot, as the chain holds it. */
export interface SeatView {
  readonly seatIndex: number;
  readonly accountKey: string | null;
  readonly encryptionKey: string;
  readonly isMediator: boolean;
  readonly isAuditor: boolean;
}

/**
 * One leg of a settlement — C18's plural schema, this slice's singular domain.
 *
 * The investor is named by PARTICIPATION rather than by account key, because the
 * key is derived by the service from the participation (C7) and no key bytes
 * cross this seam (C8). The caller says who; the service works out which key.
 */
export interface SettlementLegIntent {
  /** The receiving investor's participation. */
  readonly participationId: string;
  /** Token count — an integer, never a float (C26, iron rule 1). */
  readonly tokens: bigint;
}

/**
 * What `settle` needs that the reference alone does not carry.
 *
 * `legs` is a LIST even though this slice refuses anything but one. The shape
 * models the chain's ten, so the refusal is a domain decision made in one place
 * rather than an assumption frozen into a signature that a multi-leg slice would
 * have to migrate out of.
 */
export interface SettlementIntent {
  /** The domain asset being moved. Its chain half must be complete. */
  readonly assetId: string;
  /**
   * The asset's issuing entity — THE SENDER, and part of the intent (ruling 13).
   *
   * The service signs the settlement with the issuer's confidential account, and
   * that account is anchored to the legal entity (C16). Resolving it by tenant
   * alone gives an arbitrary entity in a multi-entity tenant, and a settlement
   * signed by the wrong one is an unaffirmable stuck obligation no retry fixes.
   *
   * Derived from the asset by the caller, never accepted from a form — the same
   * rule `tokenize` follows for the same reason.
   */
  readonly legalEntityId: string;
  readonly legs: readonly SettlementLegIntent[];
  /**
   * THE VERDICT THAT ACCEPTED THE ORDER, by reference and by its named letter
   * (chain chore 1, R-10). The settlement row is born in the gateway, so the
   * reference travels in the job and is written on the row there — where the
   * composite FK `(tenant_id, verdict_id, verdict_allowed)` judges it at the
   * insert. This module carries it and never reads it (C28).
   *
   * ABSENT FOR A REFERRED ORDER (SPEC-0005 W1): an order under an offering that
   * requires a mediator rides WITHOUT a verdict, so its settlement is born
   * carrying none and the interpreter's `mediation_due` — both affirmed, a
   * verdict present and allowed — can never fire for it. The first verdict it
   * will carry is a person's (`DECIDE_SETTLEMENT`), linked when the mediate job
   * that person's decision raised runs.
   */
  readonly verdict?: { readonly verdictId: string; readonly outcome: VerdictOutcome };
}

/**
 * One settlement, as the panel shows it in PR 7b.
 *
 * DELIBERATELY THIN. Lifecycle beyond `pending` — mediation, execution, the
 * claim — is PR 8's, and a column here for a state nothing can yet produce would
 * be a promise the system cannot keep.
 */
export interface SettlementSummary {
  readonly id: string;
  readonly orderId: string;
  readonly domainState: SettlementState;
  /** The chain's own identity for it, hex. `null` until a proof has been built. */
  readonly settlementRef: string | null;
  readonly createdAt: Date;
  /**
   * THE CHAIN'S OWN STATUS BYTE, beside the record's word — ruling 48.
   *
   * Same field, same meaning and the same read as the ingested view's: the
   * operator's question is identical on our settlements and on strangers'.
   * Null until the chain has published one.
   */
  readonly chainStatus: number | null;
}

/**
 * ONE LEG OF AN INGESTED SETTLEMENT, AND WHOSE IT IS — R2's first half.
 *
 * R2 asks whether the parties "resolve to participations with the required
 * standing under the asset's tenant", and that is TWO questions belonging to
 * two modules. This view answers only the half the chain module can:
 *
 *   * `senderParticipationId` / `receiverParticipationId` — the participation
 *     an account we provisioned belongs to, or `null` for a counterparty we
 *     have never provisioned. The `chain` module owns
 *     `chain_investor_accounts`, so this is its own table, not a reach across
 *     the boundary.
 *
 * STANDING IS NOT HERE, and its absence is deliberate. Standing is
 * `compliance`'s judgment, and `compliance` and `chain` are SIBLINGS at rank 2
 * — `module-boundaries` refuses the edge in either direction. The caller that
 * can ask both is `platform`, at rank 3, and R2's decision is therefore its.
 */
export interface IngestedLegView {
  readonly legId: number;
  readonly amount: bigint;
  /** Null when the sender is a counterparty we have never provisioned. */
  readonly senderParticipationId: string | null;
  /** Null when the receiver is a counterparty we have never provisioned. */
  readonly receiverParticipationId: string | null;
  /**
   * WHO EACH SIDE IS AS THE SEAM'S ONE RESOLVER SAYS IT (desk chore 9,
   * addendum 1, B; R-43): `partiesOf`, which knows an issuer's account as well
   * as an investor's — ids, never names. The participation ids above stay:
   * R2's fold and the verdict's recorded context are theirs.
   */
  readonly sender: ChainPartyRef;
  readonly receiver: ChainPartyRef;
}

/**
 * AN INGESTED SETTLEMENT AWAITING ITS VERDICT — C36a.
 *
 * A stranger raised it in an asset we hold a seat on, the ingest recorded it,
 * and nothing has judged it yet. This is what `platform` reads to do the
 * judging.
 *
 * IGNORING ONE IS NOT A REFUSAL. C36a is explicit: silence leaves the raiser's
 * lock unsignalled, and a prompt on-chain reject is what frees their own
 * revert. So an entry here is an obligation to decide, not a queue to drain at
 * leisure — and the decision, either way, is a persisted verdict followed by
 * `mediate`.
 */
export interface IngestedSettlementView {
  readonly id: string;
  /** `0x`-prefixed hex, or null until `SettlementCreated` names it. */
  readonly settlementRef: string | null;
  readonly assetId: string;
  /** When OUR record of it was written — the database's clock. */
  readonly createdAt: Date;
  /**
   * When the CHAIN raised it — `SettlementCreated`'s block time (P33), or null
   * for a row harvested before the watcher read block times, or one whose
   * creating event has not been harvested. The panel says which clock it shows.
   */
  readonly raisedAt: Date | null;
  readonly legs: readonly IngestedLegView[];
  /**
   * True when EVERY party on EVERY leg resolves to an account we provisioned —
   * an investor's or an issuer's: known by `partyOf`, the leg's `sender` and
   * `receiver` refs, never by the participation ids, which name no issuer
   * (R-48, chain chore 4, ruling 9.6). False for a settlement with no legs read.
   *
   * False is R2's default-refuse trigger — an unknown counterparty — but it is
   * a FACT here rather than a decision: the refusal is `platform`'s to make and
   * `compliance`'s to judge, recorded as a verdict like any other.
   */
  readonly allPartiesKnown: boolean;
  /**
   * WHAT THE INGEST CONCLUDED — ruling 36. Null until an ingest has run.
   *
   * `recorded` and `cleared` both mean the legs below are complete; `unindexed`
   * means a party did not resolve and the leg carries the key the CHAIN
   * published instead of one we hold. The panel needs the difference because
   * "not read back yet" and "will never be read back" are the same picture and
   * opposite facts.
   */
  readonly ingestDisposition: IngestDisposition | null;
  /**
   * THE CHAIN'S OWN STATUS BYTE, beside the record's word — founder decision 1.
   *
   * `SettlementStatusUpdated` carries one byte: 0 Pending, 1 Executed, 2
   * Rejected, 3 Finalized. The OPERATOR needs it because our word and the
   * chain's state are different questions and the panel is where a divergence
   * must be visible; the INVESTOR must never see it, which is why it lives on
   * this view and not on anything the investor surface reads.
   *
   * Null until the chain has published one.
   */
  readonly chainStatus: number | null;
}

/** The three terminal readings of an ingest — `chain_settlements.ingest_disposition`. */
export type IngestDisposition = "recorded" | "unindexed" | "cleared";

/**
 * WHO IS ON ONE SIDE OF A LEG, as this module can say it — SPEC-0005 C2.
 *
 * A key resolves to an account we provisioned — an investor's, by their
 * participation, or an issuer's, by its legal entity — or to nothing of ours.
 * Ids, never names: the names are `platform`'s tables, and `platform` composes
 * them, as it composes the operator's queue.
 */
export type ChainPartyRef =
  | { readonly kind: "investor"; readonly participationId: string }
  | { readonly kind: "issuer"; readonly legalEntityId: string }
  | { readonly kind: "unknown" };

/** One leg of a settlement, with the three affirmations as the chain left them. */
export interface AssetSettlementLegView {
  readonly legId: number;
  readonly amount: bigint;
  readonly sender: ChainPartyRef;
  readonly receiver: ChainPartyRef;
  readonly senderStatus: "pending" | "affirmed" | "rejected" | "finalized";
  readonly receiverStatus: "pending" | "affirmed" | "rejected" | "finalized";
  readonly mediatorStatus: "pending" | "affirmed" | "rejected";
  /** When the sender's affirmation was withdrawn — the status returns to pending, so this says it happened (C3, I-7). */
  readonly senderRevertedAt: Date | null;
  /** The receiver's, where the chain asked for it. */
  readonly receiverRevertedAt: Date | null;
}

/** A settlement's revert job as the outbox left it — the latest raised (SPEC-0005 C3, I-7). */
export interface AssetRevertJobView {
  readonly state: "queued" | "running" | "done" | "failed";
  readonly attempts: number;
  readonly lastError: string | null;
}

/** One `mediate` job row as the outbox holds it — a decision's (SPEC-0005 W1, addendum 2). */
export interface MediateJobView {
  readonly id: string;
  readonly state: "queued" | "running" | "done" | "failed";
  readonly attempts: number;
  readonly lastError: string | null;
  readonly createdAt: Date;
  readonly lastAttemptAt: Date | null;
  readonly nextAttemptAt: Date | null;
}

/**
 * A DECISION'S MEDIATE JOB, FOUND BY ITS REFERENCE — SPEC-0005 W1, addendum 2.
 *
 * `chain_jobs_idempotency_key` is PARTIAL — `(kind, domain_ref) WHERE state <>
 * 'failed'` (0032) — so one reference can name a failed row and a live one:
 * the live row is the job, and the failed rows are its history.
 */
export interface MediateJobRead {
  /** The live row (`state <> 'failed'`, one at most by the key), or null where none is. */
  readonly job: MediateJobView | null;
  /** The failed rows under the same reference, newest first. */
  readonly history: readonly MediateJobView[];
}

/**
 * A PERSON'S HAND ON A SETTLEMENT — chain chore 4, ruling 9.2: what the desk's
 * act tells the engine, and all it tells it. A hold carries its `until`; a
 * decision the verdict the person recorded. The seat and the person ride the
 * seat's key, as a hold's and a decision's do.
 *
 * AND AN AGENT'S (R2b): a decision only — an agent never holds — naming the
 * agent by name and version, and no seat or person: an agent holds no seat.
 */
export type MediationHand =
  | { readonly kind: "hold"; readonly until: Date; readonly seatId: string; readonly userId: string }
  | { readonly kind: "decision"; readonly verdictId: string; readonly seatId: string; readonly userId: string }
  | { readonly kind: "decision"; readonly verdictId: string; readonly agent: string };

/**
 * A HAND AS ITS ROW STANDS (R2b) — what `ChainSeam.handsOn` reports of one settlement: whose (a person, or an agent
 * by name), its kind and datum, and when it was laid. A report of the table, never a judgment: whether a hand keeps an
 * author off a case is `platform`'s rule.
 */
export interface HandView {
  readonly kind: "hold" | "decision";
  readonly until: Date | null;
  readonly verdictId: string | null;
  /** The person who laid it — null on an agent's hand. */
  readonly userId: string | null;
  /** The agent, by name and version — null on a person's hand. */
  readonly agent: string | null;
  readonly laidAt: Date;
}

/** A hand laid — its row's id — or the seam's refusal: `UnknownSettlement`, `EngineMediating`. */
export type LaidHand = { readonly outcome: "laid"; readonly handId: string } | Refusal;

/**
 * EVERY SETTLEMENT OF ONE ASSET, OF BOTH ORIGINS — the Mediate tab's input
 * (SPEC-0005 C2, the charter's M-1 and M-2).
 *
 * Found by the settlement's OWN asset (ruling 30), never by the tenant: a
 * tenant holds several assets, and a mediator's queue is one asset's. A
 * report, as `IngestedSettlementView` is: the verdict appears as its
 * reference and the outcome `link_verdict` swore to, never its content —
 * `platform` reads that through `compliance`'s door.
 */
export interface AssetSettlementView {
  readonly id: string;
  readonly origin: "platform" | "external";
  /** The order behind a platform settlement; null for one raised by others. */
  readonly orderId: string | null;
  readonly domainState: SettlementState;
  /** `0x`-prefixed hex, or null until a proof or `SettlementCreated` names it. */
  readonly settlementRef: string | null;
  /** When OUR record of it was written — the database's clock. */
  readonly createdAt: Date;
  /** When the CHAIN raised it — `SettlementCreated`'s block time (P33), or null. */
  readonly raisedAt: Date | null;
  /** The chain's own latest status byte, or null until it has published one. */
  readonly chainStatus: number | null;
  /** The verdict the mediate runner linked, or null until it has. */
  readonly verdictId: string | null;
  /** As `link_verdict` wrote it beside the id. */
  readonly verdictAllowed: boolean | null;
  /** The chain's word: when the interpreter recorded the rejection, or null. */
  readonly rejectedAt: Date | null;
  /** When the settlement settled, or null (SPEC-0005 C3: the date a coverage gap is dated by). */
  readonly settledAt: Date | null;
  /** When its revert completed, or null. */
  readonly revertedAt: Date | null;
  readonly ingestDisposition: IngestDisposition | null;
  /** Empty while an external settlement's legs are not read back. */
  readonly legs: readonly AssetSettlementLegView[];
  /**
   * The latest `revert` job raised for each SIDE of it, or null where none was
   * (SPEC-0005 C3, I-7; addendum 2, ruling 3). A revert discharges one side of
   * one settlement, and the gateway raises one per affirmed side of ours —
   * `<settlement>:sender`, `<settlement>:receiver` (ruling 47). Never the
   * latest across sides: a job under any other reference is no side's.
   */
  readonly revertJobs: { readonly sender: AssetRevertJobView | null; readonly receiver: AssetRevertJobView | null };
}

/**
 * ONE ACCOUNT'S POSITION IN THE REGISTER AS AT A BLOCK — SPEC-0005 C3, the
 * cap table's input (charter A-2).
 *
 * The key and the sum, and who the key is AS THIS MODULE CAN SAY IT — ids,
 * never names (rule 2: the names are `platform`'s to compose). An issuer's
 * account sums to its NET DELIVERED OUT, negative: the mint writes no row
 * (ruling 28), so its holding is the remainder, never this sum.
 */
export interface RegisterPosition {
  /** `0x` + the 32-byte account key. */
  readonly accountKey: string;
  readonly party: ChainPartyRef;
  /** Σ delta of the account's rows with `block_number <= B` — `bigint` end to end. */
  readonly tokens: bigint;
  /** How many rows were summed. */
  readonly rows: number;
  /**
   * THE THREE FACTS THE HOLDERS TAB'S COLUMNS NEED (desk chore 9, the order
   * §0.1), from the same grouped query as the sum: the earliest and the latest
   * `block_time` of the account's rows to the block — the block's own clock
   * (0054, backfilled by 0055), never `observed_at`; null only where every row
   * was harvested before 0052 — and how many distinct settlements moved it, the
   * mint's null excluded by `count(distinct …)`'s own rule.
   */
  readonly since: Date | null;
  readonly lastSettled: Date | null;
  readonly settlements: number;
}

/**
 * HOW FAR THE PROJECTION HAS READ — the interpreter's row of
 * `chain_watcher_cursor` (SPEC-0005 C3; migration 0057 opens that one row to
 * the app, read-only, and nothing else of the table).
 */
export interface InterpreterCursor {
  /** The last finalized block whose events the interpreter has applied. */
  readonly block: bigint;
  /** When the cursor last moved — the row's own clock. */
  readonly at: Date;
}

/**
 * WHICH BLOCK THE REGISTER IS READ AT (SPEC-0005 C3): the cursor by default,
 * an earlier block when one is asked for — and a refusal above the cursor,
 * because the projection cannot answer past what it has read. `blockFor`.
 */
export type BlockChoice =
  | { readonly block: bigint; readonly basis: "cursor" | "chosen" }
  | { readonly refused: "above-cursor"; readonly requested: bigint; readonly cursor: bigint }
  | { readonly refused: "no-cursor" };

/** One leg of a judged external settlement — the amount is all the operator's line needs. */
export interface JudgedLegView {
  readonly legId: number;
  readonly amount: bigint;
}

/**
 * WHERE OUR REJECT LANDED — the mediate runner's `chain_evidence` row.
 *
 * This witness proves that OUR extrinsic was included, and nothing more: the
 * runner writes the same step label, `mediator_affirmation`, for an affirmation
 * and a rejection alike (`burst.rs`), so the row cannot say what the chain
 * decided. The subscan link is built from `blockHash`, never from a search.
 */
export interface RejectEvidence {
  readonly blockNumber: bigint;
  /** Hex, `0x`-prefixed. */
  readonly blockHash: string;
  /** Hex, `0x`-prefixed; null when the chain reported no extrinsic hash. */
  readonly extrinsicHash: string | null;
  readonly observedAt: Date;
  /**
   * How many earlier rows at this step the shown one supersedes — a
   * correction is a later row, never an update (F-S7-3). 0 when the row is
   * the only one.
   */
  readonly superseded: number;
}

/**
 * A JUDGED EXTERNAL SETTLEMENT — the history beside the queue (PR 9a, item 1).
 *
 * The complement of `IngestedSettlementView`: a stranger's settlement in one of
 * our assets that HAS a verdict. It left the queue the moment the mediate
 * runner linked the verdict, and until PR 9a it was then listed nowhere.
 *
 * # Two witnesses, kept apart (9a ruling 1.2)
 *
 * `rejectedAt` is the CHAIN'S word — written by the interpreter from the
 * harvested `SettlementStatusUpdated` and `MediatorRejected`. `reject` is OUR
 * evidence — the extrinsic we submitted, where it landed. The panel derives its
 * verb from the first and its link from the second, and never the verb from
 * the evidence's step label.
 *
 * # What is NOT here
 *
 * The grounds. They live in `verdicts`, which is `compliance`'s table; this
 * view carries `verdictId` and `platform` reads the reasons through
 * `compliance`'s own door, as it composes the queue today.
 */
export interface JudgedExternalView {
  readonly id: string;
  /** `0x`-prefixed hex, or null until `SettlementCreated` named it. */
  readonly settlementRef: string | null;
  readonly assetId: string;
  /** The asset's neutral on-chain code, as the panel names assets. */
  readonly assetCode: string;
  readonly onChainAssetId: number | null;
  /** When OUR record of it was written — the database's clock. */
  readonly createdAt: Date;
  /** When the CHAIN raised it — `SettlementCreated`'s block time (P33), or null. */
  readonly raisedAt: Date | null;
  /** The chain's word: the block clock of the harvested rejection, or null until harvested. */
  readonly rejectedAt: Date | null;
  readonly verdictId: string;
  /** As `link_verdict` wrote it beside the id; the words follow it (9a ruling 1.3). */
  readonly verdictAllowed: boolean | null;
  readonly legs: readonly JudgedLegView[];
  /** Our reject's evidence, or null while the mediate is queued, failing or unobserved. */
  readonly reject: RejectEvidence | null;
}
