import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listMarketplaces, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../../_components/clear-flash";
import { deskAt } from "../../../_components/offering-desk";
import { invitationsPath, newMarketplacePath } from "../../../_components/operator-form";
import { PageHeader } from "../../../_components/page-header";
import {
  Banner,
  Blocked,
  bannerFor,
  cancelClass,
  choiceOf,
  inputClass,
  issuanceSearchParams,
  labelClass,
  submitClass,
} from "../../../_components/shared";
import { ISSUER_WORDS } from "../../../_components/words";
import { inviteInvestor } from "./actions";

/**
 * THE INVITATION'S FORM PAGE (SPEC-0003 step 2; SPEC-0005 desk chore 4, §5):
 * the issuance page's invitation form, moved — the investor's address and
 * the one marketplace it admits to (`choiceOf`: none preselected where there
 * are two) — beneath *Invitations*, with *Cancel* back to the list. The link
 * works once, for that address only. Where no marketplace exists, the
 * sentence that says one comes first, and the way to it. For the owner or an
 * admin; a refusal comes back here with its banner (P41).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function NewInvitationPage({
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
  const [operator, marketplaces] = await Promise.all([readDeskOperator(desk), listMarketplaces(desk.tenantId)]);
  const venue = choiceOf(marketplaces.length, "Select a marketplace…");

  return (
    <main className="flex max-w-xl flex-col gap-4">
      <PageHeader crumb={[{ text: ISSUER_WORDS.invitations, href: invitationsPath(operator.slug) }]} title={ISSUER_WORDS.newInvitation} />

      <Banner code={bannerFor(msg, "invite_")} />
      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      <p className="text-sm text-neutral-600">Invite an investor to one marketplace. The link works once, for that address only.</p>

      {marketplaces.length === 0 ? (
        <Blocked>
          Create a marketplace first — an invitation is to one venue.{" "}
          <a href={newMarketplacePath(operator.slug)} className="underline underline-offset-4">
            {ISSUER_WORDS.newMarketplace}
          </a>
        </Blocked>
      ) : (
        <form action={inviteInvestor} className="flex flex-col gap-3">
          <input type="hidden" name="slug" value={operator.slug} />
          <label htmlFor="inviteEmail" className={labelClass}>
            Investor email
          </label>
          <input id="inviteEmail" name="email" type="email" required className={inputClass} />

          <label htmlFor="inviteMarketplace" className={labelClass}>
            Marketplace
          </label>
          <select id="inviteMarketplace" name="marketplaceId" required defaultValue={venue.defaultValue} className={inputClass}>
            {venue.placeholder}
            {marketplaces.map((marketplace) => (
              <option key={marketplace.id} value={marketplace.id}>
                {marketplace.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-4">
            <button type="submit" className={submitClass}>
              Create invitation
            </button>
            <a href={invitationsPath(operator.slug)} className={cancelClass}>
              {ISSUER_WORDS.cancel}
            </a>
          </div>
        </form>
      )}
    </main>
  );
}
