/**
 * H3 — A TEST-HARNESS ACT (ruling 32): reject a PLATFORM settlement by hand.
 *
 *   npx tsx scripts/platform-reject.mts <settlement-uuid>
 *
 * # Why this exists
 *
 * The only mediate producer in the application is `refuseIngestedSettlement`,
 * and it is EXTERNAL-ONLY by its authorization read: it takes its candidates
 * from `ingestedAwaitingVerdict`, which selects `origin = 'external'`. That
 * scoping is deliberate and stays — ruling 31 put the refusal where the
 * operator's queue is, and the queue is strangers' settlements.
 *
 * Part 3 of the gate runbook needs the same arc performed against a settlement
 * the PLATFORM raised, so A1 can be discharged on a sender whose keys we hold.
 * No production path does that and none should. This is the hand that does,
 * named a harness act here and in its output.
 *
 * # It widens nothing
 *
 * `refuseIngestedSettlement` is untouched. This script authors the verdict and
 * raises the job through the SAME public seams any caller uses — `recordVerdict`
 * and `seam.mediate` — so the FK gate remains the only thing that lets the
 * runner sign. Ruling 25 is not bypassed; it is exercised.
 *
 * # The letter, exactly as ruling 31 shaped it
 *
 * `REFUSE_SETTLEMENT` · `allowed = false` · subject NULL · ruleset NULL. All
 * four are enforced in DDL by 0043, so a mistake here is refused by the
 * database rather than recorded — this script cannot mint a malformed refusal
 * even if it tried.
 */
import { existsSync } from "node:fs";
import { Client } from "pg";
import { closeDatabase } from "../src/db";
import { recordVerdict } from "../src/modules/compliance";
import { ChainSeam, isRefusal } from "../src/modules/chain";
import { ReferredSettlementError, assertNotReferred } from "../src/modules/platform";

// The app loads `.env` for itself; a script does not. Same mechanism the smoke
// uses — a Node built-in, no dotenv.
if (existsSync(".env")) process.loadEnvFile(".env");

const settlementId = process.argv[2];
if (!settlementId) {
  console.error("usage: npx tsx scripts/platform-reject.mts <settlement-uuid>");
  process.exit(2);
}

const ownerUrl = process.env.MIGRATION_DATABASE_URL;
if (!ownerUrl) {
  console.error("MIGRATION_DATABASE_URL is not set — this act reads the settlement it rejects");
  process.exit(2);
}

const owner = new Client({ connectionString: ownerUrl });
await owner.connect();

try {
  // THE SETTLEMENT, READ AS THE OWNER. `chain_settlements` is tenant-scoped
  // with FORCE RLS and the tenant is what we are trying to learn, so this one
  // read crosses tenants deliberately — exactly as `sweepFixtures` does.
  const { rows } = await owner.query(
    `select cs.tenant_id, cs.origin, cs.order_id, cs.domain_state, cs.verdict_id,
            cs.settlement_ref, ca.asset_id
       from chain_settlements cs
       join chain_assets ca on ca.tenant_id = cs.tenant_id and ca.id = cs.chain_asset_id
      where cs.id = $1`,
    [settlementId],
  );
  const settlement = rows[0];
  if (!settlement) {
    console.error(`no settlement ${settlementId}`);
    process.exit(1);
  }

  // PLATFORM ONLY, and the refusal says why. An external settlement has its own
  // path — the operator's queue — and routing one through this hand act would
  // be reaching around the authorization ruling 31 placed there on purpose.
  if (settlement.origin !== "platform") {
    console.error(
      `settlement ${settlementId} is origin='${settlement.origin}'. This act is for PLATFORM ` +
        `settlements only; an external one is refused through the operator's queue, which is ` +
        `where ruling 31 put that decision.`,
    );
    process.exit(1);
  }
  if (settlement.verdict_id) {
    console.error(
      `settlement ${settlementId} already carries verdict ${settlement.verdict_id} — it has ` +
        `been judged, and a second judgment is not this act's to make`,
    );
    process.exit(1);
  }
  // A CASE REFERRED TO A PERSON IS THE MEDIATE TAB'S (SPEC-0005 W1, addendum 3
  // #2): asked of `platform`'s one guard before anything is recorded or raised.
  try {
    await assertNotReferred(settlement.tenant_id as string, settlement.order_id as string | null);
  } catch (cause) {
    if (!(cause instanceof ReferredSettlementError)) throw cause;
    console.error(`settlement ${settlementId}: ${cause.message}`);
    process.exit(1);
  }

  const { rows: legs } = await owner.query(
    `select leg_id, amount, encode(sender_account_key,'hex') as sender,
            encode(receiver_account_key,'hex') as receiver
       from chain_settlement_legs where settlement_id = $1 order by leg_id`,
    [settlementId],
  );

  console.log("── platform rejection (TEST-HARNESS ACT) ────────");
  console.log(`settlement : ${settlementId}`);
  console.log(`tenant     : ${settlement.tenant_id}`);
  console.log(`origin     : ${settlement.origin}`);
  console.log(`domain     : ${settlement.domain_state}`);
  console.log(
    `reference  : ${settlement.settlement_ref ? `0x${settlement.settlement_ref.toString("hex")}` : "not yet recorded"}`,
  );
  console.log(`asset      : ${settlement.asset_id}`);
  console.log(`legs       : ${legs.length}`);
  for (const l of legs) {
    console.log(`  leg ${l.leg_id}: ${l.amount} tokens  ${l.sender.slice(0, 16)}… → ${l.receiver.slice(0, 16)}…`);
  }

  // THE VERDICT, BEFORE THE JOB. Ruling 25 put the gate at the signature and
  // made the widened FK its oracle: the runner cannot record — therefore cannot
  // sign — an outcome no persisted verdict authorises. A crash between the two
  // leaves a judgment nobody acted on, which is inert and visible.
  const { verdictId, deduplicated } = await recordVerdict({
    tenantId: settlement.tenant_id as string,
    // NULL, ALWAYS — the refusal judges the SETTLEMENT, never a person, even
    // though this one's sender IS ours. 0043's biconditional enforces it.
    subjectId: null,
    action: "REFUSE_SETTLEMENT",
    allowed: false,
    // A HARNESS CODE, and it says so. It must never be produced by a
    // production path; if it ever appears from one, that is a finding.
    reasons: ["GATE_HARNESS_PLATFORM_REJECTION"],
    rulesetVersion: null,
    context: {
      settlementId,
      settlementRef: settlement.settlement_ref
        ? `0x${settlement.settlement_ref.toString("hex")}`
        : null,
      assetId: settlement.asset_id,
      origin: settlement.origin,
      domainStateAtRejection: settlement.domain_state,
      harness: "scripts/platform-reject.mts — ruling 32 H3",
      legs: legs.map((l: Record<string, unknown>) => ({
        legId: l.leg_id,
        amount: String(l.amount),
        senderAccountKey: `0x${l.sender}`,
        receiverAccountKey: `0x${l.receiver}`,
      })),
    },
    // THE SAME REFERENCE the operator's path uses: one settlement, one refusal
    // verdict, whichever hand authored it. A second run converges rather than
    // writing a second judgment.
    reference: `settlement.refused:${settlementId}`,
  });
  console.log(`\nverdict    : ${verdictId}${deduplicated ? " (converged on one already recorded)" : ""}`);

  // THE SIGNATURE'S INSTRUCTION. `rejected` BY NAME — the runner derives
  // `accept` from the outcome the FK has already sworn to.
  const raised = await new ChainSeam().mediate(
    { tenantId: settlement.tenant_id as string, settlementId },
    { tenantId: settlement.tenant_id as string, verdictId },
    "rejected",
  );
  if (isRefusal(raised)) {
    console.error(`\nthe mediate raise was REFUSED: ${raised.code} — ${raised.message}`);
    console.error("the verdict stands; the job can be raised again once the cause is cleared");
    process.exit(1);
  }
  console.log(`mediate job: ${raised.job.id}${raised.deduplicated ? " (converged)" : ""}`);
  console.log(
    `\n✓ recorded and raised. Drain it with (serve must be OFF):\n` +
      `    cargo run -q --bin chain-gateway -- drain-once ${raised.job.id}`,
  );
} finally {
  await owner.end();
  // THE SCRIPT ENDS WHEN ITS TICK PRINTS (F-C4's other half, SPEC-0005 W1
  // addendum 4): `recordVerdict`, the referral guard and the seam query through
  // the app-side pool, which nothing here used to close — the process then lived
  // until the pool's idle timeout, as the affirm script did.
  await closeDatabase();
}
