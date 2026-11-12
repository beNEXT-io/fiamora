/**
 * CHAIN MODULE — future Custody & Chain Gateway service (ADR-0002, ADR-0017).
 *
 * The only module that talks to a blockchain or holds signing material — and in
 * this process it does neither, because both live behind the seam in a separate
 * Rust process at `services/chain` (the GPL-3.0 boundary; see that directory's
 * README). What is here is the seam: four commands that write intent, four
 * reads that answer from Postgres, and a typed taxonomy that keeps a decision
 * distinguishable from a failure to decide.
 *
 * WHAT REPLACED WHAT. This file previously held a pre-SPEC-0004 `ChainAdapter`
 * with `createAsset`/`settle`, a `ticker` and a human-readable `reference`.
 * SPEC-0004 supersedes all three: the command set is different, the on-chain
 * code is opaque by doctrine (C12) rather than a ticker, and settlement is
 * asynchronous through an outbox rather than a call that returns a `txHash`.
 * Both interfaces would have been two contracts for one seam, and the older one
 * described a design the spec rejected — so it is gone rather than deprecated.
 *
 * PUBLIC INTERFACE ONLY (modules/README rule 1). Everything below is what other
 * modules and the app may use; nothing imports past this file.
 */

export { CHAIN_JOB_KINDS, ChainSeam, JOB_ACT_DOOR_WORDS, JobActDoorRefusal, SUBJECT_STANDINGS } from "./seam";
export type { ChainJobKind, JobActDoorWord, SubjectStanding } from "./seam";
export { blockFor } from "./block";

export {
  FAULT_SENTINEL,
  FAULT_CODES,
  REFUSAL_CODES,
  JOB_KINDS,
  fault,
  refuse,
  isAccepted,
  isFault,
  isRefusal,
  toJobError,
} from "./errors";

export type {
  Accepted,
  CommandResult,
  Fault,
  FaultCode,
  JobKind,
  JobRef,
  Refusal,
  RefusalCode,
  TaxonomyResult,
} from "./errors";

export { SUPPLY_CEILING } from "./ceiling";

export type {
  AssetRef,
  OrderRef,
  ParticipationRef,
  SettlementRef,
  VerdictRef,
} from "./refs";

/* ══════════════════════════════════════════════════════════════════════════
 * TOMBSTONE — the wire protocol, retired 25 Aug 2026 (issue #105).
 *
 * `Sidecar`, `SidecarHealth`, `SubmitRequest`, `SubmitResponse` and
 * `SidecarTransportError` were exported here. They described an RPC between
 * `apps/web` and `services/chain` that the architecture replaced with an
 * outbox: the app writes intent to `chain_jobs` in its own transaction and the
 * service drains it. Nothing ever called `submit`.
 *
 * IT WAS NOT MERELY UNUSED — IT WAS ACTIVELY MISLEADING. PR 4b's checkpoint
 * found `enqueue` dropping the operator's supply, and CI stayed green over it
 * because the only contract test for `params` pointed at `Sidecar.submit`. The
 * dead channel held the fixtures while the live one had none. A surface nothing
 * calls does not sit quietly; it absorbs the tests that belonged elsewhere.
 *
 * C55's spirit re-aims at the real channel: the TypeScript side asserts what
 * `enqueue` WRITES, the Rust side asserts what the worker READS, and both are
 * measured against one committed row-shape fixture — shared facts live in
 * formats both sides read.
 *
 * If a wire protocol is ever wanted again, it comes back with the thing that
 * needs it, not as a shape kept warm.
 * ══════════════════════════════════════════════════════════════════════════ */

export type {
  AssetRevertJobView,
  AssetSettlementLegView,
  AssetSettlementView,
  BlockChoice,
  ChainAssetView,
  ChainHalfRead,
  ChainPanelView,
  ChainPartyRef,
  CustodyRead,
  EvidenceRow,
  GatewayInstance,
  JobAct,
  JobCounts,
  JobRead,
  JobsFilter,
  JobsRead,
  JobStanding,
  IngestedLegView,
  IngestedSettlementView,
  IngestDisposition,
  InterpreterCursor,
  JudgedExternalView,
  JudgedLegView,
  HandView,
  LaidHand,
  MediateJobRead,
  MediateJobView,
  MediationHand,
  QueueAcross,
  RegisterPosition,
  RejectEvidence,
  SeatView,
  ServiceObservation,
  HoldingPosition,
  HoldingsView,
  ServiceHealth,
  SettlementState,
  SettlementView,
  SubjectRead,
  SubjectsRead,
} from "./views";
