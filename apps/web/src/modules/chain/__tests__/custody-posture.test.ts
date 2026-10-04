import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { UNDER_GATE } from "@/test/gate";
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
 *
 * TWO KINDS OF PROPERTY, AND ONLY ONE OF THEM EXISTS EVERYWHERE. The git ones —
 * would git refuse the file, is git already carrying one — are properties of the
 * REPOSITORY, so they hold on any checkout and run unconditionally. The rest read
 * `services/chain/.env`, which is custody material that by design exists only
 * where somebody provisioned it: never in CI, and not on a checkout that has not
 * run the ceremony.
 *
 * CI found this by failing, and the first instinct was the wrong one. Making the
 * workflow write a `.env` from the example would have had CI assert the mode and
 * key set of a file CI itself had just created — a mirror checking itself, which
 * is what iron rule 15 forbids and would have gone green forever.
 *
 * So the custody assertions SKIP where there is no custody, and skipping is the
 * honest report: vitest prints them as skipped rather than passed, so a run
 * without custody says so out loud instead of claiming a check it did not make.
 * The coverage is real where it counts — `pnpm chain` runs on a developer's
 * machine, which is exactly where the master seed lives and where a lost `chmod`
 * or an undocumented key would actually happen.
 */
const SERVICE = path.join(REPO_ROOT, "services", "chain");
const ENV = path.join(SERVICE, ".env");
const EXAMPLE = path.join(SERVICE, ".env.example");

/**
 * Whether custody has been provisioned on this checkout.
 *
 * Read once, at module load, so every custody assertion agrees about which world
 * it is in — a per-test `existsSync` could see the file appear or vanish
 * mid-file and report a split verdict nobody could interpret.
 */
const CUSTODY_PROVISIONED = existsSync(ENV);

/**
 * `it`, gated on custody: run when provisioned, FAIL under the gate, skip otherwise.
 *
 * R51 — UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST. `pnpm chain` runs
 * vitest with `CHAIN_GATE=1` and CI sets it in the job's env (provisioning the
 * custody file first). Off the gate a missing `.env` is still a skip that says
 * so; under it, the same absence is a failure naming the rule, because the gate
 * promised custody and a skip would leave the run green with these three never
 * executed. `UNDER_GATE` is `@/test/gate`'s — one text for the suite (rule 9).
 */
function provisioned(name: string, fn: () => Promise<void>): void {
  if (CUSTODY_PROVISIONED) {
    it(name, fn);
  } else if (UNDER_GATE) {
    it(name, () => {
      throw new Error(
        `R51 — UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST: ${ENV} is not provisioned and ` +
          "CHAIN_GATE=1 (or CI) is set. The gate promised custody; provision the file (CI copies " +
          ".env.example to .env at mode 600) or run off the gate.",
      );
    });
  } else {
    it.skip(name, fn);
  }
}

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
    //
    // A DENYLIST OF SECRET SHAPES, NOT AN ALLOWLIST OF PERMITTED FILES — and
    // that is a correction PR 3 forced rather than a loosening it wanted.
    //
    // This first read `!/\.env\.example$|README\.md$/`, i.e. "nothing but those
    // two files may be tracked". That was true while `services/chain` held only
    // a contract and a README, and it stopped being true the moment the Rust
    // service arrived: `Cargo.toml`, `src/*.rs` and the fixtures are all
    // legitimately tracked, and under the old predicate every one of them was a
    // "chain secret".
    //
    // The property was never "only two files are tracked". It is "NO SECRET is
    // tracked", and that is what is asserted now — by shape, so a file nobody
    // anticipated is covered if it looks like key material and permitted if it
    // does not. Widening the allowlist instead (to `/\.env/`, say) would have
    // admitted `.env` itself and quietly retired the guard.
    const tracked = execFileSync("git", ["ls-files", "-z", "--", "services/chain"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    })
      .split("\0")
      .filter(Boolean);

    // The same shapes the root `.gitignore` block covers, asked of the index
    // rather than of the ignore rules — the two are different questions, and a
    // file added with `-f` answers them differently.
    const SECRET_SHAPES = /(^|\/)\.env$|\.key$|\.keystore$|-backup\.json$|(^|\/)\.local\//;

    expect(
      tracked.filter((f) => SECRET_SHAPES.test(f)),
      "secret-shaped files tracked under services/chain",
    ).toEqual([]);

    // And the guard is not vacuous: the service's own files ARE tracked, so a
    // predicate that matched nothing because the directory was empty would fail
    // here. A scan over zero files passes every filter.
    expect(tracked.length, "services/chain must have tracked files at all").toBeGreaterThan(2);
  });

  it("declares whether custody is provisioned here, rather than leaving it implied", () => {
    // Always runs, and asserts the thing that IS true everywhere: the contract
    // is committed. Its other job is to put the mode of this run into the
    // report, so a reader of a CI log can see that the custody assertions below
    // were skipped for a reason and not quietly absent.
    expect(existsSync(EXAMPLE), "services/chain/.env.example must be committed").toBe(true);
    console.info(
      CUSTODY_PROVISIONED
        ? "services/chain/.env present — custody assertions active"
        : UNDER_GATE
          ? "services/chain/.env absent UNDER THE GATE — custody assertions FAIL (R51)"
          : "services/chain/.env absent — custody assertions SKIPPED (off the gate)",
    );
  });

  it("carries no value in the committed contract — true with or without custody", async () => {
    // The half of the key census that is a REPOSITORY property: iron rule 6 says
    // `.env.example` documents keys with EMPTY values, and that is assertable on
    // any checkout. Split out of the parity check below deliberately, so the one
    // half that can run in CI does run in CI.
    const example = await readFile(EXAMPLE, "utf8");
    const populated = example
      .split("\n")
      .filter((line) => /^[A-Z][A-Z0-9_]*=.+$/.test(line.trim()))
      .map((line) => line.split("=")[0]);
    expect(populated, "keys carrying a value in the committed example").toEqual([]);
  });

  provisioned("keeps the master seed readable by its owner alone", async () => {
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

  provisioned("documents every key it uses", async () => {
    const example = await readFile(EXAMPLE, "utf8");
    const local = await readFile(ENV, "utf8");

    // The contract and the values declare the SAME keys. A key added to `.env`
    // and not to `.env.example` is a requirement nobody can review; one removed
    // from `.env` is a stale contract. Compared both ways deliberately.
    expect(keys(example), "keys documented in .env.example vs those set in .env").toEqual(
      keys(local),
    );
  });

  provisioned(
    "permits a single master seed only while the network is a testnet (C4)",
    async () => {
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
    },
  );
});
