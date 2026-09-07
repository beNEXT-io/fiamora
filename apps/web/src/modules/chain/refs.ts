/**
 * DOMAIN REFERENCES — the seam's vocabulary, and its idempotency keys.
 *
 * SPEC-0004 C24: "The domain reference **is** the idempotency key — there is no
 * caller-supplied key to get wrong — so a repeat is structurally the same
 * command and converges."
 *
 * That sentence is why these are types rather than bare strings. A caller who
 * cannot pass an idempotency key cannot pass a *wrong* one; the only way to
 * repeat a command is to name the same domain row, which is the same command.
 * The failure mode this removes is the classic one — a retry that generates a
 * fresh key and enqueues a second copy of work already queued.
 *
 * WHY EACH CARRIES ITS TENANT. Not because a caller supplies it — iron rule 2
 * forbids trusting a tenant id from user input, and every construction site
 * derives it from the session. It is here because every read runs inside
 * `withTenant`, which needs one, and because a reference that travels without
 * its tenant is a reference that can be resolved in the wrong one. The spec
 * prints `tokenize(assetRef, supply)`; `assetRef` is this, not a bare uuid.
 */

/** A domain asset in `platform`. */
export interface AssetRef {
  readonly tenantId: string;
  readonly assetId: string;
}

/** A participation — one investor at one marketplace under one tenant. */
export interface ParticipationRef {
  readonly tenantId: string;
  readonly participationId: string;
}

/** An accepted order. */
export interface OrderRef {
  readonly tenantId: string;
  readonly orderId: string;
}

/** A settlement row this system knows about, platform-raised or external. */
export interface SettlementRef {
  readonly tenantId: string;
  readonly settlementId: string;
}

/** A persisted verdict. The seam passes it; it never reads it (C28). */
export interface VerdictRef {
  readonly tenantId: string;
  readonly verdictId: string;
}

/**
 * The string form written to `chain_jobs.domain_ref`.
 *
 * THE BARE UUID, deliberately, and the alternative is worth naming because it
 * looks tidier. A readable scheme — `asset:<slug>` or `<tenant>/<asset>` —
 * would be a second identifier to keep correct, and `chain_jobs`' uniqueness is
 * `unique(kind, domain_ref)` which spans ALL TENANTS. A tenant-relative key
 * under a cross-tenant unique index is a collision between two tenants' work,
 * showing up as one tenant's command being reported as a duplicate of another's.
 * A uuid is already globally unique, so there is nothing to get wrong.
 *
 * The `kind` half of the key is what separates a `settle` from a `mediate` on
 * the same reference — two different pieces of work that must not collide.
 */
export function domainRefOf(
  ref: AssetRef | ParticipationRef | OrderRef | SettlementRef,
): string {
  if ("assetId" in ref) return ref.assetId;
  if ("participationId" in ref) return ref.participationId;
  if ("orderId" in ref) return ref.orderId;
  return ref.settlementId;
}

/**
 * A VERDICT'S ANSWER, AS A VALUE — ruling 26.
 *
 * Crosses the seam by name, never as a boolean. The chain service derives its
 * `accept` from this after the database has confirmed the verdict actually said
 * it, so no truth value exists anywhere that the schema has not sworn to.
 */
export type VerdictOutcome = "approved" | "rejected";
