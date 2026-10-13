import type { Metadata } from "next";
import { Suspense } from "react";
import { readIssuedInviteLink } from "@/app/_lib/invite-link-cookie";
import { maskIssuedInviteLink } from "@/app/_lib/invite-link-display";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { authEnv } from "@/auth/env";
import { listRulesets } from "@/modules/compliance";
import {
  listAssets,
  listLegalEntities,
  listMarketplaces,
  listOfferings,
  listIngestedForRefusal,
  listJudgedExternal,
  listOrdersForOffering,
  ownsOrAdministers,
  readDeskOperator,
  refuseIngestedSettlement,
  SettlementNotRefusableError,
} from "@/modules/platform";
import { Crumbs } from "../../_components/crumbs";
import { IngestedSection } from "../../_components/ingested-section";
import { deskAt } from "../../_components/offering-desk";
import { issuanceAt, issuanceRefused, marketplacesAt, operatorFrom } from "../../_components/operator-form";
import { Banner, issuanceSearchParams } from "../../_components/shared";
import { ASSET_WORDS, ISSUER_WORDS } from "../../_components/words";
import { AssetSection } from "./_components/asset-section";
import { ClearFlash } from "./_components/clear-flash";
import { ChainSeam } from "@/modules/chain";
import { LegalEntitySection } from "./_components/legal-entity-section";
import { InvitationSection } from "./_components/invitation-section";
import { OfferingSection } from "./_components/offering-section";
import { RulesetSection } from "./_components/ruleset-section";

/**
 * The issuer's issuance surface — demo beat 3, end to end on one page.
 *
 * UNDER THE DESK SINCE DESK CHORE 1: `/o/[slug]/issuance`, the operator the
 * URL names, for its owner or an admin (`deskAt`, then `ownsOrAdministers`),
 * under the shell's header and row (W3) and the crumb *Desk › Issuance*. Every section is handed the
 * operator's slug for its forms' hidden field; every action reads it back
 * from the form and proves it again (`operator-form.ts`). The sections' reads
 * and words did not change.
 *
 * Composition only: a session guard, five reads, four sections. Each section
 * owns its own form, server action and error banners, which is what keeps this
 * file readable while the page does four different things.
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

  // Read in parallel: four independent tenant-scoped queries, and the page
  // cannot render until it has all of them.
  const [entities, assets, offerings, marketplaces, rulesets] = await Promise.all([
    listLegalEntities(desk.tenantId),
    listAssets(desk.tenantId),
    listOfferings(desk.tenantId),
    listMarketplaces(desk.tenantId),
    listRulesets(desk.tenantId),
  ]);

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

  // Only selectable versions reach the publish picker. The library section
  // shows archived ones too, because it has to offer unarchiving them — so the
  // filter belongs at the point of use rather than inside `listRulesets`.
  const selectableRulesets = rulesets.filter((r) => r.status === "available");

  // WHAT THE WATCHER HAS WRITTEN, and nothing more (SPEC-0004 C25). Postgres
  // only — the page never dials the chain service, so a stopped sidecar makes
  // this screen show stale progress rather than fail to render.
  const seam = new ChainSeam();
  const chainAssets = await seam.chainAssetsByAsset(desk.tenantId);

  // ONE PANEL PER TOKENIZED ASSET, assembled here rather than per row: the
  // panel's reads are tenant-scoped and a component cannot open a transaction.
  // THE ORDERS EACH ASSET'S OFFERINGS HAVE PRODUCED (PR 7b).
  //
  // Resolved HERE because `orders` and `offerings` are `platform`'s and the chain
  // seam may not read them — the same boundary that makes `legalEntityId` and
  // `domainSupply` parameters. `chain_settlements` keys on the order, so without
  // this the panel could not tell which settlements belong to which asset.
  const ordersByAsset = new Map<string, string[]>();
  await Promise.all(
    offerings.map(async (o) => {
      const orders = await listOrdersForOffering(desk.tenantId, o.id);
      const known = ordersByAsset.get(o.assetId) ?? [];
      ordersByAsset.set(o.assetId, [...known, ...orders.rows.map((r) => r.id)]);
    }),
  );

  // SPEC-0004 R2 — settlements someone else raised in our assets, unjudged,
  // each with whether WE have already recorded a refusal for it (ruling 31).
  // Through `platform` rather than the seam directly: the question spans
  // `chain` and `compliance`, which are siblings and cannot ask each other.
  //
  // Tenant-scoped rather than per-asset: they arrive from outside, so they hang
  // off the venue rather than off any one asset's panel.
  const ingested = await listIngestedForRefusal(desk.tenantId);
  // And the ones already judged — the history beside the queue (PR 9a, item
  // 1), with the grounds read through `compliance`'s door by `platform`.
  const judged = await listJudgedExternal(desk.tenantId);

  /**
   * THE REFUSAL — ruling 31, and the only act this queue offers.
   *
   * Nothing is closed over. The session, the tenant and the settlement are all
   * resolved INSIDE, because a captured render value binds the action and Next
   * then omits the `$ACTION_ID_…` field `pnpm smoke` selects forms by. Three
   * occurrences in this repo already; this is not a fourth.
   *
   * The refusal is DECIDED BEFORE THE TRY. `redirect()` works by throwing, so a
   * designed refusal raised inside a `try` is caught by that block's `catch`
   * and rewritten into a generic fault — a refusal turned into a shrug. The
   * only thing inside the `try` is the call that can genuinely fault.
   */
  async function refuse(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    // THE OPERATOR FROM THE FORM, never this page's `desk` or `slug`: these
    // names shadow the page's on purpose, so nothing here can reach them.
    const { desk, slug } = await operatorFrom(formData, actor.userId, issuanceRefused);

    const settlementId = String(formData.get("refuseSettlementId") ?? "");
    if (!settlementId) redirect(`${issuanceAt(slug)}?msg=settlement_refuse_invalid`);

    let outcome: "refused" | "already" | "not_refusable" | "failed";
    try {
      const result = await refuseIngestedSettlement({ tenantId: desk.tenantId, settlementId });
      // A STALE FORM — painted in another tab before the first click landed —
      // is the one window the listing's mark cannot reach, because that markup
      // predates the fact. Reporting a second success line there would tell an
      // operator they had done something twice.
      outcome = result.deduplicated ? "already" : "refused";
    } catch (cause) {
      // A settlement that is not awaiting a verdict is an ANSWER, not a fault:
      // the tenant scope was consulted and it said no.
      outcome = cause instanceof SettlementNotRefusableError ? "not_refusable" : "failed";
    }

    if (outcome === "refused") redirect(`${issuanceAt(slug)}?msg=settlement_refused`);
    if (outcome === "already") redirect(`${issuanceAt(slug)}?msg=settlement_already_refused`);
    if (outcome === "not_refusable") {
      redirect(`${issuanceAt(slug)}?msg=settlement_not_refusable`);
    }
    redirect(`${issuanceAt(slug)}?msg=failed`);
  }

  const chainPanels = new Map(
    await Promise.all(
      assets
        .filter((a) => chainAssets.has(a.id))
        .map(
          async (a) =>
            [
              a.id,
              await seam.chainPanelFor(
                { tenantId: desk.tenantId, assetId: a.id },
                a.totalSupply,
                a.legalEntityId,
                ordersByAsset.get(a.id) ?? [],
              ),
            ] as const,
        ),
    ),
  );

  return (
    <main className="flex flex-col gap-6">
      {/* THE CRUMB; the header and the row are the shell's (W3). The way to
          the marketplaces kept — a PLAIN ANCHOR, so the shell runs again
          (a soft navigation would leave its row stale; the order §2). */}
      <Crumbs
        trail={[{ text: ASSET_WORDS.desk, href: `/o/${encodeURIComponent(operator.slug)}/desk` }, { text: ISSUER_WORDS.issuance }]}
      />
      <p className="text-sm">
        <a href={marketplacesAt(operator.slug)} className="underline underline-offset-4">
          {ISSUER_WORDS.marketplaces}
        </a>
      </p>

      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      {/* SHOWN ONCE (P41): the banner has rendered from `msg` by the time this
          mounts, and it takes the code back out of the URL. Always mounted —
          it reads the URL itself — so nothing about the flash is passed to it.
          Suspense because `useSearchParams` asks for a boundary, and a boundary
          around a component that renders nothing costs nothing. */}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      <LegalEntitySection entities={entities} msg={msg} slug={operator.slug} />
      <AssetSection
          assets={assets}
          entities={entities}
          chainAssets={chainAssets}
          chainPanels={chainPanels}
          msg={msg}
          slug={operator.slug}
        />
      <IngestedSection settlements={ingested} judged={judged} refuse={refuse} msg={msg} slug={operator.slug} />
      <RulesetSection rulesets={rulesets} msg={msg} slug={operator.slug} />
      <InvitationSection marketplaces={marketplaces} msg={msg} maskedInviteLink={maskedInviteLink} slug={operator.slug} />
      <OfferingSection
        offerings={offerings}
        assets={assets}
        marketplaces={marketplaces}
        selectableRulesets={selectableRulesets}
        msg={msg}
        slug={operator.slug}
      />
    </main>
  );
}
