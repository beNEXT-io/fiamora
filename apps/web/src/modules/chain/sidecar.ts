import type { FaultCode } from "./errors";

/**
 * THE PROCESS BOUNDARY, as a TypeScript interface — SPEC-0004 / ADR-0017.
 *
 * The real implementation is a Rust process at `services/chain` that links
 * `polymesh-dart` (GPL-3.0). That licence is why this is a socket and not a
 * library, and this interface is the whole of what crosses it. PR 2 defines the
 * boundary and the mock; PR 3 puts a real process behind it.
 *
 * SHAPED LIKE A REMOTE CALL FROM THE FIRST LINE (modules/README rule 3): one
 * request object in, one response object out, no shared mutable state, no
 * callbacks, no streaming. Not because PR 2 needs any of that — the mock is an
 * in-process object — but because the alternative is discovering at PR 3 that
 * the convenient shape does not survive serialisation.
 *
 * NO KEY MATERIAL CROSSES IT (C8). Nothing here accepts or returns a private
 * key, a seed, or a mnemonic. Public keys cross as bytes because they are
 * public; that is the entire concession.
 *
 * NO FLOATS CROSS IT (C26). Token counts are `bigint`. The reference UI's
 * `toSmallestUnit()` — `parseFloat` then `Math.floor(amount * 10 ** decimals)` —
 * is the counter-exhibit named in the spike report, and it is not ported.
 */

/** What the sidecar reports about itself. Read-only, cheap, never a decision. */
export interface SidecarHealth {
  /** The sidecar answered at all. */
  readonly reachable: boolean;
  /** The pinned `polymesh-dart` revision, as a git SHA. */
  readonly dartRev: string;
  /** The runtime `specVersion` the sidecar last saw. */
  readonly runtimeSpecVersion: number;
  /** Age of the curve-tree root the replica holds, in seconds (C31). */
  readonly replicaRootAgeSeconds: number;
  /** Set when the sidecar knows it cannot serve — the fault it would raise. */
  readonly degraded: FaultCode | null;
}

/**
 * A submission request. INTENT ONLY — never a built proof (C29).
 *
 * The job stores intent and the proof is generated at submission, because a
 * proof built against a root that has since moved is a proof that will fail. A
 * queued proof is a proof that will fail; that is the whole reason this carries
 * references rather than bytes.
 */
export interface SubmitRequest {
  /** Which of the outbox kinds this is — the sidecar dispatches on it. */
  readonly kind: string;
  /** The domain reference that is also the idempotency key (C24). */
  readonly domainRef: string;
  /**
   * Opaque, already-validated parameters. `bigint` is permitted; `number` is
   * not, and the seam's source scan is what keeps that true.
   */
  readonly params: Readonly<Record<string, string | bigint | boolean>>;
}

/** A submission response. The sidecar reports what it did, never what it decided. */
export interface SubmitResponse {
  /** The sidecar's own handle for the submitted work. */
  readonly submissionRef: string;
  /** True when the sidecar recognised this domainRef and did not resubmit. */
  readonly deduplicated: boolean;
}

/**
 * The counterparty. Two implementations: the mock (PR 2) and the real process
 * (PR 3).
 *
 * Every method may throw a `SidecarTransportError` — and NOTHING ELSE. The seam
 * turns that into a `Fault`; anything else escaping would reach a caller as an
 * untyped throw, which is precisely the "we could not decide" case arriving
 * dressed as a crash.
 */
export interface Sidecar {
  health(): Promise<SidecarHealth>;
  submit(request: SubmitRequest): Promise<SubmitResponse>;
}

/**
 * The one throw the seam expects from a sidecar, carrying the fault it becomes.
 *
 * Typed at the boundary rather than sniffed afterwards: the seam should never be
 * in the business of deciding whether an `ECONNREFUSED` means the process is
 * down or the node is unreachable. Whatever knows — the transport — says so.
 */
export class SidecarTransportError extends Error {
  constructor(
    readonly faultCode: FaultCode,
    message: string,
  ) {
    super(message);
    this.name = "SidecarTransportError";
  }
}
