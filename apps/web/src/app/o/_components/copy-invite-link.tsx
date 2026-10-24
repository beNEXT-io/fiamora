"use client";

import { type MouseEvent, useState } from "react";

/**
 * Where the full link is fetched from. The route handler lives at this path by
 * construction (`app/o/invite-link/route.ts`), and `invite-link-surface.test.ts`
 * checks that the file is there rather than trusting this string.
 *
 * AT THE DESK'S ROOT, NOT UNDER THE SLUG (desk chore 1, addendum 1 item 6):
 * the route binds no tenant — it reads only the browser's own cookie — so a
 * slug would add a gate for a thing the cookie, not the operator, owns, and
 * hand this prop-less control a prop. The cookie's scope is the register's
 * (R-26).
 */
export const INVITE_LINK_ROUTE = "/o/invite-link";

type State = "idle" | "copied" | "failed";

const LABEL: Record<State, string> = {
  idle: "Copy link",
  copied: "Copied",
  failed: "Could not copy — click again to open it",
};

/**
 * THE COPY CONTROL — SPEC-0004 P43.
 *
 * TAKES NO PROPS, and that is the whole design. A client component's props are
 * serialised into the RSC payload whether or not anything renders them (rule
 * 19), so handing this the link would publish the very secret the mask on the
 * page exists to hide. The link is fetched on click, from a route that reads
 * the same HttpOnly cookie the page read, and goes to the clipboard — never
 * into the DOM, never into a prop.
 *
 * WITHOUT SCRIPT it is a link to that route: the browser shows the JSON, and the
 * operator copies the link from there. Slower, and still not on the page.
 * `no-client-js.test.ts` names this file with that story, and the one piece
 * that draws it (`IssuedInviteLink`, desk chore 4 — moved here from the
 * issuance page's components when the Invitations page took the mask).
 *
 * After a failure the anchor stops intercepting itself, so a second click
 * takes the no-script path rather than failing the same way twice.
 */
export function CopyInviteLink() {
  const [state, setState] = useState<State>("idle");

  async function copy(event: MouseEvent<HTMLAnchorElement>) {
    if (state === "failed") return;
    event.preventDefault();
    try {
      const response = await fetch(INVITE_LINK_ROUTE, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(`the link route answered ${response.status}`);
      const { link } = (await response.json()) as { link: string };
      await navigator.clipboard.writeText(link);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <a
      href={INVITE_LINK_ROUTE}
      onClick={copy}
      className="self-start rounded border border-neutral-400 px-2 py-1 text-xs hover:bg-neutral-100"
      aria-live="polite"
    >
      {LABEL[state]}
    </a>
  );
}
