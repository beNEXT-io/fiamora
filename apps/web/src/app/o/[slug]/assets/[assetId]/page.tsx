import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { SEAT_LINK_ROUTE, readSeatLink } from "@/app/_lib/seat-link-cookie";
import { getSession } from "@/auth";
import { ChainSeam, type ChainPanelView } from "@/modules/chain";
import { listRulesets } from "@/modules/compliance";
import {
  type AssetTabId,
  DeskRefusal,
  ORDER_PAGE_SIZE,
  countOrdersForAsset,
  listAssetOfferings,
  listAssetSeats,
  listAttestations,
  listIngestedForRefusal,
  listJudgedExternal,
  listMarketplaces,
  listMediationQueue,
  listOrdersForOffering,
  ownsOrAdministers,
  readAudit,
  readCaseFile,
  readDeskOperator,
  readSeatLinkInvitation,
  readSeatStrip,
  resolveAsset,
  tabsFor,
} from "@/modules/platform";
import { actOnAudit, actOnCase, actOnSeats, refuseSettlement, tokenizeAsset } from "./actions";
import { AuditTab } from "../../../_components/audit-tab";
import { ClearFlash } from "../../../_components/clear-flash";
import { IngestedSection } from "../../../_components/ingested-section";
import { deskAt, entitiesAt } from "../../../_components/offering-desk";
import { OfferingsTab } from "../../../_components/offerings-tab";
import { OverviewTab } from "../../../_components/overview-tab";
import { PageHeader } from "../../../_components/page-header";
import { MediateTab } from "../../../_components/mediate-tab";
import {
  assetPath,
  entitiesPath,
  entityPath,
  newMarketplacePath,
  newOfferingPath,
  newRulesetPath,
  offeringPath,
  orderPath,
  publishPath,
  rulesetsPath,
} from "../../../_components/operator-form";
import { Banner, Card, bannerCodeOf, bannerFor } from "../../../_components/shared";
import { Table } from "../../../_components/table";
import {
  ASSET_WORDS,
  ISSUER_WORDS,
  TABLE_WORDS,
  actMessageOf,
  auditAttestations,
  auditLines,
  auditMessageOf,
  openExceptionsLine,
  cardLine,
  caseFileView,
  ghostLabel,
  offeringCells,
  orderCells,
  ordersCutLine,
  queueRowLine,
  denominationLine,
  rulesetInUseLine,
  SEAT_WORDS,
  seatLinkMask,
  seatMessageOf,
  seatsOnAssetLine,
  stripInvitationLine,
  stripRevokedLine,
  stripSeatLine,
  tabLabel,
  yourSeatsLine,
} from "../../../_components/words";

/** The Orders table's columns (desk chore 5, §3.7; the order §0.9): Placed · Offering · Investor · Tokens · Amount · Status, in the picture's px. */
const ORDER_WIDTHS = ["120px", "240px", "170px", "60px", "100px", "100px"] as const;
const ORDER_COLUMNS = TABLE_WORDS.orders.map((label, index) => ({ label, width: ORDER_WIDTHS[index] }));

/**
 * An asset's page (SPEC-0005 C1c; charter I-1; desk chore 4, §3): its name
 * and card line as its heading — beneath *Legal entities › the entity* for
 * the owner or an admin, with no crumb for a seat holder, whose way in is
 * the menu's YOUR ASSETS — a strip of who holds which seat on it, and SIX
 * TABS BY STANDING: Overview for anyone the page admits; Offerings and Orders
 * for the owner, an admin or the issuer seat; Settlements for the owner or
 * an admin; Mediate and Audit by their seats — each a ghost saying why where
 * it is not live; a link hides and shows the ghosts. The Overview carries
 * the chain panel, Tokenize or the burst's word for a holder of the
 * operator, and *Rulesets in use*; the Offerings tab the asset's offerings,
 * the publish form on a draft and *New offering* for a holder; the Orders
 * tab every order across the offerings, newest first; the Settlements tab
 * the queue of settlements others raised in it, with the refusal. The Issue
 * tab is retired: its panel is the Overview's, its list the Offerings tab's,
 * its link to the issuance page gone with the page. The Mediate tab READS the asset's queue
 * (SPEC-0005 C2, the charter's M-1) — every settlement of the asset, oldest
 * first, one line each, each a plain link to its case — and `?case=` opens
 * that case's file beneath it (M-2), for the mediator seat alone. The Audit
 * tab READS the asset's audit (SPEC-0005 C3, the charter's A-2–A-6) — the
 * cap table as at the projection's cursor, or `?block=` below it, and the
 * four checks at the cursor, with the exceptions they raise — for the
 * auditor seat alone. Nothing on this page writes but the forms it carries.
 *
 * THE SEAT STRIP (W3 §4.6): who holds which seat, for anyone the page admits;
 * the asset's seat invitations in their states and its revoked seats as
 * history, for anyone too — nothing is hidden; and for the operator's owner
 * or an admin, each live seat with its revoke form and the invite form, all
 * posting `actOnSeats`. After an invite, a MASK of the link — never the link:
 * the token is in no markup, prop or payload here (P43, rule 19), and
 * `/o/seat-link` shows it once (addendum 1, ruling 15).
 *
 * THE ROUTE NAMES THE TENANT AND THE ASSET; THE SESSION PROVES THE PERSON;
 * `resolveDesk` proves a seat or a membership at the operator, `resolveAsset`
 * a live seat on THIS asset or the membership — a seat elsewhere in the
 * operator opens nothing — and only then does anything read under
 * `withTenant`, by the resolver's seats. The asset is read under the desk's
 * tenant, so another operator's asset is not a row (the key and the policy,
 * the design page's decoy 3).
 *
 * ONE ANSWER FOR EVERY REFUSAL: another operator's asset, an id that is
 * nobody's, an id that is not one, a slug that is nobody's and an asset the
 * person holds no seat on are the same 404 with the desk's sentence
 * (`not-found.tsx` beside this file re-exports the desk's), so this route
 * cannot be used to learn which assets exist.
 *
 * NO CLIENT JAVASCRIPT but the named enhancement (the house rule its tests
 * enforce): the tabs and the ghost toggle are plain links carrying `?tab=`
 * and `?ghosts=hidden`; the page opens on Overview, which is always live; a
 * ghost, a retired tab or anything else asked for by address opens it too.
 * `ClearFlash` takes a shown `?msg=` back out of the URL (P41) — the forms'
 * banner codes and the act's, the auditor's and the strip's keys alike. The
 * words are finished on the server (`_components/words.ts`, rule 19), so
 * only the reader's line crosses to the markup.
 *
 * THE CHAIN PANEL IS FED AS THE ISSUANCE PAGE FED IT —
 * `chainPanelFor({tenantId, assetId}, totalSupply, legalEntityId, orders)`,
 * the orders from `listOrdersForOffering` over this asset's offerings — and
 * only when the Overview is open and the asset is tokenised; each tab's reads
 * run only when that tab is open: a read nothing renders is a read that
 * should not run.
 *
 * Rendered on demand, never prerendered: it is one person's view of one
 * tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Parsed, not indexed (the sibling pages' rule: `?msg=__proto__` reached
 * Object.prototype once): a tab by name, and whether the ghosts are hidden.
 * Anything else in the query is ignored, not refused — it is a view's state,
 * not an instruction.
 */
const assetSearchParams = z.object({
  // A STRING, NOT AN ENUM (desk chore 4, addendum 1): an old picture's
  // `?tab=issue` must cost the reader the tab alone, not their ghosts and
  // their case — `tabsFor` decides whether it names a live tab.
  tab: z.string().optional(),
  ghosts: z.enum(["hidden"]).optional(),
  // A STRING, NOT A UUID, HERE: an ill-formed case must not cost the reader
  // their tab and their ghosts by failing the whole parse. `readCaseFile`
  // decides whether it names one of this asset's settlements.
  case: z.string().optional(),
  // THE CAP TABLE'S BLOCK (C3), a string for the same reason: digits are a
  // block, and anything else is ignored — the cursor, as if unasked.
  block: z.string().optional(),
  // WHAT THE ACT'S FORM CAME BACK TO (W1): a string here, and one of the act's
  // own keys or nothing at all where it is read (`actMessageOf`) — or, on the
  // Audit tab, one of the auditor's (`auditMessageOf`, W2).
  msg: z.string().optional(),
  // THE ATTESTATION AN `attested` NAMES (W2): a string, found among this asset's or nothing.
  attestation: z.string().optional(),
});

/** `?block=` as a block, or null for anything that is not one. */
const blockOf = (value: string | undefined): bigint | null => (value && /^\d{1,19}$/.test(value) ? BigInt(value) : null);

/** A refusal is an answer, not a fault: it becomes the 404. Anything else is rethrown. */
const refusalToNull = (cause: unknown): null => {
  if (cause instanceof DeskRefusal) return null;
  throw cause;
};

export default async function AssetPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // BEFORE ANY LOOKUP, and the same for every route: with no session there is
  // nobody to refuse, so nothing about the slug or the id is decided or disclosed.
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, assetId } = await params;
  const query = assetSearchParams.safeParse(await searchParams);
  const requested = query.success ? query.data.tab : undefined;
  const ghostsHidden = query.success && query.data.ghosts === "hidden";
  const requestedCase = query.success ? query.data.case : undefined;
  const requestedBlock = query.success ? blockOf(query.data.block) : null;

  // DECIDED OUTSIDE ANY `try`. `notFound()` works by throwing, as `redirect()`
  // does: raised inside a block that catches, it would be rewritten into
  // whatever that block reports (CLAUDE.md, Framework traps).
  // THE SHELL'S OWN READ (`deskAt`, memoised per request — W3 §4.1).
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  const asset = await resolveAsset(desk, assetId).catch(refusalToNull);
  if (!asset) notFound();

  // Everything on the page is read under the desk's tenant, by the resolver's
  // seats. The header — the operator, the person — is the shell's (W3).
  const holdsOperator = ownsOrAdministers(desk);
  const [operator, seats, strip, offerings] = await Promise.all([
    readDeskOperator(desk),
    listAssetSeats(desk, asset.assetId),
    readSeatStrip(desk, asset.assetId),
    listAssetOfferings(desk, asset.assetId),
  ]);
  const { tabs, open } = tabsFor({ roles: asset.roles, holdsOperator }, requested);

  // THE QUEUE, read only when the Mediate tab is open — the mediator seat on
  // this asset is what opens it, and `listMediationQueue` asks for that seat
  // again from the resolver's seats; a refusal there is the page's one 404.
  // FOR THIS PERSON (addendum 3, #8): their own cases' rows carry no grounds.
  const queue = open === "mediate" ? await listMediationQueue(desk, asset.assetId, session.userId).catch(refusalToNull) : { rows: [], openExceptions: 0 };
  if (queue === null) notFound();
  const now = new Date();
  // THE CASE FILE, when `?case=` names one of THIS asset's settlements; any
  // other value opens nothing and is not refused — it is a view's state, and a
  // null cannot tell a settlement elsewhere from one nowhere.
  // AND FOR THIS PERSON (W1): the act offered where the gates would admit it, the gate's sentence where not.
  const caseFile =
    open === "mediate" && requestedCase
      ? await readCaseFile(desk, asset.assetId, requestedCase, session.userId).catch(refusalToNull)
      : null;
  // R-21's PROVISIONAL READING, UNAVAILABLE: the cause platform returned, logged
  // here as platform's other causes are (W2 addendum 1, ruling 15(a)); the
  // page says so in its own line, and the act is still offered.
  if (caseFile?.provisional && "unavailable" in caseFile.provisional) {
    logDriverError("platform", "the provisional reading", new Error(caseFile.provisional.cause));
  }
  // THE AUDIT, read only when the Audit tab is open — the auditor seat on this
  // asset is what opens it, and `readAudit` asks for that seat again from the
  // resolver's seats; a refusal there is the page's one 404. The attestations
  // beside it (W2), behind the same seat.
  const audit = open === "audit" ? await readAudit(desk, asset.assetId, requestedBlock).catch(refusalToNull) : undefined;
  if (audit === null) notFound();
  const attestations = audit ? await listAttestations(desk, asset.assetId) : [];

  // WHAT THE ACT CAME BACK TO, by its key and nothing else: "still owed" quotes
  // no attempt — the decision's lines say what and why, under the attempt's
  // own clock (addendum 4, #5). PARSED AGAINST THE MAP OF THE TAB THE REDIRECT
  // NAMES (W2 addendum 1, ruling 15(b)) — the open one, unless it is a ghost:
  // a refusal still reaches a person whose seats open another tab (W1).
  const msg = query.success ? query.data.msg : undefined;
  const msgTab = requested ?? open;
  const seatMessage = seatMessageOf(msg);
  const message =
    // THE STRIP'S REFUSALS (W3), whichever tab is open: the strip is above the tabs.
    (seatMessage ? SEAT_WORDS[seatMessage] : null) ??
    (msgTab === "audit"
      ? auditMessageOf(msg, attestations.find((a) => query.success && a.id === query.data.attestation) ?? null)
      : msgTab === "mediate"
        ? actMessageOf(msg)
        : null);

  // THE SEAT LINK'S MASK (W3; addendum 1, ruling 15): read only for the owner
  // or an admin, who alone mint one, and shown only when the invitation the
  // cookie names is THIS asset's under THIS desk — so a link minted at another
  // operator, or for another asset, shows nothing here. The cookie's token
  // goes no further than this line.
  const held = holdsOperator ? await readSeatLink() : null;
  const linked = held ? await readSeatLinkInvitation(desk, held.invitationId) : null;
  const mask = linked && linked.assetId === asset.assetId ? seatLinkMask(linked.email) : null;

  // THE CRUMB, the asset's ancestors for the owner or an admin (desk chore 4):
  // its entity, a same-tenant row by the schema's own key — and should it ever
  // be missing, the one sentence, never a 500 (the order §11).
  const entity = holdsOperator ? (await entitiesAt(desk)).find((row) => row.id === asset.legalEntityId) : undefined;
  if (holdsOperator && !entity) notFound();
  const crumb = entity
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
      ]
    : undefined;

  // THE FORMS' BANNER CODES (`BANNERS`), beside the act's, the auditor's and the strip's keys: each tab says its own.
  const banner = bannerCodeOf(msg);
  const pageWide = banner === "failed" || banner === "no_tenant" ? banner : undefined;

  // THE ORDERS THIS ASSET'S OFFERINGS HAVE PRODUCED — the Overview's panel's
  // and the Orders tab's — resolved here because `orders` and `offerings` are
  // `platform`'s and the chain seam may not read them (PR 7b).
  const orderPages =
    (open === "overview" && asset.chain) || open === "orders"
      ? await Promise.all(offerings.map(async (offering) => ({ offering, page: await listOrdersForOffering(desk.tenantId, offering.id) })))
      : [];

  // THE OVERVIEW: the panel where tokenised; for a holder, Tokenize or the burst's own word; Rulesets in use.
  let panel: ChainPanelView | null = null;
  let tokenizeOpen = false;
  let inFlight: string | null = null;
  let rulesetsInUse: { text: string; href: string | null }[] = [];
  if (open === "overview") {
    const seam = new ChainSeam();
    if (asset.chain) {
      panel = await seam.chainPanelFor(
        { tenantId: desk.tenantId, assetId: asset.assetId },
        asset.totalSupply,
        asset.legalEntityId,
        orderPages.flatMap(({ page }) => page.rows.map((row) => row.id)),
      );
    } else if (holdsOperator) {
      // WHAT THE WATCHER HAS WRITTEN (C25): a chain row without its id is a burst in flight.
      const row = (await seam.chainAssetsByAsset(desk.tenantId)).get(asset.assetId);
      tokenizeOpen = row === undefined;
      inFlight = row ? `tokenizing — ${row.burstState}` : null;
    }
    // EACH VERSION THIS ASSET'S LIVE OFFERINGS PIN, in the order they first appear, its label from the library.
    const pinned = new Map<string, string[]>();
    for (const offering of offerings) {
      if (offering.status === "draft" || offering.rulesetVersion === null) continue;
      pinned.set(offering.rulesetVersion, [...(pinned.get(offering.rulesetVersion) ?? []), offering.name]);
    }
    const labels = new Map<string, string | null>(
      pinned.size > 0 ? (await listRulesets(desk.tenantId)).map((ruleset) => [ruleset.version, ruleset.label ?? null]) : [],
    );
    rulesetsInUse = [...pinned].map(([version, names]) => ({
      text: rulesetInUseLine(labels.get(version) ?? null, version, names),
      // THE LIBRARY'S ENTRY for a holder of the operator; the words alone for a seat, whom the library would refuse.
      href: holdsOperator ? `${rulesetsPath(operator.slug)}#${version}` : null,
    }));
  }

  // WHAT THE OFFERINGS TAB SAYS COMES FIRST, a holder's: whether the shelf holds a version to pin, and a marketplace exists to offer on.
  const shelf = open === "offerings" && holdsOperator ? (await listRulesets(desk.tenantId)).filter((ruleset) => ruleset.status === "available") : [];
  const venues = open === "offerings" && holdsOperator ? await listMarketplaces(desk.tenantId) : [];

  // THE ORDERS TAB: every order across the offerings, one list, newest first.
  const orderRows = orderPages
    .flatMap(({ offering, page }) => page.rows.map((row) => ({ ...row, offeringId: offering.id, offeringName: offering.name })))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const ordersCut = orderPages.some(({ page }) => page.truncated);

  // THE COUNTS ON THE LIVE LIST TABS (desk chore 5, §3.7): the offerings already read; the orders a count of their
  // own — every order, never the list's page — read only where the Orders tab is live, never for a ghost.
  const ordersLive = tabs.some((tab) => tab.id === "orders" && tab.live);
  const ordersCount = ordersLive ? await countOrdersForAsset(desk.tenantId, asset.assetId) : null;
  const countOf = (id: AssetTabId): number | null => (id === "offerings" ? offerings.length : id === "orders" ? ordersCount : null);

  // THE SETTLEMENTS TAB: the operator's queue and its history, this asset's alone.
  const [awaiting, judged] =
    open === "settlements"
      ? await Promise.all([listIngestedForRefusal(desk.tenantId), listJudgedExternal(desk.tenantId)])
      : [[], []];

  // The page's own address, and the links that change its view: a tab by
  // name, the ghosts hidden or shown, each carrying the other's state.
  const here = assetPath(operator.slug, asset.assetId);
  const href = (tab: AssetTabId | null, hidden: boolean): string => {
    const parts = [tab ? `tab=${tab}` : null, hidden ? "ghosts=hidden" : null].filter((part) => part !== null);
    return parts.length > 0 ? `${here}?${parts.join("&")}` : here;
  };
  const caseHref = (settlementId: string): string =>
    `${here}?tab=mediate&case=${settlementId}${ghostsHidden ? "&ghosts=hidden" : ""}`;
  const shown = tabs.filter((tab) => tab.live || !ghostsHidden);
  const anyGhost = tabs.some((tab) => !tab.live);

  return (
    <main className="flex max-w-xl flex-col gap-4">

      {/* THE PAGE'S HEAD (desk chore 3, §5; desk chore 4): the asset's name, the
          Desk's card line beneath it, and for the owner or an admin its
          ancestors as the crumb; none for a seat, whose way in is the menu's. */}
      <PageHeader crumb={crumb} title={asset.name} facts={cardLine(asset)} />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      {/* WHAT THE ACT CAME BACK TO (W1), on whichever tab opened: a seat elsewhere on the asset reads its refusal too. */}
      {message ? (
        <p role="status" className="rounded border border-neutral-300 bg-neutral-50 p-2 text-sm">
          {message}
        </p>
      ) : null}

      <section aria-label="Seats" className="flex flex-col gap-2 rounded border border-neutral-300 p-3 text-sm">
        <p>{yourSeatsLine(asset.roles)}</p>
        <p className="text-neutral-600">{seatsOnAssetLine(seats)}</p>

        {holdsOperator ? (
          <>
            {/* EACH LIVE SEAT, WITH ITS REVOKE FORM — the owner's or an admin's (W3 §4.6). */}
            {strip.live.length > 0 ? (
              <ul className="flex flex-col gap-1">
                {strip.live.map((seat) => (
                  <li key={seat.seatId} className="flex flex-wrap items-baseline gap-2">
                    <span>{stripSeatLine(seat)}</span>
                    <form action={actOnSeats} className="flex items-baseline gap-2">
                      <input type="hidden" name="slug" value={operator.slug} />
                      <input type="hidden" name="assetId" value={asset.assetId} />
                      <input type="hidden" name="act" value="revoke" />
                      <input type="hidden" name="seatId" value={seat.seatId} />
                      <label className="text-xs text-neutral-600">
                        {SEAT_WORDS.reason}
                        <input name="reason" required className="ml-1 rounded border border-neutral-300 px-1" />
                      </label>
                      <button type="submit" className="rounded border border-neutral-300 px-2">
                        {SEAT_WORDS.revoke}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : null}
            {/* THE INVITE FORM: an address and a role, for one seat on this asset. */}
            <form action={actOnSeats} className="flex flex-wrap items-baseline gap-2">
              <input type="hidden" name="slug" value={operator.slug} />
              <input type="hidden" name="assetId" value={asset.assetId} />
              <input type="hidden" name="act" value="invite" />
              <p className="w-full font-semibold">{SEAT_WORDS.inviteTitle}</p>
              {/* EACH CONTROL ITS OWN LABEL, beside it: one invite form per page, so the ids are the page's own. */}
              <label htmlFor="seat-invite-email" className="text-xs text-neutral-600">
                {SEAT_WORDS.address}
              </label>
              <input id="seat-invite-email" name="email" type="email" required className="rounded border border-neutral-300 px-1" />
              <label htmlFor="seat-invite-role" className="text-xs text-neutral-600">
                {SEAT_WORDS.role}
              </label>
              <select id="seat-invite-role" name="role" required className="rounded border border-neutral-300 px-1">
                {(["issuer", "mediator", "auditor"] as const).map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
              <button type="submit" className="rounded border border-neutral-300 px-2">
                {SEAT_WORDS.invite}
              </button>
            </form>
            {mask ? (
              <p className="rounded border border-neutral-300 bg-neutral-50 p-2">
                {mask}{" "}
                <a href={SEAT_LINK_ROUTE} className="underline underline-offset-4">
                  {SEAT_WORDS.showLink}
                </a>
              </p>
            ) : null}
          </>
        ) : null}

        {/* THE RECORDS, FOR ANYONE THE PAGE ADMITS — nothing is hidden; only the acts are the owner's. */}
        {strip.invitations.length > 0 ? (
          <>
            <h3 className="font-semibold">{SEAT_WORDS.invitations}</h3>
            <ul className="flex flex-col gap-1">
              {strip.invitations.map((invitation) => (
                <li key={invitation.invitationId} className="flex flex-wrap items-baseline gap-2">
                  <span>{stripInvitationLine(invitation, now)}</span>
                  {holdsOperator && (invitation.state === "pending" || invitation.state === "expired") ? (
                    <form action={actOnSeats} className="flex items-baseline gap-2">
                      <input type="hidden" name="slug" value={operator.slug} />
                      <input type="hidden" name="assetId" value={asset.assetId} />
                      <input type="hidden" name="act" value="withdraw" />
                      <input type="hidden" name="invitationId" value={invitation.invitationId} />
                      <label className="text-xs text-neutral-600">
                        {SEAT_WORDS.reason}
                        <input name="reason" required className="ml-1 rounded border border-neutral-300 px-1" />
                      </label>
                      <button type="submit" className="rounded border border-neutral-300 px-2">
                        {SEAT_WORDS.withdraw}
                      </button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {strip.revoked.length > 0 ? (
          <>
            <h3 className="font-semibold">{SEAT_WORDS.revoked}</h3>
            <ul className="flex flex-col gap-1">
              {strip.revoked.map((seat) => (
                <li key={seat.seatId}>{stripRevokedLine(seat)}</li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <nav aria-label="Tabs" className="text-sm">
        <ul className="flex flex-wrap gap-4">
          {shown.map((tab) => (
            <li key={tab.id}>
              {tab.live ? (
                <a
                  href={href(tab.id, ghostsHidden)}
                  aria-current={tab.id === open ? "page" : undefined}
                  className={
                    tab.id === open
                      ? "border-b-2 border-neutral-900 font-semibold"
                      : "underline underline-offset-4"
                  }
                >
                  {tabLabel(tab.id, countOf(tab.id))}
                </a>
              ) : (
                // A GHOST IS NOT A LINK: it says why it is not live, and that is all.
                <span className="text-neutral-400">{ghostLabel(tab)}</span>
              )}
            </li>
          ))}
        </ul>
        {anyGhost ? (
          <p className="mt-1 text-xs">
            <a href={href(open, !ghostsHidden)} className="underline underline-offset-4">
              {ghostsHidden ? ASSET_WORDS.showGhosts : ASSET_WORDS.hideGhosts}
            </a>
          </p>
        ) : null}
      </nav>

      {open === "overview" ? (
        <>
          <Banner code={bannerFor(banner, "asset_") ?? pageWide} />
          <OverviewTab
            panel={panel}
            tokenize={
              tokenizeOpen
                ? { action: tokenizeAsset, slug: operator.slug, assetId: asset.assetId, supply: asset.totalSupply.toLocaleString("en-GB") }
                : null
            }
            inFlight={inFlight}
            denomination={denominationLine(asset.denominationCurrency)}
            rulesetsInUse={rulesetsInUse}
          />
        </>
      ) : open === "offerings" ? (
        <>
          <Banner code={bannerFor(banner, "offering_") ?? pageWide} />
          <OfferingsTab
            rows={offerings.map((offering) => ({
              key: offering.id,
              cells: offeringCells(offering, {
                href: offeringPath(operator.slug, asset.assetId, offering.id),
                // A DRAFT'S ACT, ITS OWN PAGE (desk chore 5): a holder of the operator's; the issuer seat reads and does not write.
                publishHref: holdsOperator && offering.status === "draft" ? publishPath(operator.slug, asset.assetId, offering.id) : null,
              }),
            }))}
            newOffering={holdsOperator && venues.length > 0 ? newOfferingPath(operator.slug, asset.assetId) : null}
            compileFirst={
              holdsOperator && shelf.length === 0 && offerings.some((offering) => offering.status === "draft") ? newRulesetPath(operator.slug) : null
            }
            marketplaceFirst={holdsOperator && venues.length === 0 ? newMarketplacePath(operator.slug) : null}
          />
        </>
      ) : open === "orders" ? (
        // THE ORDERS TAB (desk chore 5, §3.7): a card, its aside in its head where there is a table to describe.
        <Card title={ASSET_WORDS.tabs.orders} aside={orderRows.length > 0 ? TABLE_WORDS.ordersAside : null}>
          {orderRows.length === 0 ? (
            <p className="text-neutral-600">{ISSUER_WORDS.noOrders}</p>
          ) : (
            <Table
              cols={ORDER_COLUMNS}
              rows={orderRows.map((row) => ({
                key: row.id,
                cells: orderCells(row, {
                  offeringHref: offeringPath(operator.slug, asset.assetId, row.offeringId),
                  evidenceHref: orderPath(operator.slug, asset.assetId, row.id),
                }),
              }))}
            />
          )}
          {/* A LIST CUT SHORT SAYS SO: one that quietly stops reads as "these are the orders", and it is not true. */}
          {ordersCut ? <p className="text-xs text-neutral-500">{ordersCutLine(ORDER_PAGE_SIZE)}</p> : null}
        </Card>
      ) : open === "settlements" ? (
        <section aria-label={ASSET_WORDS.tabs.settlements} className="flex flex-col gap-3 text-sm">
          <p className="text-neutral-600">{ISSUER_WORDS.settlementsExplainer}</p>
          <Banner code={pageWide} />
          <IngestedSection
            settlements={awaiting.filter((row) => row.settlement.assetId === asset.assetId)}
            judged={judged.filter((row) => row.settlement.assetId === asset.assetId)}
            refuse={refuseSettlement}
            msg={banner}
            slug={operator.slug}
            assetId={asset.assetId}
          />
        </section>
      ) : open === "mediate" ? (
        <MediateTab
          rows={queue.rows.map((row) => ({ href: caseHref(row.settlementId), text: queueRowLine(row, now) }))}
          exceptionsLine={openExceptionsLine(queue.openExceptions)}
          casePanel={
            caseFile
              ? { ...caseFileView(caseFile), closeHref: `${here}?tab=mediate${ghostsHidden ? "&ghosts=hidden" : ""}` }
              : null
          }
          target={{ action: actOnCase, slug: operator.slug, assetId: asset.assetId }}
        />
      ) : audit ? (
        <AuditTab
          lines={auditLines(audit, now)}
          attestations={auditAttestations(audit, attestations, now, (id) => `${here}/attestations/${id}`)}
          target={{ action: actOnAudit, slug: operator.slug, assetId: asset.assetId }}
        />
      ) : null}
    </main>
  );
}
