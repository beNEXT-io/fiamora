import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { readIssuedInviteLink } from "@/app/_lib/invite-link-cookie";
import { maskIssuedInviteLink } from "@/app/_lib/invite-link-display";
import { getSession } from "@/auth";
import { authEnv } from "@/auth/env";
import { listInvitations, listMarketplaces, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../_components/clear-flash";
import { IssuedInviteLink } from "../../_components/issued-invite-link";
import { deskAt } from "../../_components/offering-desk";
import { newInvitationPath } from "../../_components/operator-form";
import { PageHeader } from "../../_components/page-header";
import { Banner, actionClass, bannerFor, emptyClass, issuanceSearchParams } from "../../_components/shared";
import { ISSUER_WORDS, investorInvitationLine } from "../../_components/words";

/**
 * THE OPERATOR'S INVESTOR INVITATIONS (SPEC-0003 step 2; SPEC-0005 desk chore
 * 4, §5) — under MARKETPLACES in the menu, for the owner or an admin. An
 * invitation is the financial-promotion act (ADR-0013's lawful route is
 * invitation plus certification), so the list says what each became: its
 * venue, its address, and *pending* (who invited, when, and how long it has
 * left), *expired* (judged against the clock, never stored) or *redeemed by*
 * — newest first (`listInvitations`). *New invitation* in the head, the
 * form's own page.
 *
 * THE ISSUED LINK'S MASK, AFTER ONE IS MINTED — R-26 MOVED WHOLE (SPEC-0005
 * W3 §4.11): the cookie is the browser's, not the operator's, so the mask
 * renders only when the link's venue — the slug in its path, which the
 * cookie's own pattern admits — is one of the marketplaces read under THIS
 * desk; anywhere else nothing, and the cookie is left alone (a page cannot
 * write one; its five minutes are its own). MASKED HERE, AT THE ROOT (P43):
 * the full link lives in this local and the cookie, and `IssuedInviteLink`
 * is handed the mask alone.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function InvitationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;
  // Read at render: the action that minted it wrote the cookie, and a render may only read one.
  const issuedLink = await readIssuedInviteLink();
  const [operator, invitations, marketplaces] = await Promise.all([
    readDeskOperator(desk),
    listInvitations(desk.tenantId),
    listMarketplaces(desk.tenantId),
  ]);

  const venueOf = (link: string): string | null => /^\/m\/([a-z0-9-]{1,64})\/join\?/.exec(link)?.[1] ?? null;
  const ours = issuedLink !== null && marketplaces.some((venue) => venue.slug === venueOf(issuedLink));
  const maskedInviteLink = ours ? maskIssuedInviteLink(issuedLink, authEnv().AUTH_URL) : null;
  const now = new Date();

  return (
    <main className="flex max-w-3xl flex-col gap-4">
      <PageHeader
        title={ISSUER_WORDS.invitations}
        actions={
          <a href={newInvitationPath(operator.slug)} className={actionClass}>
            {ISSUER_WORDS.newInvitation}
          </a>
        }
      />

      <Banner code={bannerFor(msg, "invite_")} />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>
      {maskedInviteLink ? <IssuedInviteLink mask={maskedInviteLink} /> : null}

      {invitations.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {invitations.map((invitation) => (
            <li key={invitation.id} className="rounded border border-neutral-300 p-3">
              {investorInvitationLine(invitation, now)}
            </li>
          ))}
        </ul>
      ) : (
        <p className={emptyClass}>None yet.</p>
      )}
    </main>
  );
}
