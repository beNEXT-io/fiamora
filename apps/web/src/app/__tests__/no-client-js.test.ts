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

/**
 * The app works with JavaScript disabled, and that is a claim rather than an
 * accident.
 *
 * Every form in the app is a server action posting a plain `<form>`: the
 * demo can be driven in a browser with scripting off, and `pnpm smoke` drives
 * it with no browser at all — it posts form bodies and reads HTML. Both stop
 * being true the first time someone reaches for `useState` to toggle a panel.
 *
 * The failure is silent, which is why it is asserted: a `"use client"`
 * component still renders server-side, so the page looks fine in review and
 * only the no-JS path quietly dies.
 *
 * This is a phase 0a property, not a permanent vow. When a screen genuinely
 * needs interactivity, deleting this test is the honest way to take it — the
 * point is that it becomes a decision rather than a drift.
 */
describe("app runs without client JavaScript", () => {
  it('has no "use client" directive anywhere in src', async () => {
    // All of src, not just src/app: a client component is a client component
    // wherever it lives, and src/components is exactly where a future
    // contributor would put the one that slips through. Found by review.
    const offenders = await filesMatching(/^\s*["']use client["']/m, {
      excluding: (file) => file.endsWith("no-client-js.test.ts"),
    });

    expect(offenders, 'files opting into client rendering').toEqual([]);
  });

  it("calls no client-only hooks in src", async () => {
    // The directive is the switch; a hook call is the tell, because it cannot
    // run in a server component at all. Matching the CALL rather than the
    // import is deliberate — `cache` and `Suspense` come from react and are
    // perfectly at home on the server (see m/[slug]/page.tsx), so an
    // import-based scan would flag correct code.
    const offenders = await filesMatching(
      /\buse(State|Effect|LayoutEffect|Reducer|Context|Ref|Memo|Callback|Router|SearchParams|Pathname|FormStatus)\s*\(/,
      { excluding: (file) => file.endsWith("no-client-js.test.ts") },
    );

    expect(offenders, "files calling hooks that require a client component").toEqual([]);
  });
});
