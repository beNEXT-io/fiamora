import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { ownsOrAdministers, readAudit, readDeskOperator, resolveAsset } from "@/modules/platform";
import { ActPage } from "../../../../../../_components/act-page";
import { ClearFlash } from "../../../../../../_components/clear-flash";
import { deskAt, entitiesAt, refusalToNull } from "../../../../../../_components/offering-desk";
import { assetPath, auditActOf, entitiesPath, entityPath } from "../../../../../../_components/operator-form";
import {
  ACTS_BY_STATUS,
  AUDIT_CARD_WORDS,
  AUDIT_WORDS,
  ISSUER_WORDS,
  auditActButton,
  auditActHeading,
  auditActSentence,
  auditFormAnswerOf,
  exceptionRecordRows,
  heldRecordRows,
} from "../../../../../../_components/words";
import { actOnAudit } from "../../../actions";

/**
 * AN EXCEPTION'S ACT, A PAGE OF ITS OWN (SPEC-0005 desk chore 8b, §3.5; the
 * order §0.5, §3; ruling 6.6): explain, close or reopen, which were forms on
 * the Audit tab — one route, the key and the act in its address.
 *
 * THE CLOSED LIST, BEFORE ANYTHING IS READ (§0.5): the act is one of
 * `EXCEPTION_ACTS` or the 404, decided after the session — with none there is
 * nobody to refuse — and before the desk is asked for.
 *
 * THE KEY, DECODED ONCE (the order §10.2): Next 15.5 hands a page its params
 * encoded — the matcher decodes the segment and `getDynamicParam` encodes it
 * again — so `exceptionKey`'s colons arrive as `%3A` however the address
 * spelled them. Decoded inside a `try`; a key that does not decode is the 404,
 * also before the desk is asked for.
 *
 * THE GATE: the desk the slug names; `resolveAsset`; `readAudit`, which asks
 * for the auditor seat on this asset (its refusal the one 404); the asset on
 * chain; then the act's own — the key among the exceptions this read raises,
 * or among the rows the history holds on keys it no longer raises, the
 * newest row ruling (addendum 1, §B: `setExceptionStatus`'s own rule); and
 * the act among `ACTS_BY_STATUS[status]`, the list the Exceptions table draws
 * its links from. A key the read neither raises nor holds — another asset's,
 * however it is spelled — is the 404. Decided outside any `try` (Framework
 * traps).
 *
 * THE PAGE (`ActPage`): the crumb to the asset for the owner or an admin who
 * holds the seat, none for a seat holder; the heading; the sentence; the
 * exception's record; the note, required; the button and *Cancel* back to
 * the Audit tab. The form's own answers come back here (`auditFormAnswerOf`),
 * then `ClearFlash` takes them out of the URL.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers — the form's own, read by `auditFormAnswerOf`. */
const actSearchParams = z.object({ msg: z.string().optional() });

export default async function ExceptionActPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; key: string; act: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // BEFORE ANY LOOKUP: with no session there is nobody to refuse.
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, assetId, key: encoded, act: named } = await params;
  // THE CLOSED LIST, BEFORE THE DESK IS READ: an own member of the three, never a name the prototype lends.
  const act = auditActOf(named);
  if (!act) notFound();
  // DECODED ONCE: a malformed escape is no key.
  let key: string | null;
  try {
    key = decodeURIComponent(encoded);
  } catch {
    key = null;
  }
  if (key === null) notFound();

  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  const asset = await resolveAsset(desk, assetId).catch(refusalToNull);
  if (!asset) notFound();
  // THE AUDITOR SEAT ON THIS ASSET: `readAudit`'s own refusal is the one 404; and the asset on chain.
  const view = await readAudit(desk, asset.assetId).catch(refusalToNull);
  if (!view || !view.tokenised) notFound();
  // THE KEY AMONG THE RAISED, OR THE HELD — the newest row ruling a held key; and the act among its status's.
  const raised = view.exceptions.find((x) => x.key === key);
  const held = raised ? [] : view.exceptionHistory.filter((row) => row.key === key);
  const status = raised ? raised.status : held[0]?.status;
  if (!status) notFound();
  if (!(ACTS_BY_STATUS[status] as readonly string[]).includes(act)) notFound();

  const holdsOperator = ownsOrAdministers(desk);
  const operator = await readDeskOperator(desk);
  // THE CRUMB, for the owner or an admin: the asset's ancestors and the asset (the Tokenize page's).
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
      heading={auditActHeading(act)}
      sentence={auditActSentence(act)}
      record={{ title: AUDIT_CARD_WORDS.theException, rows: raised ? exceptionRecordRows(raised, view) : heldRecordRows(held, view) }}
      banner={auditFormAnswerOf(query.success ? query.data.msg : undefined)}
      flash={
        <Suspense fallback={null}>
          <ClearFlash />
        </Suspense>
      }
      form={{
        action: actOnAudit,
        hidden: { slug: operator.slug, assetId: asset.assetId, act, key },
        select: null,
        note: { name: "note", hint: AUDIT_WORDS.note, required: true, max: 2000 },
        dates: null,
        text: null,
        hours: null,
        button: auditActButton(act),
        cancelHref: assetPath(operator.slug, asset.assetId, "audit"),
      }}
    />
  );
}
