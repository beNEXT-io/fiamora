import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code, filesMatching } from "@/test/source-scan";

/**
 * THE WIDTH, ONCE (SPEC-0005 desk chore 5, the brief §3.8; the charter's §2a
 * rule 8). The shell's column takes its width in the layout — `max-w-5xl`,
 * 1,024 px with its padding, 960 px of content, the drawing's main column —
 * and no page beneath it caps itself: a page that did would be narrower than
 * its neighbours, which is how the asset page with its six tabs came to be
 * 576 px wide. Asked of the tree (rule 15), as `no-client-js.test.ts` asks
 * it: every file under `app/o` read for a `<main` whose classes carry a
 * `max-w-`, comments stripped; the layout read for its one width.
 *
 * THE ONE PAGE OUTSIDE THE SHELL is named with its reason. A new one fails
 * here until it is named, and a named one that stops capping itself fails
 * until it is unnamed: where a page sets its own width is a list somebody
 * decided, not a list that grew.
 *
 * A FORM'S MEASURE IS NAMED (desk chore 6, §6.6): `formClass`, a column of
 * fields at its own measure, or `reasonFormClass`, a reason that is prose and
 * takes its card's width — the revoke and withdraw pages, and nothing else.
 */
const OUTSIDE_THE_SHELL: Record<string, string> = {
  "app/o/page.tsx":
    "the chooser — `/o` has no layout of its own (the shell is `[slug]`'s), so the layout's width " +
    "never reaches it, and its cap is the only width it has",
};

const LAYOUT = "app/o/[slug]/layout.tsx";
const within = path.join(SRC, "app", "o");
const notATest = (file: string) => file.includes("__tests__");

describe("the shell's width is set once", () => {
  it("no <main under app/o caps its own width, the page outside the shell excepted by name", async () => {
    const capped = await filesMatching(/<main\b[^>]*\bmax-w-/, { within, excluding: notATest });
    expect(
      capped.filter((file) => !(file in OUTSIDE_THE_SHELL)),
      "pages beneath the shell that set their own width — the layout sets it once",
    ).toEqual([]);
    // THE OTHER DIRECTION: a named page that no longer caps itself is a stale entry.
    expect(
      Object.keys(OUTSIDE_THE_SHELL).filter((file) => !capped.includes(file)),
      "pages named outside the shell that no longer set a width — remove the entry",
    ).toEqual([]);
  });

  it("walks the pages it judges — a scan that found no <main would agree with an empty list", async () => {
    const mains = await filesMatching(/<main\b/, { within, excluding: notATest });
    expect(mains).toContain("app/o/[slug]/assets/[assetId]/page.tsx");
    expect(mains).toContain("app/o/[slug]/entities/page.tsx");
    expect(mains.length).toBeGreaterThan(15);
  });

  it("a form page's form keeps its own measure — no form laid out as a flex column without one; formClass carries it, and the form pages read it", async () => {
    // A FLEX COLUMN STRETCHES EVERY FIELD TO ITS CONTAINER: with the page caps gone, a form with no measure of its
    // own runs the 960 px column — the fields the pictures showed stretched (desk chore 5, commit 6b).
    const stretching = await filesMatching(/<form\b[^>]*className="(?![^"]*\bmax-w-)[^"]*\bflex-col\b/, { within, excluding: notATest });
    expect(stretching, "forms laid out as a flex column with no measure of their own — give them formClass").toEqual([]);
    const shared = code(await readFile(path.join(SRC, "app", "o", "_components", "shared.tsx"), "utf8"));
    expect(shared).toMatch(/export const formClass = "[^"]*\bmax-w-xl\b[^"]*\bflex-col\b[^"]*";/);
    // THE WALK IS PINNED: the seven form pages read it, so a scan that found none would not agree with an empty list.
    expect((await filesMatching(/<form\b[^>]*className=\{formClass\}/, { within, excluding: notATest })).length).toBe(7);
  });

  it("a reason's form takes its card's width — a measure named for it, reasonFormClass, with no max-w-; the two act pages read it and nothing else does (desk chore 6, §6.6; the order §3)", async () => {
    // A FORM'S MEASURE IS NAMED, one of two: `formClass`, a column of fields at max-w-xl (the seven form pages above),
    // or `reasonFormClass`, a reason — prose, as wide as the card it sits in (the revoke and withdraw pages). A literal
    // flex column is neither, and the scan above refuses it.
    const shared = code(await readFile(path.join(SRC, "app", "o", "_components", "shared.tsx"), "utf8"));
    expect(shared).toMatch(/export const reasonFormClass = "(?![^"]*\bmax-w-)[^"]*\bflex-col\b[^"]*";/);
    const readers = await filesMatching(/<form\b[^>]*className=\{reasonFormClass\}/, { within, excluding: notATest });
    expect([...readers].sort()).toEqual([
      "app/o/[slug]/assets/[assetId]/seats/[seatId]/revoke/page.tsx",
      "app/o/[slug]/assets/[assetId]/seats/invitations/[invitationId]/withdraw/page.tsx",
    ]);
  });

  it("the layout carries max-w-5xl exactly once, on the shell's column", async () => {
    const source = code(await readFile(path.join(SRC, LAYOUT), "utf8"));
    expect(source.match(/\bmax-w-5xl\b/g), LAYOUT).toHaveLength(1);
    expect(source).toMatch(/<div className="[^"]*\bmin-w-0\b[^"]*\bmax-w-5xl\b[^"]*\bflex-1\b[^"]*">\{children\}<\/div>/);
  });
});
