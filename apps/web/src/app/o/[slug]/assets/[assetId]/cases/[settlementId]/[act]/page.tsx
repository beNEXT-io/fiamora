import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { HOLD_HOURS, ownsOrAdministers, readCaseFile, readDeskOperator, resolveAsset } from "@/modules/platform";
import { ActPage } from "../../../../../../_components/act-page";
import { ClearFlash } from "../../../../../../_components/clear-flash";
import { deskAt, entitiesAt, refusalToNull } from "../../../../../../_components/offering-desk";
import { assetPath, caseActOf, casePath, entitiesPath, entityPath } from "../../../../../../_components/operator-form";
import {
  CASE_PAGE_WORDS,
  ISSUER_WORDS,
  actButton,
  actFormAnswerOf,
  actHeading,
  actReasons,
  actRecordRows,
  actSentence,
  owedLines,
} from "../../../../../../_components/words";
import { actOnCase } from "../../../actions";

/**
 * EACH ACT A PAGE OF ITS OWN (SPEC-0005 desk chore 8a, §3.2; the order §3;
 * the charter's §2a rule 2): affirm, refuse, hold and complete, which were
 * forms on the case file — one route, the act in its address.
 *
 * THE CLOSED LIST, BEFORE ANYTHING IS READ (the order §0.2): the act is one of
 * `CASE_ACTS` or the 404, decided after the session — with none there is
 * nobody to refuse — and before the desk is asked for.
 *
 * THE GATE, THE CASE PAGE'S AND THEN THE ACT'S OWN: the desk the slug names;
 * `resolveAsset`; `readCaseFile`, which asks for the mediator seat on this
 * asset and finds the settlement among this asset's own; then the act —
 * affirm, refuse and hold where the file's act is open with it among its acts
 * (refuse and hold alone once the second run refused, I-14), complete where it
 * offers the one control. A decided case that owes nothing has no complete
 * page (§0.2): a stale one posted answers `nothing-owed` on the case page.
 * Anything else is the one 404, the desk's sentence. Decided outside any `try`
 * (Framework traps).
 *
 * THE PAGE (`ActPage`, the publish page's shape): the crumb ending at the case
 * for a mediator who holds the operator — *the case*, its heading's words too
 * long for a crumb — none for a seat holder; the heading; the sentence; *The
 * case* as a record; for complete, what is owed (A6); the form — a reason from
 * the act's own list, the note with its hint, for a hold its hours with their
 * default, their ceiling and the hint that says them (A5) — the one button and
 * *Cancel* back to the case.
 *
 * THE FORM'S OWN TERMS COME BACK HERE (§0.3): not understood, a reason off the
 * act's list, a note owed, the hours out of range, a fault — each in its
 * sentence (`actFormAnswerOf`), then `ClearFlash` takes it back out of the
 * URL. Every success and every other gate's refusal lands on the case page.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers — the form's own terms, read by `actFormAnswerOf`. */
const actSearchParams = z.object({ msg: z.string().optional() });

export default async function CaseActPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; settlementId: string; act: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // BEFORE ANY LOOKUP: with no session there is nobody to refuse.
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, assetId, settlementId, act: named } = await params;
  // THE CLOSED LIST, BEFORE THE DESK IS READ (§0.2): an own member of the four, never a name the prototype lends.
  const act = caseActOf(named);
  if (!act) notFound();

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  const asset = await resolveAsset(desk, assetId).catch(refusalToNull);
  if (!asset) notFound();
  const file = await readCaseFile(desk, asset.assetId, settlementId, session.userId).catch(refusalToNull);
  if (!file) notFound();
  // THE ACT'S OWN GATE: the three where the act is open with this one among them; complete where it is the one control.
  const admitted = act === "complete" ? file.act?.kind === "complete" : file.act?.kind === "open" && file.act.acts.includes(act);
  if (!admitted) notFound();
  if (file.provisional && "unavailable" in file.provisional) {
    logDriverError("platform", "the provisional reading", new Error(file.provisional.cause));
  }

  const holdsOperator = ownsOrAdministers(desk);
  const operator = await readDeskOperator(desk);
  const caseHref = casePath(operator.slug, asset.assetId, file.settlementId);
  // THE CRUMB, for a mediator who holds the operator: the case page's, and the case last.
  const entity = holdsOperator ? (await entitiesAt(desk)).find((row) => row.id === asset.legalEntityId) : undefined;
  if (holdsOperator && !entity) notFound();
  const crumb = entity
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.assetId) },
        { text: CASE_PAGE_WORDS.crumb, href: caseHref },
      ]
    : undefined;

  const query = actSearchParams.safeParse(await searchParams);

  return (
    <ActPage
      crumb={crumb}
      heading={actHeading(act)}
      sentence={actSentence(act)}
      record={{ title: CASE_PAGE_WORDS.cards.theCase, rows: actRecordRows(file) }}
      owed={act === "complete" ? owedLines(file) : undefined}
      banner={actFormAnswerOf(query.success ? query.data.msg : undefined)}
      flash={
        <Suspense fallback={null}>
          <ClearFlash />
        </Suspense>
      }
      form={{
        action: actOnCase,
        hidden: { slug: operator.slug, assetId: asset.assetId, settlementId: file.settlementId, act },
        select:
          act === "complete" ? null : { name: "reasonCode", prompt: CASE_PAGE_WORDS.reason, options: actReasons(act).map((r) => ({ value: r.code, words: r.words })) },
        note: act === "complete" ? null : { name: "note", hint: CASE_PAGE_WORDS.noteHint, required: false, max: 1000 },
        dates: null,
        text: null,
        hours: act === "hold" ? { default: HOLD_HOURS.default, max: HOLD_HOURS.max, hint: CASE_PAGE_WORDS.hoursHint } : null,
        button: actButton(act),
        cancelHref: caseHref,
      }}
    />
  );
}
