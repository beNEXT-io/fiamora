/**
 * SPEC-0005 W3 — THE WORDS (decoy (i); the order §4.8): every sentence W3
 * adds has ONE home, `_components/words.ts`, and is read from it.
 *
 *   THE CONTRACT: the homes hold the brief's and the order's sentences
 *   verbatim — typed here once, as the asset page's test types the brief's
 *   lines, and nowhere else in a test.
 *   READ FROM THE HOME: each key of `SHELL_WORDS`, `INBOX_WORDS` and
 *   `SEAT_WORDS`, and the floor's `AUDIT_WORDS.notShownYet`, is read by name
 *   by some page, route, component or line builder — a word nobody renders
 *   is a word the reader never meets — save the `?msg=` keys, which are read by the key a
 *   redirect carries (`SEAT_WORDS[key]`) on the two pages that answer them
 *   and are the banner guard's to account for.
 *   NONE TYPED TWICE: no other source under `src/app` carries a W3 sentence
 *   as a literal in its CODE — prose quoting a phrase is not a second home,
 *   so comments are read past (`code()`, with #74's disclosed hole), and a
 *   fragment of two or three words (*shown once*, *withdrawn by*) is not a
 *   sentence.
 *
 * DESK CHORE 3 (the order §2, §4, §6): the shell's words follow the side menu
 * — the three section labels, the profile block's label, *Operator* and
 * *Sign out* — and `SHELL_WORDS.inbox` goes with the Inbox; the Desk's two
 * headings, `DESK_WORDS`, join the words read by name.
 *
 * ASKED OF GIT'S OWN LIST (rule 15, rule 32), the walk pinned by a sentinel.
 * Red until the pages that read the words exist; green at commit 6.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT, code } from "@/test/source-scan";
import { AUDIT_WORDS, DESK_WORDS, HOLDERS_WORDS, INBOX_WORDS, SEAT_WORDS, SHELL_WORDS } from "../_components/words";

const HOME = "apps/web/src/app/o/_components/words.ts";

/** Every tracked source under the app, but the home and the tests. */
function readers(): { file: string; text: string }[] {
  const files = execFileSync("git", ["ls-files", "-z", "--", "apps/web/src/app"], { cwd: REPO_ROOT, encoding: "utf8" })
    .split("\0")
    .filter((file) => /\.(ts|tsx)$/.test(file));
  expect(files, "the walk's sentinel").toContain("apps/web/src/app/o/[slug]/desk/page.tsx");
  return files
    .filter((file) => file !== HOME && !file.includes("__tests__"))
    .map((file) => ({ file, text: readFileSync(path.join(REPO_ROOT, file), "utf8") }));
}

describe("W3 (i) — the words: one home, read from it, typed nowhere else", () => {
  it("holds the brief's and the order's sentences, verbatim", () => {
    expect(SHELL_WORDS).toEqual({
      desk: "Desk",
      issuanceSection: "Issuance",
      marketplacesSection: "Marketplaces",
      yourAssets: "Your assets",
      operator: "Operator",
      signOut: "Sign out",
      profile: "Profile",
      // R1a (stop 5): the profile block's row to the console, for a session holding a live platform seat.
      console: "Console",
    });
    expect(DESK_WORDS).toEqual({
      awaiting: "Awaiting you",
      seats: "Your seats, by asset",
      // CHAIN CHORE 3 (ruling 9.1): the Desk's one line when the gateway needs a person.
      gateway: "The chain gateway needs a person",
    });
    expect(INBOX_WORDS).toEqual({
      nothing: "nothing is waiting for you",
      invitations: "seat invitations pending",
      // DESK CHORE 8c (§0.6): the strangers' count line retired with its link; a stranger's row under *Awaiting you* says this.
      stranger: "raised by others · awaiting your verdict",
    });
    // DESK CHORE 6 (the brief §3.9): the invite card's title and button take the seats page's words; the strip's
    // *granted by* and *revoked by* retire with its lines — the Granted and Revoked cells say *by ⟨who⟩* under their heads.
    expect(SEAT_WORDS).toMatchObject({
      inviteTitle: "Invite to a seat",
      invite: "Invite",
      withdraw: "withdraw",
      revoke: "revoke",
      pending: "pending",
      expired: "expired",
      withdrawnBy: "withdrawn by",
      by: "by",
      shownOnce: "shown once",
      linkFor: "the link, for",
      showLink: "show the link",
      linkGone: "the link was shown once; it is not shown again",
      seat_pending: "an invitation for that address and role is already pending",
      seat_held: "a seat of that role already exists for this address",
      seat_reason: "a reason is required — at least ten characters",
      seat_not_live: "that seat is not live",
      seat_not_pending: "that invitation is not pending",
      seat_address: "this invitation is for another address",
      seat_accepted: "this invitation has already been accepted",
      seat_withdrawn: "this invitation was withdrawn",
      seat_expired: "this invitation has expired",
      seat_none: "no invitation is being redeemed",
    });
    expect(AUDIT_WORDS.notShownYet).toBe("the chain has not shown it yet");
    // DESK CHORE 9 (the order §0.5; the brief §2.C, §2.D): the Holders tab's words, as the drawing and the order word them.
    expect(HOLDERS_WORDS).toEqual({
      title: "Holders",
      search: "Search",
      searchPlaceholder: "name or key",
      asAtBlock: "as at block",
      read: "Read",
      download: "Download CSV",
      columns: ["Holder", "Held", "Of issued", "Since", "Last settled", "Settlements"],
      earlier: "earlier",
      later: "later",
    });
  });

  it("is read from its home by name — every key, by a page, a route, a component or a line builder beside the words", () => {
    // THE HOME'S OWN BUILDERS COUNT (`queueRowLine` reads `MEDIATE_WORDS` so): a map's keys are `key: "…"`, never `MAP.key`.
    const sources = [...readers().map((reader) => reader.text), readFileSync(path.join(REPO_ROOT, HOME), "utf8")].join("\n");
    const unread = [
      ...Object.keys(SHELL_WORDS).map((key) => `SHELL_WORDS.${key}`),
      ...Object.keys(INBOX_WORDS).map((key) => `INBOX_WORDS.${key}`),
      ...Object.keys(DESK_WORDS).map((key) => `DESK_WORDS.${key}`),
      ...Object.keys(SEAT_WORDS)
        // The `?msg=` keys are read by the key a redirect carries, below — the seat's, and since R1c an operator
        // invitation's redeem keys (`operator_link_…`), which the chooser reads the same way.
        .filter((key) => !key.startsWith("seat_") && !key.startsWith("operator_link_"))
        .map((key) => `SEAT_WORDS.${key}`),
      "AUDIT_WORDS.notShownYet",
      // DESK CHORE 9: the Holders tab's, read by name as the other tables' are.
      ...Object.keys(HOLDERS_WORDS).map((key) => `HOLDERS_WORDS.${key}`),
    ].filter((reference) => !new RegExp(`${reference.replace(".", "\\.")}\\b`).test(sources));
    expect(unread, "W3's words no page reads by name").toEqual([]);
    // THE ?msg= KEYS ARE READ BY THE KEY A REDIRECT CARRIES, on the pages that answer them: the chooser the redeem's,
    // and since desk chore 6 the seats page and its two act pages the seats' acts' — the asset page answers none of them.
    for (const page of [
      "apps/web/src/app/o/page.tsx",
      "apps/web/src/app/o/[slug]/assets/[assetId]/seats/page.tsx",
      "apps/web/src/app/o/[slug]/assets/[assetId]/seats/[seatId]/revoke/page.tsx",
      "apps/web/src/app/o/[slug]/assets/[assetId]/seats/invitations/[invitationId]/withdraw/page.tsx",
    ]) {
      expect(readFileSync(path.join(REPO_ROOT, page), "utf8"), page).toMatch(/SEAT_WORDS\[/);
    }
  });

  it("types none of its sentences anywhere else under src/app", () => {
    const sentences = [...Object.values(INBOX_WORDS), ...Object.values(SEAT_WORDS), AUDIT_WORDS.notShownYet].filter(
      // A word or a phrase a page may honestly hold for another reason ("invite", "shown once") is not a sentence.
      (sentence) => sentence.split(" ").length > 3,
    );
    // THE FLOOR, so a filter that kept nothing cannot pass by finding nothing.
    expect(sentences.length, "W3's sentences under the scan").toBeGreaterThan(12);
    const typed = readers().flatMap(({ file, text }) => {
      const body = code(text);
      return sentences.filter((sentence) => body.includes(`"${sentence}"`) || body.includes(`>${sentence}<`)).map((sentence) => `${file}: ${sentence}`);
    });
    expect(typed, "W3's sentences typed outside their home").toEqual([]);
  });
});
