import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../_components/offering-desk";
import { entityPath, newEntityPath } from "../../_components/operator-form";
import { PageHeader } from "../../_components/page-header";
import { Pill } from "../../_components/pill";
import { Banner, actionClass, bannerFor, cardClass, emptyClass, issuanceSearchParams } from "../../_components/shared";
import { ISSUER_WORDS, entityKind, entityRegister, entityStatus } from "../../_components/words";

/**
 * THE LEGAL ENTITIES — the first word of the tree under ISSUANCE (SPEC-0005
 * desk chore 4, §2): the operator's issuers of record (ADR-0012), each a row
 * and a link to its page, for the owner or an admin. Moved here from the
 * issuance page's first section, its rows as that section drew them, with
 * the count of each entity's assets beside them; its form is a page of its
 * own (`/entities/new`), opened from this page's head.
 *
 * THE GATE IS THE ISSUANCE PAGE'S, MOVED: `deskAt`, then `ownsOrAdministers`,
 * decided outside any `try` (`notFound()` works by throwing), and the
 * segment's `not-found.tsx` says the one sentence. The two reads are the
 * shell's own (`entitiesAt`, `assetsAt` — one read of each per request).
 *
 * WHAT LANDS HERE: the entity form's success (`entity_created`,
 * `entity_exists`), and the refusals of a form posted for an entity or an
 * asset that is not this desk's — `asset_unknown_entity` from the asset form,
 * `offering_unknown_asset` from the offering's, `asset_tokenize_unknown`
 * from Tokenize: its own page could only say the page is not here.
 * `ClearFlash` takes the code back out of the URL once shown (P41).
 *
 * The verification status is compliance's (B15): shown as the plain label it
 * is, never a control.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function EntitiesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  // Parsed, not indexed: `?msg=__proto__` must parse to nothing (the issuance page's lesson).
  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;

  const [operator, entities, assets] = await Promise.all([readDeskOperator(desk), entitiesAt(desk), assetsAt(desk)]);
  const assetCount = (entityId: string) => assets.filter((asset) => asset.legalEntityId === entityId).length;

  return (
    <main className="flex flex-col gap-4">
      <PageHeader
        title={ISSUER_WORDS.legalEntities}
        actions={
          <a href={newEntityPath(operator.slug)} className={actionClass}>
            {ISSUER_WORDS.newEntity}
          </a>
        }
      />

      <Banner code={bannerFor(msg, "entity_")} />
      {msg === "asset_unknown_entity" || msg === "offering_unknown_asset" || msg === "asset_tokenize_unknown" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      {entities.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {entities.map((entity) => (
            // AN ENTRY AT THE CARD'S ONE MEASURE (desk chore 7, R-35; the architect's ruling, relayed by the founder): a record per entity, as the library's
            // entries are — its line kept as a row inside the card.
            <li key={entity.id} className={cardClass}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <a href={entityPath(operator.slug, entity.id)} className="flex-1 font-medium underline underline-offset-4">
                  {entity.legalName}
                </a>
                <span className="text-xs text-neutral-600">{entityKind(entity)}</span>
                <span className="font-mono text-xs text-neutral-600">{entityRegister(entity)}</span>
                <span className="text-xs text-neutral-600">{`${ISSUER_WORDS.assets} · ${assetCount(entity.id)}`}</span>
                <Pill word={entityStatus(entity)} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={emptyClass}>None yet.</p>
      )}
    </main>
  );
}
