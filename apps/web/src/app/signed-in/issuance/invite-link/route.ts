import { NextResponse } from "next/server";
import { readIssuedInviteLink } from "@/app/_lib/invite-link-cookie";
import { absoluteIssuedInviteLink } from "@/app/_lib/invite-link-display";
import { getSession } from "@/auth";
import { authEnv } from "@/auth/env";

/**
 * The issued invitation link, in full, on request — SPEC-0004 P43.
 *
 * The issuance page shows a MASK; this is where the copy control gets the real
 * thing. It reads the same 5-minute HttpOnly cookie the page reads, so it can
 * answer only for the browser the action wrote it to, and only while the page
 * would still show the box. A route handler rather than a page because the
 * answer is JSON for a script, and because the cookie's owner asked for it with
 * a click rather than having it painted onto every render.
 *
 * REFUSALS ARE PLAIN. 401 without a session, 404 without a held link — neither
 * discloses anything: the cookie is the requester's own, so "you hold no link"
 * tells them what their own browser already knows. `no-store`, because a cached
 * copy of a credential is a credential with a second home.
 */
export async function GET(): Promise<NextResponse> {
  const headers = { "cache-control": "no-store" };

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "sign in first" }, { status: 401, headers });

  const link = await readIssuedInviteLink();
  if (!link) return NextResponse.json({ error: "no invitation link is held" }, { status: 404, headers });

  return NextResponse.json({ link: absoluteIssuedInviteLink(link, authEnv().AUTH_URL) }, { headers });
}
