import { type SQL, and, asc, desc, eq, inArray, isNull, ne, notLike, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, withTenant, withUser } from "@/db";
import {
  chainAssets,
  chainAssetSeats,
  chainEvidence,
  chainIssuerAccounts,
  chainHoldingsEvents,
  chainInvestorAccounts,
  chainJobActs,
  chainJobs,
  chainMediationHands,
  chainServiceStatus,
  chainSettlementLegs,
  chainSettlements,
  chainWatcherCursor,
} from "@/db/schema";
import { SUPPLY_CEILING } from "./ceiling";
import { ONE_SHOT_LIKE } from "./instances";
import type { Accepted, CommandResult, JobKind, Refusal } from "./errors";
import { refuse } from "./errors";
import type {
  AssetRef,
  OrderRef,
  ParticipationRef,
  SettlementRef,
  VerdictOutcome,
  VerdictRef,
} from "./refs";
import type { SettlementIntent } from "./views";
import { domainRefOf } from "./refs";
import type {
  AssetSettlementLegView,
  AssetSettlementView,
  ChainAssetView,
  ChainHalfRead,
  ChainPanelView,
  ChainPartyRef,
  CustodyRead,
  EvidenceRow,
  GatewayInstance,
  HoldingPosition,
  HoldingsView,
  IngestedSettlementView,
  InterpreterCursor,
  JobAct,
  JobCounts,
  JobRead,
  JobsFilter,
  JobsRead,
  JobStanding,
  JudgedExternalView,
  JudgedLegView,
  HandView,
  LaidHand,
  MediateJobRead,
  MediationHand,
  QueueAcross,
  RegisterPosition,
  ServiceHealth,
  SettlementState,
  SeatView,
  ServiceObservation,
  SettlementSummary,
  SubjectsRead,
  SettlementView,
} from "./views";

/**
 * THE SEAM — SPEC-0004 C24–C28, ADR-0017.
 *
 * Four commands and four reads. Everything the rest of this application knows
 * about the chain goes through here, and nothing here knows anything about a
 * chain: the commands write intent to a table and the reads answer from
 * Postgres. The one outbound call in the file is `serviceHealth`, whose entire
 * job is to report whether the sidecar is answering.
 *
 * COMMANDS ENQUEUE AND RETURN (C25). No command awaits a node, a proof, or a
 * block. `tokenize` succeeds with the sidecar dead and the job sits `queued`
 * until the process comes back — which is what an outbox is for, and is the
 * acceptance test the alternative design fails. The app holds INSERT on
 * `chain_jobs` and on nothing else for exactly this reason (migration 0027).
 *
 * THE DOMAIN REFERENCE IS THE IDEMPOTENCY KEY (C24). There is no caller-supplied
 * key, so a retry cannot invent a fresh one and enqueue a second copy. Two
 * mechanisms hold it, and both are needed: `unique(kind, domain_ref)` in the
 * database makes a duplicate impossible, and `on conflict do nothing` plus a
 * re-read makes the second call SUCCEED with the first call's job rather than
 * erroring. A unique index alone converges by refusing, which is convergence a
 * caller has to handle; this converges by agreeing.
 *
 * IT DOES NOT RESOLVE `platform`'s REFERENCES, and that is a boundary rather
 * than a gap. `chain` is rank 2 and `platform` rank 3, so an import would go UP
 * the declared layering; and modules/README rule 2 forbids reading another
 * module's tables in either direction. The precedent already in this codebase is
 * `ledger_accounts.external_ref` — "an opaque string, which `ledger` records and
 * never resolves". An `AssetRef` is opaque here in exactly that way.
 *
 * SO `UnknownAsset` IS NOT DECIDED HERE. It is decided by `platform`, which owns
 * the row and is already holding it when it orchestrates the call, using the
 * `refuse()` factory this module exports — one taxonomy, decided where the fact
 * lives. The refusals below are the ones `chain` can answer from its OWN tables:
 * `AlreadyTokenized`, the two supply refusals, and `UnknownSettlement`.
 *
 * WHAT THAT COSTS, stated rather than discovered: a caller that skips
 * `platform`'s check and hands in a reference to nothing gets an `Accepted` and
 * a queued job that fails when the service tries to create a row whose composite
 * FK to `assets(tenant_id, id)` refuses it. That is a typed failure at
 * processing rather than a silent one, and it is the ordinary cost of an outbox
 * — but it is a real difference from refusing at the door, so it is written down.
 *
 * THE SEAM HOLDS NO POLICY (C28). It imports nothing from `compliance` — not
 * even a type — and it never asks an eligibility question. `mediate` takes a
 * `VerdictRef` and passes it; it does not read the verdict, because reading it
 * would be the first step towards having an opinion about it. A source scan
 * asserts this, and the module graph's rank rule already forbids the import
 * outright.
 *
 * NO FLOATS CROSS IT (C26). Token counts are `bigint` end to end.
 *
 * WHY A CLASS RATHER THAN FREE FUNCTIONS. The sidecar is injected, because the
 * deterministic gate substitutes the mock (C54) and PR 3 substitutes the real
 * process. A module-level singleton would make that substitution a global
 * mutation, which is the shape that leaks between test files.
 */
/**
 * THE LATEST STATUS BYTE PER SETTLEMENT, from the harvest — ONE home.
 *
 * `SettlementStatusUpdated` carries one byte: 0 Pending, 1 Executed, 2
 * Rejected, 3 Finalized. `distinct on` ordered by (block, event_index)
 * DESCENDING takes the most recent, which is what "the chain's state now"
 * means — an earlier Executed must not shadow a later Finalized.
 *
 * Read by BOTH panel sections, ours and the strangers' (ruling 48), because the
 * operator's question is the same on either: does the chain agree with our
 * record. Written once, because two copies of a `distinct on` drift the first
 * time one of them learns something.
 *
 * `.rows`, NOT the result — `tx.execute` returns a driver result object and
 * iterating it directly throws "statuses is not iterable".
 *
 * NO `Number(...)`: `money-boundary` bans it across all of `src` — it is the
 * quiet route back to a float and loses precision above 2^53 — and `get_byte`
 * is `int4`, which node-pg parses to a JS number already.
 */
async function latestChainStatusByRef(
  tx: Parameters<Parameters<typeof withTenant>[1]>[0],
): Promise<Map<string, number>> {
  const statuses = await tx.execute(sql`
    select distinct on (e.settlement_ref)
           e.settlement_ref as ref,
           get_byte(e.payload, octet_length(e.payload) - 1)::int as status
      from chain_events e
     where e.kind = 'ConfidentialAssets.SettlementStatusUpdated'
     order by e.settlement_ref, e.block_number desc, e.event_index desc
  `);
  const byRef = new Map<string, number>();
  for (const row of statuses.rows as Array<{ ref: Buffer | null; status: number }>) {
    if (row.ref) byRef.set(row.ref.toString("hex"), row.status);
  }
  return byRef;
}

/**
 * When the chain raised each settlement — `SettlementCreated`'s block time, by
 * reference (P33). Rows without a block time (harvested before 0052) are absent
 * from the map, and the panel falls back to our own clock and says so.
 */
async function raisedAtByRef(
  tx: Parameters<Parameters<typeof withTenant>[1]>[0],
): Promise<Map<string, Date>> {
  const created = await tx.execute(sql`
    select e.settlement_ref as ref, e.block_time as block_time
      from chain_events e
     where e.kind = 'ConfidentialAssets.SettlementCreated'
       and e.block_time is not null
  `);
  const byRef = new Map<string, Date>();
  for (const row of created.rows as Array<{ ref: Buffer | null; block_time: Date | string }>) {
    if (!row.ref) continue;
    const at = row.block_time instanceof Date ? row.block_time : new Date(row.block_time);
    byRef.set(row.ref.toString("hex"), at);
  }
  return byRef;
}

/** One `chain_evidence` row as the two folds read it. */
interface EvidenceRecord {
  step: string;
  extrinsicHash: Buffer | null;
  blockNumber: bigint;
  blockHash: Buffer;
  events: string;
  observedAt: Date;
}

/**
 * WHO A KEY IS, AS THIS MODULE CAN SAY IT — ONE home for a settlement's legs
 * (SPEC-0005 C2) and the register's accounts (C3): a key that is an investor
 * account names its participation, one that is an issuer account its legal
 * entity, and anything else is a key none of our accounts holds. Ids, never
 * names — `platform` holds the names. Read under the caller's tenant.
 */
async function partiesOf(
  tx: Parameters<Parameters<typeof withTenant>[1]>[0],
): Promise<(key: Buffer | null) => ChainPartyRef> {
  const investors = await tx
    .select({ key: chainInvestorAccounts.accountPublicKey, participationId: chainInvestorAccounts.participationId })
    .from(chainInvestorAccounts);
  const issuers = await tx
    .select({ key: chainIssuerAccounts.accountPublicKey, legalEntityId: chainIssuerAccounts.legalEntityId })
    .from(chainIssuerAccounts);
  const parties = new Map<string, ChainPartyRef>([
    ...investors.map((a) => [a.key.toString("hex"), { kind: "investor", participationId: a.participationId }] as const),
    ...issuers.map((a) => [a.key.toString("hex"), { kind: "issuer", legalEntityId: a.legalEntityId }] as const),
  ]);
  return (key) => (key ? parties.get(key.toString("hex")) : undefined) ?? { kind: "unknown" };
}

/**
 * THE LATEST ROW PER STEP (PR 10, 3(b)) — ONE home for the asset panel's
 * evidence and a settlement's (SPEC-0005 C2), because two copies of a fold
 * drift the first time one of them learns something (as `latestChainStatusByRef`
 * says of its own). A correction is a second row for the same step — the
 * service holds INSERT and no UPDATE on `chain_evidence` — so the row observed
 * last is shown and the earlier ones are counted as superseded; two
 * `mint_asset` lines for one mint would read as two mints. AND THE FIRST
 * OBSERVATION (PR 11, 9(a)): the earliest clock among the step's rows is kept
 * beside the latest's, so a line can lead with the act and name the correction
 * second — a line led by the correction's clock read as an asset created on the
 * day it was corrected (Sitting Seven, 6.10). Oldest first by block.
 */
function latestPerStep(rows: readonly EvidenceRecord[]): EvidenceRow[] {
  const latest = new Map<string, { row: EvidenceRecord; first: Date; superseded: number }>();
  for (const r of rows) {
    const held = latest.get(r.step);
    if (!held) {
      latest.set(r.step, { row: r, first: r.observedAt, superseded: 0 });
    } else if (r.observedAt.getTime() >= held.row.observedAt.getTime()) {
      latest.set(r.step, { row: r, first: held.first, superseded: held.superseded + 1 });
    } else {
      held.superseded += 1;
      if (r.observedAt.getTime() < held.first.getTime()) held.first = r.observedAt;
    }
  }
  return [...latest.values()]
    .sort((a, b) => (a.row.blockNumber < b.row.blockNumber ? -1 : a.row.blockNumber > b.row.blockNumber ? 1 : 0))
    .map(
      ({ row: r, first, superseded }): EvidenceRow => ({
        step: r.step,
        extrinsicHash: r.extrinsicHash ? `0x${r.extrinsicHash.toString("hex")}` : null,
        blockNumber: r.blockNumber,
        blockHash: `0x${r.blockHash.toString("hex")}`,
        events: r.events,
        firstObservedAt: first,
        observedAt: r.observedAt,
        superseded,
      }),
    );
}

/** A transaction under one tenant, as `withTenant` hands it — what an act's command writes in. */
type TenantTx = Parameters<Parameters<typeof withTenant>[1]>[0];

/** An asset's chain half as the interlock reads it: its burst's state and its on-chain id. */
type ChainHalf = { burstState: string; onChainAssetId: number | null };

/**
 * THE CHAIN HALF OF AN ASSET, READ IN THE CALLER'S TRANSACTION (desk chore 10, stop 1; addendum 1, A) — or null, where
 * the asset has no row. Module-private: `settle` reads it inside its own transaction, the one its enqueue writes in;
 * `assetOnChain` reads it under a `withTenant` of its own. Under the tenant, so another tenant's asset is no row here.
 */
async function chainHalfOf(tx: TenantTx, assetId: string): Promise<ChainHalf | null> {
  const [half] = await tx
    .select({
      burstState: chainAssets.burstState,
      onChainAssetId: chainAssets.onChainAssetId,
    })
    .from(chainAssets)
    .where(eq(chainAssets.assetId, assetId))
    .limit(1);
  return half ?? null;
}

/**
 * THE INTERLOCK'S PREDICATE — ONE TEXT FOR BOTH DOORS (architect ruling, 26 Aug; desk chore 10, ruling 3.1): a COMPLETE
 * chain half, `burst_state = 'complete'` WITH an `on_chain_asset_id`. Both halves, not the row's existence: a burst
 * that reached `registering` has a row and no asset on chain, and one with its id that has not minted (#116) holds
 * nothing. Where it is false `settle` refuses `AssetNotOnChain`, and `publishOffering` — asking `assetOnChain` —
 * refuses to publish, so no offering goes live that an order under it could not settle into.
 */
function isOnChain(half: ChainHalf | null): boolean {
  return half !== null && half.burstState === "complete" && half.onChainAssetId !== null;
}

/** WHAT A WORKER SAYS OF ITSELF, column by column — `observation()`'s read and the console's (R1a), one list. */
const OBSERVED = {
  runtimeSpecVersion: chainServiceStatus.runtimeSpecVersion,
  dartRev: chainServiceStatus.dartRev,
  lastSyncedBlock: chainServiceStatus.lastSyncedBlock,
  rootMatches: chainServiceStatus.rootMatches,
  accountRootAgeSeconds: chainServiceStatus.accountRootAgeSeconds,
  assetRootAgeSeconds: chainServiceStatus.assetRootAgeSeconds,
  heartbeatAt: chainServiceStatus.heartbeatAt,
  vendoredSpecVersion: chainServiceStatus.vendoredSpecVersion,
  versionPairAt: chainServiceStatus.versionPairAt,
  versionPairBy: chainServiceStatus.versionPairBy,
  watchHaltedAt: chainServiceStatus.watchHaltedAt,
  watchHaltBlock: chainServiceStatus.watchHaltBlock,
  watchHaltText: chainServiceStatus.watchHaltText,
};

/** Whole seconds since `at`, by TRUNCATION in integer arithmetic — never rounded up (`serviceHealth`'s rule, once). */
function wholeSecondsSince(at: Date | null): number | null {
  if (at === null) return null;
  const ageMs = Date.now() - at.getTime();
  return ageMs <= 0 ? 0 : (ageMs - (ageMs % 1000)) / 1000;
}

/** A count from Postgres — `count(*)` arrives as text — as a whole number. */
const whole = (value: string | null | undefined): number => Number.parseInt(value ?? "0", 10);

/**
 * THE OUTBOX'S NINE KINDS, AS THE TABLE DECLARES THEM (SPEC-0005 R1b, stop 6):
 * the jobs page's kind filter. Read from `chain_jobs.kind`'s own enum — the
 * schema's list, which the table's CHECK carries — never retyped: `errors.ts`'
 * `JOB_KINDS` names seven and has not followed `affirm` and `counter_update`.
 */
export const CHAIN_JOB_KINDS: readonly string[] = chainJobs.kind.enumValues;
/** One of the nine, as a type — what the console's kind words are keyed by (console chore 1, stop 3). */
export type ChainJobKind = (typeof chainJobs.kind.enumValues)[number];

/**
 * A JOB THAT STEPPED ASIDE FOR A PERSON'S HAND (chain chore 4; R1b, stop 2):
 * `failed` with no retry scheduled — written by `jobs::yielded` alone, and only
 * a `mediate` ever yields (`chain.rs`' one `JobOutcome::Yielded`); every other
 * failure schedules its retry. The shape alone, never a standing by itself:
 * a `mediate`'s is AWAITING or DECIDED, any other kind's STOPPED (console chore
 * 1, stop 1 (d)) — the predicate names the kind rather than trusting every
 * writer to have kept to it.
 */
const YIELDED = sql`(${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is null)`;

/**
 * ITS CASE DECIDED, BY THE HANDS (SPEC-0005 R1c, stop 1 (d); the reading, F1):
 * a person's DECISION laid on the job's settlement — `chain_mediation_hands`,
 * kind `decision`, keyed on `chain_jobs.settlement_id`, which both `mediate`
 * writers fill (the seam's raise; `interpret.rs`'s), read under 0066's console
 * policy on the hands.
 *
 * WHY A DECISION AND NOT ANY HAND: a `mediate` yields ONLY because a hand is
 * laid (`run_mediate_job` asks `hand_against` first, `chain.rs`), and hands
 * are never removed (0063: SELECT and INSERT alone) — so "no hand laid" would
 * be empty by construction. A HOLD is a person who has taken the case up and
 * not decided: the gateway is still waiting for a person's decision (the
 * card's words, R1b), so a held case is awaiting. A decision lays its hand
 * inside its own transaction whether or not the settlement is still pending
 * (`platform`'s `decide`), so R1b's honest edge — a decision on a settlement no
 * longer pending raised no job, and its yield read as awaiting — is closed.
 */
// A FACT OF THE DESK'S, TOLD THE ENGINE (0063): whether a person's decision stands on this job's settlement. The table
// named, then aliased: in a raw `sql` template drizzle writes an aliased table as its alias alone.
const HAND = alias(chainMediationHands, "hand");
const DECIDED = sql`exists (select 1 from ${chainMediationHands} as ${sql.identifier("hand")}
  where ${HAND.tenantId} = ${chainJobs.tenantId}
    and ${HAND.settlementId} = ${chainJobs.settlementId}
    and ${HAND.kind} = 'decision')`;

/**
 * AWAITING A MEDIATOR (console chore 1, stop 1 (d); R1c's hands): a `mediate`
 * that stepped aside and on whose settlement no person's decision is laid. Its
 * KIND IS NAMED: the founder's database held an `affirm` failed with no retry
 * — a row the recovery script of 26 September planted, which no code in the
 * tree writes (`jobs::failed` always schedules; `jobs::yielded` is reached from
 * `run_mediate_job` alone) — and R1c's predicate read it as awaiting a mediator.
 */
const AWAITING = sql`(${YIELDED} and ${chainJobs.kind} = 'mediate' and not ${DECIDED})`;

/**
 * A PLATFORM SEAT'S ACT ON THE JOB (chain chore 5; 0069): `retry` or `retire`,
 * or null where none stands — `chain_job_acts` beside the job, by its key
 * `(tenant_id, job_id)`, one act per job. Read under 0069's console policy (the
 * seat) or its tenant policy. A uuid equality on the act's own key, so the read
 * meets its unique index under row security.
 */
const ACT = alias(chainJobActs, "act");
const ACT_OF = sql`(select ${ACT.act} from ${chainJobActs} as ${sql.identifier("act")}
  where ${ACT.tenantId} = ${chainJobs.tenantId} and ${ACT.jobId} = ${chainJobs.id})`;
/** The act whole, as one JSON object — who, when, why, and the job a retry made — or null. */
const ACT_ROW = sql`(select json_build_object('act', ${ACT.act}, 'byUserId', ${ACT.byUserId}, 'at', ${ACT.createdAt},
    'reason', ${ACT.reason}, 'retriedAs', ${ACT.retriedAs})
  from ${chainJobActs} as ${sql.identifier("act")} where ${ACT.tenantId} = ${chainJobs.tenantId} and ${ACT.jobId} = ${chainJobs.id})`;

/**
 * STOPPED (console chore 1, stop 1 (d); chain chore 5): failed, no retry
 * scheduled, not a `mediate`, AND NO ACT ON IT — the gateway will not try it
 * again, no mediator answers it, and no person has retried or retired it, so a
 * person has to look. An attention standing of its own: never *awaiting a
 * mediator*, never *failing*. A retired or retried job leaves it — the
 * attention set, the home card's *stopped* — and reads by its act.
 */
const stoppedWith = (act: SQL) => sql`(${YIELDED} and ${chainJobs.kind} <> 'mediate' and ${act} is null)`;
const STOPPED = stoppedWith(ACT_OF);
/**
 * THE ACT AS A JOINED COLUMN — for a read that asks many standings of every row (the counts): `chain_job_acts`
 * left-joined once by its key (`ACT_JOIN`), its `act` read as a column, rather than the subquery asked again by each
 * predicate. Measured at four thousand jobs: the counts' aggregate took 78.5 ms with the subquery asked seven times a
 * row, and 10.3 ms with the act joined once (6.6 ms before chain chore 5); the subjects' pick 5.0 ms (3.9 before).
 */
const ACT_JOINED = sql`${ACT.act}`;
const ACT_JOIN = and(eq(ACT.tenantId, chainJobs.tenantId), eq(ACT.jobId, chainJobs.id));

/**
 * OPEN (R1a; console chore 1, stop 4): queued, running, or failing with a retry
 * scheduled — the gateway's still to do. Never done, never a hand's: a stopped
 * or awaiting job is a person's, said apart. The Operators register's Jobs
 * column, an operator's *open jobs* and its Jobs card are this one count.
 */
const OPEN = sql`(${chainJobs.state} in ('queued', 'running') or (${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is not null))`;

/**
 * A JOB'S STANDING (R1b, addendum 1, N; console chore 1; chain chore 5): its act first — *retired*, *retried* — then
 * its state, the yield told apart: stopped, decided or awaiting. An act stands only on a stopped job (the doors'),
 * so it is read before the shape it was taken on.
 */
const standingWith = (act: SQL) => sql<JobStanding>`case ${act} when 'retire' then 'retired' when 'retry' then 'retried'
  else (case when ${YIELDED} and ${chainJobs.kind} <> 'mediate' then 'stopped' when ${YIELDED} then (case when ${DECIDED} then 'decided' else 'awaiting' end) else ${chainJobs.state} end) end`;
const STANDING = standingWith(ACT_OF);

/**
 * THE WORST FIRST (console chore 1, stop 1 (b); the reading, F4, F5; chain chore 5): a subject's state is the worst
 * of its steps' standings in this order, and the subjects read ranks by it — `decided` beside `done`, and after
 * `done` the two a person's act ended (chain chore 5), RANKED WITH `done`: the gateway has nothing more to do on any
 * of them. A subject whose stopped step was retried reads by its new step; one whose step was retired reads *done*
 * where everything else is, *retired* where nothing else is. ONE LIST: the SQL's rank below and the page's State
 * both read it.
 */
export const SUBJECT_STANDINGS = ["awaiting", "stopped", "failed", "running", "queued", "done", "retired", "retried"] as const;
export type SubjectStanding = (typeof SUBJECT_STANDINGS)[number];
/** The rank `done`, `decided`, `retired` and `retried` share — a subject ranked below it has a step the gateway or a person still owes. */
const SETTLED_RANK = SUBJECT_STANDINGS.indexOf("done");
/** The two ranks a person answers — ordered by the moment they stopped, oldest first (addendum 4, A2). */
const AWAITING_RANK = SUBJECT_STANDINGS.indexOf("awaiting");
const STOPPED_RANK = SUBJECT_STANDINGS.indexOf("stopped");
// The words are this file's constant list, never input — written into the statement as literals so `min()` compares
// integers. THROUGH `done` ALONE: `decided`, `retired` and `retried` take the `else`, ranked with it.
const rankWith = (act: SQL) => sql`(case ${standingWith(act)} ${sql.raw(
  SUBJECT_STANDINGS.slice(0, SETTLED_RANK + 1)
    .map((standing, rank) => `when '${standing}' then ${rank}`)
    .join(" "),
)} else ${sql.raw(String(SETTLED_RANK))} end)`;
/** NEEDS ATTENTION (console chore 1, stop 1 (b)): a step not settled — queued, running, failing, stopped or awaiting. */
const attentionWith = (act: SQL) => sql`(${rankWith(act)} < ${sql.raw(String(SETTLED_RANK))})`;

/**
 * A JOB'S SUBJECT (SPEC-0005 R1c, stop 1 (a); the reading, F6): what the job
 * is about — its settlement where it names one (`settlement_id`, filled by
 * every kind that serves a settlement, and back-filled on `settle` once the
 * worker made it), else `domain_ref`'s first part: a `tokenize`'s asset, a
 * `settle`'s order before its settlement exists, a
 * `provision_investor_account`'s participation. Text, never cast, so a
 * reference that is not a uuid compares rather than raising.
 */
const SUBJECT = sql`coalesce(${chainJobs.settlementId}::text, split_part(${chainJobs.domainRef}, ':', 1))`;
/** The jobs page's `?subject=` — the same identity the column shows, and a settlement's every job by either door. */
const ON_SUBJECT = (subject: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(subject)
    ? sql`(${chainJobs.settlementId}::text = ${subject} or split_part(${chainJobs.domainRef}, ':', 1) = ${subject})`
    : // A SUBJECT THAT IS NOT A UUID MATCHES NOTHING — never every job (the kind filter's rule).
      sql`false`;

/**
 * FAILURES, LAST 24 H (R1b; addendum 1, G): attempted within the last 24
 * hours and tried more than once — a failure retried, whatever came of it —
 * or failing now; a yield is never a failure. Two edges, said in the PR's
 * Measured: a job a dead `serve` left running and `reclaim_running` returned
 * counts (its attempt counted at its claim), and a failed job `requeue_due`
 * has made `queued` again is missed until it is claimed. The card's number
 * and the jobs page's `?failures=24h` are this one predicate.
 */
const FAILURE_24H = sql`(${chainJobs.lastAttemptAt} >= now() - interval '24 hours'
  and (${chainJobs.attempts} > 1 or (${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is not null)))`;

/**
 * A SUBJECT AS THE SUBJECTS READ COUNTS IT (console chore 1; the review, #1): its operator and its id together. Two
 * operators' jobs can share a subject's text — `chain_jobs`' idempotency key is `(kind, domain_ref)`, across tenants —
 * and the grouped read groups by both, so the counts count by both, or a cut would say fewer rows than it lists.
 */
const SUBJECT_OF_OPERATOR = sql`(${chainJobs.tenantId}, ${SUBJECT})`;

/** A job's last clock (console chore 1, stop 1 (b)): its last attempt, or its creation where none is recorded. */
const LAST_CLOCK = sql`coalesce(${chainJobs.lastAttemptAt}, ${chainJobs.createdAt})`;

/**
 * THE CHAIN'S OWN SEQUENCE (console chore 1, addendum 4, D) — the order a subject's steps happen in on the chain: an
 * asset tokenised, an investor's account provisioned; a settlement made by `settle` (or an external one recorded by
 * `ingest`), its legs affirmed, the mediator's `mediate`, the receiver's `claim`, the sender's `counter_update`, and a
 * `revert` after a rejection. Where two steps share a created clock it orders them — `settle` before `affirm` — and
 * the id only after. The table's enum lists the kinds in the order they were added, which is not this;
 * `reads.test.ts` holds this list to the enum, every kind once (rule 15).
 */
export const CHAIN_SEQUENCE = ["tokenize", "provision_investor_account", "settle", "ingest", "affirm", "mediate", "claim", "counter_update", "revert"] as const;
// The words are this file's constant list, never input — written as literals, as RANK is.
const SEQUENCE = sql`(case ${chainJobs.kind} ${sql.raw(CHAIN_SEQUENCE.map((kind, at) => `when '${kind}' then ${at}`).join(" "))} end)`;
/** A SUBJECT'S STEPS FIRST TO LAST — the created clock, the chain's sequence on a tie, then the id; newest first, the reverse. */
const FIRST_TO_LAST = [asc(chainJobs.createdAt), asc(SEQUENCE), asc(chainJobs.id)];
const NEWEST_FIRST = [desc(chainJobs.createdAt), desc(SEQUENCE), desc(chainJobs.id)];

/**
 * THE SETTLEMENT A JOB SERVES, AS AN ID (console chore 1, addendum 3, D): its `settlement_id`, or — for a kind that
 * keys on its settlement and left the column empty — `domain_ref`'s first part, where that is a uuid. Never for a
 * `tokenize`, a `settle` before its settlement exists or a `provision_investor_account`: their subjects are an asset,
 * an order and a participation (`platform`'s `subjectOf`, the same three). A first part that is no uuid is no
 * settlement — guarded, so it compares rather than raising.
 */
const SETTLEMENT_OF_JOB = sql`coalesce(${chainJobs.settlementId}, case when ${chainJobs.kind} not in ('tokenize', 'settle', 'provision_investor_account')
  and split_part(${chainJobs.domainRef}, ':', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then split_part(${chainJobs.domainRef}, ':', 1)::uuid end)`;

/**
 * THE ASSET A JOB'S SETTLEMENT NAMES (console chore 1, addendum 3, D; 0067) — the settlement's own column, never a
 * guess (ruling 30): `chain_settlements.chain_asset_id` → `chain_assets.asset_id`, the domain asset's id. The seam's
 * own two tables, read under 0067's console policy and 0065's; `platform` names the asset. Null where the job serves
 * no settlement, or its settlement is not in the reader's sight.
 *
 * THE SETTLEMENT'S ID IS WORKED OUT ONCE, BEHIND `offset 0`, BEFORE IT MEETS THE TABLE (measured at 4,000 jobs): under
 * row security Postgres applies a query's condition ahead of the policy only where every function in it is leakproof,
 * and `split_part`, the regex and the cast are not — so `s.id = ⟨the expression⟩` stayed behind the policy as a filter,
 * a scan of every settlement for every job (1.1 ms a job: 165 ms for a page of subjects, 4.5 s for a search). Fenced,
 * the join is `uuid` equality, which is leakproof, and the primary key answers it.
 */
const SETTLEMENT_ASSET = sql`(select ca.asset_id
  from (select ${SETTLEMENT_OF_JOB} as id offset 0) job
  join chain_settlements s on s.tenant_id = ${chainJobs.tenantId} and s.id = job.id
  join chain_assets ca on ca.tenant_id = s.tenant_id and ca.id = s.chain_asset_id)`;

/**
 * THE SETTLEMENTS ON THE ASSETS A NAME MATCHED (addendum 3, D): asked ONCE for the whole read — an uncorrelated list
 * the planner hashes — never a settlement's asset per job. The ids are `assets.id`s `platform` read, so the cast holds.
 * KEYED BY OPERATOR AND ID, as `SETTLEMENT_ASSET` pins its read (the review of addendum 3): `settlement_id` carries a
 * same-tenant key, but a `domain_ref` carries none, so a job whose reference names another operator's settlement
 * matches nothing — the search and the name say the same of it.
 */
const ON_SETTLEMENTS_OF = (assetIds: readonly string[]) =>
  sql`(${chainJobs.tenantId}, ${SETTLEMENT_OF_JOB}) in (select s.tenant_id, s.id from chain_settlements s
    join chain_assets ca on ca.tenant_id = s.tenant_id and ca.id = s.chain_asset_id
    where ca.asset_id = any(${sql.param([...assetIds])}::uuid[]))`;

/** A JOB AS THE CONSOLE READS IT (R1b, stop 6; R1c; console chore 1) — the columns once, for the jobs read and the subjects read alike. */
const JOB_COLUMNS = {
  id: chainJobs.id,
  tenantId: chainJobs.tenantId,
  kind: chainJobs.kind,
  domainRef: chainJobs.domainRef,
  settlementId: chainJobs.settlementId,
  subject: sql<string>`${SUBJECT}`,
  // ADDENDUM 3, D: the domain asset the job's settlement names — `platform` turns it into the name a person knows.
  settlementAssetId: sql<string | null>`${SETTLEMENT_ASSET}`,
  // THE YIELD TOLD APART (addendum 1, N; console chore 1): stopped, or with its case still with a person, or decided.
  standing: STANDING,
  attempts: chainJobs.attempts,
  lastAttemptAt: chainJobs.lastAttemptAt,
  nextAttemptAt: chainJobs.nextAttemptAt,
  lastError: chainJobs.lastError,
  createdAt: chainJobs.createdAt,
  // A PLATFORM SEAT'S ACT ON IT (chain chore 5): who, when, why, and the job a retry made — one row, as JSON, mapped.
  // NESTED, as `SUBJECT` is: drizzle strips a single-table select's own column references to bare names, and a bare
  // `"id"` inside this subquery is the act's id, not the job's — it would match nothing.
  act: sql<RawJobAct | null>`${ACT_ROW}`.mapWith((raw: RawJobAct | string | null) => jobActOf(raw)),
};

/** The act as Postgres's JSON gives it — the clock a string. */
type RawJobAct = { act: "retry" | "retire"; byUserId: string; at: string; reason: string; retriedAs: string | null };

/** The act as `JobRead` carries it, its clock a `Date` — or null where none stands. */
function jobActOf(raw: RawJobAct | string | null): JobAct | null {
  if (raw === null) return null;
  const act: RawJobAct = typeof raw === "string" ? (JSON.parse(raw) as RawJobAct) : raw;
  return { act: act.act, byUserId: act.byUserId, at: new Date(act.at), reason: act.reason, retriedAs: act.retriedAs };
}

/**
 * THE DOORS' REFUSALS (chain chore 5; 0069): the one word each door raises, by name. Anything else a door throws is a
 * fault, rethrown as it came.
 */
export const JOB_ACT_DOOR_WORDS = ["no_seat", "no_actor", "reason", "not_stopped", "already_acted", "superseded"] as const;
export type JobActDoorWord = (typeof JOB_ACT_DOOR_WORDS)[number];
export class JobActDoorRefusal extends Error {
  constructor(readonly word: JobActDoorWord) {
    super(`the door refused: ${word}`);
    this.name = "JobActDoorRefusal";
  }
}
/** A door's refusal as its word, or the error as it came. Postgres's message is the word itself (`RAISE EXCEPTION 'no_seat'`). */
function doorRefusalOf(cause: unknown): unknown {
  const message = (cause as { cause?: { message?: string }; message?: string })?.cause?.message ?? (cause as { message?: string })?.message;
  return typeof message === "string" && (JOB_ACT_DOOR_WORDS as readonly string[]).includes(message) ? new JobActDoorRefusal(message as JobActDoorWord) : cause;
}

/**
 * THE JOBS PAGE'S FILTER AS CONDITIONS (R1b, stop 6; addendum 1, G; R1c;
 * console chore 1) — an operator, a kind, the 24 hours' failures, a subject, a
 * standing; one text for the jobs read, the counts and the subjects read.
 */
function jobsWhere(filter: JobsFilter): SQL | undefined {
  const conditions: SQL[] = [];
  if (filter.tenantId !== undefined) conditions.push(eq(chainJobs.tenantId, filter.tenantId));
  // A KIND THE TABLE DOES NOT DECLARE MATCHES NOTHING — never every job.
  if (filter.kind !== undefined) conditions.push(CHAIN_JOB_KINDS.includes(filter.kind) ? sql`${chainJobs.kind} = ${filter.kind}` : sql`false`);
  if (filter.failures24h) conditions.push(FAILURE_24H);
  if (filter.subject !== undefined) conditions.push(ON_SUBJECT(filter.subject));
  // THE SEARCH (addendum 1, D): by the subject's own id — `starts_with`, so a `%` or `_` in it is a character, never a
  // pattern — or by the assets a name matched: the subject of a `tokenize`, and (addendum 3, D; 0067) the asset a
  // settlement names, so a name finds that asset's settlements too. The ids travel as ONE array parameter (the review,
  // #10): a short name on a large platform matches many assets, and one parameter each would meet Postgres's limit.
  if (filter.search !== undefined) {
    const byId = sql`starts_with(lower(${SUBJECT}), lower(${filter.search.text}))`;
    const ids = sql`${sql.param([...filter.search.assetIds])}::text[]`;
    conditions.push(filter.search.assetIds.length === 0 ? byId : sql`(${byId} or ${SUBJECT} = any(${ids}) or ${ON_SETTLEMENTS_OF(filter.search.assetIds)})`);
  }
  switch (filter.standing) {
    case "queued":
    case "running":
    case "done":
      conditions.push(eq(chainJobs.state, filter.standing));
      break;
    case "failed":
      // FAILING: a retry scheduled. A yield is not a failing job.
      conditions.push(sql`(${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is not null)`);
      break;
    case "awaiting":
      conditions.push(AWAITING);
      break;
    case "stopped":
      conditions.push(STOPPED);
      break;
    // CHAIN CHORE 5: a job a platform seat retired, or retried as a new row — by its act.
    case "retired":
      conditions.push(sql`${ACT_OF} = 'retire'`);
      break;
    case "retried":
      conditions.push(sql`${ACT_OF} = 'retry'`);
      break;
    default:
      break;
  }
  return conditions.length === 0 ? undefined : and(...conditions);
}

export class ChainSeam {
  /* NO CONSTRUCTOR PARAMETER — the wire protocol retired (#105).
   *
   * `ChainSeam` took a `Sidecar` because `serviceHealth()` dialled it. Nothing
   * dials anything now: commands enqueue, reads answer from Postgres, and what
   * the service observes it will WRITE (issue #108). A parameter kept for a
   * caller that no longer exists is a dependency the type system still enforces
   * on everyone. */

  // ── Commands ────────────────────────────────────────────────────────────

  /**
   * C24/C25 — ask for an asset to be tokenized.
   *
   * Refuses `UnknownAsset` (no such asset in this tenant), `AlreadyTokenized`
   * (C11), `SupplyNotPositive`, and `SupplyAboveCeiling` naming the ceiling
   * (C13). Otherwise enqueues and returns.
   *
   * IT DOES NOT CREATE THE `chain_assets` ROW. The service does that when it
   * first processes the job, minting the stable id and the neutral code before
   * any chain contact — which is what makes an interrupted burst resumable
   * rather than restartable (C10). The app holds no INSERT there, and that is
   * the ruling, not an omission.
   */
  async tokenize(
    ref: AssetRef,
    supply: bigint,
    /**
     * The asset's issuing entity — C16's anchor, and the key the service will
     * derive the issuer's confidential account from.
     *
     * NOT A PARAMETER THE CALLER INVENTS. It is the entity that owns this asset,
     * resolved from the asset inside the tenant, and the action that calls this
     * resolves it that way rather than reading a form field: an entity id taken
     * from user input would let a caller name ANOTHER tenant's entity and land
     * two tenants on one derived issuer account — which is precisely the defect
     * this parameter exists to close (#111).
     */
    legalEntityId: string,
  ): Promise<CommandResult> {
    // Ordered so the refusal names the most fundamental problem first: a
    // ceiling complaint about a supply of zero would answer the wrong question.
    if (supply <= 0n) {
      return refuse("SupplyNotPositive", `supply must be positive, got ${supply}`);
    }

    if (supply > SUPPLY_CEILING) {
      // The refusal NAMES THE CEILING (C13), because "too large" sends an
      // operator to guess and "above 100,000,000" sends them to a decision.
      return refuse(
        "SupplyAboveCeiling",
        `supply ${supply} is above the ceiling of ${SUPPLY_CEILING} tokens per asset`,
      );
    }

    return withTenant(ref.tenantId, async (tx) => {
      const [existing] = await tx
        .select({ id: chainAssets.id })
        .from(chainAssets)
        .where(eq(chainAssets.assetId, ref.assetId))
        .limit(1);

      if (existing) {
        return refuse("AlreadyTokenized", `asset ${ref.assetId} already has a chain asset`);
      }

      // THE SUPPLY TRAVELS WITH THE INTENT. It was validated above and then
      // dropped: `enqueue` took no parameters, so the row carried a reference
      // and nothing else, and the worker refused it with "job has no supply in
      // params". CI was green over that hand-off because the only contract test
      // pointed at `Sidecar.submit` — the channel nothing uses (#105).
      // THE WHOLE INTENT, NOT HALF OF IT — the third time this law has been
      // paid for, and the ruling on #111 names it as such.
      //
      //   1. `enqueue` took no params at all; the supply was validated and
      //      dropped, and the worker refused with "job has no supply".
      //   2. The supply arrived as a JSON number and the worker read it with
      //      `as_i64()`, which returns `None` for a string.
      //   3. This one. The entity never travelled, so the service could not
      //      know it — and could therefore neither anchor the issuer account to
      //      it (C16) nor record the row whose `legal_entity_id` is NOT NULL.
      //
      // The service cannot look it up: C21 grants the chain role nothing on
      // `assets`. A queue row is the only channel between the app that knows
      // and the worker that acts, so a row carrying less than the whole intent
      // is a command the worker cannot execute.
      return this.enqueue(tx, ref.tenantId, "tokenize", domainRefOf(ref), {
        supply: supply.toString(),
        legalEntityId,
      });
    });
  }

  /**
   * C7/C24 — ask for an investor's confidential account to be provisioned.
   *
   * One account per participation. A repeat converges on the queued job; a
   * participation that already HAS an account still converges, because the
   * unique index on `chain_investor_accounts.participation_id` is what makes a
   * second account impossible and the job is idempotent besides.
   */
  async provisionInvestorAccount(ref: ParticipationRef): Promise<CommandResult> {
    return withTenant(ref.tenantId, async (tx) =>
      this.enqueue(tx, ref.tenantId, "provision_investor_account", domainRefOf(ref)),
    );
  }

  /**
   * C24/C32/C18/C33 — ask for an accepted order to be settled on-chain.
   *
   * "An accepted order raises exactly one settlement, idempotent on the order
   * reference" (C32). The idempotency is the enqueue's — `on conflict do
   * nothing` on `(kind, domain_ref)` — so two raises converge on ONE job, and
   * the service's own `on conflict` on `chain_settlements.order_id` converges on
   * one row even if two workers somehow both ran.
   *
   * # Single-leg domain on a plural schema (C18 the table, C33 the constraint)
   *
   * `chain_settlement_legs` models the general case because the chain permits
   * ten, and a one-leg assumption baked into column shapes is a migration
   * waiting to happen. The CONSTRAINT lives here instead: this slice creates
   * exactly one leg, issuer to investor, and anything else is refused
   * `MultiLegNotSupported` rather than silently truncated or half-built.
   *
   * # The interlock (architect ruling, 26 Aug)
   *
   * A settlement moves tokens of an asset that must already be on chain, so the
   * precondition is a COMPLETE chain half: `burst_state = 'complete'` with an
   * `on_chain_asset_id`. Absent that, this refuses `AssetNotOnChain` and
   * enqueues nothing — the order stays accepted, and C32's idempotency makes a
   * later re-raise safe by construction.
   *
   * The asset is passed in rather than looked up: `orders` and `offerings` are
   * `platform`'s, and this module may not read them. Same boundary that makes
   * `domainSupply` and `legalEntityId` parameters.
   */
  async settle(ref: OrderRef, intent: SettlementIntent): Promise<CommandResult> {
    // ORDERED SO THE REFUSAL NAMES THE MOST FUNDAMENTAL PROBLEM FIRST. A
    // multi-leg complaint about an asset that is not on chain answers the
    // wrong question.
    //
    // A REFUSING VERDICT FIRST OF ALL — R-14 (chain chore 4, ruling 9.1). A
    // rejected order raises no settlement, and a settlement born with a verdict
    // is born cleared: an intent carrying a refusing one is not a command
    // anyone should write, whatever its legs, so it is refused here, before the
    // job exists for the gateway's own door (`settle_verdict`) to fail. The
    // seam reads the outcome's NAME, as the intent carries it; it never opens
    // the verdict (C28).
    if (intent.verdict?.outcome === "rejected") {
      return refuse("RefusingVerdict", "a rejected order raises no settlement — a settlement born with a verdict is born cleared");
    }
    if (intent.legs.length !== 1) {
      return refuse(
        "MultiLegNotSupported",
        `this slice settles exactly one leg, issuer to investor; got ${intent.legs.length}`,
      );
    }

    // A PLATFORM LEG CARRIES TOKENS, and this is the seam's half of a pair with
    // `chain_settlement_legs_amount_non_negative`. The table permits zero so an
    // EXTERNAL settlement can be recorded exactly as the chain holds it; a
    // settlement we RAISE for nothing is a mistake, and it is refused here where
    // the caller can see it rather than as a constraint violation inside the
    // sidecar after the job is already queued.
    const first = intent.legs[0]!;
    if (first.tokens <= 0n) {
      return refuse(
        "LegNotPositive",
        `a settlement leg must move at least one token, got ${first.tokens}`,
      );
    }

    return withTenant(ref.tenantId, async (tx) => {
      // READ IN THIS TRANSACTION, the one the enqueue below writes in (desk chore 10, addendum 1, A).
      const chainAsset = await chainHalfOf(tx, intent.assetId);

      // THE INTERLOCK. Both halves checked, not just the row's existence: a
      // burst that reached `registering` has a row and no asset on chain, and
      // settling into it would be settling into nothing. One text with the
      // publication's question (`isOnChain`, desk chore 10).
      if (!isOnChain(chainAsset)) {
        return refuse(
          "AssetNotOnChain",
          `asset ${intent.assetId} has no completed chain half ` +
            `(burst ${chainAsset?.burstState ?? "never started"}); the order stays accepted ` +
            `and this raise can be repeated once the burst completes`,
        );
      }

      // THE WHOLE INTENT (#111's law, third time it has been paid for). The
      // service cannot look any of this up: C21 grants it nothing on `orders`,
      // `offerings` or `participations`.
      const leg = intent.legs[0]!;
      return this.enqueue(tx, ref.tenantId, "settle", domainRefOf(ref), {
        assetId: intent.assetId,
        // THE SENDER (F2). The service resolves the issuer's account by entity,
        // not by tenant — a tenant-wide lookup returns an arbitrary issuer where
        // there are several, and the settlement is then signed by the wrong one.
        legalEntityId: intent.legalEntityId,
        participationId: leg.participationId,
        tokens: leg.tokens.toString(),
        // THE ORDER'S VERDICT (chain chore 1, R-10), by reference and by its
        // named letter — ruling 26: never a bare boolean. The worker writes
        // both onto the settlement as it is born, where the FK judges them.
        //
        // BOTH KEYS OR NEITHER (SPEC-0005 W1) — the gateway's own rule, in
        // `settle_verdict` (services/chain/gateway/src/chain.rs):
        //
        //     match (has("verdictId"), has("outcome")) {
        //         (false, false) => Ok(None),
        //         (true, true) => { … Ok(Some((verdict, outcome.allowed()))) }
        //         _ => anyhow::bail!("a settle job's params carry half a verdict — …"),
        //     }
        //
        // A REFERRED order carries neither, so its settlement is born with no
        // verdict and nothing can sign it until a person decides.
        ...(intent.verdict ? { verdictId: intent.verdict.verdictId, outcome: intent.verdict.outcome } : {}),
      });
    });
  }

  /**
   * C24/C34 — ask the mediator to affirm a settlement against a persisted verdict.
   *
   * THE VERDICT REFERENCE IS PASSED, NOT READ (C28). This method does not open
   * the verdict, does not check what it decided, and has no opinion about
   * whether it permits the settlement. C34's structural rule — no verdict row,
   * no signature — is enforced by the settlement's own FK to `verdicts` and by
   * the service that signs, not by an eligibility question asked here. The one
   * thing checked is that the settlement exists in this tenant.
   */
  async mediate(
    ref: SettlementRef,
    verdict: VerdictRef,
    outcome: VerdictOutcome,
  ): Promise<CommandResult> {
    return withTenant(ref.tenantId, async (tx) => {
      const [settlement] = await tx
        .select({ id: chainSettlements.id })
        .from(chainSettlements)
        .where(eq(chainSettlements.id, ref.settlementId))
        .limit(1);

      if (!settlement) {
        // `chain_settlements` is this module's OWN table, so unlike the domain
        // references above this one can be, and is, checked here.
        return refuse("UnknownSettlement", `no settlement ${ref.settlementId} in this tenant`);
      }

      // The verdict reference travels in the job's domain_ref alongside the
      // settlement so the service can find both without asking the seam again.
      // Composed rather than nested: `unique(kind, domain_ref)` then makes
      // "mediate this settlement with this verdict" the idempotency key, which
      // is what C24 means by the reference BEING the key.
      // THE OUTCOME TRAVELS AS A NAMED VALUE — ruling 26, and ruling 13's law
      // that the outbox carries the WHOLE intent. Never a bare boolean: `true`
      // in a params blob reads the same whether it meant "approved", "the caller
      // defaulted it", or "somebody flipped a flag".
      //
      // AUTHORED, NOT TRUSTED. The caller is `platform` — the only rank that may
      // read both `compliance` and `chain` — and what it writes here is checked
      // at the gate by `chain_settlements_tenant_verdict_fk`, which now carries
      // the outcome as its third column. A job claiming "approved" against a
      // verdict that refused cannot be recorded, so it cannot be signed.
      const ref_ = `${domainRefOf(ref)}:${verdict.verdictId}`;
      // AND THE SETTLEMENT IN ITS OWN COLUMN — P34's web half. The reader's
      // lookup is `chain_jobs.settlement_id`; a mediate that left it null could
      // be found only by parsing `domain_ref`, which is a second door nobody
      // built. `mediate` can fill it because the settlement already exists (it
      // was checked two statements up); `settle` cannot — its settlement is
      // created by the worker, and the worker back-fills that column itself.
      return this.enqueue(
        tx,
        ref.tenantId,
        "mediate",
        ref_,
        { verdictId: verdict.verdictId, outcome },
        ref.settlementId,
      );
    });
  }

  /**
   * A PERSON'S HAND ON A SETTLEMENT — chain chore 4, rulings 9.2 and 9.5.
   *
   * The one fact the desk tells the engine: a person has taken this settlement
   * up — a hold until a time, or a decision naming the verdict they recorded —
   * so the interpreter raises no `mediate` of its own for it, ever (ruling 9.3:
   * a laid hand is final).
   *
   * TAKES THE ACT'S TRANSACTION, as `enqueue` does: the hand and the desk's own
   * row (a hold, a decision) land together or not at all. `withTenant` is
   * `db.transaction` with the tenant set (`db/index.ts` 227–230), and drizzle
   * rolls the transaction back when its callback throws — so an act that
   * refuses after this call, inside the same callback, takes the hand with it.
   *
   * A TRANSACTION HANDLE IS NOT A REMOTE CALL'S SHAPE (`modules/README.md`
   * rule 3), so this bends it, as the ledger's `recordEventIn` does; both are
   * on ADR-0009's deferred register (R1c). At the chain module's extraction
   * (ADR-0002, ADR-0007) the hand becomes an outbox row the desk's act writes
   * in its own transaction, drained into the Rust service as `chain_jobs` is.
   *
   * IN ORDER:
   *   1. THE SETTLEMENT'S LOCK, the first statement, held to the act's commit:
   *      `pg_advisory_xact_lock` on the settlement id's text. The interpreter
   *      takes the same lock at its raise, so the hand and the raise are never
   *      both born: whichever side commits first, the other reads after it. A
   *      function on a key, not a row lock — it needs no table privilege, which
   *      matters, because the app holds SELECT alone on `chain_settlements` and
   *      `for update` is closed to it.
   *   2. The settlement, under the tenant, as `mediate` reads it — with its
   *      verdict. None: `UnknownSettlement`.
   *   3. THE ENGINE'S JOB, where the settlement carries a verdict: a live
   *      `mediate` under `<settlement>:<verdict>` — `mediateJobFor`'s
   *      reference, read in this transaction — refuses `EngineMediating`. Live
   *      is not failed: a `queued` or `running` job is under way, and a `done`
   *      one has landed, its state to follow the watcher; a `failed` one was no
   *      answer, and a person's hand is right there (addendum 1, I). A
   *      settlement with no verdict, a referred one, checks nothing (Q9).
   *   4. The hand, returning its id.
   *
   * THE SEAM ASKS ONLY WHAT ITS OWN TABLES SAY (C28): whether a person may act
   * at all is `platform`'s `gateOf`; the seam asks whether the engine already
   * has the settlement, which is a fact of the outbox.
   */
  async layHand(tx: TenantTx, ref: SettlementRef, hand: MediationHand): Promise<LaidHand> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ref.settlementId}::uuid::text, 0))`);
    const [settlement] = await tx
      .select({ id: chainSettlements.id, verdictId: chainSettlements.verdictId })
      .from(chainSettlements)
      .where(eq(chainSettlements.id, ref.settlementId))
      .limit(1);
    if (!settlement) return refuse("UnknownSettlement", `no settlement ${ref.settlementId} in this tenant`);
    if (settlement.verdictId !== null) {
      const [live] = await tx
        .select({ id: chainJobs.id })
        .from(chainJobs)
        .where(
          and(
            eq(chainJobs.kind, "mediate"),
            eq(chainJobs.domainRef, `${domainRefOf(ref)}:${settlement.verdictId}`),
            ne(chainJobs.state, "failed"),
          ),
        )
        .limit(1);
      if (live) return refuse("EngineMediating", "the engine's affirmation is in flight");
    }
    const [laid] = await tx
      .insert(chainMediationHands)
      .values({
        tenantId: ref.tenantId,
        settlementId: ref.settlementId,
        kind: hand.kind,
        verdictId: hand.kind === "decision" ? hand.verdictId : null,
        until: hand.kind === "hold" ? hand.until : null,
        // WHOSE (R2b): a person's seat and person, or an agent's name — `chain_mediation_hands_whose` binds them.
        seatId: "seatId" in hand ? hand.seatId : null,
        userId: "userId" in hand ? hand.userId : null,
        agent: "agent" in hand ? hand.agent : null,
      })
      .returning({ id: chainMediationHands.id });
    if (!laid) throw new Error(`the hand on settlement ${ref.settlementId} wrote no row`);
    return { outcome: "laid", handId: laid.id };
  }

  /**
   * THE HANDS ON ONE SETTLEMENT, AS THEIR ROWS STAND (SPEC-0005 R2b) — every hand, a person's or an agent's, a hold
   * lapsed or live or a decision, oldest first. A REPORT of this table and nothing more: whether a hand keeps an author
   * off the case is `platform`'s rule (the agent's `touched`), as whether a person may act is (C28).
   *
   * IN THE CALLER'S TRANSACTION, as `layHand` is. With `{ lock: true }` the settlement's lock is taken first — the same
   * `pg_advisory_xact_lock` `layHand` and the interpreter take, re-entrant within the transaction — so the answer is
   * read under it and holds to the caller's commit: a hand another transaction lays after this read waits for this
   * one, and one it laid before is seen. Without, it is a plain read: an early look, never the authority.
   */
  async handsOn(tx: TenantTx, ref: SettlementRef, options: { lock?: boolean } = {}): Promise<readonly HandView[]> {
    if (options.lock) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ref.settlementId}::uuid::text, 0))`);
    return tx
      .select({
        kind: chainMediationHands.kind,
        until: chainMediationHands.until,
        verdictId: chainMediationHands.verdictId,
        userId: chainMediationHands.userId,
        agent: chainMediationHands.agent,
        laidAt: chainMediationHands.laidAt,
      })
      .from(chainMediationHands)
      .where(and(eq(chainMediationHands.tenantId, ref.tenantId), eq(chainMediationHands.settlementId, ref.settlementId)))
      .orderBy(asc(chainMediationHands.laidAt), asc(chainMediationHands.id));
  }

  // ── Reads — Postgres only ───────────────────────────────────────────────

  /**
   * Every chain asset in a tenant, keyed by domain asset id.
   *
   * The list form of `chainAssetFor`, because the issuance screen renders many
   * assets and asking per row would be N queries for one page. Reads Postgres
   * only, like every read here — it shows what the WATCHER wrote (C23, C25),
   * never what a chain says right now.
   */
  async chainAssetsByAsset(tenantId: string): Promise<Map<string, ChainAssetView>> {
    return withTenant(tenantId, async (tx) => {
      const rows = await tx
        .select({
          assetId: chainAssets.assetId,
          id: chainAssets.id,
          code: chainAssets.code,
          onChainAssetId: chainAssets.onChainAssetId,
          supply: chainAssets.supply,
          chainTotalSupply: chainAssets.chainTotalSupply,
          maxSeats: chainAssets.maxSeats,
          decimals: chainAssets.decimals,
          burstState: chainAssets.burstState,
          completedAt: chainAssets.completedAt,
        })
        .from(chainAssets);

      return new Map(rows.map(({ assetId, ...view }) => [assetId, view]));
    });
  }

  /**
   * Everything the panel shows about one asset — C48.
   *
   * POSTGRES ONLY, and that is the criterion rather than an optimisation: a
   * panel that dialled the service would fail to render when the service was
   * down, which is precisely the moment an operator opens it. What the service
   * knows and cannot write down comes back as null, and the panel says so.
   */
  async chainPanelFor(
    ref: AssetRef,
    domainSupply: bigint,
    /**
     * The asset's issuing entity. Passed in rather than looked up, because
     * `assets` belongs to `platform` and this module may not read it — the same
     * boundary that makes `domainSupply` a parameter.
     */
    legalEntityId: string,
    /**
     * The orders this asset's offerings have produced — PR 7b.
     *
     * Supplied rather than resolved for the same reason `legalEntityId` is:
     * `orders` and `offerings` belong to `platform`, and this module may not
     * read them. An empty list means the asset has no orders, which is a
     * different fact from "no settlements" and reads the same on screen only
     * because both are honestly empty.
     */
    orderIds: readonly string[] = [],
  ): Promise<ChainPanelView | null> {
    const identity = await this.chainAssetFor(ref);
    if (!identity) return null;

    const [evidence, issuerKeys, settlements, seats, health] = await Promise.all([
      withTenant(ref.tenantId, async (tx) => {
        const rows = await tx
          .select({
            step: chainEvidence.step,
            extrinsicHash: chainEvidence.extrinsicHash,
            blockNumber: chainEvidence.blockNumber,
            blockHash: chainEvidence.blockHash,
            events: chainEvidence.events,
            observedAt: chainEvidence.observedAt,
          })
          .from(chainEvidence)
          .where(eq(chainEvidence.chainAssetId, identity.id))
          // OLDEST FIRST. The burst is a sequence and the panel is its record;
          // newest-first would show the mint above the registration that made it
          // possible.
          .orderBy(asc(chainEvidence.blockNumber));

        // THE LATEST ROW PER STEP, and the first observation beside it — the
        // one fold both evidence reads share (`latestPerStep`).
        return latestPerStep(rows);
      }),
      withTenant(ref.tenantId, async (tx) => {
        const [row] = await tx
          .select({
            accountKey: chainIssuerAccounts.accountPublicKey,
            encryptionKey: chainIssuerAccounts.encryptionPublicKey,
          })
          .from(chainIssuerAccounts)
          // SCOPED TO THE ISSUING ENTITY (C16), not "the first row in this
          // tenant". The unscoped `limit(1)` was a latent bug: a tenant with two
          // issuers would have shown one asset the other's keys, confidently.
          .where(eq(chainIssuerAccounts.legalEntityId, legalEntityId))
          .limit(1);
        return row
          ? {
              accountKey: `0x${row.accountKey.toString("hex")}`,
              encryptionKey: `0x${row.encryptionKey.toString("hex")}`,
            }
          : null;
      }),
      withTenant(ref.tenantId, async (tx) => {
        if (orderIds.length === 0) return [];
        const rows = await tx
          .select({
            id: chainSettlements.id,
            orderId: chainSettlements.orderId,
            domainState: chainSettlements.domainState,
            settlementRef: chainSettlements.settlementRef,
            createdAt: chainSettlements.createdAt,
          })
          .from(chainSettlements)
          .where(inArray(chainSettlements.orderId, [...orderIds]))
          .orderBy(asc(chainSettlements.createdAt));
        // OURS GET THE CHAIN'S OWN STATE TOO — ruling 48. Founder decision 1 is
        // about the settlements WE raise: the operator window gains its quiet
        // cleared mark when 03 lands after the claim, and this section showed
        // `domainState` alone. Same read as the strangers' section, one home.
        const byRef = await latestChainStatusByRef(tx);
        return rows.map((r) => ({
          id: r.id,
          orderId: r.orderId!,
          domainState: r.domainState as SettlementSummary["domainState"],
          settlementRef: r.settlementRef ? `0x${r.settlementRef.toString("hex")}` : null,
          createdAt: r.createdAt,
          chainStatus: r.settlementRef
            ? (byRef.get(r.settlementRef.toString("hex")) ?? null)
            : null,
        }));
      }),
      withTenant(ref.tenantId, async (tx) => {
        const rows = await tx
          .select({
            seatIndex: chainAssetSeats.seatIndex,
            accountKey: chainAssetSeats.accountKey,
            encryptionKey: chainAssetSeats.encryptionKey,
            isMediator: chainAssetSeats.isMediator,
            isAuditor: chainAssetSeats.isAuditor,
          })
          .from(chainAssetSeats)
          .where(eq(chainAssetSeats.chainAssetId, identity.id))
          .orderBy(asc(chainAssetSeats.seatIndex));

        return rows.map(
          (r): SeatView => ({
            seatIndex: r.seatIndex,
            accountKey: r.accountKey ? `0x${r.accountKey.toString("hex")}` : null,
            encryptionKey: `0x${r.encryptionKey.toString("hex")}`,
            isMediator: r.isMediator,
            isAuditor: r.isAuditor,
          }),
        );
      }),
      this.serviceHealth(ref.tenantId),
    ]);

    return {
      identity,
      domainSupply,
      // THE CHAIN'S OWN NUMBER (#108) — read back after the mint, never derived
      // from what was requested. Null until the readback has run, which the
      // panel renders as "not yet confirmed" rather than as agreement.
      chainReportedSupply: identity.chainTotalSupply,
      evidence,
      settlements,
      issuerKeys,
      seats,
      maxSeats: identity.maxSeats,
      health,
    };
  }

  /** C24/C10's read side: the chain identity of a domain asset, or null. */
  async chainAssetFor(ref: AssetRef): Promise<ChainAssetView | null> {
    return withTenant(ref.tenantId, async (tx) => {
      const [row] = await tx
        .select({
          id: chainAssets.id,
          code: chainAssets.code,
          onChainAssetId: chainAssets.onChainAssetId,
          supply: chainAssets.supply,
          chainTotalSupply: chainAssets.chainTotalSupply,
          maxSeats: chainAssets.maxSeats,
          decimals: chainAssets.decimals,
          burstState: chainAssets.burstState,
          completedAt: chainAssets.completedAt,
        })
        .from(chainAssets)
        .where(eq(chainAssets.assetId, ref.assetId))
        .limit(1);

      return row ?? null;
    });
  }

  /**
   * IS THIS ASSET ON CHAIN, AS THE INTERLOCK ASKS IT? (desk chore 10, stops 1–3; ruling 3.1) — `settle`'s own
   * predicate (`isOnChain`), asked at publication: `publishOffering` refuses a draft on an asset where this is false,
   * and the publish page says why in place of its form. Under the tenant, so another tenant's asset is not on chain
   * here. The desk's word for the card, *tokenised* (`isTokenised`, a row with an id), is not this question: between
   * `create_asset` and the mint the card shows the asset's number while publication still refuses.
   */
  async assetOnChain(ref: AssetRef): Promise<boolean> {
    return withTenant(ref.tenantId, async (tx) => isOnChain(await chainHalfOf(tx, ref.assetId)));
  }

  /** What became of an order on-chain, or null if nothing has been raised. */
  async settlementFor(ref: OrderRef): Promise<SettlementView | null> {
    return withTenant(ref.tenantId, async (tx) => {
      const [row] = await tx
        .select({
          id: chainSettlements.id,
          origin: chainSettlements.origin,
          domainState: chainSettlements.domainState,
          verdictId: chainSettlements.verdictId,
          createdAt: chainSettlements.createdAt,
          settledAt: chainSettlements.settledAt,
          rejectedAt: chainSettlements.rejectedAt,
          revertedAt: chainSettlements.revertedAt,
        })
        .from(chainSettlements)
        .where(eq(chainSettlements.orderId, ref.orderId))
        .limit(1);

      return row ?? null;
    });
  }

  /**
   * SETTLEMENT STATE FOR ORDERS THE CALLER ALREADY HOLDS — C52's input.
   *
   * Batched because the alternative is one query per order on a page that lists
   * several, and an N+1 on an investor's own screen is a cost paid by the
   * person least able to explain it.
   *
   * # The caller supplies the scope, and that is safe HERE for one reason
   *
   * `orderIds` are ids the caller has ALREADY read under its own authority —
   * on the investor surface, their own rows admitted by `orders_participant_read`
   * with no tenant context anywhere. This read does not widen that: it answers
   * only about ids handed to it, so it can reveal nothing the caller could not
   * already name. It is emphatically NOT a lookup by an id from a URL or a form.
   *
   * An empty list short-circuits rather than issuing `in ()`, which some drivers
   * render as a match-nothing and others as a syntax error.
   */
  async settlementStatesFor(
    tenantId: string,
    orderIds: readonly string[],
  ): Promise<Map<string, SettlementState>> {
    if (orderIds.length === 0) return new Map();
    return withTenant(tenantId, async (tx) => {
      const rows = await tx
        .select({
          orderId: chainSettlements.orderId,
          domainState: chainSettlements.domainState,
        })
        .from(chainSettlements)
        .where(inArray(chainSettlements.orderId, [...orderIds]));

      const byOrder = new Map<string, SettlementState>();
      for (const row of rows) {
        // `order_id` is nullable in the table (external settlements carry
        // none), so the type is nullable even though this filter cannot return
        // one — narrowed rather than asserted.
        if (row.orderId) byOrder.set(row.orderId, row.domainState);
      }
      return byOrder;
    });
  }

  /**
   * C19 — holdings DERIVED from the append-only projection, never stored.
   *
   * `sum(delta)` over the events, grouped by chain asset.
   *
   * IT JOINS THROUGH THE ACCOUNT, and that is the projection's shape rather
   * than an indirection worth removing. `chain_holdings_events` is keyed on
   * `account_public_key`, because the chain's holdings are facts about ACCOUNTS
   * — the watcher writes what it observed on-chain and the chain has never
   * heard of a participation. `chain_investor_accounts` is what maps one to the
   * other, and it is the one place that mapping exists.
   *
   * So a participation with no provisioned account yields no positions, which
   * is correct and not an empty result standing in for an error: it has no
   * account, therefore it holds nothing.
   *
   * An account that received and sent everything back appears with `tokens: 0n`
   * and a non-zero `eventCount`, deliberately distinguishable from one that
   * never held anything and does not appear at all.
   *
   * IT CARRIES THE DOMAIN ASSET'S ID AND NOT ITS NAME (PR 11, item 3): the
   * name is in `assets`, `platform`'s table, which this module may not read
   * (rule 2; the boundaries guard reads this file's imports). `platform`
   * composes the two — `listOwnHoldings` — as it composes the queue's grounds.
   */
  async holdingsFor(ref: ParticipationRef): Promise<HoldingsView> {
    const positions = await withTenant(ref.tenantId, async (tx) => {
      const rows = await tx
        .select({
          chainAssetId: chainHoldingsEvents.chainAssetId,
          assetId: chainAssets.assetId,
          code: chainAssets.code,
          // `sum` over bigint returns numeric, which the driver hands back as a
          // string — parsed with BigInt, never Number. A token count above
          // 2^53 would be silently wrong through Number, and the ceiling is
          // 10^8 today only because a product rule says so.
          tokens: sql<string>`coalesce(sum(${chainHoldingsEvents.delta}), 0)`,
          eventCount: sql<string>`count(*)`,
        })
        .from(chainHoldingsEvents)
        .innerJoin(chainAssets, eq(chainAssets.id, chainHoldingsEvents.chainAssetId))
        .innerJoin(
          chainInvestorAccounts,
          eq(chainInvestorAccounts.accountPublicKey, chainHoldingsEvents.accountPublicKey),
        )
        .where(eq(chainInvestorAccounts.participationId, ref.participationId))
        .groupBy(chainHoldingsEvents.chainAssetId, chainAssets.assetId, chainAssets.code);

      return rows.map(
        (r): HoldingPosition => ({
          chainAssetId: r.chainAssetId,
          assetId: r.assetId,
          code: r.code,
          tokens: BigInt(r.tokens),
          eventCount: Number.parseInt(r.eventCount, 10),
        }),
      );
    });

    return { participationId: ref.participationId, positions };
  }

  /**
   * The system row — queue facts from Postgres, sidecar facts from the sidecar.
   *
   * THE ONE PLACE A FAULT REACHES A CALLER. The queue numbers are reported even
   * when the sidecar is unreachable, because "40 queued and the sidecar is down"
   * is the sentence an operator needs and either half alone is not.
   */
  /**
   * INGESTED SETTLEMENTS AWAITING A VERDICT — C36a, R2's first half.
   *
   * Strangers' settlements in our assets that the ingest recorded and nothing
   * has judged yet. `platform` reads this to do the judging, because R2's
   * decision needs both what this module knows — which parties resolve to
   * accounts we provisioned — and what `compliance` knows about standing, and
   * only rank 3 may hold both.
   *
   * # This is a report, not a decision
   *
   * The chain module cannot make R2's call and must not appear to. It states
   * facts; the refusal is a persisted verdict followed by `mediate` with
   * `outcome: "rejected"` — ruling 26's mechanism, the SAME oath for a
   * stranger's settlement as for one of our own.
   *
   * `allPartiesKnown` is deliberately NOT "has standing". A party can resolve to
   * a participation we provisioned and still fail every eligibility question
   * there is. Answering the second half here would be `chain` holding policy,
   * which C28 forbids.
   *
   * # Awaiting means unjudged, not "pending"
   *
   * Keyed on `verdict_id is null` rather than on domain state: a settlement can
   * be judged and still be pending, and one already rejected has been judged.
   * The question is "has anything decided", and only the verdict answers it.
   */
  async ingestedAwaitingVerdict(tenantId: string): Promise<readonly IngestedSettlementView[]> {
    return withTenant(tenantId, async (tx) => {
      const rows = await tx
        .select({
          id: chainSettlements.id,
          settlementRef: chainSettlements.settlementRef,
          assetId: chainAssets.assetId,
          createdAt: chainSettlements.createdAt,
          ingestDisposition: chainSettlements.ingestDisposition,
          legId: chainSettlementLegs.legId,
          amount: chainSettlementLegs.amount,
          senderKey: chainSettlementLegs.senderAccountKey,
          receiverKey: chainSettlementLegs.receiverAccountKey,
        })
        .from(chainSettlements)
        // THE SETTLEMENT'S OWN ASSET — ruling 30. This is the join that used to
        // be written on tenant alone, three times, and misattributed everything
        // downstream of it whenever a tenant held more than one asset.
        .innerJoin(
          chainAssets,
          and(
            eq(chainAssets.tenantId, chainSettlements.tenantId),
            eq(chainAssets.id, chainSettlements.chainAssetId),
          ),
        )
        // LEFT, so a settlement whose legs the ingest has not filled yet still
        // appears — awaiting a verdict and awaiting its legs are different
        // waits, and a caller must be able to tell them apart.
        .leftJoin(
          chainSettlementLegs,
          and(
            eq(chainSettlementLegs.tenantId, chainSettlements.tenantId),
            eq(chainSettlementLegs.settlementId, chainSettlements.id),
          ),
        )
        .where(
          and(
            eq(chainSettlements.origin, "external"),
            isNull(chainSettlements.verdictId),
          ),
        )
        .orderBy(asc(chainSettlements.createdAt), asc(chainSettlementLegs.legId));

      // The accounts we provisioned, so a party key can be named. This module's
      // OWN table, so it is not a reach across a boundary.
      const provisioned = await tx
        .select({
          key: chainInvestorAccounts.accountPublicKey,
          participationId: chainInvestorAccounts.participationId,
        })
        .from(chainInvestorAccounts);
      const known = new Map(
        provisioned.map((p) => [p.key.toString("hex"), p.participationId] as const),
      );
      // AND WHO EACH KEY IS, by the one resolver (desk chore 9, addendum 1, B): an issuer's account too.
      const partyOf = await partiesOf(tx);

      const byRef = await latestChainStatusByRef(tx);
      const raised = await raisedAtByRef(tx);

      const bySettlement = new Map<string, IngestedSettlementView>();
      for (const row of rows) {
        let view = bySettlement.get(row.id);
        if (!view) {
          view = {
            id: row.id,
            settlementRef: row.settlementRef ? `0x${row.settlementRef.toString("hex")}` : null,
            assetId: row.assetId,
            createdAt: row.createdAt,
            raisedAt: row.settlementRef
              ? (raised.get(row.settlementRef.toString("hex")) ?? null)
              : null,
            legs: [],
            allPartiesKnown: false,
            ingestDisposition: row.ingestDisposition,
            chainStatus: row.settlementRef
              ? (byRef.get(row.settlementRef.toString("hex")) ?? null)
              : null,
          };
          bySettlement.set(row.id, view);
        }
        if (row.legId === null) continue;

        const sender = known.get(row.senderKey?.toString("hex") ?? "") ?? null;
        const receiver = known.get(row.receiverKey?.toString("hex") ?? "") ?? null;
        const senderRef = partyOf(row.senderKey);
        const receiverRef = partyOf(row.receiverKey);
        bySettlement.set(row.id, {
          ...view,
          legs: [
            ...view.legs,
            {
              legId: row.legId,
              amount: row.amount ?? 0n,
              senderParticipationId: sender,
              receiverParticipationId: receiver,
              sender: senderRef,
              receiver: receiverRef,
            },
          ],
          // A LEGLESS SETTLEMENT IS NOT "ALL PARTIES KNOWN". Folding from `true`
          // over an empty list yields `true`, which would read as "everyone
          // checks out" for a settlement whose parties have not been read yet —
          // the most dangerous possible default for a gate that refuses
          // strangers. It starts false and every leg must earn it.
          //
          // KNOWN BY THE ONE RESOLVER — R-48 (chain chore 4, ruling 9.6): a party
          // is known where `partyOf` names it, so an issuer's account of ours is
          // as known as an investor's. The participation ids stay on the leg for
          // the record; they were the fold's input, and named no issuer.
          allPartiesKnown:
            (view.legs.length === 0 || view.allPartiesKnown) && senderRef.kind !== "unknown" && receiverRef.kind !== "unknown",
        });
      }
      return [...bySettlement.values()];
    });
  }

  /**
   * JUDGED EXTERNAL SETTLEMENTS — the history beside the queue (PR 9a, item 1).
   *
   * The complement of `ingestedAwaitingVerdict`: `origin = 'external'` and
   * `verdict_id IS NOT NULL`. Sitting Five measured the gap this closes (B-11
   * falsified): a stranger's settlement was listed while unjudged and listed
   * with the mark while its mediate was queued, and vanished the moment the
   * runner linked the verdict — "None awaiting a verdict." was true and said
   * nothing about what had been refused.
   *
   * # Two witnesses, kept apart (9a ruling 1.2)
   *
   * `rejected_at` is the CHAIN'S word, written by the interpreter from the
   * harvest. The `mediator_affirmation` evidence row is OURS: it proves the
   * mediate extrinsic landed and cannot say which way — the runner writes the
   * same step label for an affirmation and a rejection (`burst.rs`). The panel
   * takes its verb from the first and its link from the second.
   *
   * # Why raw SQL
   *
   * Two `LEFT JOIN LATERAL … LIMIT 1` arms — the raise's block time by
   * reference from the global `chain_events`, and the LATEST mediate evidence
   * row — which the query builder does not express. The tenant scope is RLS
   * through `withTenant` on every tenant-scoped table here; `chain_events` is
   * the global chain-facts table, joined by reference as `raisedAtByRef` does.
   *
   * # The latest row per step, and the count (F-S7-3, PR 11 item 4)
   *
   * `evidence-correct` never updates a row (iron rule 3): it appends the
   * canonical hash as a NEW row at the same step, at the block where the
   * extrinsic was found — the SAME block, at Sitting Seven — with a later
   * `observed_at`. Ordered by `block_number` alone the arm had no tie-break
   * and the Refused line kept the abandoned block's hash while the CHAIN
   * section beside it read the correction (6.10). The order is now the
   * block, then the observation, as the CHAIN section's fold reads it; the
   * window count over the step's rows, less the one shown, is `superseded`
   * — the same word the CHAIN section prints.
   *
   * # What is not here
   *
   * The grounds: `verdicts` is `compliance`'s table (C28, module boundaries).
   * `platform` reads the reasons through `readVerdict`, as it composes the
   * queue's `refusalRecorded` today.
   */
  async judgedExternal(tenantId: string): Promise<readonly JudgedExternalView[]> {
    return withTenant(tenantId, async (tx) => {
      const result = await tx.execute(sql`
        select s.id,
               s.settlement_ref,
               s.verdict_id,
               s.verdict_allowed,
               s.rejected_at,
               s.created_at,
               ca.asset_id,
               ca.code,
               ca.on_chain_asset_id,
               raised.block_time    as raised_at,
               reject.block_number,
               reject.block_hash,
               reject.extrinsic_hash,
               reject.observed_at,
               reject.superseded,
               l.leg_id,
               l.amount
          from chain_settlements s
          join chain_assets ca
            on ca.tenant_id = s.tenant_id and ca.id = s.chain_asset_id
          left join chain_settlement_legs l
            on l.tenant_id = s.tenant_id and l.settlement_id = s.id
          left join lateral (
               select e.block_time
                 from chain_events e
                where e.kind = 'ConfidentialAssets.SettlementCreated'
                  and e.settlement_ref = s.settlement_ref
                order by e.block_number desc limit 1) raised on true
          left join lateral (
               select e.block_number, e.block_hash, e.extrinsic_hash, e.observed_at,
                      count(*) over () - 1 as superseded
                 from chain_evidence e
                where e.tenant_id = s.tenant_id
                  and e.settlement_id = s.id
                  and e.step = 'mediator_affirmation'
                order by e.block_number desc, e.observed_at desc limit 1) reject on true
         where s.origin = 'external'
           and s.verdict_id is not null
         order by coalesce(raised.block_time, s.created_at), s.id, l.leg_id
      `);

      type Row = {
        id: string;
        settlement_ref: Buffer | null;
        verdict_id: string;
        verdict_allowed: boolean | null;
        rejected_at: Date | string | null;
        created_at: Date | string;
        asset_id: string;
        code: string;
        on_chain_asset_id: string | null;
        raised_at: Date | string | null;
        block_number: string | null;
        block_hash: Buffer | null;
        extrinsic_hash: Buffer | null;
        // NOT NULL on chain_evidence (0028): a row always says when it was
        // observed, so no epoch stands in for one (F-9a-F1-3, PR 10 item 10).
        observed_at: Date | string;
        // The window count over the step's rows, less the one shown; null with
        // the rest of the arm when no row exists.
        superseded: string | null;
        leg_id: number | null;
        amount: string | null;
      };
      // node-postgres hands timestamps back as Dates and every bigint back as a
      // STRING — never a `number`, which is the float type C26 keeps off the seam
      // (`seam-scans.test.ts` reads these declarations); said once here.
      const asDate = (v: Date | string | null | undefined): Date | null =>
        v === null || v === undefined ? null : v instanceof Date ? v : new Date(v);
      const hex = (b: Buffer): string => `0x${b.toString("hex")}`;

      const bySettlement = new Map<string, JudgedExternalView>();
      for (const row of result.rows as Row[]) {
        let view = bySettlement.get(row.id);
        if (!view) {
          view = {
            id: row.id,
            settlementRef: row.settlement_ref ? hex(row.settlement_ref) : null,
            assetId: row.asset_id,
            assetCode: row.code,
            onChainAssetId:
              row.on_chain_asset_id === null ? null : Number.parseInt(row.on_chain_asset_id, 10),
            createdAt: asDate(row.created_at) ?? new Date(row.created_at),
            raisedAt: asDate(row.raised_at),
            rejectedAt: asDate(row.rejected_at),
            verdictId: row.verdict_id,
            verdictAllowed: row.verdict_allowed,
            legs: [],
            reject:
              row.block_hash && row.block_number !== null
                ? {
                    blockNumber: BigInt(row.block_number),
                    blockHash: hex(row.block_hash),
                    extrinsicHash: row.extrinsic_hash ? hex(row.extrinsic_hash) : null,
                    observedAt: asDate(row.observed_at) ?? new Date(row.observed_at),
                    superseded: row.superseded === null ? 0 : Number.parseInt(row.superseded, 10),
                  }
                : null,
          };
          bySettlement.set(row.id, view);
        }
        if (row.leg_id === null || row.amount === null) continue;
        const leg: JudgedLegView = { legId: row.leg_id, amount: BigInt(row.amount) };
        bySettlement.set(row.id, { ...view, legs: [...view.legs, leg] });
      }
      return [...bySettlement.values()];
    });
  }

  /**
   * EVERY SETTLEMENT OF ONE ASSET, BOTH ORIGINS — SPEC-0005 C2, the Mediate
   * tab's queue and case file.
   *
   * BY THE SETTLEMENT'S OWN ASSET, AS THE WHERE (ruling 30): the join to
   * `chain_assets` is on the tenant AND the chain row, and the asset is the
   * filter the database applies — never a filter applied afterwards to a
   * tenant's whole list, which is the read a mediator of one asset must not
   * be able to make of another's.
   *
   * WHO IS ON EACH LEG is answered from this module's OWN tables: a key that
   * is an investor account names its participation, one that is an issuer
   * account names its legal entity, and anything else is a key none of our
   * accounts holds. Ids, not names; `platform` holds the names.
   *
   * The verdict travels as the runner linked it, id and outcome, as the
   * ingested view's does; what it says is `compliance`'s to read.
   */
  async settlementsOfAsset(ref: AssetRef): Promise<readonly AssetSettlementView[]> {
    return withTenant(ref.tenantId, async (tx) => {
      const rows = await tx
        .select({
          id: chainSettlements.id,
          origin: chainSettlements.origin,
          orderId: chainSettlements.orderId,
          domainState: chainSettlements.domainState,
          settlementRef: chainSettlements.settlementRef,
          createdAt: chainSettlements.createdAt,
          verdictId: chainSettlements.verdictId,
          verdictAllowed: chainSettlements.verdictAllowed,
          rejectedAt: chainSettlements.rejectedAt,
          settledAt: chainSettlements.settledAt,
          revertedAt: chainSettlements.revertedAt,
          ingestDisposition: chainSettlements.ingestDisposition,
          legId: chainSettlementLegs.legId,
          amount: chainSettlementLegs.amount,
          senderKey: chainSettlementLegs.senderAccountKey,
          receiverKey: chainSettlementLegs.receiverAccountKey,
          senderStatus: chainSettlementLegs.senderStatus,
          receiverStatus: chainSettlementLegs.receiverStatus,
          mediatorStatus: chainSettlementLegs.mediatorStatus,
          senderRevertedAt: chainSettlementLegs.senderRevertedAt,
          receiverRevertedAt: chainSettlementLegs.receiverRevertedAt,
        })
        .from(chainSettlements)
        .innerJoin(
          chainAssets,
          and(eq(chainAssets.tenantId, chainSettlements.tenantId), eq(chainAssets.id, chainSettlements.chainAssetId)),
        )
        // LEFT, so a settlement whose legs are not read back is still listed.
        .leftJoin(
          chainSettlementLegs,
          and(
            eq(chainSettlementLegs.tenantId, chainSettlements.tenantId),
            eq(chainSettlementLegs.settlementId, chainSettlements.id),
          ),
        )
        .where(eq(chainAssets.assetId, ref.assetId))
        .orderBy(asc(chainSettlements.createdAt), asc(chainSettlements.id), asc(chainSettlementLegs.legId));

      const partyOf = await partiesOf(tx);
      const byRef = await latestChainStatusByRef(tx);
      const raised = await raisedAtByRef(tx);

      // THE LATEST REVERT JOB per settlement AND SIDE (SPEC-0005 C3, I-7): the
      // gateway raises one per affirmed side of ours, in one transaction, so
      // their clocks are equal and only the side tells them apart (ruling 47);
      // a failed one raised again is judged by the later — oldest first, so
      // the last set wins.
      const ids = [...new Set(rows.map((row) => row.id))];
      const jobs =
        ids.length === 0
          ? []
          : await tx
              .select({
                settlementId: chainJobs.settlementId,
                domainRef: chainJobs.domainRef,
                state: chainJobs.state,
                attempts: chainJobs.attempts,
                lastError: chainJobs.lastError,
              })
              .from(chainJobs)
              .where(and(eq(chainJobs.kind, "revert"), inArray(chainJobs.settlementId, ids)))
              .orderBy(asc(chainJobs.createdAt), asc(chainJobs.id));
      const revertJobs = new Map<string, AssetSettlementView["revertJobs"]>();
      for (const job of jobs) {
        if (!job.settlementId) continue;
        // A SIDE'S JOB BY ITS OWN REFERENCE (addendum 2, ruling 3) — under any other, no side's.
        const side =
          job.domainRef === `${job.settlementId}:sender` ? "sender" : job.domainRef === `${job.settlementId}:receiver` ? "receiver" : null;
        if (side === null) continue;
        const held = revertJobs.get(job.settlementId) ?? { sender: null, receiver: null };
        revertJobs.set(job.settlementId, { ...held, [side]: { state: job.state, attempts: job.attempts, lastError: job.lastError } });
      }

      const bySettlement = new Map<string, AssetSettlementView>();
      for (const row of rows) {
        let view = bySettlement.get(row.id);
        if (!view) {
          const hexRef = row.settlementRef ? row.settlementRef.toString("hex") : null;
          view = {
            id: row.id,
            origin: row.origin,
            orderId: row.orderId,
            domainState: row.domainState as SettlementState,
            settlementRef: hexRef ? `0x${hexRef}` : null,
            createdAt: row.createdAt,
            raisedAt: hexRef ? (raised.get(hexRef) ?? null) : null,
            chainStatus: hexRef ? (byRef.get(hexRef) ?? null) : null,
            verdictId: row.verdictId,
            verdictAllowed: row.verdictAllowed,
            rejectedAt: row.rejectedAt,
            settledAt: row.settledAt,
            revertedAt: row.revertedAt,
            ingestDisposition: row.ingestDisposition,
            legs: [],
            revertJobs: revertJobs.get(row.id) ?? { sender: null, receiver: null },
          };
          bySettlement.set(row.id, view);
        }
        if (row.legId === null || row.amount === null) continue;
        const leg: AssetSettlementLegView = {
          legId: row.legId,
          amount: row.amount,
          sender: partyOf(row.senderKey),
          receiver: partyOf(row.receiverKey),
          senderStatus: row.senderStatus as AssetSettlementLegView["senderStatus"],
          receiverStatus: row.receiverStatus as AssetSettlementLegView["receiverStatus"],
          mediatorStatus: row.mediatorStatus as AssetSettlementLegView["mediatorStatus"],
          senderRevertedAt: row.senderRevertedAt,
          receiverRevertedAt: row.receiverRevertedAt,
        };
        bySettlement.set(row.id, { ...view, legs: [...view.legs, leg] });
      }
      return [...bySettlement.values()];
    });
  }

  /**
   * ONE SETTLEMENT'S EVIDENCE, the latest row per step — SPEC-0005 C2, the
   * case file's "evidence rows so far" (charter §2: step, extrinsic, block,
   * events, observed-at).
   *
   * THE PANEL'S FOLD (`latestPerStep`), by the settlement rather than the
   * asset: a correction is a later row at the same step (iron rule 3), so the
   * row observed last is shown, the earlier ones counted as superseded, and the
   * step's FIRST observation kept beside it so the line leads with the act
   * (PR 11, 9(a)). Oldest first by block.
   *
   * Under the settlement's tenant, so another tenant's settlement has no
   * rows here — the policy, not a filter.
   */
  async settlementEvidence(ref: SettlementRef): Promise<readonly EvidenceRow[]> {
    return withTenant(ref.tenantId, async (tx) => {
      const rows = await tx
        .select({
          step: chainEvidence.step,
          extrinsicHash: chainEvidence.extrinsicHash,
          blockNumber: chainEvidence.blockNumber,
          blockHash: chainEvidence.blockHash,
          events: chainEvidence.events,
          observedAt: chainEvidence.observedAt,
        })
        .from(chainEvidence)
        .where(eq(chainEvidence.settlementId, ref.settlementId))
        .orderBy(asc(chainEvidence.blockNumber), asc(chainEvidence.observedAt));
      return latestPerStep(rows);
    });
  }

  /**
   * THE ENGINE'S AFFIRMATIONS THAT LANDED, IN ONE READ (SPEC-0005 R2a, stop 4 (c); the reading's F11) — for a page
   * of cleared cases, each settlement whose `mediate` under `<settlement>:<birth verdict>` is DONE: never one read per
   * row. A queued, running or failed row is no landing; a job under another verdict on the same settlement is no part
   * of it. Under the tenant, Postgres only — what the gateway wrote, never what a chain says now.
   */
  async mediationsLanded(tenantId: string, cases: readonly { settlementId: string; verdictId: string }[]): Promise<Set<string>> {
    if (cases.length === 0) return new Set();
    const referenceOf = (one: { settlementId: string; verdictId: string }) => `${domainRefOf({ tenantId, settlementId: one.settlementId })}:${one.verdictId}`;
    return withTenant(tenantId, async (tx) => {
      const rows = await tx
        .select({ domainRef: chainJobs.domainRef })
        .from(chainJobs)
        .where(and(eq(chainJobs.kind, "mediate"), eq(chainJobs.state, "done"), inArray(chainJobs.domainRef, cases.map(referenceOf))));
      const done = new Set(rows.map((row) => row.domainRef));
      return new Set(cases.filter((one) => done.has(referenceOf(one))).map((one) => one.settlementId));
    });
  }

  /**
   * A DECISION'S MEDIATE JOB, FOUND BY ITS REFERENCE — SPEC-0005 W1, addendum 2.
   *
   * The decision names no job: the settlement and the verdict it names ARE
   * the job's reference, composed exactly as `mediate` composes it above (C24:
   * the reference is the key). `chain_jobs_idempotency_key` is PARTIAL —
   * `(kind, domain_ref) WHERE state <> 'failed'` (0032) — so one reference can
   * name a failed row and a live one, and `enqueue` says the same: the live
   * job, not whichever row comes back. So the live row is the job, and the
   * failed rows beside it are its history, newest first — never a pick by
   * heap or by clock, either of which can land on a failure.
   *
   * Read-only, Postgres only, under the settlement's tenant: another tenant's
   * reference reads nothing (the policy, not a filter).
   */
  async mediateJobFor(ref: SettlementRef, verdict: VerdictRef): Promise<MediateJobRead> {
    return withTenant(ref.tenantId, async (tx) => {
      const rows = await tx
        .select({
          id: chainJobs.id,
          state: chainJobs.state,
          attempts: chainJobs.attempts,
          lastError: chainJobs.lastError,
          createdAt: chainJobs.createdAt,
          lastAttemptAt: chainJobs.lastAttemptAt,
          nextAttemptAt: chainJobs.nextAttemptAt,
        })
        .from(chainJobs)
        .where(and(eq(chainJobs.kind, "mediate"), eq(chainJobs.domainRef, `${domainRefOf(ref)}:${verdict.verdictId}`)))
        .orderBy(desc(chainJobs.createdAt), desc(chainJobs.id));
      return {
        job: rows.find((row) => row.state !== "failed") ?? null,
        history: rows.filter((row) => row.state === "failed"),
      };
    });
  }

  /**
   * THE REGISTER AS AT A BLOCK — SPEC-0005 C3, the cap table's input (A-2).
   *
   * Every account's rows of ONE asset's register with `block_number <= B`,
   * summed and counted, under the asset's tenant and by the asset as the
   * WHERE (ruling 30). The sum is `numeric` and arrives as a string — parsed
   * with BigInt, never Number. The key carries who it is as this module can
   * say it (`partiesOf`), ids only: the names are `platform`'s to compose
   * (rule 2). The issuer's account comes back with its net delivered out,
   * negative, because the mint writes no row (ruling 28) — a reader holds it
   * as the remainder, never as a position. Ordered by key.
   */
  async holdingsAt(ref: AssetRef, block: bigint): Promise<readonly RegisterPosition[]> {
    return withTenant(ref.tenantId, async (tx) => {
      const rows = await tx
        .select({
          key: chainHoldingsEvents.accountPublicKey,
          tokens: sql<string>`sum(${chainHoldingsEvents.delta})`,
          rows: sql<string>`count(*)`,
          // DESK CHORE 9 (the order §0.1): the block's own clock, never `observed_at`; the mint's null settlement
          // left out of the count by `count(distinct …)`'s own rule, never out of the clocks.
          since: sql<Date | null>`min(${chainHoldingsEvents.blockTime})`.mapWith(chainHoldingsEvents.blockTime),
          lastSettled: sql<Date | null>`max(${chainHoldingsEvents.blockTime})`.mapWith(chainHoldingsEvents.blockTime),
          settlements: sql<string>`count(distinct ${chainHoldingsEvents.settlementId})`,
        })
        .from(chainHoldingsEvents)
        .innerJoin(
          chainAssets,
          and(eq(chainAssets.tenantId, chainHoldingsEvents.tenantId), eq(chainAssets.id, chainHoldingsEvents.chainAssetId)),
        )
        .where(and(eq(chainAssets.assetId, ref.assetId), sql`${chainHoldingsEvents.blockNumber} <= ${block}`))
        .groupBy(chainHoldingsEvents.accountPublicKey)
        .orderBy(asc(chainHoldingsEvents.accountPublicKey));
      const partyOf = await partiesOf(tx);
      return rows.map(
        (r): RegisterPosition => ({
          accountKey: `0x${r.key.toString("hex")}`,
          party: partyOf(r.key),
          tokens: BigInt(r.tokens),
          rows: Number.parseInt(r.rows, 10),
          since: r.since,
          lastSettled: r.lastSettled,
          settlements: Number.parseInt(r.settlements, 10),
        }),
      );
    });
  }

  /**
   * THE INTERPRETER'S CURSOR — SPEC-0005 C3: the last block whose events the
   * projection has applied, and when it moved.
   *
   * THROUGH THE ORDINARY POOL, WITH NO TENANT: the row is not a tenant's — it is
   * the service's own position, and 0057 (the ruling of 4 Oct) grants the app
   * SELECT on the table with a policy that keeps the read to THIS row; the
   * watcher's row stays the service's. The block crosses as text and then a
   * BigInt, as every count here does. Null when no interpreter has ever moved.
   */
  async interpreterCursor(): Promise<InterpreterCursor | null> {
    const [row] = await db
      .select({
        block: sql<string>`${chainWatcherCursor.lastFinalizedBlock}::text`,
        at: chainWatcherCursor.updatedAt,
      })
      .from(chainWatcherCursor)
      .where(eq(chainWatcherCursor.id, "interpreter"));
    return row ? { block: BigInt(row.block), at: row.at } : null;
  }

  /**
   * EVERY SETTLEMENT'S EVIDENCE ON ONE ASSET — SPEC-0005 C3, evidence
   * completeness (A-5). ONE read by the asset as the WHERE (ruling 30), rather
   * than `settlementEvidence` once per settlement: the audit judges every
   * settlement of the asset at once, and N reads for N settlements is a cost
   * paid on every render of the tab. Folded per settlement by the panels' own
   * fold (`latestPerStep`) — a correction counted, never read as a second act —
   * and keyed by settlement id; a settlement with no evidence has no entry.
   */
  async evidenceOfAsset(ref: AssetRef): Promise<ReadonlyMap<string, readonly EvidenceRow[]>> {
    return withTenant(ref.tenantId, async (tx) => {
      const rows = await tx
        .select({
          settlementId: chainEvidence.settlementId,
          step: chainEvidence.step,
          extrinsicHash: chainEvidence.extrinsicHash,
          blockNumber: chainEvidence.blockNumber,
          blockHash: chainEvidence.blockHash,
          events: chainEvidence.events,
          observedAt: chainEvidence.observedAt,
        })
        .from(chainEvidence)
        .innerJoin(
          chainSettlements,
          and(eq(chainSettlements.tenantId, chainEvidence.tenantId), eq(chainSettlements.id, chainEvidence.settlementId)),
        )
        .innerJoin(
          chainAssets,
          and(eq(chainAssets.tenantId, chainSettlements.tenantId), eq(chainAssets.id, chainSettlements.chainAssetId)),
        )
        .where(eq(chainAssets.assetId, ref.assetId))
        .orderBy(asc(chainEvidence.blockNumber), asc(chainEvidence.observedAt));
      const bySettlement = new Map<string, EvidenceRecord[]>();
      for (const { settlementId, ...row } of rows) {
        if (!settlementId) continue;
        bySettlement.set(settlementId, [...(bySettlement.get(settlementId) ?? []), row]);
      }
      return new Map([...bySettlement].map(([id, list]) => [id, latestPerStep(list)] as const));
    });
  }

  async serviceHealth(tenantId: string): Promise<ServiceHealth> {
    const queue = await withTenant(tenantId, async (tx) => {
      const [counts] = await tx
        .select({
          queued: sql<string>`count(*) filter (where ${chainJobs.state} = 'queued')`,
          // FAILING IS FAILED WITH A RETRY SCHEDULED (chain chore 4's review): the gateway's `failed` always
          // schedules one, and a job that yielded to a person's hand is failed with none — it ended, it is not
          // failing, and the Desk's line and the evidence page's jobs row would otherwise say so for ever.
          failed: sql<string>`count(*) filter (where ${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is not null)`,
        })
        .from(chainJobs);

      const [oldest] = await tx
        .select({ createdAt: chainJobs.createdAt })
        .from(chainJobs)
        .where(eq(chainJobs.state, "queued"))
        .orderBy(asc(chainJobs.createdAt))
        .limit(1);

      return {
        queued: Number.parseInt(counts?.queued ?? "0", 10),
        failed: Number.parseInt(counts?.failed ?? "0", 10),
        oldestQueuedAt: oldest?.createdAt ?? null,
      };
    });

    // Whole seconds by TRUNCATION, in integer arithmetic. An age of 1.9s is "1
    // second old", not 2 — rounding a duration up reports a queue as older than
    // it is; and the repo-wide money boundary bans `Math.round` for reasons that
    // apply to any number crossing a boundary. One text, the console's too.
    const oldestQueuedAgeSeconds = wholeSecondsSince(queue.oldestQueuedAt);

    return {
      queued: queue.queued,
      failed: queue.failed,
      oldestQueuedAgeSeconds,
      observed: await this.observation(),
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * THE CONSOLE'S FOUR READS (SPEC-0005 R1a; addendum 1, D, K).
   *
   * THE SEAM'S FIRST READS WITHOUT A TENANT, and why these four may: they are
   * the PLATFORM's facts — the service as it reports itself, the queue across
   * every operator, each operator's open jobs and assets on chain — read for
   * a person who holds a live platform seat, under `withUser` ALONE, through
   * 0065's console policies. A person with no seat reads none of them: an
   * empty answer, never a widened one. The console refuses before it asks
   * (`resolveConsole`, platform's); these do not decide who may look.
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * EVERY CONTINUOUS WORKER'S OWN REPORT, ordered by instance (addendum 1, D):
   * what `observation()` reads, each row — never a one-shot's, whose pulse is
   * old by design and whose card would raise a stale finding on a worker that
   * finished. The status table is the app's to read whole (0031); no seat is
   * asked. Empty where no worker has ever reported: no card, not a zero.
   */
  async serviceObservations(): Promise<GatewayInstance[]> {
    return db
      .select({ instance: chainServiceStatus.instance, ...OBSERVED })
      .from(chainServiceStatus)
      .where(notLike(chainServiceStatus.instance, ONE_SHOT_LIKE))
      .orderBy(asc(chainServiceStatus.instance));
  }

  /**
   * THE QUEUE ACROSS EVERY OPERATOR — the console's five numbers: queued,
   * running, failed with a retry scheduled (failing: the gateway will try
   * again), failed with none (a job that yielded to a person's hand — ended,
   * the desk's to finish, chain chore 4's shape), and the oldest queued age.
   */
  async queueAcrossOperators(viewerUserId: string): Promise<QueueAcross> {
    return withUser(viewerUserId, async (tx) => {
      const [counts] = await tx
        .select({
          queued: sql<string>`count(*) filter (where ${chainJobs.state} = 'queued')`,
          running: sql<string>`count(*) filter (where ${chainJobs.state} = 'running')`,
          failed: sql<string>`count(*) filter (where ${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is not null)`,
          failures: sql<string>`count(*) filter (where ${FAILURE_24H})`,
          stopped: sql<string>`count(*) filter (where ${STOPPED})`,
          nextRetryAt: sql<Date | null>`min(${chainJobs.nextAttemptAt}) filter (where ${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is not null)`.mapWith(
            chainJobs.nextAttemptAt,
          ),
        })
        .from(chainJobs);
      // COUNTED BY SETTLEMENT: a case is one, however many engine jobs stepped aside for it — by the job's subject, which
      // on a `mediate` is its settlement (`settlement_id`, the column the hands are keyed on, else `domain_ref`'s first
      // half), so a yield a writer left unlinked is still counted once, as R1b counted it (R1c). A `mediate`'s alone
      // (console chore 1, stop 1 (d)): a stopped job of any other kind is `stopped`, counted beside `failed`.
      const [awaiting] = await tx
        .select({ n: sql<string>`count(distinct ${SUBJECT})` })
        .from(chainJobs)
        .where(AWAITING);
      const [oldest] = await tx
        .select({ createdAt: chainJobs.createdAt })
        .from(chainJobs)
        .where(eq(chainJobs.state, "queued"))
        .orderBy(asc(chainJobs.createdAt))
        .limit(1);
      return {
        queued: whole(counts?.queued),
        running: whole(counts?.running),
        failed: whole(counts?.failed),
        stopped: whole(counts?.stopped),
        awaitingMediator: whole(awaiting?.n),
        failuresLast24h: whole(counts?.failures),
        oldestQueuedAt: oldest?.createdAt ?? null,
        nextRetryAt: counts?.nextRetryAt ?? null,
      };
    });
  }

  /**
   * RETRY A STOPPED JOB (SPEC-0005 chain chore 5; 0069) — through `platform_retry_job`, the definer door, under the
   * actor's own `app.user_id`: the door judges — the seat, the job stopped, no act on it, no live twin, the reason's
   * floor — inserts the job again as a new row, records the act, and answers the new job's id. A refusal comes back as
   * `JobActDoorRefusal` with the door's word; the app never writes `chain_jobs` or `chain_job_acts` itself.
   */
  async retryStoppedJob(actorUserId: string, request: { jobId: string; reason: string }): Promise<{ retriedAs: string }> {
    try {
      return await withUser(actorUserId, async (tx) => {
        const { rows } = await tx.execute(sql`select platform_retry_job(${request.jobId}::uuid, ${request.reason}) as "retriedAs"`);
        const retriedAs = (rows[0] as { retriedAs?: string } | undefined)?.retriedAs;
        if (typeof retriedAs !== "string") throw new Error("the retry door answered no job");
        return { retriedAs };
      });
    } catch (cause) {
      throw doorRefusalOf(cause);
    }
  }

  /** RETIRE A STOPPED JOB (chain chore 5; 0069) — through `platform_retire_job`: the act recorded, the job as the worker left it. */
  async retireStoppedJob(actorUserId: string, request: { jobId: string; reason: string }): Promise<void> {
    try {
      await withUser(actorUserId, (tx) => tx.execute(sql`select platform_retire_job(${request.jobId}::uuid, ${request.reason})`));
    } catch (cause) {
      throw doorRefusalOf(cause);
    }
  }

  /**
   * ONE JOB AND ITS SUBJECT'S OTHER STEPS, FOR AN ACT'S PAGE (chain chore 5): the job by its id as the jobs read reads
   * it — its act among its columns — and every step of its operator's subject, first to last; or null where no job
   * has the id, or the reader may not see it. Under `withUser` alone, the console's read.
   */
  async jobForAct(viewerUserId: string, jobId: string): Promise<{ job: JobRead; steps: JobRead[] } | null> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(jobId)) return null;
    return withUser(viewerUserId, async (tx) => {
      const [job] = await tx.select(JOB_COLUMNS).from(chainJobs).where(eq(chainJobs.id, jobId)).limit(1);
      if (!job) return null;
      const steps = await tx
        .select(JOB_COLUMNS)
        .from(chainJobs)
        .where(and(eq(chainJobs.tenantId, job.tenantId), ON_SUBJECT(job.subject)))
        .orderBy(...FIRST_TO_LAST);
      return { job, steps };
    });
  }

  /**
   * EVERY OPERATOR'S JOBS, NEWEST FIRST (SPEC-0005 R1b, stop 6; addendum 1, G,
   * N): a page of them, filtered by standing, kind, operator or the 24 hours'
   * failures, with how many the filter matched — under `withUser` alone,
   * through 0065's `chain_jobs` console policy. The rows carry their tenant
   * ids; `platform` names the operators.
   */
  async jobsAcrossOperators(viewerUserId: string, filter: JobsFilter, page: { limit: number; offset: number; oldestFirst?: boolean }): Promise<JobsRead> {
    const where = jobsWhere(filter);
    return withUser(viewerUserId, async (tx) => {
      const rows = await tx
        .select(JOB_COLUMNS)
        .from(chainJobs)
        .where(where)
        // ONE SUBJECT'S JOBS FIRST TO LAST (console chore 1, stop 2 (d)) — its story in the order it happened; else newest
        // first. A tie on the clock falls to the chain's sequence before the id (addendum 4, D).
        .orderBy(...(page.oldestFirst ? FIRST_TO_LAST : NEWEST_FIRST))
        .limit(page.limit)
        .offset(page.offset);
      // THE SUBJECTS AMONG THEM (R1c, stop 1 (d)): the card counts a case once however many of its jobs stepped
      // aside — by subject, which on a `mediate` is its settlement; the page lists the jobs — where the two differ
      // under *awaiting a mediator*, its heading says both.
      const [count] = await tx
        .select({ n: sql<string>`count(*)`, subjects: sql<string>`count(distinct ${SUBJECT})` })
        .from(chainJobs)
        .where(where);
      return { rows, total: whole(count?.n), subjects: whole(count?.subjects) };
    });
  }

  /**
   * THE JOBS PAGE'S COUNTS (console chore 1, stop 1 (c)) — over the whole of a
   * filter: an operator, a kind, a subject; never a standing, whose links these
   * numbers are. Every standing's jobs; the subjects in all, needing attention,
   * needing a person, and the subjects of the done jobs (the reading, F2); the
   * last clocks; and the oldest job a person has to answer. The page's
   * sentence, its *Show* row, its standing links, an operator's Jobs card and a
   * subject's own sentence are each one call of this — so every number on them
   * is the count of the rows its link lists. Under `withUser` alone, through
   * 0065's console policy on `chain_jobs` and 0066's on the hands.
   */
  async jobCountsAcrossOperators(viewerUserId: string, filter: Pick<JobsFilter, "tenantId" | "kind" | "subject" | "search">): Promise<JobCounts> {
    const where = jobsWhere({
      ...(filter.tenantId !== undefined ? { tenantId: filter.tenantId } : {}),
      ...(filter.kind !== undefined ? { kind: filter.kind } : {}),
      ...(filter.subject !== undefined ? { subject: filter.subject } : {}),
      ...(filter.search !== undefined ? { search: filter.search } : {}),
    });
    // THE ACT JOINED ONCE (chain chore 5): every standing below reads it as a column, never as a subquery a row.
    const stopped = stoppedWith(ACT_JOINED);
    return withUser(viewerUserId, async (tx) => {
      const [counted] = await tx
        .select({
          jobs: sql<string>`count(*)`,
          queued: sql<string>`count(*) filter (where ${chainJobs.state} = 'queued')`,
          running: sql<string>`count(*) filter (where ${chainJobs.state} = 'running')`,
          failing: sql<string>`count(*) filter (where ${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is not null)`,
          stopped: sql<string>`count(*) filter (where ${stopped})`,
          awaiting: sql<string>`count(*) filter (where ${AWAITING})`,
          done: sql<string>`count(*) filter (where ${chainJobs.state} = 'done')`,
          // CHAIN CHORE 5: the jobs a platform seat retired, or retried as a new row — the done row's other parts.
          retired: sql<string>`count(*) filter (where ${ACT_JOINED} = 'retire')`,
          retried: sql<string>`count(*) filter (where ${ACT_JOINED} = 'retry')`,
          open: sql<string>`count(*) filter (where ${OPEN})`,
          failures24h: sql<string>`count(*) filter (where ${FAILURE_24H})`,
          subjects: sql<string>`count(distinct ${SUBJECT_OF_OPERATOR})`,
          attentionSubjects: sql<string>`count(distinct ${SUBJECT_OF_OPERATOR}) filter (where ${attentionWith(ACT_JOINED)})`,
          awaitingSubjects: sql<string>`count(distinct ${SUBJECT_OF_OPERATOR}) filter (where ${AWAITING})`,
          stoppedSubjects: sql<string>`count(distinct ${SUBJECT_OF_OPERATOR}) filter (where ${stopped})`,
          personSubjects: sql<string>`count(distinct ${SUBJECT_OF_OPERATOR}) filter (where ${AWAITING} or ${stopped})`,
          // THE SUBJECTS OF THE JOBS THAT WILL NOT MOVE AGAIN (chain chore 5): done, retired and retried — the done row's.
          doneSubjects: sql<string>`count(distinct ${SUBJECT_OF_OPERATOR}) filter (where ${chainJobs.state} = 'done' or ${ACT_JOINED} is not null)`,
          lastAt: sql<Date | null>`max(${LAST_CLOCK})`.mapWith(chainJobs.createdAt),
          lastDoneAt: sql<Date | null>`max(${LAST_CLOCK}) filter (where ${chainJobs.state} = 'done')`.mapWith(chainJobs.createdAt),
          // ADDENDUM 3, B: the soonest retry among the FAILING alone — the queue card's predicate, over this filter.
          nextRetryAt: sql<Date | null>`min(${chainJobs.nextAttemptAt}) filter (where ${chainJobs.state} = 'failed' and ${chainJobs.nextAttemptAt} is not null)`.mapWith(
            chainJobs.nextAttemptAt,
          ),
        })
        .from(chainJobs)
        // ONE ACT PER JOB (`chain_job_acts_job_key`), so the join keeps one row a job and every count stands.
        .leftJoin(ACT, ACT_JOIN)
        .where(where);
      // THE OLDEST A PERSON HAS TO ANSWER: the sentence's one subject, or *the oldest waiting since*.
      const [oldest] = await tx
        .select({
          // ITS ID (chain chore 5): the first row's one stopped job links to its own Retry and Retire (C-1).
          id: chainJobs.id,
          tenantId: chainJobs.tenantId,
          kind: chainJobs.kind,
          settlementId: chainJobs.settlementId,
          subject: sql<string>`${SUBJECT}`,
          settlementAssetId: sql<string | null>`${SETTLEMENT_ASSET}`,
          standing: sql<"awaiting" | "stopped">`${STANDING}`,
          since: sql<Date>`${LAST_CLOCK}`.mapWith(chainJobs.createdAt),
        })
        .from(chainJobs)
        .where(and(where, sql`(${AWAITING} or ${STOPPED})`))
        .orderBy(asc(LAST_CLOCK), asc(chainJobs.id))
        .limit(1);
      return {
        jobs: whole(counted?.jobs),
        queued: whole(counted?.queued),
        running: whole(counted?.running),
        failing: whole(counted?.failing),
        stopped: whole(counted?.stopped),
        awaiting: whole(counted?.awaiting),
        done: whole(counted?.done),
        retired: whole(counted?.retired),
        retried: whole(counted?.retried),
        open: whole(counted?.open),
        failures24h: whole(counted?.failures24h),
        subjects: whole(counted?.subjects),
        attentionSubjects: whole(counted?.attentionSubjects),
        awaitingSubjects: whole(counted?.awaitingSubjects),
        stoppedSubjects: whole(counted?.stoppedSubjects),
        personSubjects: whole(counted?.personSubjects),
        doneSubjects: whole(counted?.doneSubjects),
        lastAt: counted?.lastAt ?? null,
        lastDoneAt: counted?.lastDoneAt ?? null,
        nextRetryAt: counted?.nextRetryAt ?? null,
        oldest: oldest ?? null,
      };
    });
  }

  /**
   * EVERY SUBJECT, ONE ROW EACH (console chore 1, stop 1 (b); the reading, P1):
   * a page of the subjects an operator's — or every operator's — jobs stand on,
   * by the worst standing among each one's steps (`SUBJECT_STANDINGS`' order),
   * then — for the subjects needing a person, waiting or stopped — THE MOMENT
   * THEY STOPPED, oldest first: the earliest last clock among the steps
   * standing so, the moment the page's Last column shows (addendum 4, A2); for
   * every other rank its last clock, newest first; under `attention`, only
   * those with a step not settled. THE CUT IS THE GROUPED QUERY'S, so a page costs the same
   * at four thousand jobs as at a hundred; the page's own steps are then read
   * typed, first to last, and grouped here. `total` is the subjects the filter
   * matched, said by the same grouping.
   */
  async subjectsAcrossOperators(
    viewerUserId: string,
    filter: Pick<JobsFilter, "tenantId" | "search"> & { attention?: boolean },
    page: { limit: number; offset: number },
  ): Promise<SubjectsRead> {
    const where = jobsWhere({
      ...(filter.tenantId !== undefined ? { tenantId: filter.tenantId } : {}),
      ...(filter.search !== undefined ? { search: filter.search } : {}),
    });
    return withUser(viewerUserId, async (tx) => {
      const picked = (
        await tx.execute(sql`
          select g.tenant_id as "tenantId", g.subject as "subject", count(*) over () as "total"
            from (select ${chainJobs.tenantId} as tenant_id, ${SUBJECT} as subject, max(${LAST_CLOCK}) as last, min(${rankWith(ACT_JOINED)}) as rank,
                         min(${LAST_CLOCK}) filter (where ${AWAITING}) as awaiting_since,
                         min(${LAST_CLOCK}) filter (where ${stoppedWith(ACT_JOINED)}) as stopped_since
                    -- THE ACT JOINED ONCE (chain chore 5), one row a job by its key: the rank and the stopped clock read it as a column.
                    from ${chainJobs} left join ${chainJobActs} as ${sql.identifier("act")} on ${ACT_JOIN}${where === undefined ? sql`` : sql` where ${where}`}
                   group by 1, 2) g
           ${filter.attention ? sql`where g.rank < ${sql.raw(String(SETTLED_RANK))}` : sql``}
           order by g.rank,
                    (case g.rank when ${sql.raw(String(AWAITING_RANK))} then g.awaiting_since when ${sql.raw(String(STOPPED_RANK))} then g.stopped_since end),
                    g.last desc, g.subject
           limit ${page.limit} offset ${page.offset}`)
      ).rows as { tenantId: string; subject: string; total: string }[];
      if (picked.length === 0) return { rows: [], total: 0 };
      const steps = await tx
        .select(JOB_COLUMNS)
        .from(chainJobs)
        .where(and(where, inArray(SUBJECT, [...new Set(picked.map((row) => row.subject))])))
        .orderBy(...FIRST_TO_LAST);
      const grouped = new Map<string, JobRead[]>();
      for (const step of steps) {
        const key = `${step.tenantId} ${step.subject}`;
        grouped.set(key, [...(grouped.get(key) ?? []), step]);
      }
      return {
        rows: picked.map((row) => ({ tenantId: row.tenantId, subject: row.subject, steps: grouped.get(`${row.tenantId} ${row.subject}`) ?? [] })),
        total: whole(picked[0]?.total),
      };
    });
  }

  /** ONE OPERATOR'S CHAIN HALVES, by domain asset id (SPEC-0005 R1b, stop 5) — read here so `platform` never reads `chain_assets` (rule 5). */
  async chainHalvesOf(viewerUserId: string, tenantId: string): Promise<Map<string, ChainHalfRead>> {
    const halves = await withUser(viewerUserId, (tx) =>
      tx
        .select({ assetId: chainAssets.assetId, onChainAssetId: chainAssets.onChainAssetId, code: chainAssets.code, burstState: chainAssets.burstState })
        .from(chainAssets)
        .where(eq(chainAssets.tenantId, tenantId)),
    );
    return new Map(halves.map(({ assetId, ...half }) => [assetId, half] as const));
  }

  /**
   * CUSTODY ACROSS EVERY OPERATOR (SPEC-0005 R1c, stop 2; the brief's 2.3) —
   * read here so `platform` never reads the chain's tables (rule 5): each
   * issuer account and investor account with its label and whether the chain
   * registered it, and the platform's seat 0 on each asset with the domain
   * asset it is on. Under `withUser` alone, through 0066's console reads on
   * the three tables and 0065's on `chain_assets`. Keys as `0x`-hex; no secret
   * exists in any of these tables to be read (C8).
   */
  async custodyAcrossOperators(viewerUserId: string): Promise<CustodyRead> {
    const hex = (b: Buffer): string => `0x${b.toString("hex")}`;
    return withUser(viewerUserId, async (tx) => {
      const issuers = await tx
        .select({
          tenantId: chainIssuerAccounts.tenantId,
          legalEntityId: chainIssuerAccounts.legalEntityId,
          accountKey: chainIssuerAccounts.accountPublicKey,
          label: chainIssuerAccounts.derivationLabel,
          registeredAt: chainIssuerAccounts.registeredAt,
        })
        .from(chainIssuerAccounts)
        .orderBy(asc(chainIssuerAccounts.createdAt), asc(chainIssuerAccounts.id));
      const investors = await tx
        .select({
          tenantId: chainInvestorAccounts.tenantId,
          participationId: chainInvestorAccounts.participationId,
          accountKey: chainInvestorAccounts.accountPublicKey,
          label: chainInvestorAccounts.derivationLabel,
          registeredAt: chainInvestorAccounts.registeredAt,
        })
        .from(chainInvestorAccounts)
        .orderBy(asc(chainInvestorAccounts.createdAt), asc(chainInvestorAccounts.id));
      // SEAT 0 IS THE PLATFORM'S: `create_asset` names the Tier-0 key at index 0, mediator and auditor (ADR-0019).
      const seats = await tx
        .select({
          tenantId: chainAssetSeats.tenantId,
          assetId: chainAssets.assetId,
          onChainAssetId: chainAssets.onChainAssetId,
          isMediator: chainAssetSeats.isMediator,
          isAuditor: chainAssetSeats.isAuditor,
          encryptionKey: chainAssetSeats.encryptionKey,
        })
        .from(chainAssetSeats)
        .innerJoin(chainAssets, and(eq(chainAssets.tenantId, chainAssetSeats.tenantId), eq(chainAssets.id, chainAssetSeats.chainAssetId)))
        .where(eq(chainAssetSeats.seatIndex, 0))
        .orderBy(asc(chainAssets.onChainAssetId), asc(chainAssetSeats.id));
      return {
        issuers: issuers.map((row) => ({ ...row, accountKey: hex(row.accountKey) })),
        investors: investors.map((row) => ({ ...row, accountKey: hex(row.accountKey) })),
        platformSeats: seats.map((row) => ({ ...row, encryptionKey: hex(row.encryptionKey) })),
      };
    });
  }

  /** EACH OPERATOR'S OPEN JOBS, by tenant: queued, running, and failed with a retry scheduled — never done, never a hand's (`OPEN`). */
  async queueByTenant(viewerUserId: string): Promise<Map<string, number>> {
    const rows = await withUser(viewerUserId, (tx) =>
      tx
        .select({
          tenantId: chainJobs.tenantId,
          open: sql<string>`count(*) filter (where ${OPEN})`,
        })
        .from(chainJobs)
        .groupBy(chainJobs.tenantId),
    );
    return new Map(rows.map((row) => [row.tenantId, whole(row.open)] as const).filter(([, open]) => open > 0));
  }

  /**
   * EACH OPERATOR'S ASSETS ON CHAIN, by tenant — by the settle interlock's own
   * predicate, `isOnChain` (desk chore 10): a complete half WITH its id. Asked
   * here so `platform` never reads `chain_assets` (rule 5).
   */
  async onChainByTenant(viewerUserId: string): Promise<Map<string, number>> {
    const halves = await withUser(viewerUserId, (tx) =>
      tx
        .select({ tenantId: chainAssets.tenantId, burstState: chainAssets.burstState, onChainAssetId: chainAssets.onChainAssetId })
        .from(chainAssets),
    );
    const counted = new Map<string, number>();
    for (const half of halves) if (isOnChain(half)) counted.set(half.tenantId, (counted.get(half.tenantId) ?? 0) + 1);
    return counted;
  }

  /**
   * WHAT THE SERVICE LAST SAID OF ITSELF, AND NOTHING ELSE — one query of the
   * status row (chain chore 3; addendum 1, H). The Audit tab's Cap table head
   * says why the cursor stands still while the watcher is halted, and needs
   * no queue counts for it; `serviceHealth` keeps the counts for the readers
   * whose findings use them.
   */
  async serviceObservation(): Promise<ServiceObservation | null> {
    return this.observation();
  }

  /**
   * What the service last reported about itself — #108, and it now has a home.
   *
   * UNTENANTED, because none of it is a tenant's fact: the runtime version, the
   * curve-tree roots and the worker's pulse are identical for every tenant. The
   * table has no tenant column and a role-scoped policy instead, so this read is
   * outside `withTenant` deliberately rather than by omission.
   *
   * `null` still means **not recorded** — no worker has ever written a row — and
   * the panel says so in those words. A worker that has stopped is a different
   * thing: the row is there and its heartbeat is old, which is the state
   * staleness exists to make visible.
   */
  private async observation(): Promise<ServiceObservation | null> {
    const [row] = await db
      .select(OBSERVED)
      .from(chainServiceStatus)
      // THE CONTINUOUS WORKER, NOT WHICHEVER ROW COMES BACK FIRST.
      //
      // This was a bare `.limit(1)` — no filter, no ORDER BY — and it was right
      // by luck while `chain_service_status` held one row. PR 6a gave the
      // one-shot drain its own instance name (`chain.rs`'s `INSTANCE_ONCE`, and
      // the comment there is where the convention is explained), so the table
      // now holds two and the panel was rendering the planner's choice.
      //
      // Both mistakes are silent. A stale `-once` row beside a live `serve`
      // reports a dead worker; a fresh `-once` row masks a `serve` that has
      // genuinely stopped. The label says "worker heartbeat" either way.
      //
      // ORDER BY IS NOT THE FIX ON ITS OWN — the one-shot's pulse is often the
      // fresher of the two, because it runs a burst and then exits. The filter
      // is what makes this the right row; the ordering only settles ties between
      // continuous workers, which is a shape this deployment does not yet have
      // and should not answer arbitrarily when it does.
      //
      // The same idiom as #111's unfiltered issuer-account read. Found by the
      // audit of the PR that created the second row (#116).
      .where(notLike(chainServiceStatus.instance, ONE_SHOT_LIKE))
      .orderBy(desc(chainServiceStatus.heartbeatAt))
      .limit(1);

    if (!row) return null;

    return {
      runtimeSpecVersion: row.runtimeSpecVersion,
      dartRev: row.dartRev,
      lastSyncedBlock: row.lastSyncedBlock,
      rootMatches: row.rootMatches,
      accountRootAgeSeconds: row.accountRootAgeSeconds,
      assetRootAgeSeconds: row.assetRootAgeSeconds,
      heartbeatAt: row.heartbeatAt,
      vendoredSpecVersion: row.vendoredSpecVersion,
      versionPairAt: row.versionPairAt,
      versionPairBy: row.versionPairBy,
      // THE WATCHER'S HALT (chain chore 3; migration 0062) — the block a bigint, as the cursor's is.
      watchHaltedAt: row.watchHaltedAt,
      watchHaltBlock: row.watchHaltBlock,
      watchHaltText: row.watchHaltText,
    };
  }

  // ── The enqueue, in one place ───────────────────────────────────────────

  /**
   * Writes intent, idempotently, and returns the job either way.
   *
   * TWO MECHANISMS, BOTH NEEDED. `on conflict do nothing` means the second call
   * inserts nothing; the re-read means it still returns the FIRST call's job
   * with `deduplicated: true`. Without the re-read a repeat would return
   * nothing and a caller would have to treat convergence as an error, which is
   * convergence in name only.
   *
   * `returning` on a do-nothing conflict yields zero rows — that is Postgres's
   * documented behaviour and it is the whole reason the second query exists,
   * not a defensive extra.
   */
  private async enqueue(
    tx: Parameters<Parameters<typeof withTenant>[1]>[0],
    tenantId: string,
    kind: JobKind,
    domainRef: string,
    /**
     * The command's own parameters — SPEC-0004 C29's "intent", stored beside the
     * reference because the reference alone is half a command.
     *
     * VALUES ARE STRINGS, and that is iron rule 1 rather than a serialisation
     * detail: amounts cross this boundary as integers or strings, never floats
     * (C26). A `bigint` does not survive `JSON.stringify` at all — it throws —
     * so the alternative is not "a number", it is a lossy `Number()` above 2^53.
     */
    params?: Record<string, string>,
    /**
     * The settlement this job is about, when it exists at enqueue time (P34).
     * Only a producer whose settlement row already exists can name it —
     * `mediate` does; `settle`'s row is the worker's to create.
     */
    settlementId?: string,
  ): Promise<Accepted> {
    const [inserted] = await tx
      .insert(chainJobs)
      .values({ tenantId, kind, domainRef, params: params ?? null, settlementId: settlementId ?? null })
      // THE PREDICATE MUST MATCH THE INDEX'S (rider 2 on #119). The idempotency
      // key is partial now — `WHERE state <> 'failed'` — and Postgres will not
      // infer a partial index from a bare conflict target. Without this the
      // insert fails outright with "no unique or exclusion constraint matching
      // the ON CONFLICT specification", which is at least loud: every enqueue
      // test went red the moment the index changed shape.
      .onConflictDoNothing({
        target: [chainJobs.kind, chainJobs.domainRef],
        where: sql`${chainJobs.state} <> 'failed'`,
      })
      .returning({ id: chainJobs.id });

    if (inserted) {
      return { outcome: "accepted", job: { id: inserted.id, kind }, deduplicated: false };
    }

    // THE LIVE JOB, NOT WHICHEVER ROW COMES BACK (rider 2 on #119).
    //
    // A `failed` row no longer holds the idempotency key, so a retry INSERTS a
    // fresh job and the old failure stays as history — which means two rows can
    // share `(kind, domain_ref)` from that moment: one failed, one live. An
    // unfiltered `limit 1` here would hand the caller a `JobRef` naming the
    // FAILURE, and everything downstream would treat a dead row as the work it
    // just queued.
    //
    // Reaching this branch at all means the insert conflicted, which the partial
    // index only allows against a non-failed row — so the filter names the row
    // that caused the conflict rather than guessing.
    const [existing] = await tx
      .select({ id: chainJobs.id })
      .from(chainJobs)
      .where(
        and(
          eq(chainJobs.kind, kind),
          eq(chainJobs.domainRef, domainRef),
          ne(chainJobs.state, "failed"),
        ),
      )
      .limit(1);

    if (!existing) {
      // Unreachable barring a concurrent DELETE, which no role holds. Thrown
      // rather than faked into a plausible-looking job: a JobRef naming nothing
      // is worse than a loud failure, because everything downstream would treat
      // it as real work.
      throw new Error(
        `chain seam: ${kind} for ${domainRef} neither inserted nor found`,
      );
    }

    return { outcome: "accepted", job: { id: existing.id, kind }, deduplicated: true };
  }
}

/** Re-exported so callers need not know which file a refusal came from. */
export type { Refusal };
