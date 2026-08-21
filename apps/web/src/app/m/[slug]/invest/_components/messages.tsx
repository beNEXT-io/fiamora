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
const MESSAGES = {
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
  verification_failed: {
    tone: "refusal",
    text: "Verification could not be started. Please try again.",
  },
  declaration_failed: {
    tone: "refusal",
    text: "That declaration could not be recorded. Please try again.",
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
  order_amount: {
    tone: "refusal",
    text: "That amount is too large to process. Try a smaller number of tokens.",
  },
  order_failed: { tone: "refusal", text: "That order could not be placed. Please try again." },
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
export function InvestorBanner({ code }: { code: MessageCode | undefined }) {
  if (!code) return null;
  const { tone, text } = MESSAGES[code];
  return (
    <p
      className={
        tone === "plain"
          ? "rounded border border-neutral-300 p-3 text-sm"
          : "rounded border border-red-300 p-3 text-sm text-red-700"
      }
    >
      {text}
    </p>
  );
}
