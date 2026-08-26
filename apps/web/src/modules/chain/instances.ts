import contract from "./instances.json";

/**
 * THE WORKER INSTANCE NAMES, IN ONE PLACE — closes #117.
 *
 * Two names and a convention: the continuous worker (`chain-gateway serve`)
 * beats under one instance name, and a one-shot drain (`chain-gateway
 * drain-once`) names itself with a suffix so readers can tell a worker that is
 * running from one that has finished.
 *
 * ## Why this file exists
 *
 * The convention was written by hand in three places — `INSTANCE`/
 * `INSTANCE_ONCE` in the sidecar, the walkthrough's competing-worker preflight,
 * and the panel's service-status read. Three copies of one fact, agreeing with
 * each other by hand, and **both readers fail silently** when they disagree with
 * the writer: the walkthrough starts refusing on a finished one-shot again (it
 * did, and cost three experiment runs), and the panel starts reporting the
 * one-shot's pulse as the worker's (it did, and the #116 audit caught it).
 *
 * That is rule 15's mirror. The remedy is the shape `server-error.json` and
 * `job-row.json` already use: one committed file, read by every side.
 *
 * TWO OF THE THREE COPIES ARE NOW GONE rather than checked. TypeScript can
 * import the contract, so the seam and the walkthrough cannot drift from it —
 * there is nothing left to assert. Rust cannot `const`-import JSON, so the
 * sidecar keeps its two literals and a test asserts they match this file, which
 * is exactly how `job-row.json` binds the outbox contract across the same seam.
 *
 * A rename now goes red in Rust and is impossible in TypeScript.
 */
export const CONTINUOUS_INSTANCE: string = contract.continuous;

/** The suffix a one-shot drain appends. Readers wanting the live worker exclude it. */
export const ONE_SHOT_SUFFIX: string = contract.oneShotSuffix;

/** SQL `LIKE` pattern matching any one-shot instance. */
export const ONE_SHOT_LIKE = `%${contract.oneShotSuffix}`;
