/**
 * THE M1 ACCEPTANCE NARRATIVE, EXECUTABLE — SPEC-0004 PR 6, C1/C2/C57.
 *
 * `pnpm chain:walkthrough`. Run by hand, on testnet, by a person who then
 * performs the balance check themselves — at the hosted UI, comparing the
 * balance it shows against the supply this run minted.
 *
 * ## It is not a test, and the difference is not pedantry
 *
 * `pnpm chain` is the deterministic gate: network-free (C54), replayable, run
 * three times to make an evidence claim. This dials testnet, spends real
 * testnet fees and takes minutes. It is the same class as
 * `chain:capture:sidecar` — never in CI, never in the gate (C57). Its
 * assertions fail the RUN, loudly; they are not gate tests, and nothing here is
 * counted in "769 passed".
 *
 * ## It drives the app from NOTHING
 *
 * A new legal entity and a new asset, created inside this script through the
 * real forms. Never a reuse of an existing asset — and that is the whole design
 * rather than tidiness. Assets 5–11 carry the pre-fix shared-account anchoring
 * (#111) and stay behind as exhibits of what was fixed; asset 12 is correctly
 * anchored and is still not reused, because a borrowed asset would skip the
 * SILENCE the narrative exists to assert. The arc from nothing is the claim.
 *
 * ## The silence is observed, not assumed
 *
 * C1 says the chain is silent before tokenization. Because the entity and the
 * asset are born inside this script, that silence has to cover entity creation
 * and asset creation too — not merely sign-in and venue.
 *
 * The cheap version counts rows in our own tables and finds none, which proves
 * only that WE wrote nothing down: it would pass unchanged if some path
 * submitted an extrinsic and forgot to record it, which is exactly the failure
 * C1 is about. So the load-bearing witness is the SIGNER'S NONCE — the chain's
 * own count of extrinsics accepted from our account, incremented by the runtime
 * and impossible to increment without a submission. Read at two marks and
 * compared. The local row counts are asserted too, as the cheaper half.
 *
 * No sleeps, no shrugs: every assertion below is an observation with a subject.
 */
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import instances from "../src/modules/chain/instances.json" with { type: "json" };
import {
  assert,
  assertActionsUnbound,
  createHarness,
  idLinkedAs,
} from "./_harness.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..", "..");
const chainDir = path.join(repoRoot, "services", "chain");

const PORT = Number(process.env.WALKTHROUGH_PORT ?? 3410);
const ORIGIN = `http://localhost:${PORT}`;
const SUPPLY = Number(process.env.WALKTHROUGH_SUPPLY ?? 1000);
/*
 * THE RE-ENTRY DOOR (Sitting Five, register item 5(c)). A burst that died past
 * `create_asset` used to leave beats 4 and 5 — the evidence, the panel, the
 * observer export that is the only material for M1's human half — unreachable:
 * the script had no way back in, and its failure text still cited #113 as
 * unfixed. The gateway persists the on-chain id before anything else can fail
 * and `plan(Some(id))` cannot re-create, so the persisted `chain_assets` row IS
 * the resumption point. `WALKTHROUGH_RESUME=<domain asset uuid>` re-enters from
 * it: signs in as that run's operator, adopts a complete burst or drains the
 * queued job by id, and carries on from the evidence. The fresh-run-only claim
 * — four extrinsics against this process's own nonce mark — is not made on a
 * resume; the evidence rows, read from the database, are.
 */
const RESUME = process.env.WALKTHROUGH_RESUME ?? "";

const log = (m) => console.log(`  ${m}`);
const beat = (n, title) => console.log(`\n── ${n} ${title} ${"─".repeat(Math.max(0, 46 - title.length))}`);

let output = "";
let server;

/** One `chain-gateway` invocation. Inherits stderr so its refusals are visible. */
function gateway(args, { capture = false } = {}) {
  return execFileSync("cargo", ["run", "-q", "--bin", "chain-gateway", "--", ...args], {
    cwd: chainDir,
    encoding: "utf8",
    stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"],
    maxBuffer: 32 * 1024 * 1024,
  });
}

/** The signer's on-chain state. `nonce` is the silence witness. */
function signerState() {
  return JSON.parse(gateway(["emit-signer-json"], { capture: true }));
}

async function sql(text, params = []) {
  const url = process.env.MIGRATION_DATABASE_URL;
  assert(url, "MIGRATION_DATABASE_URL is not set — this script reads the database it drove");
  const { Client } = await import("pg");
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
    const { rows } = await client.query(text, params);
    return rows;
  } finally {
    await client.end().catch(() => {});
  }
}

/**
 * Everything the chain half of this system has recorded, as one number per table.
 *
 * Compared between marks. Deliberately counts ALL rows rather than this run's:
  * a count scoped to the fixtures this script plants could only ever catch a row
 * this script created, and what C1 forbids is a row from ANY path.
 */
async function chainRowCounts() {
  const [row] = await sql(`
    select (select count(*) from chain_jobs)::int      as jobs,
           (select count(*) from chain_assets)::int    as assets,
           (select count(*) from chain_evidence)::int  as evidence,
           (select count(*) from chain_issuer_accounts)::int as issuers`);
  return row;
}

/**
 * THE NEGATIVE OBSERVATION (C1).
 *
 * Two subjects, and the first is the one that matters. A local row count is our
 * own bookkeeping; the nonce is the chain's.
 */
function assertSilent(what, before, after, rowsBefore, rowsAfter) {
  assert(
    after.nonce === before.nonce,
    `${what} was NOT chain-silent: the signer's nonce moved ${before.nonce} -> ${after.nonce}, ` +
      `which the runtime does only for an accepted extrinsic (C1)`,
  );
  for (const key of Object.keys(rowsBefore)) {
    assert(
      rowsAfter[key] === rowsBefore[key],
      `${what} wrote to chain_${key}: ${rowsBefore[key]} -> ${rowsAfter[key]} (C1)`,
    );
  }
  log(`✓ ${what} was chain-silent — nonce held at ${after.nonce}, no chain rows written`);
}

// ── preflight ──────────────────────────────────────────────────────────────
//
// REFUSED BEFORE ANYTHING RUNS, not caught afterwards. This script mints on a
// chain; the one configuration it must never meet is a non-testnet network.
//
// A REFUSAL, NOT A CRASH. These run above the `try` that reports everything
// else, so an `assert` here would surface as a stack trace — and a designed
// refusal rendered as a stack trace reads as a bug in the script rather than a
// decision it made. Same distinction the seam draws between a refusal and a
// fault (C27), applied to a shell script's exit.
const refuse = (why) => {
  console.error(`\n✗ WALKTHROUGH REFUSED: ${why}\n`);
  process.exit(1);
};

const chainEnv = path.join(chainDir, ".env");
if (!existsSync(chainEnv)) {
  refuse("services/chain/.env is missing — this needs the sidecar configured");
}
process.loadEnvFile(chainEnv);
const network = process.env.CHAIN_NETWORK ?? "";
if (!/testnet/i.test(network)) {
  refuse(
    `CHAIN_NETWORK is "${network}". This mints on chain and is testnet-only (C57).\n` +
      "  Nothing has been started: no server, no node connection, no key derived.",
  );
}
if (!process.env.MIGRATION_DATABASE_URL) {
  refuse("MIGRATION_DATABASE_URL is not set — this script reads back the database it drove");
}

// A COMPETING WORKER IS A CONFLICT, AND IT MUST BE SAID SO.
//
// Found by running this: a `chain-gateway serve` left over from earlier claimed
// the job between the enqueue and the drain, ran the burst itself, and
// `drain-once` reported "no queued tokenize job" — which is true and reads like
// the enqueue failed. The narrative was fine; the diagnosis it offered was not.
//
// ASKED OF THE HEARTBEAT, not of the process table (rule 15: the live system).
// `serve` writes a pulse every five seconds, so a fresh one means a worker is
// draining this queue right now — whatever it is called and wherever it runs.
// Grepping `ps` for a binary name would miss it running in a container or under
// a different path, and would find it under a shell that merely mentions it.
const [worker] = await (async () => {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query(
      // A CONTINUOUS worker only. `drain-once` beats too — it must, or the panel
      // reports a dead worker straight after the worker did its job — but a
      // one-shot that has finished cannot claim anything. Refusing on its
      // heartbeat blocked two consecutive walkthroughs, the second by the
      // first's own corpse, and cost three runs of the #113 experiment.
      `select instance, extract(epoch from (now() - heartbeat_at))::int as age
         from chain_service_status
        where heartbeat_at > now() - interval '15 seconds'
          and instance not like $1`,
      // THE SUFFIX COMES FROM THE CONTRACT, not from a literal here (#117). The
      // same file the seam imports, so a rename cannot leave this reader behind.
      [`%${instances.oneShotSuffix}`],
    );
    return rows;
  } finally {
    await client.end().catch(() => {});
  }
})();
if (worker) {
  refuse(
    `a chain worker is already draining this queue — "${worker.instance}" beat ${worker.age}s ago.\n` +
      "  It would claim this run's tokenize job and run the burst itself, and this script\n" +
      "  would then report an empty queue. Stop it first:  pkill -f 'chain-gateway serve'",
  );
}

console.log("── the M1 walkthrough ───────────────────────────");
log(`network : ${network}`);
log(`supply  : ${SUPPLY}`);
log("this dials testnet and spends testnet fees. It is not part of `pnpm chain`.\n");

server = spawn("pnpm", ["exec", "next", "dev", "-p", String(PORT)], {
  env: { ...process.env, AUTH_URL: ORIGIN, AUTH_PROVIDER: "stub" },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", (c) => (output += c));
server.stderr.on("data", (c) => (output += c));
const shutdown = () => {
  if (server && !server.killed) server.kill("SIGTERM");
};
process.on("exit", shutdown);
process.on("SIGINT", () => process.exit(130));

const { waitForBoot, submitForm, signInAs } = createHarness({
  origin: ORIGIN,
  readOutput: () => output,
  isAlive: () => (server.exitCode === null ? true : server.exitCode),
});

/**
 * R-59 (SPEC-0005 R1a; addendum 1, F): THE OPENING STOOD ON SIGN-IN'S
 * PROVISIONING. Step 0 signed a fresh address in and was handed an operator of
 * its own; since R1a sign-in provisions nothing, and an operator is made from
 * the console alone. A rewrite in the smoke's new shape — staff seated, the
 * operator made through the console's form — would be a claim nothing checks
 * until it is run live, and this script mints on testnet. So step 0 refuses at
 * once, naming the row — its server spawned but never waited on, nobody
 * signed in, no chain dialled; its vehicle is the first chain chore after R1,
 * where the opening is rewritten and RUN.
 */
function refuseTheOpening() {
  throw new Error(
    "the walkthrough's opening stood on sign-in's provisioning (R-59); its operator is made from the console from the first chain chore after R1",
  );
}

try {
  // ── 0 · refused at once (R-59) ──────────────────────────────────────────
  refuseTheOpening();
  log(`booting \`next dev\` on ${ORIGIN}`);
  await waitForBoot();

  const runId = randomUUID().slice(0, 8).toUpperCase();
  const entityName = `Walkthrough Holdings ${runId} Ltd`;
  const assetName = `Walkthrough Ordinaries ${runId}`;

  // ── 0 · a person, and a tenant ──────────────────────────────────────────
  beat("0 ·", RESUME ? `sign in — resuming ${RESUME}` : "sign in");
  // ON A RESUME the operator is the run's own: the asset's name carries the
  // run id this script gave it, so the sign-in is the same person's.
  let resumed = null;
  if (RESUME) {
    [resumed] = await sql(
      `select a.id, a.legal_entity_id, a.total_supply::text as total_supply, a.name
         from assets a where a.id = $1`,
      [RESUME],
    );
    assert(resumed, `WALKTHROUGH_RESUME names no asset: ${RESUME}`);
    assert(
      /^Walkthrough Ordinaries [0-9A-F]{8}$/.test(resumed.name),
      `the asset ${RESUME} is not one this script created: ${resumed.name}`,
    );
  }
  const runIdOf = resumed ? resumed.name.slice(-8) : runId;
  const { cookie, location: landing } = await signInAs(`walkthrough-${runIdOf.toLowerCase()}@fiamora.test`);
  // THE OPERATOR'S PAGES sit beside the desk sign-in landed on (desk chore 1):
  // a stranger is provisioned an operator and lands on its desk, and a resumed
  // run's person lands on the same one. Each act on the page where its noun
  // sits since desk chore 4 — the entity's form, the asset's beneath its
  // entity, Tokenize and the panel on the asset's Overview.
  const landedDesk = /\/o\/([^/?#]+)\/desk$/.exec(landing ?? "");
  assert(landedDesk, `sign-in landed on ${landing || "(nothing)"}, not a desk`);
  const operatorAt = `/o/${landedDesk[1]}`;
  const entitiesUrl = `${operatorAt}/entities`;
  /** A page of the operator's, read as the owner — and swept for a bound action on every read. */
  const readPage = async (url) => {
    const html = await (await fetch(`${ORIGIN}${url}`, { headers: { cookie } })).text();
    assertActionsUnbound(html, url);
    return html;
  };
  let asset;
  let mark3;
  if (!resumed) {
    // The legacy branch that posted the old root's form when this page was
    // missing its sections is gone (desk chore 1, addendum 1 item 24).
    const entityForm = await readPage(`${entitiesUrl}/new`);
    assert(entityForm.includes("Record legal entity"), "the legal entity's form page did not render");
    log(`✓ signed in, tenant ready`);

    // ── MARK 1 ──────────────────────────────────────────────────────────────
    const mark1 = signerState();
    const rows1 = await chainRowCounts();
    log(`mark 1 — signer ${mark1.address}`);
    log(`         nonce ${mark1.nonce}, chain rows ${JSON.stringify(rows1)}`);

    // ── 1 · a NEW legal entity, chain-silent ────────────────────────────────
    beat("1 ·", "a new legal entity — and the chain stays silent");
    const entityDone = await submitForm(
      entityForm,
      cookie,
      {
        legalName: entityName,
        entityKind: "company",
        jurisdiction: "GB",
        registrationRef: `WALK${runId}`,
      },
      `${entitiesUrl}/new`,
    );
    assert(
      entityDone.location.includes("msg=entity_created"),
      `creating a legal entity redirected to ${entityDone.location}`,
    );
    const entities = await readPage(entitiesUrl);
    assert(entities.includes(entityName), "the legal entity is not listed");
    const entityUrl = `${entitiesUrl}/${idLinkedAs(entities, `${entitiesUrl}/`, entityName)}`;
    log(`created ${entityName}`);
    assertSilent("creating a legal entity", mark1, signerState(), rows1, await chainRowCounts());

    // ── 2 · a NEW asset under it, chain-silent ──────────────────────────────
    beat("2 ·", "a new asset — and the chain stays silent");
    const mark2 = signerState();
    const rows2 = await chainRowCounts();
    // THE ISSUER IS THE ENTITY IN THE ADDRESS: the form carries it hidden, never a picker.
    const assetDone = await submitForm(
      await readPage(`${entityUrl}/assets/new`),
      cookie,
      {
        name: assetName,
        instrumentType: "equity_share",
        totalSupply: String(SUPPLY),
      },
      `${entityUrl}/assets/new`,
    );
    assert(
      assetDone.location.includes("msg=asset_created"),
      `creating an asset redirected to ${assetDone.location}`,
    );
    assert((await readPage(entityUrl)).includes(assetName), "the asset is not on its entity's page");
    log(`created ${assetName}`);
    assertSilent("creating an asset", mark2, signerState(), rows2, await chainRowCounts());

    [asset] = await sql(
      `select a.id, a.legal_entity_id, a.total_supply::text as total_supply
         from assets a where a.name = $1`,
      [assetName],
    );
    assert(asset, "the asset this script created is not in the database");

    // ── 3 · tokenize: intent first, then the burst ──────────────────────────
    beat("3 ·", "tokenize — the burst lands");
    mark3 = signerState();
    // NO SUPPLY IS TYPED (ruling 21). The form no longer carries the field, and
    // the action derives the number from the asset it declared — so the mint is
    // asserted against the DECLARED supply below rather than against a value this
    // script chose. A harness that supplied the number under test would be
    // asserting against itself.
    const tokenizeDone = await submitForm(
      await readPage(`${operatorAt}/assets/${asset.id}`),
      cookie,
      { tokenizeAssetId: asset.id },
      `${operatorAt}/assets/${asset.id}`,
      { near: 'name="tokenizeAssetId"' },
    );
    assert(
      tokenizeDone.location.includes("msg=asset_tokenize_queued"),
      `tokenize redirected to ${tokenizeDone.location}`,
    );

    // THE INTENT, WHOLE (#111). Asserted on the row the worker will read, before
    // the worker reads it — a job carrying less than this is a command the
    // service cannot execute, and that has been the defect twice.
    const [job] = await sql(
      `select id, params from chain_jobs where kind = 'tokenize' and domain_ref = $1`,
      [asset.id],
    );
    assert(job, "tokenize enqueued no job");
    assert(
      job.params?.supply === String(asset.total_supply),
      `the job carries supply ${JSON.stringify(job.params?.supply)}, expected the DECLARED ` +
        `"${asset.total_supply}" (ruling 21: the chain mints exactly what the domain declares)`,
    );
    assert(
      job.params?.legalEntityId === asset.legal_entity_id,
      `the job carries entity ${JSON.stringify(job.params?.legalEntityId)}, ` +
        `expected ${asset.legal_entity_id} — the issuer account is anchored to it (C16)`,
    );
    log(`✓ the queue carries the whole intent: supply ${SUPPLY}, entity ${asset.legal_entity_id}`);

    // ENQUEUEING IS STILL SILENT. The command returned without touching a node
    // (C25), and this is where that is observable rather than argued.
    assert(
      signerState().nonce === mark3.nonce,
      "tokenize submitted an extrinsic in the request — commands enqueue and return (C25)",
    );
    log(`✓ the command enqueued and returned — nonce still ${mark3.nonce}`);

    log("draining the queue — this is the burst, and it takes a few minutes\n");
    // ONE ATTEMPT, DELIBERATELY, AND IT IS NOT A RETRY POLICY.
    //
    // On the first real run of this script a transient RPC error killed the burst
    // between `create_asset` and the record of its id, and a blind retry would
    // have called `create_asset` AGAIN — a second chain asset for one domain asset
    // (#113, C10/C30). #113 is fixed: the id is persisted before anything else can
    // fail and a resumed burst cannot re-create. A failure here still stops and
    // says so, and says how to come back in: a retry policy hidden in a loop would
    // turn a visible fault into a silent one.
    try {
      // NAMED, NOT NEXT (#121). `drain-once` is FIFO across the whole queue — right
      // for a worker, wrong for a script that just enqueued one specific piece of
      // work and is about to assert about it.
      //
      // It bit exactly that way: this script enqueued its tokenize, the drain
      // claimed an older stranger's, burst THAT asset, and this script then
      // reported "the burst wrote no chain_assets row" — true, and pointing nowhere
      // near the cause. Ruling 21 made `smoke` tokenize, so a stray queued job is
      // now the normal case rather than the exceptional one.
      gateway(["drain-once", job.id]);
    } catch (e) {
      throw new Error(
        `the burst did not complete: ${e.message}\n\n` +
          "  The gateway persisted the on-chain id before anything else could fail (#113\n" +
          "  is fixed: a resumed burst cannot re-create the asset), so `drain-once` on\n" +
          `  the same job is safe to re-run. To re-enter this script from the persisted\n` +
          `  row — the evidence, the panel, the observer export — run it again with\n` +
          `  WALKTHROUGH_RESUME=${asset.id}`,
      );
    }
  } else {
    // RESUMED: the tenant, the entity and the asset exist; the burst either
    // completed or left a queued job. Adopt the one, drain the other by id.
    asset = resumed;
    mark3 = signerState();
    beat("1-3 ·", "resumed — the entity and the asset exist");
    const [row] = await sql(`select burst_state from chain_assets where asset_id = $1`, [asset.id]);
    assert(row, `no chain_assets row for ${asset.id} — the tokenize was never enqueued or never ran`);
    if (row.burst_state === "complete") {
      log(`✓ adopting the burst that already landed (burst_state complete)`);
    } else {
      const [job] = await sql(
        `select id, state from chain_jobs where kind = 'tokenize' and domain_ref = $1`,
        [asset.id],
      );
      assert(job, `burst_state is ${row.burst_state} and no tokenize job names ${asset.id}`);
      log(`resuming the burst: draining job ${job.id} (${job.state}) — the persisted id makes this safe`);
      gateway(["drain-once", job.id]);
    }
  }

  // ── 4 · the evidence, and what the panel shows ──────────────────────────
  beat("4 ·", "the evidence, and the panel");
  const nonceAfter = signerState().nonce;
  const spent = nonceAfter - mark3.nonce;

  const [chainAsset] = await sql(
    `select ca.id, ca.code, ca.on_chain_asset_id, ca.supply, ca.chain_total_supply,
            ca.burst_state, ca.max_seats
       from chain_assets ca where ca.asset_id = $1`,
    [asset.id],
  );
  assert(chainAsset, "the burst wrote no chain_assets row");
  assert(
    chainAsset.burst_state === "complete",
    `the burst ended in state ${chainAsset.burst_state}, not complete`,
  );

  const evidence = await sql(
    `select step, encode(block_hash,'hex') as block_hash, block_number
       from chain_evidence where chain_asset_id = $1 order by block_number`,
    [chainAsset.id],
  );
  // FOUR, because a fresh entity's first burst registers its own account. That
  // is the shape #111's fix produces and the reason this narrative refuses a
  // borrowed asset: a second asset under the same entity would land three.
  assert(
    evidence.length === 4,
    `expected four extrinsics for a fresh entity's first burst, got ${evidence.length}: ` +
      evidence.map((e) => e.step).join(", "),
  );
  // THE NONCE WITNESS IS A FRESH-RUN-ONLY CLAIM: on a resume the mark was
  // taken after the burst, and the evidence rows, read from the database, are
  // the claim that stands.
  if (!resumed) {
    assert(
      spent === 4,
      `the chain accepted ${spent} extrinsics from our signer but ${evidence.length} were recorded ` +
        `— evidence and the nonce must agree (C14)`,
    );
  }
  for (const e of evidence) {
    assert(e.block_hash && e.block_number > 0, `${e.step} has no block`);
    // BY NUMBER, as every other link (PR 10, 3(c)); the hash beside it.
    log(`${e.step.padEnd(24)} https://polymesh-testnet.subscan.io/block/${e.block_number} · hash 0x${e.block_hash}`);
  }

  // SUPPLY TWICE, FROM TWO SOURCES (C49). `supply` is what the operator asked
  // for; `chain_total_supply` is what the ledger says afterwards. They exist to
  // be able to disagree.
  assert(
    chainAsset.chain_total_supply !== null,
    "the chain's own total supply was never read back — the panel's audit would be vacuous",
  );
  assert(
    String(chainAsset.chain_total_supply) === String(SUPPLY),
    `the chain reports supply ${chainAsset.chain_total_supply}, we asked for ${SUPPLY}`,
  );
  log(`✓ supply agrees from two sources: asked ${chainAsset.supply}, chain says ${chainAsset.chain_total_supply}`);

  // KEYS AND SEATS — an issuer account anchored to THIS entity, registered by
  // THIS burst (#111). Before the fix this table had no rows at all.
  const [issuer] = await sql(
    `select legal_entity_id, derivation_label, registered_at is not null as registered,
            registration_extrinsic is not null as has_extrinsic
       from chain_issuer_accounts where legal_entity_id = $1`,
    [asset.legal_entity_id],
  );
  assert(issuer, "no issuer account was recorded for this entity (#111)");
  assert(
    issuer.derivation_label === `issuer/${asset.legal_entity_id}`,
    `the issuer account is anchored to ${issuer.derivation_label}, not this entity (C16)`,
  );
  assert(
    issuer.has_extrinsic && issuer.registered,
    "the issuer account was not registered by THIS burst — a fresh entity must register its own",
  );
  log(`✓ issuer account anchored to ${issuer.derivation_label}, registered by this burst`);

  const seats = await sql(
    `select seat_index, is_mediator, is_auditor from chain_asset_seats
      where chain_asset_id = $1 order by seat_index`,
    [chainAsset.id],
  );
  assert(seats.length > 0, "the chain reported no seats");
  log(`✓ ${seats.length} seat(s), ${chainAsset.max_seats ?? "?"} permitted`);

  // THE PANEL ITSELF, rendered. Everything above is the database; this is what
  // the founder will look at.
  // ON THE ASSET'S OVERVIEW since desk chore 4, where the panel lives for a tokenised asset.
  const panel = await readPage(`${operatorAt}/assets/${asset.id}`);
  for (const [what, needle] of [
    ["the neutral code", chainAsset.code],
    ["the on-chain asset id", String(chainAsset.on_chain_asset_id)],
    ["a subscan link", "subscan.io/block/"],
  ]) {
    assert(panel.includes(needle), `the panel does not show ${what} (${needle})`);
  }
  assert(
    !panel.includes("No confidential account registered yet") &&
      !panel.includes("provisioning has not run for this asset yet"),
    "the panel reports no issuer account above a completed mint — the C48a untruth (#111)",
  );
  log("✓ the panel shows the code, the on-chain id, subscan links and the issuer account");

  // ── 5 · the human half ──────────────────────────────────────────────────
  beat("5 ·", "the balance check — yours to perform");
  gateway(["export-observer", asset.id]);

  // SAYS WHAT THE PERSON DOES (§6a). This used to read "confirm the issuer
  // balance decrypts to exactly N", which described a ciphertext being opened.
  // Nothing here decrypts a ciphertext: the gateway's `mint-audit` CONFIRMS
  // a known amount against the chain's commitment, and at the hosted UI the
  // person compares the balance it shows against the supply this run minted.
  // The check is an EQUALITY — shown balance equals expected supply — and the
  // text now names that rather than a mechanism the person never sees.
  console.log(`
✓ walkthrough passed — M1's machine half

  asset ${chainAsset.on_chain_asset_id} (${chainAsset.code}), supply ${SUPPLY}, four extrinsics,
  issuer account anchored to its own legal entity.

  THE REMAINING HALF IS YOURS, and the script cannot do it: import the two
  accounts above at https://testnet-confidential.polymesh.live/ and confirm that
  the issuer balance it shows EQUALS the expected supply, ${SUPPLY}. That is the
  claim the whole milestone rests on — that the ledger is confidential AND
  correct — and only a person comparing the shown balance against the minted
  supply can make it.

  Treat the exported keys as burned afterwards.
`);
} catch (error) {
  console.error(`\n✗ WALKTHROUGH FAILED: ${error.message}\n`);
  if (output) console.error(output.trimEnd().split("\n").slice(-25).join("\n"));
  process.exitCode = 1;
} finally {
  shutdown();
}
