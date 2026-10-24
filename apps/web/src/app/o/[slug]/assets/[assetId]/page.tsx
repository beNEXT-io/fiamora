import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { SEAT_LINK_ROUTE, readSeatLink } from "@/app/_lib/seat-link-cookie";
import { getSession } from "@/auth";
import { ChainSeam, type ChainPanelView } from "@/modules/chain";
import {
  ASSET_TABS,
  type AssetTabId,
  DeskRefusal,
  listAssetOfferings,
  listAssetSeats,
  listAttestations,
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
import { actOnAudit, actOnCase, actOnSeats } from "./actions";
import { AuditTab } from "../../../_components/audit-tab";
import { ChainPanel } from "../../../_components/chain-panel";
import { deskAt } from "../../../_components/offering-desk";
import { PageHeader } from "../../../_components/page-header";
import { MediateTab } from "../../../_components/mediate-tab";
import { issuanceAt } from "../../../_components/operator-form";
import {
  ASSET_WORDS,
  actMessageOf,
  auditAttestations,
  auditLines,
  auditMessageOf,
  openExceptionsLine,
  cardLine,
  caseFileView,
  ghostLabel,
  offeringLine,
  queueRowLine,
  SEAT_WORDS,
  seatLinkMask,
  seatMessageOf,
  seatsOnAssetLine,
  stripInvitationLine,
  stripRevokedLine,
  stripSeatLine,
  yourSeatsLine,
} from "../../../_components/words";

/**
 * An asset's page (SPEC-0005 C1c; charter I-1): its name and card line as
 * its heading (desk chore 3 — no crumb, the menu is the way back), a strip
 * of who holds which seat on it, and three tabs — Issue · Mediate · Audit —
 * each live only where the person holds that seat and a ghost that says *no
 * seat* where they do not; a link hides and shows the ghosts. The Issue tab
 * READS: the card's facts, the chain panel when the asset is tokenised, the
 * asset's offerings, and one link to the issuance page where Tokenize and
 * the offering forms still live. The Mediate tab READS the asset's queue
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
 * NO CLIENT JAVASCRIPT (the house rule its tests enforce): the tabs and the
 * ghost toggle are plain links carrying `?tab=` and `?ghosts=hidden`; the
 * page opens on the first live tab; a ghost asked for by address falls back
 * to it. The words are finished on the server (`_components/words.ts`, rule
 * 19), so only the reader's line crosses to the markup.
 *
 * THE CHAIN PANEL IS FED EXACTLY AS THE ISSUANCE PAGE FEEDS IT —
 * `chainPanelFor({tenantId, assetId}, totalSupply, legalEntityId, orders)`,
 * the orders from `listOrdersForOffering` over this asset's offerings — and
 * only when the Issue tab is open and the asset is tokenised: a read nothing
 * renders is a read that should not run.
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
  tab: z.enum(ASSET_TABS).optional(),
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
  const { tabs, open } = tabsFor(asset.roles, requested);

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

  let panel: ChainPanelView | null = null;
  if (open === "issue" && asset.chain) {
    // THE ORDERS THIS ASSET'S OFFERINGS HAVE PRODUCED, resolved here because
    // `orders` and `offerings` are `platform`'s and the chain seam may not read
    // them — the issuance page's reason, and its shape (PR 7b).
    const pages = await Promise.all(offerings.map((offering) => listOrdersForOffering(desk.tenantId, offering.id)));
    const orderIds = pages.flatMap((page) => page.rows.map((row) => row.id));
    panel = await new ChainSeam().chainPanelFor(
      { tenantId: desk.tenantId, assetId: asset.assetId },
      asset.totalSupply,
      asset.legalEntityId,
      orderIds,
    );
  }

  // The page's own address, and the links that change its view: a tab by
  // name, the ghosts hidden or shown, each carrying the other's state.
  const here = `/o/${encodeURIComponent(operator.slug)}/assets/${asset.assetId}`;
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

      {/* THE PAGE'S HEAD (desk chore 3, §5): the asset's name, the Desk's card
          line beneath it — no crumb: the way back is the menu's, Issuance
          marked for the owner or an admin, the asset's own word for a seat. */}
      <PageHeader title={asset.name} facts={cardLine(asset)} />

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
                  {ASSET_WORDS.tabs[tab.id]}
                </a>
              ) : (
                // A GHOST IS NOT A LINK: it says the seat is not held, and that is all.
                <span className="text-neutral-400">{ghostLabel(tab.id)}</span>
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

      {open === null ? (
        <p className="text-sm">{ASSET_WORDS.noSeatOnAsset}</p>
      ) : open === "issue" ? (
        <section aria-label="Issue" className="flex flex-col gap-3 text-sm">
          <p className="text-neutral-600">{cardLine(asset)}</p>
          {panel ? <ChainPanel panel={panel} /> : null}
          {offerings.length > 0 ? (
            <>
              <h2 className="text-lg font-semibold tracking-tight">{ASSET_WORDS.offerings}</h2>
              <ul className="flex flex-col gap-1">
                {offerings.map((offering) => (
                  <li key={offering.id}>
                    {/* A LIVE OFFERING IS A LINK TO ITS ORDERS (desk chore 1, addendum 1
                        item 9): the issuer seat's way to the page that admits it. A
                        draft has none, so its line is not a link to an empty page. */}
                    {offering.status === "draft" ? (
                      offeringLine(offering)
                    ) : (
                      <a
                        href={`/o/${encodeURIComponent(operator.slug)}/offerings/${offering.id}`}
                        className="underline underline-offset-4"
                      >
                        {offeringLine(offering)}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{`${ASSET_WORDS.offerings}: ${ASSET_WORDS.noOfferings}`}</p>
          )}
          {/* THE ONE LINK TO WHERE THE WRITES STILL LIVE — inside the desk, and for
              the operator's owner or an admin only (desk chore 1, addendum 1 item 9):
              the issuance page refuses a seat, so a seat is not offered the link.
              Moving the writes here is R3's bite. */}
          {holdsOperator ? (
            <p>
              <a href={issuanceAt(operator.slug)} className="underline underline-offset-4">
                {ASSET_WORDS.issuance}
              </a>
            </p>
          ) : null}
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
