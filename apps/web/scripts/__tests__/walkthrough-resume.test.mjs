/**
 * THE WALKTHROUGH CAN COME BACK IN, AND SAYS SO (Sitting Five's register item
 * 5(c); PR 9b). The script mints on testnet and is never in the gate (C57), so
 * what the gate can assert is its SOURCE: the failure text no longer sends the
 * operator the wrong way, and the re-entry door exists.
 *
 * Read from the live file (rule 15), comments stripped, so a sentence that
 * survived only in a comment cannot satisfy either check.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const WALKTHROUGH = path.join(here, "..", "walkthrough.mjs");
const stripped = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

describe("the walkthrough's re-entry", () => {
  it("does not tell the operator that #113 is unfixed", () => {
    // Sitting Five, 1.1: the gateway said `asset id 38 persisted — a failure
    // from here resumes, it does not re-create`, and the script's next line
    // said the opposite. The text sends nobody the wrong way now.
    const src = stripped(readFileSync(WALKTHROUGH, "utf8"));
    expect(src).not.toContain("did not record its on-chain id");
    expect(src).not.toContain("until #113 is fixed");
  });

  it("has a re-entry door, keyed on the persisted asset", () => {
    const src = stripped(readFileSync(WALKTHROUGH, "utf8"));
    expect(src, "WALKTHROUGH_RESUME is the door").toContain("process.env.WALKTHROUGH_RESUME");
    // The door resumes from the ROW, not from a re-run of the burst: the
    // persisted chain_assets row is read, and a complete burst is adopted.
    expect(src).toMatch(/burst_state from chain_assets where asset_id/);
    expect(src).toMatch(/burst_state === "complete"/);
    // And the failure text names the door with the id to re-enter with.
    expect(src).toMatch(/WALKTHROUGH_RESUME=\$\{asset\.id\}/);
  });

  it("makes the nonce witness a fresh-run-only claim", () => {
    // On a resume the mark is taken after the burst; asserting four spent
    // against it would be asserting a wish (rule 17).
    const src = stripped(readFileSync(WALKTHROUGH, "utf8"));
    const witness = src.indexOf("spent === 4");
    const guard = src.lastIndexOf("if (!resumed)", witness);
    expect(witness).toBeGreaterThan(-1);
    expect(guard, "the nonce witness sits under the fresh-run guard").toBeGreaterThan(-1);
    expect(witness - guard).toBeLessThan(400);
  });
});
