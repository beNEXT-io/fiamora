import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { ownsOrAdministers, policyOf, readCaseFile, readDeskOperator, resolveAsset } from "@/modules/platform";
import { CaseRecordCard, DecisionCard, LegsCard } from "../../../../../_components/case-cards";
import { ClearFlash } from "../../../../../_components/clear-flash";
import { EvidenceBurst } from "../../../../../_components/evidence-cards";
import { deskAt, entitiesAt, refusalToNull } from "../../../../../_components/offering-desk";
import { assetPath, caseActPath, entitiesPath, entityPath, refuseSettlementPath } from "../../../../../_components/operator-form";
import { PageHeader } from "../../../../../_components/page-header";
import { StatusLine } from "../../../../../_components/shared";
import {
  CASE_PAGE_WORDS,
  CASE_WORDS,
  ISSUER_WORDS,
  actMessageOf,
  caseActs,
  caseCardRows,
  caseFactsLine,
  caseHeading,
  decisionCardRows,
  evidenceBurstOf,
  legCells,
} from "../../../../../_components/words";

/**
 * THE CASE, A PAGE OF ITS OWN (SPEC-0005 desk chore 8a, §3.2, §6.1; the
 * charter's M-2): the case file that opened beneath the queue under `?case=`
 * until this chore, one step away from the Settlements table's Settlement cell
 * — an address a person can keep, and the acts taken off the reading page.
 *
 * THE GATE, THE ASSET PAGE'S AND THEN THE CASE FILE'S OWN (§0.1): the session;
 * the desk the slug names; `resolveAsset` — a live seat on THIS asset or the
 * membership; then `readCaseFile`, which asks for the settlements' three
 * readers (desk chore 8c: the operator's owner or an admin, the mediator seat,
 * the auditor seat) from the resolver's seats and finds the settlement among
 * this asset's own (`settlementsOfAsset`, by the asset) — so another asset's
 * settlement, at this operator or another, is nothing here. Anything else is
 * the one 404, the desk's sentence (`not-found.tsx` re-exports it): a
 * stranger, a seat elsewhere, the issuer seat alone, an id that is nobody's
 * or not one. Decided outside any `try` (Framework traps). The auditor reads
 * it read-only by construction: no seat of theirs opens an act.
 *
 * THE HEAD: the crumb for a reader who holds the operator — the asset's
 * ancestors and the asset, every step a link — none for a seat holder, whose
 * way in is the menu's; the heading naming the case for everyone; the facts
 * line beneath it. THE ACT'S ANSWER, by its key (`actMessageOf`) above the
 * cards — every success and every gate's refusal lands here, and since desk
 * chore 8c the operator's refusal of a stranger's settlement too — and
 * `ClearFlash` takes it back out of the URL.
 *
 * FOUR CARDS (§3.2): *The case*, every sentence the case file printed as a row
 * under its key, the key column at `w-40` (A3); *Legs*, a table; *Evidence*,
 * the evidence page's burst table from the one row-maker (§0.4); *The
 * decision*, with the acts the gates admit as links in its head, each to a
 * page of its own (§6.2) — the mediator's by their seat, the operator's
 * *Refuse* on a settlement raised by others awaiting our verdict (desk chore
 * 8c, §0.5). NO FORM: an act is a page of its own (§2a rule 2).
 *
 * R-21'S PROVISIONAL READING, UNAVAILABLE: the cause `platform` returned is
 * logged here, as the asset page logged it while the case file was its (W2
 * addendum 1, ruling 15(a)); the card says so in its own row.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers — the act's, read against its map by `actMessageOf`. */
const caseSearchParams = z.object({ msg: z.string().optional() });

export default async function CasePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; settlementId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // BEFORE ANY LOOKUP: with no session there is nobody to refuse.
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, assetId, settlementId } = await params;

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  const asset = await resolveAsset(desk, assetId).catch(refusalToNull);
  if (!asset) notFound();
  // THE CASE FILE'S OWN GATE: the mediator seat on this asset, the settlement among this asset's own — FOR THIS PERSON (W1).
  const file = await readCaseFile(desk, asset.assetId, settlementId, session.userId).catch(refusalToNull);
  if (!file) notFound();
  if (file.provisional && "unavailable" in file.provisional) {
    logDriverError("platform", "the provisional reading", new Error(file.provisional.cause));
  }

  const holdsOperator = ownsOrAdministers(desk);
  const operator = await readDeskOperator(desk);
  // THE CRUMB, for a mediator who holds the operator: the asset's entity by the schema's own key — the asset page's.
  const entity = holdsOperator ? (await entitiesAt(desk)).find((row) => row.id === asset.legalEntityId) : undefined;
  if (holdsOperator && !entity) notFound();
  const crumb = entity
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.assetId) },
      ]
    : undefined;

  const query = caseSearchParams.safeParse(await searchParams);
  const message = actMessageOf(query.success ? query.data.msg : undefined);
  const burst = evidenceBurstOf(file.evidence);
  // W4 (stop 5; ruling 6.6; addendum 1, H): THE READER'S FACTS FOR THE *DUTIES* ROW — whether they hold the issuer seat
  // here, from the resolver's roles (never a second read of the seats), and the policy in force. The card draws the row
  // only where the act is open; read only for a reader who issues, so nobody else's page reads a policy it never shows.
  const issues = asset.roles.includes("issuer");
  const policy = issues ? await policyOf(desk.tenantId, asset.assetId) : null;
  const duties = policy ? { issues, duties: policy.duties, since: policy.since } : null;

  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={crumb} title={caseHeading(file)} facts={caseFactsLine(file)} />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>
      {message ? <StatusLine>{message}</StatusLine> : null}

      <CaseRecordCard title={CASE_PAGE_WORDS.cards.theCase} rows={caseCardRows(file)} keyWidth="w-40" />
      <LegsCard legs={file.legs.map((leg) => ({ key: String(leg.legId), ...legCells(leg) }))} />
      <EvidenceBurst rows={burst.rows} events={burst.events} title={CASE_PAGE_WORDS.cards.evidence} empty={CASE_WORDS.noEvidence} />
      <DecisionCard
        rows={decisionCardRows(file, duties)}
        acts={caseActs(
          file,
          (act) => caseActPath(operator.slug, asset.assetId, file.settlementId, act),
          // THE OPERATOR'S *REFUSE* (desk chore 8c, §0.5): its page's href for a reader who holds the operator, none otherwise.
          holdsOperator ? refuseSettlementPath(operator.slug, asset.assetId, file.settlementId) : null,
        )}
      />
    </main>
  );
}
