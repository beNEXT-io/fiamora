/**
 * UNDER THE GATE (rule 28; R51) — ONE TEXT for the suite's TypeScript side, as
 * `tests/common/gate.rs` is for the crate's. `pnpm chain` runs vitest with
 * `CHAIN_GATE=1` and CI sets it in the job's env. Under it a database-backed
 * test whose precondition is missing FAILS, naming the rule; off it the same
 * test is skipped, and says so in its describe. A hazard to a database a
 * gateway uses runs here and nowhere else: the gate's database is replayed
 * before its vitest (`pnpm chain`) or born empty (CI), and the founder's
 * `pnpm test` reads `.env` — his gateway's database.
 */
export const UNDER_GATE = process.env.CHAIN_GATE === "1" || Boolean(process.env.CI);
