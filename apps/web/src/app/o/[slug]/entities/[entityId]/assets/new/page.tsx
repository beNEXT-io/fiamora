import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { currencyLabel } from "@/modules/ledger";
import { ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../../../../_components/clear-flash";
import { deskAt, entitiesAt } from "../../../../../_components/offering-desk";
import { entitiesPath, entityPath } from "../../../../../_components/operator-form";
import { PageHeader } from "../../../../../_components/page-header";
import {
  Banner,
  bannerFor,
  cancelClass,
  inputClass,
  issuanceSearchParams,
  labelClass,
  submitClass,
} from "../../../../../_components/shared";
import { ISSUER_WORDS } from "../../../../../_components/words";
import { recordAsset } from "./actions";

/**
 * What `createAsset` applies when the form names no currency, stated here so
 * the screen and the module cannot drift apart silently. Not sent as a field —
 * see the note beside it in the form.
 */
const DEFAULT_DENOMINATION = "GBP";

/**
 * AN ASSET'S FORM PAGE (SPEC-0005 desk chore 4, §2): the issuance page's
 * asset form, moved, with THE ISSUER FIXED BY WHERE YOU ARE — the entity in
 * the address, named as text (*Issued by …*) and carried in the hidden
 * `legalEntityId`, never a picker. Name, instrument and total supply as
 * before, the denomination stated; no *code* (the chain's, minted at
 * tokenisation — C9) and no *decimals* (F-2's, pinned at zero). Beneath
 * *Legal entities › the entity*; *Cancel* back to the entity.
 *
 * AN ENTITY THAT IS NOT THIS DESK'S is the one `notFound()`, found among
 * `entitiesAt`'s rows; the action proves it again from the form. A refusal
 * comes back here with its banner, taken out of the URL once shown (P41).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function NewAssetPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; entityId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, entityId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const [operator, entities] = await Promise.all([readDeskOperator(desk), entitiesAt(desk)]);
  const entity = entities.find((row) => row.id === entityId);
  if (!entity) notFound();

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;

  return (
    <main className="flex max-w-xl flex-col gap-4">
      <PageHeader
        crumb={[
          { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
          { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        ]}
        title={ISSUER_WORDS.newAsset}
      />

      <Banner code={bannerFor(msg, "asset_")} />
      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      <p className="text-sm text-neutral-600">
        A class of security an entity has issued. Total supply is how much exists; offerings allocate from it.
      </p>

      <form action={recordAsset} className="flex flex-col gap-3">
        <input type="hidden" name="slug" value={operator.slug} />
        <input type="hidden" name="legalEntityId" value={entity.id} />
        <p className="text-sm">{`${ISSUER_WORDS.issuedBy} ${entity.legalName}`}</p>

        <label htmlFor="assetName" className={labelClass}>
          Asset name
        </label>
        <input id="assetName" name="name" required maxLength={200} className={inputClass} />
        <p className="-mt-1 text-xs text-neutral-500">
          One issuer cannot have two asset classes with the same name — it would make every statement
          that names an asset ambiguous.
        </p>

        <label htmlFor="instrumentType" className={labelClass}>
          Instrument
        </label>
        <select id="instrumentType" name="instrumentType" required defaultValue="equity_share" className={inputClass}>
          <option value="equity_share">Equity share</option>
          <option value="bond_note">Bond / note</option>
          <option value="fund_unit">Fund unit</option>
          <option value="revenue_share">Revenue share</option>
          <option value="other">Other</option>
        </select>

        <label htmlFor="totalSupply" className={labelClass}>
          Total supply (tokens)
        </label>
        <input
          id="totalSupply"
          name="totalSupply"
          required
          inputMode="numeric"
          pattern="[0-9]+"
          className={`${inputClass} font-mono`}
        />

        {/* Stated rather than chosen. The model puts the choice with the
            issuer (ADR-0012), but a picker over currencies the platform
            cannot settle would let someone record an asset whose offerings
            can never be published — so the choosing UI arrives with the first
            non-GBP offerable currency, and until then this says plainly what
            the default is instead of leaving it to be discovered later.

            Text, not a hidden input: the module applies the same default, and
            a field the form never varies is a value pretending to be a
            decision. */}
        <p className="text-xs text-neutral-500">
          {`Denominated in ${DEFAULT_DENOMINATION} (${currencyLabel(DEFAULT_DENOMINATION)})`} — the
          currency every offering of this asset must be priced in.
        </p>

        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            Record asset
          </button>
          <a href={entityPath(operator.slug, entity.id)} className={cancelClass}>
            {ISSUER_WORDS.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}
