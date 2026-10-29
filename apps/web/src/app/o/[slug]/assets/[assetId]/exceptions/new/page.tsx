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
  AUDIT_WORDS,
  ISSUER_WORDS,
  auditActButton,
  auditActHeading,
  auditActSentence,
  auditFormAnswerOf,
  recordSubjects,
} from "../../../../../_components/words";
import { actOnAudit } from "../../actions";

/**
 * RECORDING AN EXCEPTION, A PAGE OF ITS OWN (SPEC-0005 desk chore 8b, §3.5;
 * ruling 6.6): the finding the Audit tab's form recorded — beside the
 * exceptions' dynamic segment, as `offerings/new` sits.
 *
 * THE GATE: the desk; `resolveAsset`; `readAudit`, which asks for the auditor
 * seat on this asset (its refusal the one 404); the asset on chain — a
 * finding needs something on chain to be about (W2 addendum 2, nit (f)).
 * Decided outside any `try` (Framework traps).
 *
 * THE PAGE (`ActPage`, with no record card — the brief gives it none): the
 * crumb for the owner or an admin; the heading and the brief's sentence; the
 * subject, a select over what a finding may be recorded on (W2 ruling 12:
 * this asset's settlements, its holders today by name and key, the asset —
 * `recordSubjects`); the detail, required; *Record* and *Cancel* back to the
 * Audit tab. The form's own answers come back here — not understood, a
 * subject off the list, not a holder, a fault — then `ClearFlash`.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers — the form's own, read by `auditFormAnswerOf`. */
const actSearchParams = z.object({ msg: z.string().optional() });

export default async function RecordExceptionPage({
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
  if (!view || !view.tokenised) notFound();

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

  return (
    <ActPage
      crumb={crumb}
      heading={auditActHeading("record")}
      sentence={auditActSentence("record")}
      record={null}
      banner={auditFormAnswerOf(query.success ? query.data.msg : undefined)}
      flash={
        <Suspense fallback={null}>
          <ClearFlash />
        </Suspense>
      }
      form={{
        action: actOnAudit,
        hidden: { slug: operator.slug, assetId: asset.assetId, act: "record" },
        select: { name: "subject", prompt: AUDIT_WORDS.subject, options: recordSubjects(view).map((s) => ({ value: s.value, words: s.label })) },
        note: { name: "note", hint: AUDIT_WORDS.detail, required: true, max: 2000 },
        dates: null,
        text: null,
        hours: null,
        button: auditActButton("record"),
        cancelHref: assetPath(operator.slug, asset.assetId, "audit"),
      }}
    />
  );
}
