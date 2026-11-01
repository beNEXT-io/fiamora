import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code, filesMatching } from "@/test/source-scan";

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
 * THE DECISION THIS FILE ASKED FOR, MADE PER COMPONENT (SPEC-0004 P41, P43).
 * The original guard forbade every `"use client"` and said that when a screen
 * genuinely needed interactivity, deleting the test was the honest way to take
 * it. Two screens now do, and neither needs a form to depend on script — so
 * the guard is narrowed to the property it protects rather than deleted. Each
 * client component is NAMED below with what the page does without it, a new
 * one fails here until it is named, a named one that disappears fails here
 * until it is unnamed, and none of them may own a form or a server action —
 * because a form inside a client component is exactly the shape that kills
 * the no-JS path.
 *
 * This remains a phase 0a property, not a permanent vow. The list is where a
 * later slice takes more of it, deliberately, one entry at a time.
 */
/**
 * AND EVERY FILE THAT MOUNTS ONE (desk chore 4, the order §0.8). The two
 * stopped being one page's when that page split into the tree: each is a
 * shared piece now, so each names the files that draw it — asked of the tree
 * (rule 15) by the component's own element, `<Name`, so an import alone is not
 * a mount. A file that starts drawing one fails here until it is named, and a
 * named file that stops fails until it is unnamed: where script runs on a desk
 * page is a list somebody decided, not a list that grew.
 */
const ENHANCEMENTS: Record<string, { component: string; story: string; mountedBy: readonly string[] }> = {
  "app/o/_components/clear-flash.tsx": {
    component: "ClearFlash",
    story:
      "takes a shown ?msg= back out of the URL after the banner renders; without it " +
      "the flash re-shows on reload, which is the pre-P41 behaviour and nothing more",
    mountedBy: [
      // DESK CHORE 5: the draft's publish form, a page of its own — a refusal comes back to it with its banner.
      "app/o/[slug]/assets/[assetId]/offerings/[offeringId]/publish/page.tsx",
      // DESK CHORE 6: the seats page and its two act pages — each says the keys that come back to it, then takes them out.
      "app/o/[slug]/assets/[assetId]/seats/page.tsx",
      "app/o/[slug]/assets/[assetId]/seats/[seatId]/revoke/page.tsx",
      "app/o/[slug]/assets/[assetId]/seats/invitations/[invitationId]/withdraw/page.tsx",
      // W4 (ruling 6.4): the policy page — a refusal of its form comes back to it with its sentence.
      "app/o/[slug]/assets/[assetId]/seats/policy/page.tsx",
      // DESK CHORE 7: the Tokenize page — two refusals come back to it with their sentences. The evidence page mounts
      // nothing: no `?msg=` ever reaches it.
      "app/o/[slug]/assets/[assetId]/tokenize/page.tsx",
      // DESK CHORE 8a: the case page — every act's success and every gate's refusal come back to it with their
      // sentences — and the act route, which the form's own terms come back to. The refuse page mounts nothing: its
      // act answers on the Settlements tab, and no `?msg=` ever reaches it (the evidence page's reason, chore 7).
      "app/o/[slug]/assets/[assetId]/cases/[settlementId]/page.tsx",
      "app/o/[slug]/assets/[assetId]/cases/[settlementId]/[act]/page.tsx",
      // DESK CHORE 8b: the auditor's three act routes — the form's own terms come back to each with their sentences.
      // The Audit tab mounts nothing of its own: its answers are the asset page's, which mounts one already.
      "app/o/[slug]/assets/[assetId]/exceptions/[key]/[act]/page.tsx",
      "app/o/[slug]/assets/[assetId]/exceptions/new/page.tsx",
      "app/o/[slug]/assets/[assetId]/attestations/new/page.tsx",
      // DESK CHORE 8c (§0.5; addendum 1, §B): the refuse page — a fault, the form's own answer, comes back to it; its
      // success lands on the case page, which mounts one already. 8a's "the refuse page mounts nothing" no longer holds.
      "app/o/[slug]/assets/[assetId]/settlements/[settlementId]/refuse/page.tsx",
      "app/o/[slug]/assets/[assetId]/offerings/new/page.tsx",
      "app/o/[slug]/assets/[assetId]/page.tsx",
      "app/o/[slug]/entities/[entityId]/assets/new/page.tsx",
      "app/o/[slug]/entities/[entityId]/page.tsx",
      "app/o/[slug]/entities/new/page.tsx",
      "app/o/[slug]/entities/page.tsx",
      "app/o/[slug]/invitations/new/page.tsx",
      "app/o/[slug]/invitations/page.tsx",
      "app/o/[slug]/rulesets/new/page.tsx",
      "app/o/[slug]/rulesets/page.tsx",
    ],
  },
  "app/o/_components/copy-invite-link.tsx": {
    component: "CopyInviteLink",
    story:
      "fetches the issued invitation link on click and copies it; without it the " +
      "control is a plain link to the route that answers with the link",
    mountedBy: ["app/o/_components/issued-invite-link.tsx"],
  },
};

const named = Object.keys(ENHANCEMENTS).sort();
const isNamed = (file: string) => file in ENHANCEMENTS;
const notThisFile = (file: string) => file.endsWith("no-client-js.test.ts");

describe("app runs without client JavaScript", () => {
  it('has no "use client" directive outside the named enhancements', async () => {
    // All of src, not just src/app: a client component is a client component
    // wherever it lives, and src/components is exactly where a future
    // contributor would put the one that slips through. Found by review.
    const offenders = await filesMatching(/^\s*["']use client["']/m, { excluding: notThisFile });

    expect(
      offenders.filter((file) => !isNamed(file)),
      "files opting into client rendering that are not named as enhancements — name it " +
        "with its no-JS story, or make it a server component",
    ).toEqual([]);

    // THE OTHER DIRECTION. A named file that no longer opts in is a stale entry,
    // and a stale entry is a hole: the next client component to take its path
    // would be admitted by name without anyone deciding it.
    expect(
      named.filter((file) => !offenders.includes(file)),
      "enhancements named here that no longer opt into client rendering — remove the entry",
    ).toEqual([]);
  });

  it("calls no client-only hooks outside the named enhancements", async () => {
    // The directive is the switch; a hook call is the tell, because it cannot
    // run in a server component at all. Matching the CALL rather than the
    // import is deliberate — `cache` and `Suspense` come from react and are
    // perfectly at home on the server (see m/[slug]/page.tsx), so an
    // import-based scan would flag correct code.
    const offenders = await filesMatching(
      /\buse(State|Effect|LayoutEffect|Reducer|Context|Ref|Memo|Callback|Router|SearchParams|Pathname|FormStatus|ActionState)\s*\(/,
      { excluding: notThisFile },
    );

    expect(
      offenders.filter((file) => !isNamed(file)),
      "files calling hooks that require a client component, outside the named enhancements",
    ).toEqual([]);
  });

  /**
   * THE NO-JS CONTRACT STAYS IN SERVER COMPONENTS. An enhancement may decorate
   * a page; it may not own the thing the page is for. A `<form>` in a client
   * component, a server action declared there, or a form-status hook is the
   * shape that makes a submission depend on script — and it is asserted on
   * the source of every named file, so an enhancement cannot grow a form
   * quietly.
   */
  it("names every file that mounts an enhancement, and only those — asked of the tree", async () => {
    for (const [file, { component, mountedBy }] of Object.entries(ENHANCEMENTS)) {
      const mounting = await filesMatching(new RegExp(`<${component}\\b`), {
        excluding: (found) => found.includes("__tests__") || notThisFile(found),
      });
      // THE WALK IS PINNED: a scan that found nothing would agree with an empty list.
      expect(mounting.length, `${component} is mounted somewhere`).toBeGreaterThan(0);
      expect(mounting, `the files that draw ${component} (${file}) — name a new one, unname one that stopped`).toEqual(
        [...mountedBy].sort(),
      );
    }
  });

  it("gives no enhancement a form or a server action", async () => {
    expect(named.length, "the list must not be empty while the two enhancements exist").toBeGreaterThan(0);
    for (const file of named) {
      const source = code(await readFile(path.join(SRC, file), "utf8"));
      expect(source, `${file} renders a <form>`).not.toMatch(/<form\b/);
      expect(source, `${file} declares a server action`).not.toMatch(/["']use server["']/);
      expect(source, `${file} reads a form's status`).not.toMatch(/\buse(FormStatus|ActionState)\s*\(/);
      expect(source, `${file} binds a formAction`).not.toMatch(/\bformAction\b/);
    }
  });
});
