/**
 * THE "RAISED" LINE NAMES ITS CLOCK — P33 (Checkpoint C commit 19).
 *
 * Block time when the harvest carries it, zone-marked; our own clock otherwise,
 * said out loud. The pair that diverges most (rule 20): a block time in one
 * year and a record time in another, so a line that showed the wrong clock
 * could not pass by coincidence.
 *
 * DESK CHORE 5 (the brief §3.1): the body's clock — `2 Jan 2020, 03:04 UTC` —
 * the word UTC inside the clock's own string.
 */
import { describe, expect, it } from "vitest";
// ITS HOME SINCE DESK CHORE 5: the desk's words, beside `clock`.
import { raisedLine } from "../_components/words";

describe("the ingested settlement's raised line", () => {
  const recorded = new Date("2026-09-08T23:59:00Z");

  it("shows the block's time, marked UTC, when the harvest carries it", () => {
    const line = raisedLine(new Date("2020-01-02T03:04:05Z"), recorded);
    expect(line).toBe("raised 2 Jan 2020, 03:04 UTC");
    expect(line).not.toContain("our clock");
  });

  it("falls back to our record's clock and says so", () => {
    const line = raisedLine(null, recorded);
    expect(line).toBe("raised 8 Sep 2026, 23:59 UTC (our clock — no block time on this row)");
  });
});
