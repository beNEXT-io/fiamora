/**
 * THE FIXTURE'S AGENT, *rules-mirror v1* — SPEC-0005 R2b, ruling 3.6.
 *
 *   pnpm agent:decide <operator-slug> [--dry-run]
 *
 * # What it is
 *
 * The one agent M3 has: a mirror of the rules, run by a PERSON on the host, in
 * `platform-affirm.mts`' shape. Over one operator's assets whose referral
 * policy in force is at level 3 (*an agent decides*), it takes every platform
 * settlement that is pending, referred, undecided and carries no verdict,
 * oldest first, and asks `platform.decideAsAgent` of each. That act goes
 * through the gates a person's decision meets, and decides by the letter of
 * the rules' second run: it AFFIRMS what the settlement-time run allows and
 * REFUSES what it refuses — so it is never looser than the rules and the
 * ratchet can never close on it — and it LEAVES to a mediator any case a person
 * has touched, and every case the issuer's requirement referred: the issuer has
 * the floor, and a person decides there at every level (R2b's addendum 3, A).
 * Its decisions are recorded as the agent's, by name and version, and sign
 * through the same `mediate` raise as a person's.
 *
 * # What it reads, and what it never does
 *
 * It reads the operator by its slug — ONE owner-level read, crossing tenants
 * as `platform-affirm.mts` does, because the tenant is what it is learning —
 * and then nothing but `platform`'s own door: `agentCasesOf` and
 * `decideAsAgent`. It never holds a seat or a key (F-1's eighth point), never
 * decides a cleared case (the engine's), never takes a held one or one the
 * issuer's requirement referred, never decides twice, and never judges by
 * anything but the rules. The real agent — what it
 * reads, how it reasons — is out of M3 (the charter's §14).
 *
 * # Its words
 *
 * One line per case, then one closing line:
 *
 *   <settlement> · affirmed — the rules allowed at settlement time
 *   <settlement> · refused — the rules refused at settlement time (<codes>)
 *   <settlement> · left — a person has it (held by <name> until <clock>)
 *   <settlement> · left — the issuer requires a mediator on this offering — a person decides
 *   <settlement> · left — <the refusal>
 *   decided N, left M, over K assets at level 3
 *
 * `--dry-run` reads the same and writes NOTHING — no verdict, no row, no hand,
 * no job; every line ends `· dry run`, and the closing line reads
 * `would decide N, would leave M, over K assets at level 3 — dry run, nothing
 * written`, so a pasted line cannot be taken for an act (addendum 2, B).
 *
 * Exit 0 when it ran; 2 on usage or a missing owner URL; 1 when the operator is
 * unknown, or when a case met a fault rather than a refusal — said on its line.
 *
 * `.env` is loaded where one exists, as its twins load theirs: on the founder's
 * host that is where the names are. A run that must not read one passes the
 * names on the shell from a directory that has none.
 */
import { existsSync } from "node:fs";
import { Client } from "pg";
import { closeDatabase } from "../src/db";
import { AGENT_NAME, DecideRefusal, agentCasesOf, decideAsAgent } from "../src/modules/platform";

if (existsSync(".env")) process.loadEnvFile(".env");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const positional = args.filter((arg) => arg !== "--dry-run");
if (positional.length !== 1 || args.some((arg) => arg.startsWith("--") && arg !== "--dry-run")) {
  console.error("usage: pnpm agent:decide <operator-slug> [--dry-run]");
  process.exit(2);
}
const slug = positional[0]!;

const ownerUrl = process.env.MIGRATION_DATABASE_URL;
if (!ownerUrl) {
  console.error("MIGRATION_DATABASE_URL is not set — the agent reads the operator by its slug as the owner");
  process.exit(2);
}

/** A cause's first line — never its stack, never its parameters. */
const firstLine = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)).split(/\r?\n/, 1)[0] ?? "";

const owner = new Client({ connectionString: ownerUrl });
await owner.connect();
let code = 0;
try {
  // THE ONE OWNER-LEVEL READ: the operator by its slug. Everything after it goes through `platform`'s door.
  const { rows } = await owner.query<{ id: string; name: string }>(`select id, name from tenants where slug = $1`, [slug]);
  const tenant = rows[0];
  if (!tenant) {
    console.error(`no operator ${slug}`);
    process.exit(1);
  }

  const suffix = dryRun ? " · dry run" : "";
  const { cases, assetsAtAgent } = await agentCasesOf(tenant.id);
  console.log(`── ${AGENT_NAME} · ${tenant.name} (${slug})${dryRun ? " · dry run" : ""} ──`);
  let decided = 0;
  let left = 0;
  for (const item of cases) {
    try {
      const result = await decideAsAgent(tenant.id, item.assetId, item.settlementId, { agent: AGENT_NAME, dryRun });
      decided += 1;
      const owed = [result.owed.raise ? "the raise" : null, result.owed.money ? "the money's return" : null].filter(Boolean);
      // WHAT IS OWED, AND WHY (R2b's review, N4): the first fault's first line beside it, where a fault is the cause.
      const why = result.faults.length > 0 ? ` (${firstLine(result.faults[0])})` : "";
      const tail = owed.length > 0 ? ` — still owed: ${owed.join(" and ")}${why}` : "";
      console.log(
        result.act === "affirm"
          ? `${item.settlementId} · affirmed — the rules allowed at settlement time${tail}${suffix}`
          : `${item.settlementId} · refused — the rules refused at settlement time (${result.codes.join(", ")})${tail}${suffix}`,
      );
    } catch (cause) {
      left += 1;
      if (cause instanceof DecideRefusal) {
        console.log(`${item.settlementId} · left — ${cause.message}${suffix}`);
      } else {
        // A FAULT, NOT A REFUSAL: said on its line, and the run exits 1.
        code = 1;
        console.log(`${item.settlementId} · left — a fault: ${firstLine(cause)}${suffix}`);
      }
    }
  }
  console.log(
    dryRun
      ? `would decide ${decided}, would leave ${left}, over ${assetsAtAgent} assets at level 3 — dry run, nothing written`
      : `decided ${decided}, left ${left}, over ${assetsAtAgent} assets at level 3`,
  );
} finally {
  await owner.end();
  // THE SCRIPT ENDS WHEN ITS LAST LINE PRINTS (F-C4): the app-side pool `platform` queried through is closed here.
  await closeDatabase();
}
process.exit(code);
