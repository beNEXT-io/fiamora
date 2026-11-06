/**
 * SPEC-0005 R1c, STOP 8 — THE SLUGS THE ROUTES RESERVE (the reading, F5),
 * READ FROM THE TREE (rule 15: a guard checks the live system, never a
 * hand-maintained mirror).
 *
 * An operator's slug is an address segment beside the app's own: `/o/<slug>`
 * beside `/o/join`, `/o/seat-link` and `/o/invite-link`, and
 * `/console/operators/<slug>` beside `/console/operators/new` and
 * `/console/operators/invite`. A slug equal to one of those static segments
 * would be shadowed — an operator slugged `join` would have a desk nobody
 * could reach. So `RESERVED_SLUGS` must name EVERY static segment in those two
 * directories, and nothing else: a new route added there and not reserved
 * fails this, and so does a reserved word whose route is gone.
 *
 * A segment is a directory that is not dynamic (`[…]`), private (`_…`), a
 * route group (`(…)`) or a test folder; `operators.csv` is a file route under
 * `/console`, not beside an operator's page, and is not read here.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, SLUG_PATTERN as SLUG_PATTERN_FOR_TESTS } from "@/modules/platform";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, "..");
const BESIDE_AN_OPERATOR = [path.join(APP, "o"), path.join(APP, "console", "operators")];

function staticSegments(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => !name.startsWith("[") && !name.startsWith("_") && !name.startsWith("(") && name !== "__tests__");
}

describe("R1c, stop 8 — the reserved slugs are the tree's own static segments beside an operator's", () => {
  it("RESERVED_SLUGS names every static segment beside /o/[slug] and /console/operators/[slug], and nothing else", () => {
    const segments = [...new Set(BESIDE_AN_OPERATOR.flatMap(staticSegments))].sort();
    expect(segments.length, "the tree has static segments to read").toBeGreaterThan(2);
    expect([...RESERVED_SLUGS].sort()).toEqual(segments);
  });

  it("every reserved word is a slug the pattern would otherwise admit — so the reservation is what refuses it", () => {
    for (const word of RESERVED_SLUGS) expect(SLUG_PATTERN_FOR_TESTS.test(word), word).toBe(true);
  });
});
