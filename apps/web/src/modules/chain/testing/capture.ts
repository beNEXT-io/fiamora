import type { Sidecar } from "../sidecar";

/**
 * THE CAPTURE MECHANISM — SPEC-0004 C55.
 *
 * One function, deliberately: the SAME script captures from the mock (PR 2) and
 * from the real sidecar (PR 3). If they were two scripts they would drift, and
 * a comparison between two differently-produced records proves nothing about
 * the things that produced them.
 *
 * It takes a `Sidecar` and exercises it. What comes back is written down
 * verbatim, with a `provenance` stamp naming which implementation answered.
 * That stamp is what makes the parity assertion possible at all — and what
 * makes its ABSENCE visible today, which is the whole reason C55's second half
 * is a disclosed gap rather than a quiet pass.
 */

/** One recorded exchange: what was asked, and what came back. */
export interface Capture {
  /** `mock` today; `sidecar` from PR 3. Never hand-written. */
  readonly provenance: "mock" | "sidecar";
  /** Which interaction this is — stable, so captures can be matched up. */
  readonly interaction: string;
  /**
   * The request, serialised. `bigint` has no JSON form, so it is written as a
   * decimal STRING — which is C26's other permitted crossing, not a workaround:
   * "amounts cross the seam as integers or strings, never floats".
   */
  readonly request: unknown;
  readonly response: unknown;
}

/** JSON that keeps bigints exact. `Number` would silently round above 2^53. */
function serialisable(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, v: unknown) => (typeof v === "bigint" ? v.toString() : v)),
  ) as unknown;
}

/**
 * Drives a sidecar through the interactions the contract pins, in order.
 *
 * THE ORDER MATTERS AND IS PART OF THE CONTRACT. `submit` twice with the same
 * reference is not two copies of one interaction — the second is the
 * deduplication case (C24), and a capture set that omitted it would let a
 * sidecar lose idempotency without any fixture noticing.
 */
export async function captureContract(
  sidecar: Sidecar,
  provenance: Capture["provenance"],
): Promise<Capture[]> {
  const captures: Capture[] = [];

  const record = (interaction: string, request: unknown, response: unknown) => {
    captures.push({
      provenance,
      interaction,
      request: serialisable(request),
      response: serialisable(response),
    });
  };

  record("health", null, await sidecar.health());

  const first = {
    kind: "tokenize",
    domainRef: "00000000-0000-4000-8000-000000000001",
    params: { supply: 1_000_000n },
  } as const;
  record("submit.first", first, await sidecar.submit(first));

  // The SAME request again — the idempotency case, captured as its own
  // interaction because it has its own response shape (`deduplicated: true`).
  record("submit.repeat", first, await sidecar.submit(first));

  const other = {
    kind: "settle",
    domainRef: "00000000-0000-4000-8000-000000000002",
    params: {},
  } as const;
  record("submit.other-kind", other, await sidecar.submit(other));

  return captures;
}
