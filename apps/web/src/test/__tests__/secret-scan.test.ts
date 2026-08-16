import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Iron rule #6, asserted rather than assumed: the secret scan actually refuses
 * a secret.
 *
 * WHY THIS EXISTS. A scanner is the one kind of guard whose success and whose
 * absence look identical — both print nothing and exit zero. Ours had never
 * been shown to catch anything, and writing this test found two real problems
 * on the first run:
 *
 *  1. There was no pre-commit hook at all. CLAUDE.md has claimed "gitleaks runs
 *     pre-commit and in CI" since setup; only CI was true, so a secret was
 *     caught after it was already in the history — a rewrite, not an amend.
 *     `.githooks/pre-commit` is the missing half.
 *  2. The first fixture used AWS's canonical documentation keys
 *     (`AKIAIOSFODNN7EXAMPLE`). gitleaks ALLOWLISTS those, so the scan reported
 *     "no leaks found" against a file full of what looked like credentials. A
 *     block-test written with that fixture would have passed forever while
 *     proving nothing — which is precisely the failure mode this test is for.
 *
 * TWO DESIGN CONSTRAINTS, both load-bearing:
 *
 *  - The fixtures are ASSEMBLED AT RUNTIME from fragments, never written as
 *     literals. This file is inside the repository that gitleaks scans, so a
 *     literal key here would fail the project's own CI — the test would break
 *     the thing it tests.
 *  - It runs THE PIPELINE'S OWN COMMAND, read out of `.github/workflows/ci.yml`,
 *     rather than a hand-copied invocation. Otherwise this proves that gitleaks
 *     works, which nobody doubted, instead of proving that OUR configuration
 *     blocks secrets. Weakening the CI flags — dropping `--exit-code 1`, say —
 *     must fail here.
 */

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..", "..", "..");

/** The gitleaks version the hook pins. A shell variable, not a literal image ref. */
function hookVersion(hook: string): string | undefined {
  return /GITLEAKS_VERSION="(v[\d.]+)"/.exec(hook)?.[1];
}
const CI_WORKFLOW = path.join(REPO_ROOT, ".github", "workflows", "ci.yml");

/**
 * The gitleaks command exactly as CI runs it, with `$PWD` left intact — the
 * script is executed with its cwd set to the repository under test, so the
 * mount resolves to whichever repo we point it at.
 */
function ciSecretScanCommand(): string {
  const workflow = readFileSync(CI_WORKFLOW, "utf8");
  const step = workflow.split(/^      - name: .*$/m).find((s) => s.includes("gitleaks"));
  expect(step, "no gitleaks step found in ci.yml").toBeDefined();

  const run = /run: \|\n([\s\S]*?)(?=\n      (?:- |# ))/.exec(step ?? "");
  expect(run?.[1], "could not read the gitleaks step's run: block").toBeTruthy();
  return (run?.[1] ?? "").replace(/^ {10}/gm, "");
}

/**
 * Credential-shaped strings built from fragments so they exist only in memory.
 *
 * Synthetic and non-allowlisted: random bodies rather than any vendor's
 * documented example, because the documented ones are exactly what gitleaks
 * ignores. If a future gitleaks release starts allowlisting these too, this
 * test goes red and says so — which is the correct outcome, not a nuisance.
 */
function plantedSecrets(): string {
  const aws = ["AKIA", "4ZQ7WXNPLK3JDVR2"].join("");
  const awsSecret = ["hT2p9QfXmL0vB8sYkR4n", "EjW6dCzA1uG5oPiN7bMq"].join("");
  const stripe = ["sk_", "live_", "51QhZ8fLm2K9pXvRtBcN4wYs7"].join("");
  const github = ["ghp_", "A9kL2mQ7xR4tZ8vB1nC6yD3fG5hJ0wS2eU4i"].join("");
  return [
    `aws_access_key_id = ${aws}`,
    `aws_secret_access_key = "${awsSecret}"`,
    `stripe_key = "${stripe}"`,
    `github_pat = "${github}"`,
  ].join("\n");
}

/** A throwaway git repo containing `contents`, committed. */
function repoContaining(contents: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), "fiamora-secret-scan-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });
  git("init", "-q");
  git("config", "user.email", "scan-test@example.invalid");
  git("config", "user.name", "scan test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(path.join(dir, "config.tf"), contents);
  git("add", "-A");
  git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "fixture");
  return dir;
}

/** Runs CI's scan against `dir`. Returns the exit status and its output. */
function scan(dir: string): { status: number; output: string } {
  try {
    const output = execFileSync("sh", ["-c", ciSecretScanCommand()], {
      cwd: dir,
      encoding: "utf8",
      stdio: "pipe",
    });
    return { status: 0, output };
  } catch (error) {
    const e = error as { status?: number; stdout?: string; stderr?: string };
    return { status: e.status ?? -1, output: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

describe("iron rule #6: the secret scan refuses secrets", () => {
  it("fails the build on a planted credential", { timeout: 120_000 }, async () => {
    const dir = repoContaining(plantedSecrets());
    try {
      const { status, output } = scan(dir);
      // Non-zero is the whole point: CI passes `--exit-code 1`, and a scanner
      // that finds a secret and exits zero blocks nothing.
      expect(status, `gitleaks exited ${status}\n${output}`).not.toBe(0);
      expect(output).toMatch(/leaks found/i);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("passes a repository with nothing to find", { timeout: 120_000 }, async () => {
    // The other half. Without this, a scan command that was simply broken —
    // wrong path, bad flag, image that always errors — would satisfy the test
    // above while catching nothing at all.
    const dir = repoContaining('name = "fiamora"\nregion = "eu-west-2"\n');
    try {
      const { status, output } = scan(dir);
      expect(status, `a clean repository was rejected\n${output}`).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the pre-commit hook and CI on the same gitleaks version", () => {
    // Two invocations of one guard. If they drift, the version developers are
    // protected by is not the version the build is protected by — and the gap
    // shows up as a secret that passed locally and failed in CI, or worse, the
    // reverse.
    const hook = readFileSync(path.join(REPO_ROOT, ".githooks", "pre-commit"), "utf8");
    const pinned = hookVersion(hook);
    const ciVersion = /gitleaks:(v[\d.]+)/.exec(readFileSync(CI_WORKFLOW, "utf8"))?.[1];

    expect(pinned, "no pinned version in .githooks/pre-commit").toBeTruthy();
    expect(pinned, "pre-commit and ci.yml pin different gitleaks versions").toBe(ciVersion);
  });

  it("invokes a subcommand gitleaks still has", async () => {
    // The hook's first version used `gitleaks protect --staged`. That
    // subcommand was REMOVED: on some builds it limps along, on others it
    // errors — and both exit non-zero, so the hook looked like it was catching
    // secrets when it was only failing. Its own block-test passed on that
    // basis, which is the most expensive kind of green.
    //
    // Asserted against the pinned image's actual command list rather than
    // against a list written here, so a future removal is caught by the same
    // mechanism rather than needing someone to remember this happened.
    const hook = readFileSync(path.join(REPO_ROOT, ".githooks", "pre-commit"), "utf8");
    const help = execFileSync(
      "docker",
      ["run", "--rm", `ghcr.io/gitleaks/gitleaks:${hookVersion(hook)}`, "--help"],
      { encoding: "utf8" },
    );
    const available = [...help.matchAll(/^ {2}(\w+)\s{2,}/gm)].map((m) => m[1]);

    const invoked = [...hook.matchAll(/gitleaks(?:.*?\\\n\s*)?\s+(\w+)\s+--staged/g)].map(
      (m) => m[1],
    );
    expect(invoked.length, "the hook should invoke gitleaks on both paths").toBe(2);
    for (const subcommand of invoked) {
      expect(available, `gitleaks has no '${subcommand}' subcommand`).toContain(subcommand);
    }
  }, 120_000);

  it("fails closed rather than skipping when gitleaks is unavailable", () => {
    // The property that makes the hook worth having. A pre-commit scan that
    // exits 0 when it cannot run is worse than no hook: it reports success it
    // has not earned, and it does so on the commit where it mattered.
    const hook = readFileSync(path.join(REPO_ROOT, ".githooks", "pre-commit"), "utf8");
    expect(hook.trimEnd().endsWith("exit 1"), "the hook's fallthrough must refuse").toBe(true);
    expect(hook).not.toMatch(/exit 0/);
  });
});
