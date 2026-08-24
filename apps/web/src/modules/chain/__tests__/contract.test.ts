import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Capture } from "../testing/capture";
import { captureContract } from "../testing/capture";
import { MockSidecar } from "../testing/mock-sidecar";

/**
 * SPEC-0004 C55 — the seam's shapes, pinned in both directions.
 *
 * "Command and response shapes are asserted against the mock **and** against
 * fixtures captured from the real sidecar, so the mock cannot drift into
 * agreeing with itself — the mirror failure iron rule 15 exists to prevent."
 *
 * ONE OF THOSE TWO DIRECTIONS EXISTS TODAY, AND THIS FILE SAYS SO OUT LOUD.
 * There is no real sidecar until PR 3, so there is nothing to capture from it.
 * Everything in `fixtures/` carries `provenance: "mock"`, and the parity
 * assertion that compares a mock capture with a sidecar capture is **deferred to
 * PR 3** — named here, in `fixtures/README.md`, and in the PR body.
 *
 * WHY THAT IS NOT MERELY A COMMENT. The last test in this file asserts the
 * provenance census exactly: all mock, zero sidecar. The day a sidecar capture
 * lands it goes RED, and the only way to make it green again is to write the
 * comparison. A deferral recorded in prose is one that gets forgotten; this one
 * trips the next person who touches the directory, at the exact moment they are
 * in a position to discharge it.
 *
 * WHAT THE MOCK-ONLY HALF STILL BUYS, so it is not oversold: the declared schema
 * below is written from the SEAM's types, not from the mock's output, and the
 * mock's live output is parsed by it. So the mock cannot change what it emits
 * without this going red — which catches drift between the mock and the
 * contract. What it cannot catch is the contract itself being wrong about the
 * real sidecar, and that is precisely the half PR 3 closes.
 */

const FIXTURES = path.join(import.meta.dirname, "fixtures");

/** Spelled once, because the census failure has to explain what to do next. */
const CENSUS_MESSAGE =
  "the provenance census, per interaction. `health` is discharged — two independent " +
  "witnesses. The `submit.*` interactions have one, because PR 3's sidecar signs " +
  "nothing and has no submission to capture. When PR 4 captures one, THIS TEST SHOULD " +
  "FAIL, and the fix is to add the interaction to the parity assertion below — never " +
  "to widen this expectation.";

/**
 * THE DECLARED SHAPES, written from `sidecar.ts` rather than from the mock.
 *
 * The direction is the whole point. A schema inferred from what the mock
 * produces would agree with the mock by construction — the mirror. This is the
 * contract stated independently, and both the mock and (from PR 3) the real
 * process are measured against it.
 */
const HEALTH = z.object({
  reachable: z.boolean(),
  dartRev: z.string().regex(/^[0-9a-f]{40}$/, "a git SHA, not a label"),
  runtimeSpecVersion: z.number().int().nonnegative(),
  replicaRootAgeSeconds: z.number().int().nonnegative(),
  degraded: z.string().nullable(),
});

const SUBMIT_RESPONSE = z.object({
  submissionRef: z.string().min(1),
  deduplicated: z.boolean(),
});

/**
 * A submit REQUEST, and this is where C26 is enforced on the wire.
 *
 * `supply` and every other amount arrive as a decimal STRING, because `bigint`
 * has no JSON form and `number` would silently round above 2^53. C26 permits
 * "integers or strings"; a float would fail this schema, which is the assertion
 * rather than a serialisation detail.
 */
const SUBMIT_REQUEST = z.object({
  kind: z.string().min(1),
  domainRef: z.string().min(1),
  params: z.record(
    z.union([
      z.string().regex(/^-?\d+$/, "an integer as a decimal string, never a float"),
      z.string(),
      z.boolean(),
    ]),
  ),
});

const CAPTURE = z.object({
  provenance: z.enum(["mock", "sidecar"]),
  interaction: z.string().min(1),
  request: z.unknown(),
  response: z.unknown(),
});

async function readCaptures(): Promise<Capture[]> {
  const files = (await readdir(FIXTURES)).filter((f) => f.endsWith(".json")).sort();
  return Promise.all(
    files.map(async (f) =>
      CAPTURE.parse(JSON.parse(await readFile(path.join(FIXTURES, f), "utf8"))),
    ),
  ) as Promise<Capture[]>;
}

describe("SPEC-0004 C55: the seam's contract, against the mock", () => {
  it("produces output the declared shapes accept, live", async () => {
    // DIRECTION ONE: the mock, running now, measured against the contract.
    const captures = await captureContract(new MockSidecar(), "mock");

    const health = captures.find((c) => c.interaction === "health");
    expect(health, "a health interaction must be captured").toBeDefined();
    expect(() => HEALTH.parse(health?.response)).not.toThrow();

    for (const capture of captures.filter((c) => c.interaction.startsWith("submit."))) {
      expect(() => SUBMIT_REQUEST.parse(capture.request), capture.interaction).not.toThrow();
      expect(() => SUBMIT_RESPONSE.parse(capture.response), capture.interaction).not.toThrow();
    }
  });

  it("reports the second identical submit as deduplicated (C24, the sidecar's half)", async () => {
    // The interaction that would otherwise be invisible: idempotency is a
    // property of a SEQUENCE, so a fixture set without the repeat could not
    // express it and a sidecar could lose it silently.
    const captures = await captureContract(new MockSidecar(), "mock");
    const first = captures.find((c) => c.interaction === "submit.first");
    const repeat = captures.find((c) => c.interaction === "submit.repeat");
    const other = captures.find((c) => c.interaction === "submit.other-kind");

    expect(SUBMIT_RESPONSE.parse(first?.response).deduplicated).toBe(false);
    expect(SUBMIT_RESPONSE.parse(repeat?.response).deduplicated).toBe(true);
    // Same reference, DIFFERENT kind — not a duplicate. `chain_jobs` keys on
    // `(kind, domain_ref)` for the same reason, and a sidecar keying on the
    // reference alone would collapse a settle and a mediate into one.
    expect(SUBMIT_RESPONSE.parse(other?.response).deduplicated).toBe(false);
  });

  it("agrees with what is on disk, so the captures are not stale", async () => {
    // DIRECTION TWO, as far as it goes today: the recorded fixtures, replayed.
    // A capture that no longer matches what the mock produces means one of them
    // moved without the other, which is exactly the drift C55 is about — even
    // though both witnesses are currently the mock.
    const live = await captureContract(new MockSidecar(), "mock");
    // SCOPED TO THE MOCK'S OWN CAPTURES. Since PR 3 the directory also holds
    // sidecar-provenance files, which this run did not produce and must not be
    // compared against the mock's output — that comparison is parity, below,
    // and it is a different question with different rules.
    const onDisk = (await readCaptures()).filter((c) => c.provenance === "mock");

    // Compared as SORTED SETS. The capture SEQUENCE is meaningful — `repeat`
    // must follow `first` or it is not a repeat — but a directory has no order,
    // so comparing `readdir` output against call order would be asserting
    // alphabetical filenames. The sequence property is held by the previous
    // test, which reads the deduplication flags; this one is about coverage.
    expect(
      onDisk.map((c) => c.interaction).sort(),
      "mock fixtures on disk vs interactions the capture produces",
    ).toEqual(live.map((c) => c.interaction).sort());

    for (const capture of live) {
      const recorded = onDisk.find((c) => c.interaction === capture.interaction);
      expect(recorded?.response, `${capture.interaction} response`).toEqual(capture.response);
      expect(recorded?.request, `${capture.interaction} request`).toEqual(capture.request);
    }
  });

  /**
   * THE FORCING FUNCTION, ONE NOTCH ALONG — and it did fire.
   *
   * PR 2 left this asserting that every capture was mock-provenance, so it would
   * go red the day a real sidecar capture landed. PR 3 built the sidecar,
   * captured `health` from it, and this test failed with its own instructions in
   * the message. That is the mechanism working, not a regression.
   *
   * It is not deleted now that it has fired — it is RE-AIMED. The census is
   * per-INTERACTION, so `health` requires both witnesses and the three `submit`
   * interactions still require exactly one. PR 4 brings submission; the day it
   * captures a `submit` from the real process, this goes red again and the fix
   * is again to widen the parity below rather than the expectation here.
   *
   * Asserting the absence rather than tolerating it is the whole point. A test
   * that merely permitted sidecar captures would be silent about the three
   * interactions that still have only one witness.
   */
  it("has both witnesses for every interaction the sidecar can answer", async () => {
    const captures = await readCaptures();
    const byInteraction = new Map<string, string[]>();
    for (const c of captures) {
      byInteraction.set(
        c.interaction,
        [...(byInteraction.get(c.interaction) ?? []), c.provenance].sort(),
      );
    }

    expect(Object.fromEntries([...byInteraction].sort()), CENSUS_MESSAGE).toEqual({
      // C55 DISCHARGED for this interaction: the mock and the real process are
      // two independent witnesses, so the mock can no longer agree with itself.
      health: ["mock", "sidecar"],
      // STILL ONE WITNESS, and that is correct rather than tolerated: PR 3's
      // service reads and signs nothing, so it has no `submit` to capture. A
      // Rust stub written to produce one would be a capture from a mock of our
      // own service — precisely what C55 forbids.
      "submit.first": ["mock"],
      "submit.other-kind": ["mock"],
      "submit.repeat": ["mock"],
    });
  });

  /**
   * C55's SECOND DIRECTION, finally real — the mock measured against the process.
   *
   * "so the mock cannot drift into agreeing with itself." Until PR 3 there was
   * nothing to compare it to. Now there is, and the comparison has to be honest
   * about which fields CAN agree:
   *
   *   `dartRev` is value equality, and it is the important one. Both sides claim
   *   the revision the deployed verifier runs (C59). If the mock's pin and the
   *   binary's lockfile ever diverge, every test written against the mock is
   *   testing a constellation nothing runs.
   *
   *   `runtimeSpecVersion` and `replicaRootAgeSeconds` are live values — the
   *   chain's, and a clock's. Asserting equality would be asserting that the
   *   fixture was captured this second. Their SHAPE is what the contract pins.
   *
   *   `reachable` and `degraded` are the healthy case both sides represent.
   */
  it("agrees with the real sidecar where agreement is meaningful", async () => {
    const captures = await readCaptures();
    const mock = captures.find((c) => c.interaction === "health" && c.provenance === "mock");
    const sidecar = captures.find((c) => c.interaction === "health" && c.provenance === "sidecar");

    expect(mock, "a mock health capture").toBeDefined();
    expect(sidecar, "a sidecar health capture").toBeDefined();

    // Both must satisfy the SAME declared schema — the contract, stated
    // independently of either witness.
    const mockHealth = HEALTH.parse(mock?.response);
    const sidecarHealth = HEALTH.parse(sidecar?.response);

    // Same field set, exactly. An extra field on one side is drift even when
    // every shared field agrees.
    expect(Object.keys(sidecarHealth).sort(), "the sidecar's field set").toEqual(
      Object.keys(mockHealth).sort(),
    );

    // THE ONE VALUE THAT MUST MATCH (C59).
    expect(
      sidecarHealth.dartRev,
      "the mock's pinned DART rev must be the one the sidecar actually built against — " +
        "the sidecar reads it from Cargo.lock, so a disagreement means the mock is stale",
    ).toBe(mockHealth.dartRev);

    expect(sidecarHealth.reachable).toBe(mockHealth.reachable);
    expect(sidecarHealth.degraded).toBe(mockHealth.degraded);
  });

  /**
   * The mock's runtime version has to be a version the chain could report.
   *
   * FOUND BY BUILDING THE REAL THING. The mock shipped `7_000_005`, and testnet
   * runs `8001000` — a different major runtime era. Nothing caught it, because
   * until PR 3 nothing else had an opinion. It is not asserted as equality (the
   * chain upgrades and a fixture cannot chase it), but a mock two majors adrift
   * would let a version-pair test pass while describing a chain nobody runs.
   */
  it("keeps the mock's runtime version in the era the pinned client speaks", async () => {
    const captures = await readCaptures();
    const mock = captures.find((c) => c.interaction === "health" && c.provenance === "mock");
    const sidecar = captures.find((c) => c.interaction === "health" && c.provenance === "sidecar");

    const mockMajor = Math.floor(HEALTH.parse(mock?.response).runtimeSpecVersion / 1_000_000);
    const chainMajor = Math.floor(HEALTH.parse(sidecar?.response).runtimeSpecVersion / 1_000_000);

    expect(
      mockMajor,
      "polymesh-api 3.14 speaks Polymesh 8.x; a mock outside that era describes no chain",
    ).toBe(chainMajor);
  });

});

/**
 * Rewrites the fixtures. Runs only under `pnpm chain:capture`, never in the gate.
 *
 * Inside the test file rather than a standalone script because the repo has no
 * TypeScript loader for `scripts/*.mjs` and adding one to write four JSON files
 * would be a dependency bought for a chore. vitest already loads TS.
 */
describe.runIf(process.env.CHAIN_CAPTURE === "1")("capture", () => {
  it("writes the mock captures to disk", async () => {
    const captures = await captureContract(new MockSidecar(), "mock");
    for (const capture of captures) {
      await writeFile(
        path.join(FIXTURES, `${capture.provenance}.${capture.interaction}.json`),
        `${JSON.stringify(capture, null, 2)}\n`,
      );
    }
    expect(captures.length).toBeGreaterThan(0);
  });
});
