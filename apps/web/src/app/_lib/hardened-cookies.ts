import { formDraftCookie } from "@/app/_lib/form-draft-cookie";
import { inviteCookie } from "@/app/_lib/invite-cookie";
import { inviteLinkCookie } from "@/app/_lib/invite-link-cookie";
import { operatorHopCookie } from "@/app/_lib/operator-hop-cookie";
import { operatorLinkCookie } from "@/app/_lib/operator-link-cookie";
import { seatHopCookie } from "@/app/_lib/seat-hop-cookie";
import { seatLinkCookie } from "@/app/_lib/seat-link-cookie";
import { verificationRefCookie } from "@/app/_lib/verification-ref-cookie";
import { pendingCookie, sessionCookie } from "@/auth";

/**
 * Every cookie this app hardens — one list, so signing out is a row rather than
 * a site.
 *
 * SIGN-OUT CLEARED TWO OF FIVE. The session and the pending attempt went; the
 * invitation hop, the verification reference and the issued invitation link
 * stayed. The last of those holds a LIVE INVITATION TOKEN in the operator's
 * browser, so "sign out" on a shared machine left the next person at it holding
 * a credential that admits its bearer to a venue.
 *
 * They are all here for the same reason they all go through `hardenedCookie`:
 * each one is a credential — or, since R1c, a value a person typed that a
 * refused form keeps (`fiamora_form_draft`: an address on a possibly shared
 * machine, which must not outlive a sign-out either). That is the whole
 * membership rule, and it is why this list needs no judgement call per row —
 * a cookie that did not need hardening would not be in `hardenedCookie`'s
 * callers either.
 *
 * GETTERS, NOT VALUES, and that is not a style choice. `hardenedCookie` REFUSES
 * to issue the relaxed form in production over http, by throwing. A list of
 * pre-computed values would run all five refusals at module load — turning a
 * misconfiguration into an import-time crash in a file nobody was looking at,
 * rather than a refusal at the moment a cookie is actually issued.
 *
 * `cookie.test.ts` drives its table from this list, and asserts that nothing
 * calls `hardenedCookie` outside it. A sixth cookie therefore fails the build
 * until it is added here, which is what makes clearing it at sign-out automatic
 * instead of remembered.
 */
export const HARDENED_COOKIES = [
  sessionCookie,
  pendingCookie,
  inviteCookie,
  verificationRefCookie,
  inviteLinkCookie,
  // SPEC-0005 W3 (addendum 1, ruling 3): a seat invitation's link, back to
  // its operator; and its token, across the invitee's sign-in.
  seatLinkCookie,
  seatHopCookie,
  // SPEC-0005 R1c (stop 4): an operator invitation's link, back to the platform
  // person who issued it; and its token, across the invitee's sign-in.
  operatorLinkCookie,
  operatorHopCookie,
  // SPEC-0005 R1c (stop 8; the reading, F7): what a refused form keeps.
  formDraftCookie,
] as const;
