-- ════════════════════════════════════════════════════════════════════════════
--  THE SETTLE JOB NAMES ITS SETTLEMENT — ruling 38
-- ════════════════════════════════════════════════════════════════════════════
--
-- `tenant_of_settlement` resolves a settlement's tenant through `chain_jobs`,
-- the one table the sidecar's role may read WITHOUT a tenant context (#103):
-- `chain_settlements` is tenant-scoped with FORCE RLS, so an un-contexted read
-- of it returns zero rows and no error.
--
-- It matched `domain_ref = <settlement id>` or `like '<id>:%'`. But `domain_ref`
-- is a job's IDENTITY — the reference it is idempotent on — and for a `settle`
-- job that is the ORDER's id. `revert`, `mediate` and `ingest` happen to key on
-- the settlement; `settle` does not. So a platform settlement's only job named
-- its order, nothing named the settlement, and `sender-state` / `sender-affirm`
-- refused a freshly settled row:
--
--     no chain job names settlement … — these commands act on a settlement
--     that has been acted on
--
-- The gap showed only on the platform path, and only before a rejection: once a
-- mediate or revert job exists, the lookup finds it. That is why the gate met it
-- exactly where it did — at 2A, wanting a baseline before any affirmation.

-- ─── 1 · What the job produced ──────────────────────────────────────────────
--
-- NOT `params`, deliberately. That column carries the producer's INTENT,
-- authored at enqueue inside RLS (ruling 13). A settlement id is an OUTCOME the
-- runner mints at run time; writing it into `params` would have the runner edit
-- the intent it was handed, blurring a boundary the schema keeps everywhere else.
--
-- Nullable, and null forever for every kind that produces no settlement.
ALTER TABLE "chain_jobs" ADD COLUMN "settlement_id" uuid;--> statement-breakpoint

-- ─── 2 · Same-tenant by key (ADR-0015) ──────────────────────────────────────
--
-- This column exists so an UNCONTEXTED read can derive a tenant from it, so the
-- guarantee that it cannot name another tenant's settlement is the whole point
-- rather than a formality. MATCH SIMPLE leaves it unenforced while null, which
-- is the same shape and the same reason as `chain_settlements.order_id`.
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_tenant_settlement_fk" FOREIGN KEY ("tenant_id","settlement_id") REFERENCES "public"."chain_settlements"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chain_jobs_settlement_idx" ON "chain_jobs" USING btree ("settlement_id");--> statement-breakpoint

-- ─── 3 · The backfill, so the fix is not forward-only ───────────────────────
--
-- Every settle job already records its order, and every platform settlement
-- already records the order it belongs to. The join is exact — `order_id` is
-- unique on `chain_settlements` where not null (C32) — so this is a derivation,
-- not a guess, and it needs no assertion of the kind 0042 required.
--
-- Without it, every settlement that existed before this migration stays
-- unfindable by the very commands the ruling is fixing. Same-tenant on both
-- sides, so it cannot cross a boundary even in principle.
UPDATE chain_jobs j
   SET settlement_id = cs.id
  FROM chain_settlements cs
 WHERE j.kind = 'settle'
   AND j.settlement_id IS NULL
   AND cs.tenant_id = j.tenant_id
   AND cs.order_id::text = j.domain_ref;
