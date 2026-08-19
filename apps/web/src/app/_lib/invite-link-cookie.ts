import { cookies } from "next/headers";
import { hardenedCookie } from "@/auth/cookie";

/**
 * Carries a freshly-issued invitation link from the action that mints it to the
 * render that shows it, once.
 *
 * NOT THE SAME COOKIE AS `fiamora_invite`, and the names sit close enough to be
 * worth separating explicitly. That one is the INVITEE's, and carries the token
 * they are redeeming. This one is the OPERATOR's, and carries the link they have
 * just created so they can copy it. Different people, different journeys, one
 * secret appearing in both — which is why neither may travel by URL.
 *
 * IT REPLACED A QUERY PARAMETER, and that is the point of the file. The link
 * used to ride back in `?link=…`, which put a live invitation token in the
 * operator's browser history, in the server's access log, and in the `Referer`
 * of anything the page subsequently requested. The local dev server captured it
 * three times in one manual walkthrough.
 *
 * The comment that defended the old shape argued the alternative was "storing a
 * credential to solve a display problem". That was a false dichotomy: a
 * short-TTL HttpOnly cookie is neither a URL nor server-side storage — it is the
 * operator's own browser holding the operator's own credential, briefly, and
 * handing it back to exactly one render.
 *
 * IT EXPIRES RATHER THAN BEING CLEARED ON READ, for `verification-ref-cookie`'s
 * reason: the page that displays it is a Server Component, and a render may not
 * write cookies. The TTL is the mechanism, so the screen says minutes rather
 * than claiming a "shown once" the render cannot deliver.
 *
 * `hardenedCookie` supplies the `__Host-` prefix, `Secure`, `HttpOnly` and the
 * production refusal — inherited by construction, so this cookie could not
 * quietly ship weaker than its four siblings.
 */
const INVITE_LINK_TTL_SECONDS = 5 * 60;

/**
 * The shape a stored link must have to be rendered.
 *
 * Moved here from `issuanceSearchParams` rather than dropped with the query
 * parameter. It never guarded the transport; it guarded the SCREEN — a crafted
 * value rendering an off-site URL into the operator's page. A cookie is still
 * client-supplied: `HttpOnly` stops a script reading it, not a local actor
 * setting one. So the same constraint applies at the same place it always did,
 * one step further in.
 */
const LINK_PATTERN = /^\/m\/[a-z0-9-]{1,64}\/join\?invite=[A-Za-z0-9_-]{1,200}$/;

export function inviteLinkCookie(): { name: string; options: Record<string, unknown> } {
  const { name, options } = hardenedCookie(
    "fiamora_invite_link",
    "an issued-invitation cookie",
    "It carries a live invitation link back to the operator who created it.",
  );
  return { name, options: { ...options, maxAge: INVITE_LINK_TTL_SECONDS } };
}

/** Stores the issued link. Called from the action, where cookie writes are allowed. */
export async function setIssuedInviteLink(link: string): Promise<void> {
  const cookie = inviteLinkCookie();
  const store = await cookies();
  store.set(cookie.name, link, cookie.options);
}

/**
 * The issued link, if one was minted in the last few minutes and still looks
 * like a link. Anything else renders nothing rather than rendering itself.
 */
export async function readIssuedInviteLink(): Promise<string | null> {
  const store = await cookies();
  const value = store.get(inviteLinkCookie().name)?.value;
  if (!value || !LINK_PATTERN.test(value)) return null;
  return value;
}
