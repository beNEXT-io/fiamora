import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SPEC-0003 step 6's load-bearing wall, asserted on SOURCE.
 *
 * Two audiences see two different amounts of the same event: an investor learns
 * WHAT happened to their own order, an operator holds the evidence that explains
 * WHY. Reason codes are the operator's, and they must not appear on any
 * investor-facing surface.
 *
 * A SOURCE SCAN RATHER THAN A RENDER ASSERTION, deliberately. A render test
 * proves the codes are absent from one page in one state; this proves the
 * investor surface never contains the vocabulary at all, so it survives a layout
 * change, a new state, and a well-meaning "show them why it failed" that renders
 * only on the branch nobody screenshots.
 *
 * It also catches the subtler leak: a page that imports `ReasonCode` for a type
 * has the words available to the next person who edits it.
 */
const INVESTOR_SURFACE = path.join(process.cwd(), "src/app/m");

/** Every reason code `compliance` can return, read from the module itself. */
async function reasonVocabulary(): Promise<string[]> {
  const source = await readFile(
    path.join(process.cwd(), "src/modules/compliance/index.ts"),
    "utf8",
  );
  const block = source.slice(source.indexOf("export type ReasonCode ="));
  const codes = [...block.slice(0, block.indexOf(";")).matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]!);
  // Guard the guard: a vocabulary this scan cannot find is a scan that passes
  // for the wrong reason, which is the failure mode it exists to prevent.
  expect(codes.length).toBeGreaterThan(4);
  return codes;
}

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await filesUnder(full)));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("the disclosure wall (SPEC-0003 step 6)", () => {
  it("renders no reason code on any investor-facing surface", async () => {
    const codes = await reasonVocabulary();
    const files = await filesUnder(INVESTOR_SURFACE);
    expect(files.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const file of files) {
      const source = await readFile(file, "utf8");
      for (const code of codes) {
        if (source.includes(code)) offenders.push(`${path.relative(process.cwd(), file)}: ${code}`);
      }
    }

    expect(offenders, "reason codes reachable from an investor-facing page").toEqual([]);
  });

  it("keeps the verdict reader out of the investor surface entirely", async () => {
    // Codes are the symptom; reading a verdict at all is the cause. A page that
    // holds a verdict has the grounds in scope whether or not today's markup
    // prints them.
    const files = await filesUnder(INVESTOR_SURFACE);
    const offenders = [];
    for (const file of files) {
      const source = await readFile(file, "utf8");
      if (/\breadVerdict\b/.test(source)) offenders.push(path.relative(process.cwd(), file));
    }
    expect(offenders, "investor pages reading verdicts").toEqual([]);
  });
});
