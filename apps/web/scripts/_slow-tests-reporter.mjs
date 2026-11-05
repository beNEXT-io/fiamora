import path from "node:path";

/**
 * R-20, MEASURED ON EVERY RUN (gate chore 4, stop 4) — a vitest reporter that
 * prints, at the run's end, every test over 2,500 ms with its duration, its
 * file and the file that ran before it.
 *
 * R-20 is a test that passes alone and on a rerun and times out once in a
 * whole gate: sighted at the old five-second limit in most chores of the
 * milestone, in many files and after many different neighbours, and never in
 * Postgres (R1a's instrument) — so no cause has been established. The limit
 * is now fifteen seconds (`vitest.config.ts`); this is the other half — R-20
 * narrowed, not closed. The suite runs one file at a time
 * (`fileParallelism: false`), so "the file before" is a single file, and
 * naming it on every run is what turns the next sighting into evidence
 * instead of a reconstruction.
 *
 * Registered beside the default reporter (and, on CI, vitest's github-actions
 * one), so the gate and CI both print it — in `onTestRunEnd`, which vitest
 * calls before the default reporter writes its summary, so the lines sit just
 * above it. A run that passes `--reporter` on the command line replaces every
 * configured reporter, as vitest does.
 *
 * THE ORDER IS THE ORDER THE FILES WERE QUEUED, keyed by file. Measured on
 * vitest 3.2.7 with `fileParallelism: false`: each file's worker queues it
 * (`onTestModuleQueued`) just before it starts, one file after another, so the
 * queue order is the run order. And it is the one hook a file that fails to
 * collect still fires — it never reaches `onTestModuleStart`
 * (`suite-failed-early`) — so the file after it is still said to follow it.
 * Keyed by `moduleId`, because the module vitest queues and the module the
 * run's end hands back are not the same object. A run's start clears the
 * order, so a watch-mode rerun reports only itself.
 */

/** Over this, a test is named: half the old limit, a sixth of the new one. */
export const SLOW_TEST_MS = 2_500;

/** A duration as the report prints it, and as it is compared: whole milliseconds. */
const wholeMs = (duration) => Math.trunc(duration);
const ms = (duration) => `${wholeMs(duration).toLocaleString("en-GB")} ms`;

/**
 * THE REPORT'S LINES, from plain data so a test can plant a run: `modules` in
 * the order they ran, each `{ file, tests: [{ name, duration }] }` — a test
 * with no duration never ran. A test is over the line when its whole
 * milliseconds are: 2,500.4 ms prints as 2,500 ms and is not over it.
 */
export function slowTestLines(modules, { root = "", threshold = SLOW_TEST_MS } = {}) {
  const shown = (file) => (root ? path.relative(root, file) : file);
  const found = [];
  modules.forEach((entry, at) => {
    for (const test of entry.tests) {
      if (typeof test.duration === "number" && wholeMs(test.duration) > threshold) {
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
  #queued = [];
  #write;

  constructor({ write = (line) => console.log(line) } = {}) {
    this.#write = write;
  }

  onInit(vitest) {
    this.#root = vitest.config.root;
  }

  onTestRunStart() {
    this.#queued = [];
  }

  onTestModuleQueued(testModule) {
    if (!this.#queued.includes(testModule.moduleId)) this.#queued.push(testModule.moduleId);
  }

  onTestRunEnd(testModules) {
    // A module the run ends with that was never seen queued goes after those that were, in the order given.
    const rank = (m) => {
      const at = this.#queued.indexOf(m.moduleId);
      return at === -1 ? this.#queued.length : at;
    };
    const order = [...testModules].sort((a, b) => rank(a) - rank(b));
    const plain = order.map((m) => ({
      file: m.moduleId,
      tests: [...m.children.allTests()].map((t) => ({ name: t.fullName, duration: t.diagnostic()?.duration })),
    }));
    for (const line of slowTestLines(plain, { root: this.#root })) this.#write(line);
  }
}
