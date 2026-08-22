import { describe, expect, it } from "vitest";
import { filesMatching } from "@/test/source-scan";

/*
 * ⚠ This guard reads the source through `code()` in `@/test/source-scan`, which
 * has a KNOWN OPEN HOLE tracked in issue #74: a string containing the two
 * characters that open a block comment shields the rest of that region from
 * every scan here. No file in the tree currently trips it (bounded by the grep
 * in #74), and the parser-based replacement lands before the guard-integrity
 * re-review. Disclosed rather than carried quietly — a known hole a docblock
 * stopped mentioning is how this one was found.
 */

const SELF = "no-cluster-mutation.test.ts";
const self = (file: string) => file.endsWith(SELF);

/**
 * #77 (a) — NOTHING IN THIS REPOSITORY'S CODE MUTATES ROLE- OR CLUSTER-LEVEL
 * DATABASE STATE.
 *
 * The determinism defect this closes was not a race. A test produced the
 * condition it needed — a connection arriving with tenant context — by setting a
 * session default on the runtime role. That default lives in
 * `pg_db_role_setting`: outside any transaction, outside the process, and
 * outside the run. It was reset in a `finally`, which covers every case except
 * the ones that matter — a killed worker, a bail, a timeout, an interrupt. When
 * the `finally` did not complete, every later connection in every later run
 * arrived as one tenant. Measured on a throwaway cluster: 131 of 674 tests
 * failed, across seven files that had nothing to do with each other.
 *
 * WHAT MADE IT LOOK LIKE NONDETERMINISM rather than a bug: the same test's next
 * successful `finally` is also the reset. Every red window closes itself, so the
 * suite "heals" with no code change, and the run where it means something looks
 * exactly like the run where it does not. A cluster-persistent cause with a
 * self-removing trigger is indistinguishable from a flake until someone names
 * it.
 *
 * The repair was to remove the mutation rather than coordinate around it — an
 * in-session equivalent on a pool the test owns cannot outlive the process. This
 * assertion is what makes that structural instead of temporary: with no such
 * statement anywhere in the code, the leak is impossible by construction rather
 * than absent by luck. (Iron rule 15: mutation-tested in the PR that introduces
 * it, proven to go red.)
 *
 * SCOPE — code only, and deliberately. `git ls-files` filtered to source
 * extensions, so the three places these statements legitimately live are outside
 * it by construction, not by an allowlist someone must maintain: migration
 * `0001` creates the runtime role, `infra/db/init/01-app-role.sh` gives it a
 * local password, and CI's workflow does the same for its own cluster. Each is
 * environment setup or migration history. None is code, and none of them runs
 * inside a test process where a leak could outlive its author.
 */
describe("no test or script mutates role- or cluster-level state", () => {
  it("issues no ALTER ROLE, ALTER DATABASE or ALTER SYSTEM anywhere in tracked code", async () => {
    const offenders = await filesMatching(/alter\s+(role|database|system)\b/i, {
      // The whole repository, not just `src`: the scripts that drive the
      // verification chain are exactly where a convenient `alter role` would be
      // written, and they sit outside `src`.
      tracked: true,
      excluding: (file) =>
        // The THIRD KIND of exception (#84's precedent, `verification-seam`):
        // this file names the statements in order to FIND them — the literal is
        // its search term. A scan that cannot name what it looks for cannot look
        // for it. Not a restatement of the rule in another notation, and not a
        // dodge: splitting the literal across concatenated strings to slip past
        // its own regex would defeat the #74 disclosure above and leave the
        // guard unable to say what it bans.
        self(file),
    });

    expect(offenders, "files mutating role- or cluster-level database state").toEqual([]);
  });
});
