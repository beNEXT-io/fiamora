import { execFileSync } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "@/test/source-scan";

/**
 * SPEC-0004 C4/C8 — the sidecar's custody posture, asked of the live system.
 *
 * `services/chain` holds the only key bytes in this system. Three properties
 * have to be true before the first one is generated, and all three are the kind
 * that decay silently: a `.gitignore` line deleted in a merge, a `chmod` lost to
 * a `cp`, a testnet marking that becomes a comment nobody reads.
 *
 * ASKED OF GIT AND THE FILESYSTEM, NEVER OF A LIST (iron rule 15). The ignore
 * check runs `git check-ignore` rather than grepping `.gitignore` for a string —
 * grepping proves a line exists, and what matters is whether git would refuse
 * the file, which is a different question the moment a later negation pattern
 * appears. The permission check `stat`s the file. The key census reads what is
 * actually in `.env.example` rather than asserting a remembered set.
 *
 * WHY THIS LIVES IN `apps/web`. The sidecar is Rust and has no test runner yet
 * (PR 3), and a property that has to hold from the first key cannot wait for the
 * process that will eventually own it. `money-boundary` already reaches outside
 * `src` for the same reason, through the same `REPO_ROOT`.
 */
const SERVICE = path.join(REPO_ROOT, "services", "chain");
const ENV = path.join(SERVICE, ".env");
const EXAMPLE = path.join(SERVICE, ".env.example");

/** True when git would refuse to track `p`. Asked of git, not of the file. */
function ignored(p: string): boolean {
  try {
    execFileSync("git", ["check-ignore", "-q", "--", path.relative(REPO_ROOT, p)], {
      cwd: REPO_ROOT,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

/** Every `KEY=` name declared in a dotenv-shaped file, comments excluded. */
function keys(source: string): string[] {
  return source
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("=")[0]!)
    .sort();
}

describe("SPEC-0004 C4/C8: the chain sidecar's custody posture", () => {
  it("keeps the sidecar's secrets out of git — and the example in it", () => {
    // The negative and the positive together. An ignore rule that also swallowed
    // `.env.example` would pass a check that only asked about `.env`, and the
    // contract would quietly stop being reviewable.
    expect(ignored(ENV), "services/chain/.env must be ignored by git").toBe(true);
    expect(ignored(EXAMPLE), "services/chain/.env.example must be committable").toBe(false);
    expect(ignored(path.join(SERVICE, "README.md")), "README.md must be committable").toBe(false);

    // The shapes `.env` does not cover, and the ones a ceremony actually writes.
    for (const secret of [
      ".local/anything",
      "keys/platform.key",
      "keys/platform.keystore",
      "out/observer-backup.json",
    ]) {
      expect(ignored(path.join(SERVICE, secret)), `${secret} must be ignored`).toBe(true);
    }
  });

  it("has no chain secret in git's index — asked of git, not of the tree", () => {
    // `check-ignore` says what git WOULD refuse. This says what git is ALREADY
    // carrying, which is the question that matters if a file was added before
    // the rule was. A file already tracked stays tracked no matter what
    // `.gitignore` says afterwards, so the two checks are not the same check.
    const tracked = execFileSync("git", ["ls-files", "-z", "--", "services/chain"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    })
      .split("\0")
      .filter(Boolean);

    expect(
      tracked.filter((f) => !/\.env\.example$|README\.md$/.test(f)),
      "tracked files under services/chain beyond the contract and the README",
    ).toEqual([]);
  });

  it("keeps the master seed readable by its owner alone", async () => {
    // Compared as a NUMBER against an octal literal, not as a zero-padded
    // string. The string form wanted `padStart(3, "0")`, and `money-boundary`
    // rightly flagged that: it scans `modules/` for a hardcoded pad width, and
    // it cannot tell a file mode from a currency's minor units. The guard was
    // doing its job — this test was the offender — so the test changed.
    const mode = (await stat(ENV)).mode & 0o777;
    expect(
      mode,
      `services/chain/.env is 0o${mode.toString(8)}; group or world access is the failure`,
    ).toBe(0o600);
  });

  it("documents every key it uses, with empty values and no value in the example", async () => {
    const example = await readFile(EXAMPLE, "utf8");
    const local = await readFile(ENV, "utf8");

    // The contract and the values declare the SAME keys. A key added to `.env`
    // and not to `.env.example` is a requirement nobody can review; one removed
    // from `.env` is a stale contract. Compared both ways deliberately.
    expect(keys(example), "keys documented in .env.example vs those set in .env").toEqual(
      keys(local),
    );

    // And the example carries none of them. Iron rule 6: the example documents
    // keys with EMPTY values, and gitleaks is the second line, not the first.
    const populated = example
      .split("\n")
      .filter((line) => /^[A-Z][A-Z0-9_]*=.+$/.test(line.trim()))
      .map((line) => line.split("=")[0]);
    expect(populated, "keys carrying a value in the committed example").toEqual([]);
  });

  it("permits a single master seed only while the network is a testnet (C4)", async () => {
    const local = await readFile(ENV, "utf8");
    const value = (name: string) =>
      local
        .split("\n")
        .find((line) => line.startsWith(`${name}=`))
        ?.slice(name.length + 1)
        .trim() ?? "";

    // C4's condition, read as a condition rather than as a slogan: the single
    // master seed is permitted *because* this is a testnet, so the assertion is
    // the implication, not either half on its own. If the network is ever
    // changed to mainnet, this fails while the seed is still single-rooted —
    // which is the moment the ceremony is owed, and before any asset exists to
    // fix seats onto.
    if (value("CHAIN_ALLOW_SINGLE_MASTER_SEED") === "true") {
      expect(
        value("CHAIN_NETWORK"),
        "a single master seed is permitted on a testnet only (SPEC-0004 C4)",
      ).toMatch(/testnet|dev|local/);
    }

    // The marking is a required key, not an optional one: absent must not read
    // as permitted.
    expect(
      keys(local),
      "CHAIN_ALLOW_SINGLE_MASTER_SEED must be declared, not inferred",
    ).toContain("CHAIN_ALLOW_SINGLE_MASTER_SEED");
  });
});
