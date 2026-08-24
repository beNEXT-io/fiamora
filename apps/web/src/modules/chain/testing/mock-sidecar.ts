import type {
  Sidecar,
  SidecarHealth,
  SubmitRequest,
  SubmitResponse,
} from "../sidecar";
import { SidecarTransportError } from "../sidecar";
import type { FaultCode } from "../errors";

/**
 * THE MOCK SIDECAR — the counterparty for the deterministic gate (C54).
 *
 * `pnpm chain` never touches a node, so the seam needs something on the other
 * side of the process boundary that behaves like one. This is it: in-process,
 * synchronous underneath, and incapable of opening a socket — it imports no
 * transport of any kind, which is a property the C54 guard asserts rather than
 * a promise this comment makes.
 *
 * IT IS A COUNTERPARTY, NOT A STUB. It keeps submission state, so a second
 * submit of the same `domainRef` reports `deduplicated: true` the way a real
 * sidecar's own idempotency would. Without that, the seam's idempotency tests
 * would be testing only the database's unique index, and the sidecar half of
 * C24 would be untested until PR 3 — passing, and meaning nothing.
 *
 * IT CAN FAIL ON PURPOSE. `failWith` makes every subsequent call throw a
 * `SidecarTransportError`, which is how the fault half of the taxonomy is
 * reachable at all in a network-free gate. A taxonomy whose faults are
 * unreachable in tests is a taxonomy nobody has ever seen work.
 *
 * ⚠ WHAT IT CANNOT DO, and this is C55's open half. The mock's shapes are
 * asserted against fixtures — but until PR 3 those fixtures were captured FROM
 * THE MOCK, so the assertion is currently the mock agreeing with itself. That is
 * the mirror failure iron rule 15 exists to prevent, and it is disclosed here
 * rather than left for a reader to discover. The parity that closes it needs
 * captures from the real process, which does not exist yet. See
 * `fixtures/README.md` and the forcing test in `contract.test.ts`.
 */
export class MockSidecar implements Sidecar {
  /** `domainRef` → the submission handle first issued for it. */
  private readonly submissions = new Map<string, string>();
  private nextRef = 1;
  private failure: { code: FaultCode; message: string } | null = null;
  private health_: SidecarHealth = {
    reachable: true,
    // The pin from the spike: `dart-v0.1.0`. A real value rather than "mock",
    // because a fixture carrying "mock" would not survive comparison with a
    // real capture, and the point of the fixtures is that they eventually do.
    dartRev: "bbfb31e3b1edacb860ba87d5862437b67aac391a",
    // Polymesh 8.x, which is the era `polymesh-api` 3.14 speaks and the era
    // testnet actually runs (8001000, read from the node in PR 3).
    //
    // THIS WAS `7_000_005` AND THAT WAS WRONG — a runtime two majors adrift,
    // describing a chain nobody runs. Nothing caught it while the mock was the
    // only witness; PR 3's real capture is what gave the contract a second
    // opinion, which is exactly what C55 says fixtures are for. Not the live
    // value, deliberately: a fixture cannot chase a chain that upgrades, so the
    // contract pins the ERA and the shape, not the number.
    runtimeSpecVersion: 8_001_000,
    replicaRootAgeSeconds: 0,
    degraded: null,
  };

  /** Every call from now on throws — the fault path, made reachable. */
  failWith(code: FaultCode, message = `mock sidecar: ${code}`): void {
    this.failure = { code, message };
  }

  /** Back to answering. */
  recover(): void {
    this.failure = null;
  }

  /** Override what `health()` reports — for the degraded-but-reachable cases. */
  setHealth(patch: Partial<SidecarHealth>): void {
    this.health_ = { ...this.health_, ...patch };
  }

  /** What has actually been submitted, for assertions about convergence. */
  submissionCount(): number {
    return this.submissions.size;
  }

  async health(): Promise<SidecarHealth> {
    this.throwIfFailing();
    return this.health_;
  }

  async submit(request: SubmitRequest): Promise<SubmitResponse> {
    this.throwIfFailing();

    // Keyed on `kind` AND `domainRef`, matching `chain_jobs`' own
    // `unique(kind, domain_ref)`. Keying on `domainRef` alone would make a
    // `settle` and a `mediate` for the same reference collide — two different
    // pieces of work, one key, and the second silently reported as a duplicate.
    const key = `${request.kind}:${request.domainRef}`;
    const existing = this.submissions.get(key);
    if (existing) return { submissionRef: existing, deduplicated: true };

    const submissionRef = `mock-submission-${this.nextRef++}`;
    this.submissions.set(key, submissionRef);
    return { submissionRef, deduplicated: false };
  }

  private throwIfFailing(): void {
    if (this.failure) {
      throw new SidecarTransportError(this.failure.code, this.failure.message);
    }
  }
}
