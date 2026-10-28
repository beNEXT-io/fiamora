import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { ownsOrAdministers, readAudit, readDeskOperator, resolveAsset } from "@/modules/platform";
import { ActPage } from "../../../../../_components/act-page";
import { ClearFlash } from "../../../../../_components/clear-flash";
import { deskAt, entitiesAt, refusalToNull } from "../../../../../_components/offering-desk";
import { assetPath, entitiesPath, entityPath } from "../../../../../_components/operator-form";
import {
  AUDIT_CARD_WORDS,
  AUDIT_WORDS,
  ISSUER_WORDS,
  attestDefaults,
  attestRecordRows,
  auditActButton,
  auditActHeading,
  auditActSentence,
  auditFormAnswerOf,
} from "../../../../../_components/words";
import { actOnAudit } from "../../actions";

/**
 * ATTESTING, A PAGE OF ITS OWN (SPEC-0005 desk chore 8b, §3.5; ruling 6.6 —
 * the drawing's inline form yielding to the charter's rule 2): beside the
 * attestations' files, whose route is the GET beneath `[attestationId]`.
 *
 * THE GATE: the desk; `resolveAsset`; `readAudit`, which asks for the auditor
 * seat on this asset (its refusal the one 404); the asset on chain; and a
 * cursor — with none there is no block to attest at, the page is the 404,
 * and the Attestations card says why. Decided outside any `try`.
 *
 * THE PAGE (`ActPage`): the crumb for the owner or an admin; the heading and
 * the brief's sentence; the record — the cursor it attests at and the four
 * checks' results, each card's aside in its tone (`attestRecordRows`); the
 * period's two dates with their defaults, the burst's day to today
 * (`attestDefaults`, §0.7 — one function, the page's and the tests'); the
 * finding, required; *Attest* and *Cancel* back to the Audit tab. The form's
 * own answers come back here — not understood, the period out of order, a
 * finding missing, a fault — then `ClearFlash`.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers — the form's own, read by `auditFormAnswerOf`. */
const actSearchParams = z.object({ msg: z.string().optional() });

export default async function AttestPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, assetId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  const asset = await resolveAsset(desk, assetId).catch(refusalToNull);
  if (!asset) notFound();
  const view = await readAudit(desk, asset.assetId).catch(refusalToNull);
  // NO CURSOR, NO BLOCK TO ATTEST AT: the 404, and the card says why (§0.4).
  if (!view || !view.tokenised || !view.cursor) notFound();

  const holdsOperator = ownsOrAdministers(desk);
  const operator = await readDeskOperator(desk);
  const entity = holdsOperator ? (await entitiesAt(desk)).find((row) => row.id === asset.legalEntityId) : undefined;
  if (holdsOperator && !entity) notFound();
  const crumb = entity
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.assetId) },
      ]
    : undefined;
  const query = actSearchParams.safeParse(await searchParams);
  const now = new Date();
  const period = attestDefaults(view, now);

  return (
    <ActPage
      crumb={crumb}
      heading={auditActHeading("attest")}
      sentence={auditActSentence("attest")}
      record={{ title: AUDIT_CARD_WORDS.theChecks, rows: attestRecordRows(view, now) }}
      banner={auditFormAnswerOf(query.success ? query.data.msg : undefined)}
      flash={
        <Suspense fallback={null}>
          <ClearFlash />
        </Suspense>
      }
      form={{
        action: actOnAudit,
        hidden: { slug: operator.slug, assetId: asset.assetId, act: "attest" },
        select: null,
        note: null,
        dates: { from: { name: "periodFrom", label: AUDIT_WORDS.from, value: period.from }, to: { name: "periodTo", label: AUDIT_WORDS.to, value: period.to } },
        text: { name: "finding", hint: AUDIT_WORDS.finding, max: 4000 },
        hours: null,
        button: auditActButton("attest"),
        cancelHref: assetPath(operator.slug, asset.assetId, "audit"),
      }}
    />
  );
}
