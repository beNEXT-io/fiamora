/**
 * THE APPROVE TWIN OF `platform-reject.mts` — ruling 42(b), P55–P58.
 *
 *   npx tsx scripts/platform-affirm.mts <settlement-uuid>
 *
 * # It runs the rules; it does not decide
 *
 * ADR-0020 says the verdict runs twice. `INVEST` is the first, at order time.
 * This is the second, at settlement time, and it is the SAME engine judging
 * under the offering's pinned ruleset — not a second policy written here. The
 * script asks `compliance.evaluate` and writes whichever letter it gives back:
 * an allowed `SETTLE`, or a refusal. A script that only ever wrote approvals
 * would be a rubber stamp with a rules engine bolted to its side.
 *
 * # Why it lives in the app and not the sidecar
 *
 * ADR-0020's Decision §2: the affirmation submitter reads only PERSISTED
 * verdicts and never judges. C21 makes that structural rather than a
 * discipline — the chain role holds no grant on `verdicts` at all, so the
 * sidecar is incapable of authoring one. The policy act is therefore the app's,
 * and the seam carries a reference across.
 *
 * # Why it is a hand act, for now
 *
 * Automatic scheduling is deferred to the deploy slice. An automatic
 * settlement-time verdict needs something to run it on a schedule and this repo
 * has no scheduler; ADR-0002/0009's extraction trigger is explicit that a
 * background workload outliving request/response gets a Postgres job table
 * first and real infrastructure only when volume demands it. Building one to
 * run a single verdict would be bolting infrastructure on ahead of its trigger.
 * The hand act is honest for a sitting and exercises the identical path the
 * scheduler will later call.
 *
 * # It widens nothing
 *
 * `refuseIngestedSettlement` is untouched and stays external-only. This authors
 * its verdict through `recordVerdict` and raises its job through `seam.mediate`
 * — the same public seams any caller uses — so the composite FK
 * `(tenant_id, verdict_id, verdict_allowed)` remains the only thing that lets
 * the runner sign, and it is exercised rather than bypassed.
 *
 * # No runtime line
 *
 * P29 binds the GATEWAY's commands, which dial a node and can ask it. This is
 * app-side and dials nothing; printing a runtime version it never asked for
 * would be a worse lie than the missing line.
 */
import { existsSync } from "node:fs";
import { Client } from "pg";
import { closeDatabase } from "../src/db";
import { ReferredSettlementError, assertNotReferred, judgeSettlement } from "../src/modules/platform";
import { ChainSeam, isRefusal } from "../src/modules/chain";

if (existsSync(".env")) process.loadEnvFile(".env");

const settlementId = process.argv[2];
if (!settlementId) {
  console.error("usage: npx tsx scripts/platform-affirm.mts <settlement-uuid>");
  process.exit(2);
}

const ownerUrl = process.env.MIGRATION_DATABASE_URL;
if (!ownerUrl) {
  console.error("MIGRATION_DATABASE_URL is not set — this act reads the settlement it judges");
  process.exit(2);
}

const owner = new Client({ connectionString: ownerUrl });
await owner.connect();

try {
  // ONE OWNER-LEVEL READ, and only to learn the tenant and the order.
  //
  // `chain_settlements` is tenant-scoped with FORCE RLS and the tenant is what
  // we are trying to learn, so this read crosses tenants deliberately — exactly
  // as `platform-reject.mts` and `sweepFixtures` do. Everything AFTER it goes
  // through the module seams: the judgment is `platform.judgeSettlement`, which
  // reads the settlement through `ChainSeam` and never touches a chain table,
  // because iron rule 5 is what keeps `platform` an orchestrator.
  const { rows } = await owner.query(
    `select tenant_id, order_id, origin from chain_settlements where id = $1`,
    [settlementId],
  );
  const s = rows[0];
  if (!s) {
    console.error(`no settlement ${settlementId}`);
    process.exit(1);
  }
  if (!s.order_id) {
    console.error(
      `settlement ${settlementId} is origin='${s.origin}' and names no order. A ` +
        `settlement-time verdict names an INVESTOR as its subject, and a stranger's ` +
        `settlement has none of ours; it is judged through the operator's queue, which is ` +
        `where ruling 31 put that decision.`,
    );
    process.exit(1);
  }

  // A CASE REFERRED TO A PERSON IS THE MEDIATE TAB'S (SPEC-0005 W1, addendum 3
  // #2): asked of `platform`'s one guard before anything is judged or raised.
  try {
    await assertNotReferred(s.tenant_id as string, s.order_id as string);
  } catch (cause) {
    if (!(cause instanceof ReferredSettlementError)) throw cause;
    console.error(`settlement ${settlementId}: ${cause.message}`);
    process.exit(1);
  }

  console.log("── settlement-time verdict ────────");
  console.log(`settlement : ${settlementId}`);
  console.log(`tenant     : ${s.tenant_id}`);
  console.log(`order      : ${s.order_id}`);

  const judgment = await judgeSettlement(s.tenant_id as string, s.order_id as string);
  console.log(`subject    : ${judgment.subjectId}`);
  console.log(`ruleset    : ${judgment.rulesetVersion}`);
  console.log(`decision   : ${judgment.allowed ? "allowed" : "refused"}`);
  for (const r of judgment.reasons) console.log(`  reason   : ${r}`);
  console.log(
    `verdict    : ${judgment.verdictId}${judgment.deduplicated ? " (converged on one already recorded)" : ""}`,
  );

  // WHICHEVER LETTER THE RULES GAVE. `accept` is derived by the runner from the
  // outcome the composite FK has already sworn to, so naming the wrong one here
  // cannot produce a signature — it produces a refused job.
  const outcome = judgment.allowed ? "approved" : "rejected";
  const raised = await new ChainSeam().mediate(
    { tenantId: s.tenant_id as string, settlementId },
    { tenantId: s.tenant_id as string, verdictId: judgment.verdictId },
    outcome,
  );
  if (isRefusal(raised)) {
    console.error(`\nthe mediate raise was REFUSED: ${raised.code} — ${raised.message}`);
    console.error("the verdict stands; the job can be raised again once the cause is cleared");
    process.exit(1);
  }
  console.log(`mediate job: ${raised.job.id}${raised.deduplicated ? " (converged)" : ""}`);
  console.log(
    `\n✓ SETTLE ${outcome} — verdict ${judgment.verdictId}, mediate job ${raised.job.id} queued.\n` +
      `  Drain it with (serve must be OFF):\n` +
      `    cargo run -q --bin chain-gateway -- drain-once ${raised.job.id}`,
  );
} finally {
  await owner.end();
  // THE SCRIPT ENDS WHEN ITS TICK PRINTS (F-C4). `judgeSettlement` and the seam
  // query through the app-side pool, which nothing here constructed and nothing
  // here used to close; the process then lived until the pool's idle timeout.
  await closeDatabase();
}
