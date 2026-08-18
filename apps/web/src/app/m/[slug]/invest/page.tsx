import { redirect } from "next/navigation";
import { z } from "zod";
import { clearInviteToken, readInviteToken } from "@/app/_lib/invite-cookie";
import { getSession } from "@/auth";
import {
  InvitationAlreadyRedeemedError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationVenueMismatchError,
  UnknownInvitationError,
  getPublicMarketplace,
  redeemInvitation,
} from "@/modules/platform";

/**
 * The investor's gated surface — a SEPARATE route from `/m/<slug>` on purpose
 * (SPEC-0003).
 *
 * Construction over behaviour, for a regulatory invariant. The public page keeps
 * no code path to offering data at all, so ADR-0013's "no offering reaches an
 * anonymous reader" is a property of the routing rather than of a condition
 * somebody has to keep getting right. It also lets the two pages disagree about
 * caching: the brand page may be cached freely, while this one must never be —
 * a cached verified render served to the next visitor is a leak RLS cannot stop.
 *
 * This step brings the door and the pending state. Step 4 gives it offerings.
 */
export const dynamic = "force-dynamic";

const searchParamsSchema = z.object({
  msg: z
    .enum(["invite_unknown", "invite_used", "invite_expired", "invite_wrong_email", "invite_wrong_venue"])
    .optional(),
});

const MESSAGES: Record<string, string> = {
  invite_unknown: "That invitation link is not valid.",
  invite_used: "That invitation has already been used.",
  invite_expired: "That invitation has expired. Ask the operator for a new one.",
  invite_wrong_email:
    "That invitation was sent to a different address. Sign in as the invited address.",
  invite_wrong_venue: "That invitation is for a different marketplace.",
};

export default async function InvestPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const parsed = searchParamsSchema.safeParse(await searchParams);
  const { msg } = parsed.success ? parsed.data : {};

  const marketplace = await getPublicMarketplace(slug);
  if (!marketplace) redirect("/");

  const session = await getSession();
  if (!session) {
    // `flow=invite` is a non-secret marker. It is what lets sign-in tell "this
    // person is joining a venue" from "this person is an operator" — and, when
    // the cookie is missing, tell BOTH from an ambiguous case it must refuse
    // rather than guess. Without it a lost cookie would silently provision a
    // tenant, which is invariant 1 failing quietly.
    redirect((await readInviteToken()) ? "/sign-in?flow=invite" : "/sign-in");
  }

  const token = await readInviteToken();
  if (token) {
    try {
      await redeemInvitation({
        token,
        userId: session.userId,
        email: session.email,
        marketplaceSlug: slug,
      });
    } catch (cause) {
      await clearInviteToken();
      const code =
        cause instanceof InvitationAlreadyRedeemedError
          ? "invite_used"
          : cause instanceof InvitationExpiredError
            ? "invite_expired"
            : cause instanceof InvitationEmailMismatchError
              ? "invite_wrong_email"
              : cause instanceof InvitationVenueMismatchError
                ? "invite_wrong_venue"
                : cause instanceof UnknownInvitationError
                  ? "invite_unknown"
                  : null;
      if (!code) throw cause;
      redirect(`/m/${slug}/invest?msg=${code}`);
    }
    // Spent, so it goes. Redirecting rather than rendering here keeps the token
    // out of the rendered request entirely.
    await clearInviteToken();
    redirect(`/m/${slug}/invest`);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">{marketplace.name}</h1>
      {msg ? (
        <p className="rounded border border-red-300 p-3 text-sm text-red-700">{MESSAGES[msg]}</p>
      ) : null}
      {/* Step 3 moves this on; step 4 replaces it with the offering list. It is
          deliberately not an empty page: a participant who has joined and can
          see nothing needs to be told they are waiting, not left guessing. */}
      <p className="text-sm text-neutral-600">
        Verification is pending. Once it clears, this venue&rsquo;s offerings appear here.
      </p>
    </main>
  );
}
