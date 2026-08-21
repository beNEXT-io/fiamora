import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

/**
 * Shared machinery for the assertions that read the source tree itself.
 *
 * Some invariants are not expressible as unit tests because they are properties
 * of the whole codebase rather than of any one function: "nothing outside
 * src/auth names a provider" (ADR-0008's seam) and "no literal scale outside the
 * currency registry" (ADR-0011). Both decay silently under review-by-eye, so
 * both are asserted mechanically — from here, so there is one comment-stripper
 * rather than a copy per test.
 */

export const SRC = path.resolve(import.meta.dirname, "..");

/** The repository root — `apps/web/src` is four levels down from it. */
export const REPO_ROOT = path.resolve(SRC, "..", "..", "..");

/**
 * Strips comments before matching. The rules these scans enforce are about
 * *code*, not vocabulary — `seam.ts` names Cognito and Auth0 in its rationale,
 * and `money.ts` explains the `×100` bug it exists to prevent. A scan that
 * punished those would push out exactly the documentation worth keeping.
 */
/*
 * ⚠ KNOWN OPEN HOLE — tracked in issue #74, and disclosed here rather than
 * quietly carried.
 *
 * These two regexes remove block comments FIRST, so a STRING containing the two
 * characters that open one starts a comment that runs to the next terminator —
 * and every scan in this repo goes blind over that region: ownership, the
 * disclosure wall, the money boundary, no-client-JS, both seam boundaries.
 *
 * Closing it needs a parser, not a better regex. Three attempts on a tokenizer
 * and on the compiler's raw scanner each produced output that could not be
 * classified as real-violation versus over-scan, which is worse than the hole:
 * a guard whose output cannot be read is not a guard. The parser version is
 * #74, and it lands before the guard-integrity re-review, because that review
 * cannot certify instruments while one carries a hole nobody has closed.
 *
 * Bounded meanwhile, so the record knows the edge of what is unknown: the hole
 * needs the opener INSIDE a string, and across all 91 tracked source files
 * exactly one line contains that sequence — the docblock in
 * `module-boundaries.test.ts` describing this very hole, where it can shield
 * nothing. No file in the tree is currently shielding anything.
 *
 *   git ls-files | grep -E '\.(ts|tsx|mts|cts|mjs|cjs|js)$' \
 *     | xargs grep -n -e '"/\*' -e "'/\*" -e '`/\*'
 */
export function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/**
 * Every tracked source file in the REPOSITORY, from `git ls-files`.
 *
 * `sourceFiles(SRC)` walks one directory, and `filesMatching` defaulted to
 * `SRC` — so twelve tracked code files outside it were invisible to every scan
 * here, `apps/web/scripts/smoke.mjs` among them: the harness that drives every
 * money form and asserts on formatted amounts. Phase A planted `toFixed(2)` and
 * a ×100 scale in three of those files and the money boundary stayed green.
 *
 * ASKED OF GIT RATHER THAN WALKED, because the question is "what is in this
 * repository" and git is the thing that knows. A hardcoded root is a second
 * answer to that question, maintained by hand, and it was already wrong.
 */
export function trackedSourceFiles(): string[] {
  const listing = execFileSync("git", ["ls-files", "-z"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  return listing
    .split("\0")
    .filter((f) => /\.(ts|tsx|mts|cts|mjs|cjs|js)$/.test(f))
    .map((f) => path.join(REPO_ROOT, f));
}

/** Every .ts/.tsx file under `dir`, recursively. */
export async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return sourceFiles(full);
      // .mts/.cts included: they were invisible to every scan in this repo,
      // so a violation in one was unreachable by seam-boundary, money-boundary,
      // no-client-js and module-boundaries alike.
      return /\.(ts|tsx|mts|cts)$/.test(entry.name) ? [full] : [];
    }),
  );
  return files.flat();
}

/**
 * Files under `dir` whose code (comments stripped) matches `pattern`, as paths
 * relative to `src` — the form an assertion failure should print.
 */
export async function filesMatching(
  pattern: RegExp,
  options: {
    within?: string;
    /**
     * Scan the whole tracked repository rather than `src`.
     *
     * OPT-IN, and that is a correction. Making it the default widened every
     * guard at once — and the seam, cookie and investor-category scans then
     * flagged the smoke harness for naming `__Host-`, importing a provider in a
     * live-check script, and passing a category literal. All three are the
     * harness doing its job, not violations: those guards were written about
     * `src` and mean something different over the whole tree.
     *
     * The money boundary is the one that genuinely wanted the wider scope,
     * because the harness drives every money form and asserts on formatted
     * amounts — so it asks, and the rest keep their meaning.
     */
    tracked?: boolean;
    excluding?: (relativePath: string) => boolean;
  } = {},
): Promise<string[]> {
  const files = options.tracked
    ? trackedSourceFiles()
    : await sourceFiles(options.within ?? SRC);
  const offenders: string[] = [];
  // Rebuilt without /g: `test` on a global regex carries lastIndex between
  // calls, so every other file would be skipped.
  const rule = new RegExp(pattern.source, pattern.flags.replace("g", ""));

  for (const file of files) {
    // Relative to SRC for files inside it, to the repo root for the rest —
    // `../../../scripts/x.mjs` names a file worse than `scripts/x.mjs` does.
    const inSrc = !path.relative(SRC, file).startsWith("..");
    const relative = inSrc ? path.relative(SRC, file) : path.relative(REPO_ROOT, file);
    if (options.excluding?.(relative)) continue;
    if (rule.test(code(await readFile(file, "utf8")))) offenders.push(relative);
  }

  return offenders.sort();
}
