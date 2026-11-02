import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { DUTIES, REASON_FLOOR, ownsOrAdministers, policyOf, readDeskOperator } from "@/modules/platform";
import { ActPage } from "../../../../../_components/act-page";
import { ClearFlash } from "../../../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../../../_components/offering-desk";
import { assetPath, entitiesPath, entityPath, seatsPath } from "../../../../../_components/operator-form";
import { ISSUER_WORDS, POLICY_WORDS, SEAT_WORDS, policyHead, policyMessageOf } from "../../../../../_components/words";
import { recordAssetPolicy } from "../../actions";

/**
 * *CHANGE THE DUTIES POLICY* (SPEC-0005 W4, ruling 6.4; the brief §3.2) — the
 * policy's form, a page of its own beneath the seats page, in `ActPage`'s shape.
 *
 * THE GATE, THE REVOKE PAGE'S: the session; the desk the slug names, for its
 * owner or an admin alone; the asset among the desk's (`assetsAt`), its entity
 * for the crumb. Anything else is the one 404 with the operator's own pages'
 * sentence (`not-found.tsx`): a seat holder — the issuer seat and the mediator
 * seat among them, since the policy governs them — a plain member, a stranger,
 * another operator's asset, an id that is nobody's or not one. Decided outside
 * any `try`.
 *
 * THE HEAD: the crumb *Legal entities › ⟨entity⟩ › ⟨asset⟩ › Seats*; the
 * heading; the facts line the policy in force — *permit with warning · v1 ·
 * the default*. THE FORM: the two words, each with its sentence, the one in
 * force checked; a reason, required; *Record policy*, and *Cancel* back to the
 * seats page.
 *
 * POSTED: `recordAssetPolicy`, unbound, the form's hidden fields its own. A
 * refusal of the form — a blank reason, a word that is neither, a version
 * recorded by someone else since this page was drawn (`basedOn`, the version
 * shown, hidden), a fault — comes back HERE with its sentence; success lands
 * on the seats page with the version recorded.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers. */
const policySearchParams = z.object({ msg: z.string().optional() });

export default async function PolicyPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug, assetId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const [operator, assets, entities] = await Promise.all([readDeskOperator(desk), assetsAt(desk), entitiesAt(desk)]);
  const asset = assets.find((row) => row.id === assetId);
  if (!asset) notFound();
  const entity = entities.find((row) => row.id === asset.legalEntityId);
  // A SAME-TENANT KEY: an asset's entity is always there — and if it ever is not, the one sentence, never a 500.
  if (!entity) notFound();

  // THE POLICY IN FORCE — an asset without one is a broken row, and the page fails loudly (addendum 1, A).
  const current = await policyOf(desk.tenantId, asset.id);
  const query = policySearchParams.safeParse(await searchParams);
  const message = policyMessageOf(query.success ? query.data.msg : undefined);
  const seats = seatsPath(operator.slug, asset.id);

  return (
    <ActPage
      crumb={[
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.id) },
        { text: SEAT_WORDS.seats, href: seats },
      ]}
      heading={POLICY_WORDS.heading}
      sentence={policyHead(current)}
      record={null}
      banner={message ? POLICY_WORDS[message] : null}
      flash={
        <Suspense fallback={null}>
          <ClearFlash />
        </Suspense>
      }
      form={{
        action: recordAssetPolicy,
        // `basedOn`, the version this page shows: a press after someone else recorded is refused, never obeyed.
        hidden: { slug: operator.slug, assetId: asset.id, basedOn: String(current.version) },
        radios: {
          name: "duties",
          options: DUTIES.map((duties) => ({
            value: duties,
            sentence: duties === "permit" ? POLICY_WORDS.permitSentence : POLICY_WORDS.forbidSentence,
            checked: duties === current.duties,
          })),
        },
        select: null,
        note: null,
        dates: null,
        // THE REASON'S FLOOR AS A COURTESY (desk chore 10, ruling 3.4): the platform's own number, and the platform the gate.
        text: { name: "reason", hint: POLICY_WORDS.reasonPlaceholder, max: 1000, min: REASON_FLOOR },
        hours: null,
        button: POLICY_WORDS.button,
        cancelHref: seats,
      }}
    />
  );
}
