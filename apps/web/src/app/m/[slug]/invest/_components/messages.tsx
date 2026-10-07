import { z } from "zod";

/**
 * WHAT THE INVESTOR'S PAGE CAN SAY, and the tone it says it in — one
 * declaration, because they were three and they disagreed.
 *
 * ITS OWN MODULE, and that is the framework's rule rather than a preference: a
 * `page.tsx` may export only Next's known set, so `export function
 * InvestorBanner` beside the default made `tsc` fail against the generated
 * `.next/types` — and only after a build had regenerated them, which is a
 * confusing way to find out. Anything a page needs to share lives next door.
 *
 * `declaration_failed` was in the message map and NOT in the zod enum. The enum
 * rejects the whole object on one bad member, so a failed categorisation parsed
 * to `{}`, `msg` came out `undefined`, and the banner rendered nothing at all:
 * the investor's write failed and the screen said so in no way whatsoever. Two
 * lists, hand-maintained twelve lines apart, and the twelfth entry is the one
 * that drifted (CLAUDE.md rule 15).
 *
 * THE ENUM IS NOW DERIVED FROM THE MAP, so they cannot disagree again — not
 * detected disagreeing, unable to. The enum still exists and must: indexing a
 * plain object with an unvalidated key reaches `Object.prototype`, which is how
 * `?error=__proto__` once made a sibling page return 500.
 *
 * TONE TRAVELS WITH THE MESSAGE rather than in a set beside it. `order_accepted`
 * — "Your investment was accepted" — was delivered in the red error box,
 * because one style was applied to every code. The obvious fix is a `GOOD` set
 * listing the happy codes, which is the same two-lists shape that produced the
 * bug above: it is right until the twelfth code, and nothing makes anyone touch
 * it. A tone on the entry cannot be forgotten, because there is nowhere to put
 * a message that does not have one.
 */
/**
 * The three message classes. Imported rather than re-declared — one definition
 * of what a class IS, shared by both surfaces, so the investor page and the
 * issuance page cannot drift into disagreeing about what `fault` means.
 */
import type { Tone } from "@/app/signed-in/issuance/_components/shared";

// EXPORTED so the error-vocabulary guard can read the live map rather than a
// copy of it (issue #92). The zod enum below is already derived from it; the
// guard is the third reader and, like the other two, must not be handed a list.
export const MESSAGES = {
  invite_unknown: { tone: "refusal", text: "That invitation link is not valid." },
  invite_used: { tone: "refusal", text: "That invitation has already been used." },
  invite_expired: {
    tone: "refusal",
    text: "That invitation has expired. Ask the operator for a new one.",
  },
  invite_wrong_email: {
    tone: "refusal",
    text: "That invitation was sent to a different address. Sign in as the invited address.",
  },
  invite_wrong_venue: { tone: "refusal", text: "That invitation is for a different marketplace." },
  // FAULT (issue #92), for the same reason and by the same evidence: the only
  // path here runs through `logDriverError`. "Could not be started" was already
  // fault language; only the tone disagreed.
  verification_failed: {
    tone: "fault",
    text: "We could not start verification on our side. Try again in a moment.",
  },
  // FAULT (issue #92). Reached only after `logDriverError` — by the emitter's
  // own declaration this is the system failing, not a decision. It wore refusal
  // tone for the same reason `order_failed` did: there was no fault tone to wear.
  declaration_failed: {
    tone: "fault",
    text: "We could not record that on our side. Try again in a moment.",
  },
  order_accepted: { tone: "plain", text: "Your investment was accepted." },
  // Says WHAT happened, never WHY. The reason codes live on the verdict row,
  // and step 6's audit surface is where they are shown to someone entitled to
  // read them. A refusal that explains itself on the investor's own screen is a
  // disclosure about the person standing in front of it.
  order_refused: { tone: "refusal", text: "You are not eligible for that offering." },
  // PLAIN, not a refusal, and the tone is the whole distinction `unfilled`
  // exists to preserve. Nothing here is the investor's fault and nothing about
  // them was judged — the offering simply filled first. Red says otherwise, and
  // to the one person who would read it as a verdict about themselves.
  order_unfilled: {
    tone: "plain",
    text: "That offering was fully subscribed before your order was placed.",
  },
  // A STALE RESUBMISSION OF A RETURNED ORDER (SPEC-0005 W1, addendum 4 #3): the
  // same key after a person's refusal returned it. PLAIN, and a party's words —
  // what happened to their order, never why (addendum 3, #8); it bought nothing.
  order_returned: {
    tone: "plain",
    text: "this order was accepted and then returned — see its settlement; place a new order if you wish",
  },
  order_amount: {
    tone: "refusal",
    text: "That amount is too large to process. Try a smaller number of tokens.",
  },
  // SPLIT BY CLASS (issue #92, defect 2). One code carried both meanings: every
  // typed refusal `submitOrder` raises — no verified standing, unknown offering,
  // offering not open, terms mismatch — AND every driver fault landed here,
  // wearing one sentence and refusal tone.
  //
  // "Please try again" is fault language: it tells someone the system stumbled.
  // Attached to a decided no it invites a retry, and a retry of a decision is a
  // loop. Attached to a fault it is correct — so the sentence was right for half
  // the cases it served and wrong for the other half, which is what one code for
  // two classes always produces.
  // NAMED `order_not_submitted`, NOT `order_refused` — that code already exists
  // twelve lines up and means something else entirely: the VERDICT refused an
  // order that was accepted for evaluation. This one never got that far. Two
  // refusals, two moments, two codes; collapsing them would tell an investor
  // they were judged ineligible when the offering had simply closed.
  order_not_submitted: {
    tone: "refusal",
    text: "That order was not submitted. Check the offering is still open and your verification is complete.",
  },
  // NOTE WHAT THIS DOES NOT SAY. It does not claim nothing happened: an order row
  // is inserted as `submitted` BEFORE evaluation, so a fault after that point
  // leaves a row behind. "Nothing was placed" would be a lie told to exactly the
  // person about to retry. It names no order and no state, which is the same
  // discipline SPEC-0004's fault type keeps — a fault has no opinion about the
  // deal, because it never got far enough to form one.
  order_failed: {
    tone: "fault",
    text: "Something went wrong on our side. Try again in a moment.",
  },
} as const;

type MessageCode = keyof typeof MESSAGES;

export const searchParamsSchema = z.object({
  msg: z.enum(Object.keys(MESSAGES) as [MessageCode, ...MessageCode[]]).optional(),
});

/**
 * One banner, one place the tone is applied.
 *
 * Exported so `smoke` has a stable thing to assert against and so the styling
 * cannot be hand-copied to a second site with the branch left out — which is
 * exactly how the three `__Host-` cookie derivations drifted (rule 9).
 */
/**
 * The three classes, exhaustively — the same total record the issuance banner
 * uses, and for the same reason (issue #92).
 *
 * A binary ternary silently renders any new tone as the `else` branch, so adding
 * `fault` to the map would have changed nothing on screen: the fix would land,
 * the tests would pass, and a fault would still appear in the refusal box. A
 * total record turns that into a compile error.
 *
 * `satisfies Record<Tone, string>` rather than a type annotation, so the keys
 * stay literal for indexing while the compiler still demands all three.
 */
const TONE_STYLES = {
  plain: "rounded border border-neutral-300 p-3 text-sm",
  refusal: "rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800",
  fault: "rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700",
} satisfies Record<Tone, string>;

export function InvestorBanner({ code }: { code: MessageCode | undefined }) {
  if (!code) return null;
  const { tone, text } = MESSAGES[code];
  return (
    <p className={TONE_STYLES[tone]} data-tone={tone}>
      {text}
    </p>
  );
}
