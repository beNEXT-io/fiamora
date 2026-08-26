/**
 * THE SCHEMA DIAGRAM IS A GENERATED ARTIFACT, AND THIS IS WHAT KEEPS IT HONEST.
 *
 * `docs/schema/fiamora-schema.dbml` is committed. A committed generated file
 * without a guard is a lie waiting for its migration: it goes stale the first
 * time someone runs `db:generate` and forgets, and nothing says so — the diagram
 * simply describes a database that no longer exists, confidently.
 *
 * Two claims, and they fail differently on purpose:
 *
 *   1. REGENERATING CHANGES NOTHING. The emitter runs in memory and its output
 *      is compared to the committed file. Red the moment `schema.ts` moves
 *      without a regeneration, and the message names the fix.
 *
 *   2. THE OUTPUT PARSES. Validated with `@dbml/core` — dbdiagram.io's own
 *      parser, not a lookalike — so an emitter change can never commit a diagram
 *      its only consumer cannot open. The four dbdiagram behaviours in
 *      `emit-dbml.ts` were each found by a parse failure; this is what stops the
 *      fifth being found by the architect instead.
 *
 * NEITHER IS A MIRROR (rule 15). The comparison regenerates from `schema.ts`
 * rather than checking the file against a description of it, and the parse is
 * done by the real parser rather than by a regex that agrees with our own
 * output forever.
 */
import { readFileSync } from "node:fs";
import { Parser } from "@dbml/core";
import { describe, expect, it } from "vitest";
import { artifactPath, emitDbml } from "../../../scripts/emit-dbml.ts";

describe("the committed schema diagram", () => {
  it("is what the emitter produces from schema.ts right now", () => {
    const committed = readFileSync(artifactPath(), "utf8");
    const regenerated = emitDbml();

    expect(
      regenerated,
      "docs/schema/fiamora-schema.dbml is out of date with apps/web/src/db/schema.ts.\n" +
        "It is generated and must never be hand-edited.\n\n" +
        "    run `pnpm db:dbml` and commit the result\n",
    ).toBe(committed);
  });

  it("parses with dbdiagram's own parser", () => {
    // The emitted document, not the committed one — so a broken emitter fails
    // here even in the run that would have rewritten the file.
    expect(() => new Parser().parse(emitDbml(), "dbml")).not.toThrow();
  });

  it("emits its own table count rather than carrying a written-down one", () => {
    // Item 3's rule, asserted rather than trusted. A count typed into a
    // generated file's header is a claim that rots at the next migration, and
    // the whole point of the header rework was that nothing countable is stated
    // by hand.
    const emitted = emitDbml();
    const tables = [...emitted.matchAll(/^Table /gm)].length;
    expect(tables).toBeGreaterThan(0);
    expect(
      emitted,
      `the header must state the ${tables} tables it actually emitted`,
    ).toContain(`${tables} tables.`);
  });
});
