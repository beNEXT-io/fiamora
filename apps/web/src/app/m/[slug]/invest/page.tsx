import { redirect } from "next/navigation";
import { z } from "zod";
import { readInviteToken } from "@/app/_lib/invite-cookie";
import { readVerificationRef, setVerificationRef } from "@/app/_lib/verification-ref-cookie";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { verificationEnv } from "@/modules/compliance";
import {
  getPublicMarketplace,
  readParticipantStanding,
  startVerificationForParticipant,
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
    .enum([
      "invite_unknown",
      "invite_used",
      "invite_expired",
      "invite_wrong_email",
      "invite_wrong_venue",
      "verification_failed",
    ])
    .optional(),
});

const MESSAGES: Record<string, string> = {
  invite_unknown: "That invitation link is not valid.",
  invite_used: "That invitation has already been used.",
  invite_expired: "That invitation has expired. Ask the operator for a new one.",
  verification_failed: "Verification could not be started. Please try again.",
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

  // Holding a token? Spend it in the route handler next door, not here.
  //
  // Redemption's last act is clearing the cookie, and a Server Component may not
  // modify a cookie during render — this page tried to, and returned 500 to any
  // invitee who actually arrived holding one. Reading a cookie here is fine;
  // writing one is not, so the write lives where writes are allowed.
  if (await readInviteToken()) redirect(`/m/${slug}/invest/redeem`);

  const standing = await readParticipantStanding(session.userId, slug);
  // Signed in, at a real venue, but with no participation here: this person was
  // never invited to it. Nothing about the venue's contents is disclosed —
  // ADR-0013's default-deny is the routing, not a condition.
  if (!standing) redirect("/");

  /**
   * SUBJECT-INITIATED (founder ruling). A plain form posting a server action, so
   * it works with scripting off like every other form in this app.
   *
   * It reads `participationId` from the FORM rather than closing over
   * `standing` — closing over a render value binds the action, and Next then
   * omits the `$ACTION_ID_…` hidden field that `pnpm smoke` selects forms by.
   * Invisible in a browser, fatal to the harness; it has cost three debugging
   * rounds in this repo (CLAUDE.md, Framework traps).
   */
  async function startVerification(formData: FormData): Promise<void> {
    "use server";
    const active = await getSession();
    if (!active) redirect("/sign-in");

    const participationId = String(formData.get("participationId") ?? "");
    // The venue comes from the FORM too, for the same reason the participation
    // does. Closing over `slug` — a render value — is what BINDS the action, and
    // Next then encodes it without the `$ACTION_ID_…` hidden field. It is the
    // fourth time this repo has paid for that; CLAUDE.md's Framework traps
    // section says to read what the closure captures before writing
    // `"use server"`, which is advice worth taking.
    const venue = String(formData.get("slug") ?? "");
    const current = await readParticipantStanding(active.userId, venue);
    // Re-read rather than trusted: the form field names a participation, and the
    // only acceptable one is the one this session already holds at this venue.
    if (!current || current.participationId !== participationId) redirect("/");

    try {
      const started = await startVerificationForParticipant({
        participationId: current.participationId,
        userId: active.userId,
        tenantId: current.tenantId,
      });
      // Stub only, and shown once. See verification-ref-cookie.ts for why this
      // exists at all: with a real provider the reference belongs to the vendor
      // and never comes back here.
      if (started.providerRef) await setVerificationRef(started.providerRef);
    } catch (cause) {
      logDriverError("platform", "startVerificationForParticipant", cause);
      redirect(`/m/${venue}/invest?msg=verification_failed`);
    }
    redirect(`/m/${venue}/invest`);
  }

  // READ, NOT CLEARED — a page render may not write cookies, which is the same
  // rule that moved redemption into a route handler next door. So this expires
  // on its short TTL rather than on being read, and the docblock on the cookie
  // says so rather than claiming a "shown once" this cannot deliver.
  const isStub = verificationEnv().KYC_PROVIDER === "stub";
  const simulationRef = isStub ? await readVerificationRef() : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">{marketplace.name}</h1>
      {msg ? (
        <p className="rounded border border-red-300 p-3 text-sm text-red-700">{MESSAGES[msg]}</p>
      ) : null}
      {/* THREE STATES, each read off real data rather than assumed (B11).
          Step 4 replaces the verified branch with the offering list.

          "Not started" is the ABSENCE of a case, not a status value — which is
          what makes the start button honest: it is offered exactly when there is
          nothing to show progress on. */}
      {standing.verifiedAt ? (
        <p className="text-sm text-neutral-600">
          Verification cleared. This venue&rsquo;s offerings appear here shortly.
        </p>
      ) : standing.caseStatus === "open" ? (
        <>
          <p className="text-sm text-neutral-600">
            Verification is in progress. Once it clears, this venue&rsquo;s offerings appear here.
          </p>
          {simulationRef ? (
            <p className="rounded border border-amber-300 bg-amber-50 p-3 font-mono text-xs">
              Simulation only — reference <strong>{simulationRef}</strong>. POST it to
              /api/verification to move this case on. Expires in minutes.
            </p>
          ) : null}
        </>
      ) : (
        <form action={startVerification} className="flex flex-col items-start gap-3">
          <input type="hidden" name="participationId" value={standing.participationId} />
          <input type="hidden" name="slug" value={slug} />
          <p className="text-sm text-neutral-600">
            {standing.caseStatus === "rejected"
              ? "Verification was not completed. You can start again."
              : "Before you can see this venue’s offerings, we need to verify your identity."}
          </p>
          <button
            type="submit"
            className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          >
            Start verification
          </button>
        </form>
      )}
    </main>
  );
}
