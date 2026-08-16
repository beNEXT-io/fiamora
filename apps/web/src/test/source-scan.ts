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

/**
 * Strips comments before matching. The rules these scans enforce are about
 * *code*, not vocabulary — `seam.ts` names Cognito and Auth0 in its rationale,
 * and `money.ts` explains the `×100` bug it exists to prevent. A scan that
 * punished those would push out exactly the documentation worth keeping.
 */
export function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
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
  options: { within?: string; excluding?: (relativePath: string) => boolean } = {},
): Promise<string[]> {
  const root = options.within ?? SRC;
  const offenders: string[] = [];
  // Rebuilt without /g: `test` on a global regex carries lastIndex between
  // calls, so every other file would be skipped.
  const rule = new RegExp(pattern.source, pattern.flags.replace("g", ""));

  for (const file of await sourceFiles(root)) {
    const relative = path.relative(SRC, file);
    if (options.excluding?.(relative)) continue;
    if (rule.test(code(await readFile(file, "utf8")))) offenders.push(relative);
  }

  return offenders.sort();
}
