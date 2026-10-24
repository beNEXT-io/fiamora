import { CopyInviteLink } from "./copy-invite-link";

/**
 * THE ISSUED INVITATION LINK, MASKED (SPEC-0004 P43; desk chore 4) — the box
 * the Invitations page draws after a link is minted: what to do, the mask,
 * and the copy control.
 *
 * HANDED THE MASK, NEVER THE LINK. Under `next dev` React Flight publishes a
 * Server Component's props into the page source (measured 2026-09-08 on the
 * issuance page's section), so the page reads the cookie, masks at its root,
 * and hands down only what is shown; the credential lives in the page's local
 * and the cookie, nowhere in the tree. The copy control is handed nothing at
 * all (rule 19): it fetches the link on click from the route the cookie
 * backs. `invite-link-surface.test.ts` holds both to this file.
 */
export function IssuedInviteLink({ mask }: { mask: string }) {
  return (
    <div className="flex flex-col gap-2 rounded border border-neutral-300 p-3">
      <span className="text-xs text-neutral-600">
        Copy this now — it disappears from this screen after a few minutes and cannot be retrieved afterwards.
      </span>
      <code className="break-all font-mono text-xs">{mask}</code>
      <CopyInviteLink />
    </div>
  );
}
