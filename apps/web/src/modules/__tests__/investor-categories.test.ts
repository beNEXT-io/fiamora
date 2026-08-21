import { describe, expect, it } from "vitest";
import { filesMatching } from "@/test/source-scan";
import { INVESTOR_CATEGORIES } from "@/modules/compliance";

/*
 * ⚠ This guard reads the source through `code()` in `@/test/source-scan`, which
 * has a KNOWN OPEN HOLE tracked in issue #74: a string containing the two
 * characters that open a block comment shields the rest of that region from
 * every scan here. No file in the tree currently trips it (bounded by the grep
 * in #74), and the parser-based replacement lands before the guard-integrity
 * re-review. Disclosed rather than carried quietly — a known hole a docblock
 * stopped mentioning is how this one was found.
 */

/**
 * SPEC-0003 B19a — the investor-category vocabulary lives in exactly one place.
 *
 * `compliance` owns it, because it owns what a ruleset can express: a category a
 * ruleset cannot name is a category no investor can ever be admitted under. When
 * the list and the form that offers it drift apart, the failure is not a type
 * error — it is an operator ticking a box that produces a policy nobody can
 * satisfy, or a participation stamped with a value no compiled ruleset contains.
 *
 * That is why this is a SCAN rather than a comparison test. A test asserting
 * "the form's list equals the constant" still leaves two lists; this asserts
 * there is only one, so drift is unrepresentable rather than merely detected.
 *
 * The fix it guards is structural: the compile form maps over the imported
 * constant and generates its labels, so no category string appears in it at all
 * — not even as the keys of a label map, which is the shape that looks like a
 * solution and quietly reintroduces the copy.
 */
describe("B19a: one investor-category vocabulary", () => {
  it("declares the category values only inside compliance", async () => {
    // Quoted exact values, so prose survives: `humanise`'s docblock names
    // `elective_professional` as an example and a form placeholder reads
    // "UK retail · £500–£100k". Both are English about categories, not a second
    // list of them, and a scan that punished those would push out exactly the
    // documentation worth keeping. `filesMatching` strips comments first.
    const quoted = INVESTOR_CATEGORIES.map((c) => `"${c}"`).join("|");

    const offenders = await filesMatching(new RegExp(quoted), {
      excluding: (file) =>
        file.startsWith("modules/compliance/") ||
        file.split("/").includes("__tests__") ||
        file.endsWith("investor-categories.test.ts"),
    });

    expect(offenders, "files declaring investor-category values outside compliance").toEqual(
      [],
    );
  });

  it("still exports the five the flattened vocabulary needs", async () => {
    // Guards the scan above from passing vacuously: if the constant were emptied
    // or renamed, `quoted` would be an empty alternation matching everything or
    // nothing, and the scan would report success about a list that no longer
    // exists.
    expect([...INVESTOR_CATEGORIES]).toEqual([
      "retail",
      "high_net_worth",
      "sophisticated",
      "elective_professional",
      "professional",
    ]);
  });
});
