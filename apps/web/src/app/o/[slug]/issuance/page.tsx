import type { Metadata } from "next";
import { Suspense } from "react";
import { readIssuedInviteLink } from "@/app/_lib/invite-link-cookie";
import { maskIssuedInviteLink } from "@/app/_lib/invite-link-display";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { authEnv } from "@/auth/env";
import { listRulesets } from "@/modules/compliance";
import { listMarketplaces, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { deskAt } from "../../_components/offering-desk";
import { PageHeader } from "../../_components/page-header";
import { Banner, issuanceSearchParams } from "../../_components/shared";
import { ISSUER_WORDS } from "../../_components/words";
import { ClearFlash } from "../../_components/clear-flash";
import { InvitationSection } from "./_components/invitation-section";
import { RulesetSection } from "./_components/ruleset-section";

/**
 * The issuer's issuance surface — demo beat 3, end to end on one page.
 *
 * UNDER THE DESK SINCE DESK CHORE 1: `/o/[slug]/issuance`, the operator the
 * URL names, for its owner or an admin (`deskAt`, then `ownsOrAdministers`),
 * beside the shell's menu, its own heading and no crumb (desk chore 3). Every section is handed the
 * operator's slug for its forms' hidden field; every action reads it back
 * from the form and proves it again (`operator-form.ts`). The sections' reads
 * and words did not change.
 *
 * BEING EMPTIED INTO THE TREE (desk chore 4): each commit moves its sections'
 * lists and forms to the pages where their nouns sit — the legal entities and
 * the asset's form first, to `/entities` and its pages — and what is still
 * here waits for its page. When the last has gone, this route answers a
 * permanent redirect to `/entities`.
 *
 * Composition only: a session guard, five reads, the sections still here.
 * Each section owns its own form, server action and error banners, which is
 * what keeps this file readable while the page does several things.
 *
 * Server components throughout, and every form works with scripting disabled —
 * the property the demo claims out loud and `no-client-js.test.ts` holds to.
 * Two client components ride along as ENHANCEMENTS only: `ClearFlash` (P41)
 * strips a shown `?msg=` from the URL, and `CopyInviteLink` (P43) fetches the
 * invitation link on click. Each is named in that guard with what this page
 * does without it, and neither owns a form.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function IssuancePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // THE OPERATOR THE URL NAMES, FOR ITS OWNER OR AN ADMIN (desk chore 1): the
  // slug proven against the person's own standing and role before anything
  // else is read — the cookie included. Every refusal is the one `notFound()`,
  // and the segment says the one sentence. DECIDED OUTSIDE ANY `try`:
  // `notFound()` works by throwing (Framework traps).
  // THE SHELL'S OWN READ (`deskAt`, memoised per request — W3 §4.1; addendum
  // 1, ruling 11), then the role, asked here: the actions keep
  // `ownerOrAdminDesk`, where there is no render to share.
  const { slug } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  // Parsed, not indexed: `?msg=__proto__` reached Object.prototype and 500'd the
  // sibling page before its params were validated. Same boundary, same rule.
  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;
  // Read at render, like the verification simulation reference: the action that
  // minted it wrote the cookie, and a render may only read one.
  //
  // MASKED HERE, AT THE ROOT, and the full link goes no further (P43). Rule 19
  // says a CLIENT component's props are published into the RSC payload; under
  // `next dev` it is stricter than that — React Flight's debug info serialises
  // SERVER components' props too (measured 2026-09-08: `InvitationSection`'s
  // `issuedLink` prop sat in the page source as
  // `…"props":{"marketplaces":[],"msg":"$undefined","issuedLink":"/m/…"}`).
  // So the section is handed the string it will show, and only that; the
  // credential lives in this local and in the cookie, nowhere in the tree.
  const issuedLink = await readIssuedInviteLink();

  const operator = await readDeskOperator(desk);

  // THE TWO SECTIONS STILL HERE read the library and the venues.
  const [marketplaces, rulesets] = await Promise.all([listMarketplaces(desk.tenantId), listRulesets(desk.tenantId)]);

  // R-26 (SPEC-0005 W3 §4.11): THE ISSUED LINK IS THIS OPERATOR'S ONLY WHEN
  // ITS VENUE IS. The cookie is the browser's, not the operator's: minted at
  // one operator's page, it would show on another's in the same browser. So
  // the mask renders only when the link's venue — the slug in its path, which
  // the cookie's own pattern admits — is one of the marketplaces just read
  // under this desk; anywhere else, nothing, and the cookie is left alone
  // (a page cannot write one; its five minutes are its own).
  const venueOf = (link: string): string | null => /^\/m\/([a-z0-9-]{1,64})\/join\?/.exec(link)?.[1] ?? null;
  const ours = issuedLink !== null && marketplaces.some((venue) => venue.slug === venueOf(issuedLink));
  const maskedInviteLink = ours ? maskIssuedInviteLink(issuedLink, authEnv().AUTH_URL) : null;

  return (
    <main className="flex flex-col gap-6">
      {/* THE PAGE'S HEAD (desk chore 3, §5): its title and nothing above it —
          Issuance is a section of the menu, so no crumb stands between them,
          and the way to the Desk and the Marketplaces is the menu's. */}
      <PageHeader title={ISSUER_WORDS.issuance} />

      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      {/* SHOWN ONCE (P41): the banner has rendered from `msg` by the time this
          mounts, and it takes the code back out of the URL. Always mounted —
          it reads the URL itself — so nothing about the flash is passed to it.
          Suspense because `useSearchParams` asks for a boundary, and a boundary
          around a component that renders nothing costs nothing. */}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      <RulesetSection rulesets={rulesets} msg={msg} slug={operator.slug} />
      <InvitationSection marketplaces={marketplaces} msg={msg} maskedInviteLink={maskedInviteLink} slug={operator.slug} />
    </main>
  );
}
