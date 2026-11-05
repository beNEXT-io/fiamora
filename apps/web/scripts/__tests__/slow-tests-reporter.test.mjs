import { describe, expect, it } from "vitest";
import SlowTestsReporter, { SLOW_TEST_MS, slowTestLines } from "../_slow-tests-reporter.mjs";

/**
 * THE SLOW-TEST REPORTER, GIVEN A PLANTED RUN (gate chore 4, stop 4; R-20).
 *
 * R-20 is a test that passes alone and on a rerun and times out once in a
 * whole gate, after many different neighbours. The reporter prints, after
 * every run, each test over 2,500 ms with its
 * duration, its file and the file that ran before it (the suite runs files one
 * at a time, `fileParallelism: false`), so the next sighting arrives with its
 * neighbour named instead of reconstructed.
 *
 * Planted, not observed: a real run's durations are what R-20 is about, so a
 * test that read one would pass or fail on the machine's afternoon. The plant
 * holds the two edges — exactly the threshold (not over it) and one
 * millisecond past it — and a start order the run's end does not hand back,
 * because "the file before" must be the file that RAN before, not the one
 * listed before.
 */

const ROOT = "/repo/apps/web";

/** A test as the reporter reads one: its full name and its diagnostic's duration (none for a test that never ran). */
const plantedTest = (fullName, duration) => ({ fullName, diagnostic: () => (duration === undefined ? undefined : { duration }) });

/** A module as the reporter reads one: its id and its tests, through the same `children.allTests()` vitest gives. */
const plantedModule = (file, tests) => ({
  moduleId: `${ROOT}/${file}`,
  children: {
    *allTests() {
      yield* tests;
    },
  },
});

const FIRST = plantedModule("src/a.test.ts", [plantedTest("a > quick", 120), plantedTest("a > first slow", 9_000)]);
const SECOND = plantedModule("src/b.test.ts", [plantedTest("b > at the line", SLOW_TEST_MS), plantedTest("b > just over", SLOW_TEST_MS + 1)]);
const THIRD = plantedModule("scripts/__tests__/c.test.mjs", [plantedTest("c > skipped"), plantedTest("c > slow too", 15_000)]);

describe("the slow-test reporter", () => {
  it("names each test over the line with its duration, its file and the file that ran before it", () => {
    const plain = [FIRST, SECOND, THIRD].map((m) => ({
      file: m.moduleId,
      tests: [...m.children.allTests()].map((t) => ({ name: t.fullName, duration: t.diagnostic()?.duration })),
    }));
    expect(slowTestLines(plain, { root: ROOT })).toEqual([
      "slow tests — over 2,500 ms (R-20): 3",
      "  9,000 ms  a > first slow",
      "            in src/a.test.ts, the run's first file",
      "  2,501 ms  b > just over",
      "            in src/b.test.ts, after src/a.test.ts",
      "  15,000 ms  c > slow too",
      "            in scripts/__tests__/c.test.mjs, after src/b.test.ts",
    ]);
  });

  it("says none when nothing is over the line — a test exactly at it is not over it", () => {
    const plain = [{ file: `${ROOT}/src/b.test.ts`, tests: [{ name: "b > at the line", duration: SLOW_TEST_MS }] }];
    expect(slowTestLines(plain, { root: ROOT })).toEqual(["slow tests — over 2,500 ms (R-20): none"]);
  });

  it("orders the files as they STARTED, not as the run's end lists them", () => {
    const lines = [];
    const reporter = new SlowTestsReporter({ write: (line) => lines.push(line) });
    reporter.onInit({ config: { root: ROOT } });
    // Started: THIRD, then FIRST, then SECOND — handed back at the end as FIRST, SECOND, THIRD.
    reporter.onTestModuleStart(THIRD);
    reporter.onTestModuleStart(FIRST);
    reporter.onTestModuleStart(SECOND);
    reporter.onTestRunEnd([FIRST, SECOND, THIRD]);
    expect(lines).toEqual([
      "slow tests — over 2,500 ms (R-20): 3",
      "  15,000 ms  c > slow too",
      "            in scripts/__tests__/c.test.mjs, the run's first file",
      "  9,000 ms  a > first slow",
      "            in src/a.test.ts, after scripts/__tests__/c.test.mjs",
      "  2,501 ms  b > just over",
      "            in src/b.test.ts, after src/a.test.ts",
    ]);
  });

  it("still reports a module the run ended with but never saw start, after those it did", () => {
    const lines = [];
    const reporter = new SlowTestsReporter({ write: (line) => lines.push(line) });
    reporter.onInit({ config: { root: ROOT } });
    reporter.onTestModuleStart(SECOND);
    reporter.onTestRunEnd([FIRST, SECOND]);
    expect(lines).toEqual([
      "slow tests — over 2,500 ms (R-20): 2",
      "  2,501 ms  b > just over",
      "            in src/b.test.ts, the run's first file",
      "  9,000 ms  a > first slow",
      "            in src/a.test.ts, after src/b.test.ts",
    ]);
  });
});
