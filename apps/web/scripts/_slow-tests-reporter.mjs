import path from "node:path";

/**
 * R-20, MEASURED ON EVERY RUN (gate chore 4, stop 4) — a vitest reporter that
 * prints, after the run, every test over 2,500 ms with its duration, its file
 * and the file that ran before it.
 *
 * R-20 is a test that passes alone and on a rerun and times out once in a
 * whole gate: sighted at the old five-second limit in most chores of the
 * milestone, in many files and after many different neighbours, and never in
 * Postgres (R1a's instrument) — so no cause has been established. The limit
 * is now fifteen seconds (`vitest.config.ts`);
 * this is the other half — R-20 narrowed, not closed. The suite runs one file
 * at a time (`fileParallelism: false`), so "the file before" is a single file,
 * and naming it on every run is what turns the next sighting into evidence
 * instead of a reconstruction.
 *
 * Registered beside the default reporter, so the gate and CI both print it. A
 * run that passes `--reporter` on the command line replaces both, as vitest
 * does with any configured reporter.
 *
 * The files' order is the order they STARTED (`onTestModuleStart`), never the
 * order the run's end lists them; a module the end hands back that was never
 * seen to start is placed after those that were.
 */

/** Over this, a test is named: half the old limit, a sixth of the new one. */
export const SLOW_TEST_MS = 2_500;

/** A duration as the report prints it: whole milliseconds, grouped. */
const ms = (duration) => `${Math.trunc(duration).toLocaleString("en-GB")} ms`;

/**
 * THE REPORT'S LINES, from plain data so a test can plant a run: `modules` in
 * the order they ran, each `{ file, tests: [{ name, duration }] }` — a test
 * with no duration never ran. A test exactly at the line is not over it.
 */
export function slowTestLines(modules, { root = "", threshold = SLOW_TEST_MS } = {}) {
  const shown = (file) => (root ? path.relative(root, file) : file);
  const found = [];
  modules.forEach((entry, at) => {
    for (const test of entry.tests) {
      if (typeof test.duration === "number" && test.duration > threshold) {
        const before = at === 0 ? "the run's first file" : `after ${shown(modules[at - 1].file)}`;
        found.push(`  ${ms(test.duration)}  ${test.name}`, `            in ${shown(entry.file)}, ${before}`);
      }
    }
  });
  const head = `slow tests — over ${threshold.toLocaleString("en-GB")} ms (R-20)`;
  return found.length === 0 ? [`${head}: none`] : [`${head}: ${found.length / 2}`, ...found];
}

/** The reporter vitest loads by path from `vitest.config.ts`. */
export default class SlowTestsReporter {
  #root = "";
  #started = [];
  #write;

  constructor({ write = (line) => console.log(line) } = {}) {
    this.#write = write;
  }

  onInit(vitest) {
    this.#root = vitest.config.root;
  }

  onTestModuleStart(testModule) {
    this.#started.push(testModule);
  }

  onTestRunEnd(testModules) {
    const order = [...this.#started, ...testModules.filter((m) => !this.#started.includes(m))];
    const plain = order.map((m) => ({
      file: m.moduleId,
      tests: [...m.children.allTests()].map((t) => ({ name: t.fullName, duration: t.diagnostic()?.duration })),
    }));
    for (const line of slowTestLines(plain, { root: this.#root })) this.#write(line);
  }
}
