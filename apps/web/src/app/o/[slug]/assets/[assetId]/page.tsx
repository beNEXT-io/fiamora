import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { ChainSeam, type ChainPanelView } from "@/modules/chain";
import { listRulesets } from "@/modules/compliance";
import {
  AUDIT_REFUSALS,
  type AssetTabId,
  ORDER_PAGE_SIZE,
  countHolders,
  countOrdersForAsset,
  listAssetOfferings,
  dutiesWarning,
  listAssetSeats,
  policyOf,
  listAttestations,
  listMarketplaces,
  listMediationQueue,
  listOrderIdsForAsset,
  listOrdersForOffering,
  ownsOrAdministers,
  readAudit,
  readDeskOperator,
  readHolders,
  resolveAsset,
  tabsFor,
} from "@/modules/platform";
import { AuditTab, type AuditTabView } from "../../../_components/audit-tab";
import { ClearFlash } from "../../../_components/clear-flash";
import { type HoldersState, directionOf, pageNumberOf, queryOf, sortOf } from "../../../_components/holders";
import { HoldersTab } from "../../../_components/holders-tab";
import { deskAt, entitiesAt, refusalToNull } from "../../../_components/offering-desk";
import { OfferingsTab } from "../../../_components/offerings-tab";
import { OverviewTab } from "../../../_components/overview-tab";
import { PageHeader } from "../../../_components/page-header";
import { SettlementsTab } from "../../../_components/settlements-tab";
import {
  assetPath,
  attestPath,
  casePath,
  entitiesPath,
  entityPath,
  evidencePath,
  exceptionActPath,
  newMarketplacePath,
  newOfferingPath,
  newRulesetPath,
  offeringPath,
  orderPath,
  policyReportPath,
  publishPath,
  recordExceptionPath,
  rulesetsPath,
  seatsPath,
  tokenizePath,
} from "../../../_components/operator-form";
import { Banner, Card, StatusLine, bannerCodeOf, bannerFor } from "../../../_components/shared";
import { Table } from "../../../_components/table";
import {
  ASSET_WORDS,
  ISSUER_WORDS,
  TABLE_WORDS,
  actMessageOf,
  attestationCells,
  attestationsAside,
  auditMessageOf,
  capTableCard,
  cardLine,
  coverageCard,
  evidenceCard,
  exceptionCells,
  exceptionHistoryLines,
  exceptionsAside,
  ghostLabel,
  holdersTabView,
  offeringCells,
  orderCells,
  ordersCutLine,
  mediateAside,
  queueCells,
  onChainCardView,
  type OnChainCardInput,
  type OnChainCardView,
  termsCardView,
  type TermsCardView,
  dutiesWarningLines,
  seatsCardDuties,
  seatsCardLink,
  seatsCardRow,
  supplyCard,
  tabLabel,
} from "../../../_components/words";

/** The Orders table's columns (desk chore 5, §3.7; the order §0.9): Placed · Offering · Investor · Tokens · Amount · Status, in the picture's px. */
const ORDER_WIDTHS = ["120px", "240px", "170px", "60px", "100px", "100px"] as const;
const ORDER_COLUMNS = TABLE_WORDS.orders.map((label, index) => ({ label, width: ORDER_WIDTHS[index] }));

/**
 * An asset's page (SPEC-0005 C1c; charter I-1; desk chore 4, §3): its name
 * and card line as its heading — beneath *Legal entities › the entity* for
 * the owner or an admin, with no crumb for a seat holder, whose way in is
 * the menu's YOUR ASSETS — and SIX TABS BY STANDING (desk chore 9): Overview for anyone the page admits; Offerings and Orders
 * for the owner, an admin or the issuer seat; Holders — the register at a block, sorted, searched, cut a hundred a page,
 * its CSV one link away — for the owner, an admin, the issuer seat or the auditor seat; Settlements for its three
 * readers — the owner or an admin, the mediator seat, the auditor seat; Audit
 * by its seat — each a ghost saying why where
 * it is not live, and every ghost always in the row: the drawing has no
 * toggle (desk chore 5, addendum 3). The Overview carries, first, a row of
 * two: the Seats card, and the On chain card (desk chore 7) — on chain, the
 * asset's four rows and the evidence one step away; not tokenised, the
 * holder's *Tokenize*, a link to the act's own page; in flight, the burst's
 * word; beneath it the Terms card — denominated in, rules, units (desk chore
 * 7, §3.3); the Offerings tab the asset's offerings,
 * the publish form on a draft and *New offering* for a holder; the Orders
 * tab every order across the offerings, newest first. The Issue
 * tab is retired: its panel is the Overview's, its list the Offerings tab's,
 * its link to the issuance page gone with the page. The Settlements tab READS the asset's queue
 * (SPEC-0005 C2, the charter's M-1) for its three readers (desk chore 8c) —
 * one card and a table, every settlement of the asset oldest first, each
 * Settlement cell a link to the case, a page of its own beneath the asset
 * (M-2; `cases/[settlementId]`), the Verdict cell by its reader; the
 * operator's *Refuse* a link on a stranger's case. The Mediate tab is folded
 * into it, and `?tab=mediate` is a retired name, as `?case=` is. The Audit
 * tab READS the asset's audit (SPEC-0005 C3, the charter's A-2–A-6) — the
 * cap table as at the projection's cursor, or `?block=` below it, and the
 * four checks at the cursor, with the exceptions they raise — for the
 * auditor seat alone. Nothing on this page writes but the forms it carries.
 *
 * THE SEATS (desk chore 6, §3.1, §3.2): the Overview's Seats card says who
 * holds which seat — one row per person, oldest grant first, their roles in
 * the roles' order, *· you* on the reader's own row — and links to the
 * asset's seats page, *Manage seats* for the owner or an admin and *All
 * seats* for a seat, where the seats are administered: three tables, the
 * invite form, revoke and withdraw on pages of their own. The strip that sat
 * above the tabs on every tab, its forms inline (W3 §4.6), is retired with
 * its reads, its mask and its sentences; a `?msg=seat_…` here is ignored as
 * any unknown key is.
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
 * enforce): the tabs are plain links carrying `?tab=`; the page opens on
 * Overview, which is always live; a ghost, a retired tab or anything else
 * asked for by address opens it too.
 * `ClearFlash` takes a shown `?msg=` back out of the URL (P41) — the forms'
 * banner codes and the act's and the auditor's keys alike. The
 * words are finished on the server (`_components/words.ts`, rule 19), so
 * only the reader's line crosses to the markup.
 *
 * THE ON CHAIN CARD IS FED AS THE PANEL WAS, AND WHOLE (desk chore 7;
 * addendum 1, A7) — `chainPanelFor({tenantId, assetId}, totalSupply,
 * legalEntityId, orders)`, the orders EVERY ONE OF THE ASSET'S
 * (`listOrderIdsForAsset`), never the Orders tab's pages, which drop an
 * offering's oldest past fifty from a count that may not be short — and only
 * when the Overview is open and the asset is on chain. In flight, the chain
 * row and the service's health, for everyone the page admits (A6). Each tab's
 * reads run only when that tab is open: a read nothing renders is a read that
 * should not run.
 *
 * Rendered on demand, never prerendered: it is one person's view of one
 * tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Parsed, not indexed (the sibling pages' rule: `?msg=__proto__` reached
 * Object.prototype once): a tab by name, and each tab's own keys. Anything
 * else in the query is ignored, not refused — it is a view's state, not an
 * instruction. `?ghosts=hidden`, an old picture's toggle, is among it: the
 * ghosts always stand (desk chore 5, addendum 3), and the parse drops it.
 */
const assetSearchParams = z.object({
  // A STRING, NOT AN ENUM (desk chore 4, addendum 1): an old picture's
  // `?tab=issue` must cost the reader the tab alone, not their message and
  // their case — `tabsFor` decides whether it names a live tab.
  tab: z.string().optional(),
  // THE CAP TABLE'S BLOCK (C3), a string for the same reason: digits are a
  // block, and anything else is ignored — the cursor, as if unasked.
  block: z.string().optional(),
  // WHAT AN ACT CAME BACK TO: a string here, and on the Audit tab one of the auditor's keys (`auditMessageOf`, W2);
  // on the Mediate tab one of the two refusals whose case page is gone for their reader (desk chore 8a) — or nothing.
  msg: z.string().optional(),
  // THE ATTESTATION AN `attested` NAMES (W2): a string, found among this asset's or nothing.
  attestation: z.string().optional(),
  // THE HOLDERS TAB'S VIEW (desk chore 9, the order §0.5): a search, a sort and its direction, a page — strings, each
  // parsed by its own function (`holders.ts`): a sort that is no column's name is the default, a page that is not a number 1.
  q: z.string().optional(),
  sort: z.string().optional(),
  dir: z.string().optional(),
  page: z.string().optional(),
});

/** `?block=` as a block, or null for anything that is not one. */
const blockOf = (value: string | undefined): bigint | null => (value && /^\d{1,19}$/.test(value) ? BigInt(value) : null);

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
  // W4 (ruling 6.5): THE ISSUER SEAT'S OWN WRITES — a new offering, publishing a draft, tokenising — are drawn for the
  // operator AND the live issuer seat on this asset (the resolver's roles); everything else on the page stays the
  // operator's (`holdsOperator`), the compiler's and the marketplace's ways included.
  const issues = asset.roles.includes("issuer");
  const writesOwnAsset = holdsOperator || issues;
  const [operator, offerings] = await Promise.all([readDeskOperator(desk), listAssetOfferings(desk, asset.assetId)]);
  const { tabs, open } = tabsFor({ roles: asset.roles, holdsOperator }, requested);

  // THE SEATS CARD'S PEOPLE (desk chore 6, §3.1), read only when the Overview is open — the card is the Overview's; and
  // the asset's duties policy beside them (W4, ruling 6.4), whose word the card's aside says.
  const seats = open === "overview" ? await listAssetSeats(desk, asset.assetId) : [];
  const policy = open === "overview" ? await policyOf(desk.tenantId, asset.assetId) : null;

  // THE QUEUE, read only when the Settlements tab is open — its three readers
  // are what open it (desk chore 8c), and `listMediationQueue` asks the same
  // predicate again from the resolver's seats; a refusal there is the page's one 404.
  // FOR THIS PERSON (addendum 3, #8): their own cases' rows carry no grounds.
  const queue = open === "settlements" ? await listMediationQueue(desk, asset.assetId, session.userId).catch(refusalToNull) : { rows: [], openExceptions: 0 };
  if (queue === null) notFound();
  const now = new Date();
  // THE AUDIT, read only when the Audit tab is open — the auditor seat on this
  // asset is what opens it, and `readAudit` asks for that seat again from the
  // resolver's seats; a refusal there is the page's one 404. The attestations
  // beside it (W2), behind the same seat.
  const audit = open === "audit" ? await readAudit(desk, asset.assetId, requestedBlock).catch(refusalToNull) : undefined;
  if (audit === null) notFound();
  const attestations = audit ? await listAttestations(desk, asset.assetId) : [];
  // THE HOLDERS, read only when the Holders tab is open (desk chore 9) — its three readers are what open it, and
  // `readHolders` asks the same predicate again from the resolver's seats; a refusal there is the page's one 404.
  const holders = open === "holders" ? await readHolders(desk, asset.assetId, { block: requestedBlock }).catch(refusalToNull) : undefined;
  if (holders === null) notFound();
  const sort = sortOf(query.success ? query.data.sort : undefined);
  const holdersState: HoldersState = {
    q: queryOf(query.success ? query.data.q : undefined),
    block: requestedBlock,
    sort,
    dir: directionOf(query.success ? query.data.dir : undefined, sort),
    page: pageNumberOf(query.success ? query.data.page : undefined),
  };

  // WHAT THE ACT CAME BACK TO, by its key and nothing else: "still owed" quotes
  // no attempt — the decision's lines say what and why, under the attempt's
  // own clock (addendum 4, #5). PARSED AGAINST THE MAP OF THE TAB THE REDIRECT
  // NAMES (W2 addendum 1, ruling 15(b)) — the open one, unless it is a ghost:
  // a refusal still reaches a person whose seats open another tab (W1).
  // A SEAT KEY IS NO LONGER THIS PAGE'S (desk chore 6, §3.2): the seats page and its act pages answer them, and here
  // one is ignored as any unknown key is — nothing refused, nothing said.
  // THE SETTLEMENTS TAB ANSWERS TWO OF THE ACT'S KEYS (desk chore 8a, the C3 the build amended; the Mediate tab's until
  // desk chore 8c): the refusals whose case page is gone for their reader — `no-seat`, a seat revoked between the page
  // and the press, and `unknown`, a settlement not this asset's — so W1's rule holds: a refusal still reaches a person
  // whose seats open another page. Every other answer of the act is the case page's or its act page's, and here it is
  // ignored as any unknown key is. The refusal's own answers that land here are banners (`settlement_`, below).
  const msg = query.success ? query.data.msg : undefined;
  const msgTab = requested ?? open;
  const message =
    msgTab === "audit"
      ? auditMessageOf(msg, attestations.find((a) => query.success && a.id === query.data.attestation) ?? null)
      : msgTab === "settlements" && (msg === "no-seat" || msg === "unknown")
        ? actMessageOf(msg)
        : null;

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

  // THE FORMS' BANNER CODES (`BANNERS`), beside the act's and the auditor's keys: each tab says its own.
  const banner = bannerCodeOf(msg);
  const pageWide = banner === "failed" || banner === "no_tenant" ? banner : undefined;

  // THE ORDERS TAB'S PAGES — each offering's newest, the cut said beneath the table. The On chain card reads every
  // order id of the asset instead (desk chore 7, A7): a count may not be cut.
  const orderPages =
    open === "orders"
      ? await Promise.all(offerings.map(async (offering) => ({ offering, page: await listOrdersForOffering(desk.tenantId, offering.id) })))
      : [];

  // THE OVERVIEW: the On chain card — on chain, not tokenised or in flight (desk chore 7, §3.1); the Terms card (§3.3).
  let onChain: OnChainCardView | null = null;
  let terms: TermsCardView | null = null;
  if (open === "overview") {
    const seam = new ChainSeam();
    let panel: ChainPanelView | null = null;
    let inFlight: OnChainCardInput["inFlight"] = null;
    if (asset.chain) {
      panel = await seam.chainPanelFor(
        { tenantId: desk.tenantId, assetId: asset.assetId },
        asset.totalSupply,
        asset.legalEntityId,
        await listOrderIdsForAsset(desk.tenantId, asset.assetId),
      );
    } else {
      // WHAT THE WATCHER HAS WRITTEN (C25): a chain row without its id is a burst in flight — its word and the
      // service's findings, for everyone the page admits (A6): a stopped worker mid-burst needs a person.
      const row = await seam.chainAssetFor({ tenantId: desk.tenantId, assetId: asset.assetId });
      if (row) inFlight = { burstState: row.burstState, health: await seam.serviceHealth(desk.tenantId) };
    }
    onChain = onChainCardView({
      panel,
      inFlight,
      // THE TOKENIZE ASIDE'S READER (W4): the operator, or the issuer seat on this asset — the card reads this for that alone.
      holdsOperator: writesOwnAsset,
      tokenizeHref: tokenizePath(operator.slug, asset.assetId),
      evidenceHref: evidencePath(operator.slug, asset.assetId),
      now,
    });
    // EACH VERSION THIS ASSET'S LIVE OFFERINGS PIN, in the order they first appear, its label from the library.
    const pinned = new Map<string, string[]>();
    for (const offering of offerings) {
      if (offering.status === "draft" || offering.rulesetVersion === null) continue;
      pinned.set(offering.rulesetVersion, [...(pinned.get(offering.rulesetVersion) ?? []), offering.name]);
    }
    const labels = new Map<string, string | null>(
      pinned.size > 0 ? (await listRulesets(desk.tenantId)).map((ruleset) => [ruleset.version, ruleset.label ?? null]) : [],
    );
    // THE TERMS CARD (desk chore 7, §3.3): the asset's own currency, its pins with the offerings under them, its units.
    terms = termsCardView({
      currency: asset.denominationCurrency,
      pinned: [...pinned].map(([version, names]) => ({ version, label: labels.get(version) ?? null, offerings: names })),
      // THE LIBRARY'S ENTRY for a holder of the operator; the words alone for a seat, whom the library would refuse.
      rulesetHref: holdsOperator ? (version) => `${rulesetsPath(operator.slug)}#${version}` : null,
    });
  }

  // WHAT THE OFFERINGS TAB SAYS COMES FIRST, a holder's: whether the shelf holds a version to pin, and a marketplace exists to offer on.
  const shelf = open === "offerings" && writesOwnAsset ? (await listRulesets(desk.tenantId)).filter((ruleset) => ruleset.status === "available") : [];
  const venues = open === "offerings" && writesOwnAsset ? await listMarketplaces(desk.tenantId) : [];

  // THE ORDERS TAB: every order across the offerings, one list, newest first.
  const orderRows = orderPages
    .flatMap(({ offering, page }) => page.rows.map((row) => ({ ...row, offeringId: offering.id, offeringName: offering.name })))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const ordersCut = orderPages.some(({ page }) => page.truncated);

  // THE COUNTS ON THE LIVE LIST TABS (desk chore 5, §3.7): the offerings already read; the orders a count of their
  // own — every order, never the list's page — read only where the Orders tab is live, never for a ghost.
  const ordersLive = tabs.some((tab) => tab.id === "orders" && tab.live);
  const ordersCount = ordersLive ? await countOrdersForAsset(desk.tenantId, asset.assetId) : null;
  // THE HOLDERS AT THE CURSOR (desk chore 9, the order §0.4; addendum 1, A): the open tab's own read where it is at the
  // cursor; one counting read where the tab is live and not open there; none for a ghost, or with no register to count.
  const holdersLive = tabs.some((tab) => tab.id === "holders" && tab.live);
  const holdersCount =
    holders?.tokenised && holders.register.kind === "read" && holders.register.basis === "cursor"
      ? holders.register.holders.length
      : holdersLive
        ? await countHolders(desk, asset.assetId).catch(refusalToNull)
        : null;
  const countOf = (id: AssetTabId): number | null =>
    id === "offerings" ? offerings.length : id === "orders" ? ordersCount : id === "holders" ? holdersCount : null;

  // WHO READS THE SETTLEMENTS (desk chore 8c, §0.4): whether the reader holds the operator, and the mediator seat on
  // this asset — the resolver's roles, never a second read of the seats. The Verdict cell is by its reader.
  const reader = { holdsOperator, mediates: asset.roles.includes("mediator") };

  // The page's own address, and the links that change its view: a tab by name.
  const here = assetPath(operator.slug, asset.assetId);
  const href = (tab: AssetTabId): string => `${here}?tab=${tab}`;

  /** A settlement's case beneath this asset — the page the Audit tab's references open (desk chore 8c, §4). */
  const caseOf = (settlementId: string): string => casePath(operator.slug, asset.assetId, settlementId);

  // THE AUDIT TAB, FINISHED ON THE SERVER (desk chore 8b, §3.4; rule 19): the four cards and the two tables in the
  // reader's words — each exception's acts and the two heads' links to their pages, the attestations newest first.
  // R2a (stop 5 (d); F10): THE POLICY REPORT'S LINE, for its readers — and every reader of the Audit tab is one: the
  // tab is the auditor seat's (`TAB_RULES.audit`), the report the owner's, an admin's, the mediator seat's and the
  // auditor seat's. The issuer seat, which reads neither, meets the tab as a ghost. No check here that could only ever
  // say yes.
  const reportHref = policyReportPath(operator.slug, asset.assetId);
  const auditTab: AuditTabView | null = !audit
    ? null
    : !audit.tokenised
      ? { tokenised: false, reportHref }
      : {
          tokenised: true,
          reportHref,
          // THE TWO REFERENCES OPEN THE CASE (desk chore 8c, §4; ruling 6.1): the coverage table's and the exceptions'.
          // THE CAP TABLE'S FOOT, THE HOLDERS TAB (desk chore 9, addendum 1, G) — live for the auditor, whose tab this is.
          cards: { capTable: capTableCard(audit, now, href("holders")), supply: supplyCard(audit), coverage: coverageCard(audit, caseOf), evidence: evidenceCard(audit) },
          exceptions: {
            aside: exceptionsAside(audit),
            rows: audit.exceptions.map((x) => ({
              key: x.key,
              ...exceptionCells(x, audit, (act) => exceptionActPath(operator.slug, asset.assetId, x.key, act), caseOf),
            })),
            history: exceptionHistoryLines(audit),
            recordHref: recordExceptionPath(operator.slug, asset.assetId),
          },
          attestations: {
            aside: attestationsAside(attestations.length, attestations[0]?.block ?? null),
            rows: attestations.map((a) => ({ key: a.id, ...attestationCells(a, `${here}/attestations/${a.id}`, audit.decimals) })),
            // NO CURSOR, NO BLOCK TO ATTEST AT (§0.4): the gate's sentence beneath the table, and no link.
            attest: audit.cursor ? { href: attestPath(operator.slug, asset.assetId) } : { refusal: AUDIT_REFUSALS["no-cursor"] },
          },
        };

  return (
    <main className="flex flex-col gap-4">

      {/* THE PAGE'S HEAD (desk chore 3, §5; desk chore 4): the asset's name, the
          Desk's card line beneath it, and for the owner or an admin its
          ancestors as the crumb; none for a seat, whose way in is the menu's. */}
      <PageHeader crumb={crumb} title={asset.name} facts={cardLine(asset)} />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      {/* WHAT THE ACT CAME BACK TO (W1), on whichever tab opened: a seat elsewhere on the asset reads its refusal too. */}
      {message ? <StatusLine>{message}</StatusLine> : null}

      {/* THE TABS ROW AS THE DRAWING (desk chore 5, addendum 3; the brief's
          desk-chore-5-offerings.png, measured): one 1-px neutral-300 rule
          beneath the whole row; every label a block padded 8 px to sit on it;
          the open tab semibold over its 2-px rule, directly above the row's;
          the other live tabs plain text links; a ghost grey; the labels 24 px
          apart. EVERY GHOST STANDS: the drawing has no toggle, and the row is
          the same for every query. */}
      <nav aria-label="Tabs" className="text-sm">
        <ul className="flex flex-wrap gap-6 border-b border-neutral-300">
          {tabs.map((tab) => (
            <li key={tab.id}>
              {tab.live ? (
                <a
                  href={href(tab.id)}
                  aria-current={tab.id === open ? "page" : undefined}
                  className={tab.id === open ? "block border-b-2 border-neutral-900 pb-2 font-semibold" : "block pb-2"}
                >
                  {tabLabel(tab.id, countOf(tab.id))}
                </a>
              ) : (
                // A GHOST IS NOT A LINK: it says why it is not live, and that is all.
                <span className="block pb-2 text-neutral-400">{ghostLabel(tab)}</span>
              )}
            </li>
          ))}
        </ul>
      </nav>

      {open === "overview" && onChain && terms && policy ? (
        <>
          <Banner code={bannerFor(banner, "asset_") ?? pageWide} />
          <OverviewTab
            onChain={onChain}
            terms={terms}
            seats={{
              rows: seats.map((seat) => ({ key: seat.userId, ...seatsCardRow(seat, session.userId) })),
              link: { text: seatsCardLink(holdsOperator), href: seatsPath(operator.slug, asset.assetId) },
              duties: seatsCardDuties(policy.duties),
              warning: dutiesWarningLines(dutiesWarning(policy, seats, session.userId)),
            }}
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
                // A DRAFT'S ACT, ITS OWN PAGE (desk chore 5): the operator's — and since W4 (ruling 6.5) the issuer seat's on its own asset.
                publishHref: writesOwnAsset && offering.status === "draft" ? publishPath(operator.slug, asset.assetId, offering.id) : null,
              }),
            }))}
            newOffering={writesOwnAsset && venues.length > 0 ? newOfferingPath(operator.slug, asset.assetId) : null}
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
      ) : open === "holders" && holders ? (
        // THE HOLDERS TAB (desk chore 9, §0.5): one card, its reading controls, the register as a table — finished on the
        // server (rule 19); the view's order and cut made here from the read, as the file's are (addendum 1, A).
        <HoldersTab view={holdersTabView(holders, holdersState, here)} />
      ) : open === "settlements" ? (
        // THE SETTLEMENTS TAB (desk chore 8a, §3.1; desk chore 8c, §3.1): one card, a table — each case one step away, on a
        // page of its own; the refusal's answers that land here (not refusable, a form naming none, the page-wide two) its banner.
        <>
          <Banner code={bannerFor(banner, "settlement_") ?? pageWide} />
          <SettlementsTab
            aside={mediateAside(queue.openExceptions)}
            rows={queue.rows.map((row) => ({ key: row.settlementId, ...queueCells(row, now, casePath(operator.slug, asset.assetId, row.settlementId), reader) }))}
          />
        </>
      ) : auditTab ? (
        // THE AUDIT TAB (desk chore 8b, §3.4): four cards that state their result, the exceptions and attestations as
        // tables; no form — every auditor's act a page of its own.
        <AuditTab view={auditTab} />
      ) : null}
    </main>
  );
}
