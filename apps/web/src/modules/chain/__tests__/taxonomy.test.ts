import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code, sourceFiles } from "@/test/source-scan";
import {
  FAULT_CODES,
  FAULT_SENTINEL,
  REFUSAL_CODES,
  fault,
  isFault,
  isRefusal,
  refuse,
  toJobError,
} from "../errors";
import { SERVER_ERROR_SENTINEL } from "@/log";

/**
 * SPEC-0004 C27 — a refusal says *we decided*; a fault says *we could not decide*.
 *
 * "A test asserts every fault variant carries the sentinel and no refusal does."
 *
 * ENUMERATED FROM THE CODE'S OWN VOCABULARIES, not from a list written here.
 * `FAULT_CODES` and `REFUSAL_CODES` are the same arrays the seam uses, so a code
 * added tomorrow is covered by these tests without anyone remembering to add it
 * — and a code REMOVED stops being asserted, which is also correct. A separate
 * list of codes-to-check maintained beside them would agree with itself forever,
 * which is the mirror shape iron rule 15 forbids.
 */
describe("SPEC-0004 C27: faults and refusals are different kinds", () => {
  it("has both vocabularies non-empty, so the loops below are not vacuous", () => {
    // A guard that iterates an empty list passes and asserts nothing. Stated
    // first because everything after it depends on it.
    expect(FAULT_CODES.length, "fault codes").toBeGreaterThan(0);
    expect(REFUSAL_CODES.length, "refusal codes").toBeGreaterThan(0);
  });

  for (const codeName of FAULT_CODES) {
    it(`fault ${codeName}: carries the sentinel`, () => {
      const f = fault(codeName, `${codeName} for the test`);
      expect(f.sentinel, "the fault sentinel").toBe(FAULT_SENTINEL);
      expect(f.outcome).toBe("fault");
      expect(isFault(f)).toBe(true);
      expect(isRefusal(f)).toBe(false);
    });
  }

  for (const codeName of REFUSAL_CODES) {
    it(`refusal ${codeName}: carries NO sentinel`, () => {
      const r = refuse(codeName, `${codeName} for the test`);
      // `in`, not a truthiness check: a refusal must not carry the KEY at all,
      // because `sentinel: undefined` would serialise into a job's error column
      // and read as a fault whose marker went missing.
      expect("sentinel" in r, "a refusal must not carry a sentinel key").toBe(false);
      expect(r.outcome).toBe("refused");
      expect(isRefusal(r)).toBe(true);
      expect(isFault(r)).toBe(false);
    });
  }

  it("keeps the two vocabularies disjoint", () => {
    // A code appearing in both would make `isFault` and the code name disagree,
    // and every downstream branch would then depend on which was read.
    const shared = REFUSAL_CODES.filter((c) => (FAULT_CODES as readonly string[]).includes(c));
    expect(shared, "codes appearing in both vocabularies").toEqual([]);
  });

  it("writes the sentinel into a job error for a fault, and not for a refusal", () => {
    // `chain_jobs.last_error` holds "a typed refusal code or a fault sentinel".
    // This is the property that makes the column readable by something that has
    // never seen these types — an operator with `psql`, for instance.
    for (const codeName of FAULT_CODES) {
      const line = toJobError(fault(codeName, "x"));
      expect(line, `job error for fault ${codeName}`).toContain(FAULT_SENTINEL);
      expect(line).toContain(codeName);
    }
    for (const codeName of REFUSAL_CODES) {
      const line = toJobError(refuse(codeName, "x"));
      expect(line, `job error for refusal ${codeName}`).not.toContain(FAULT_SENTINEL);
      expect(line).toBe(codeName);
    }
  });

  it("keeps the fault sentinel distinct from the server-error sentinel", () => {
    // TWO DIFFERENT FACTS, and conflating them would have been the easy mistake.
    // `SERVER_ERROR_SENTINEL` marks *a line this app printed*, and `pnpm smoke`
    // FAILS A RUN that emits it. A fault is a value the seam returns — routine
    // in tests, expected whenever the sidecar is genuinely down — so stamping it
    // with the harness's alarm string would turn every deliberate fault test
    // into a red smoke run, and the failure would surface in an unrelated suite.
    expect(FAULT_SENTINEL).not.toBe(SERVER_ERROR_SENTINEL);
    // And neither may contain the other, or a substring match in the harness
    // would rediscover the collision the inequality above just avoided.
    expect(FAULT_SENTINEL.includes(SERVER_ERROR_SENTINEL)).toBe(false);
    expect(SERVER_ERROR_SENTINEL.includes(FAULT_SENTINEL)).toBe(false);
  });

  it("builds every fault through the factory, so none can be assembled without a sentinel", async () => {
    // THE STRUCTURAL HALF. The runtime tests above prove the factory stamps the
    // sentinel; this proves nothing bypasses the factory. Without it, "every
    // fault carries the sentinel" would hold only for the faults whose authors
    // remembered — and the one that forgot is exactly the one an operator would
    // be shown as a domain "no".
    //
    // TypeScript enforces the same thing at compile time (`Refusal` declares
    // `sentinel?: never`), but a compile-time property evaporates at any `as`,
    // so it is asserted over the source too.
    const files = (await sourceFiles(path.join(SRC, "modules", "chain"))).filter(
      (f) => !f.split(path.sep).includes("__tests__"),
    );
    const offenders: string[] = [];

    for (const file of files) {
      const contents = code(await readFile(file, "utf8"));
      const relative = path.relative(SRC, file);
      // The factory itself is the one place the literal may appear.
      if (relative === path.join("modules", "chain", "errors.ts")) continue;
      if (/outcome\s*:\s*["']fault["']/.test(contents)) {
        offenders.push(`${relative}: builds a fault by literal`);
      }
      if (/outcome\s*:\s*["']refused["']/.test(contents)) {
        offenders.push(`${relative}: builds a refusal by literal`);
      }
      if (/sentinel\s*:/.test(contents)) {
        offenders.push(`${relative}: writes a sentinel field by hand`);
      }
    }

    expect(offenders, "taxonomy values assembled outside the factories").toEqual([]);
  });
});
