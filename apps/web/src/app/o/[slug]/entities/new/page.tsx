import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { DEFAULT_JURISDICTION, JURISDICTION_PATTERN } from "@/modules/compliance";
import { ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../../_components/clear-flash";
import { deskAt } from "../../../_components/offering-desk";
import { entitiesPath } from "../../../_components/operator-form";
import { PageHeader } from "../../../_components/page-header";
import {
  Banner,
  bannerFor,
  cancelClass,
  inputClass,
  issuanceSearchParams,
  labelClass,
  submitClass,
} from "../../../_components/shared";
import { ISSUER_WORDS } from "../../../_components/words";
import { recordEntity } from "./actions";

/**
 * THE LEGAL ENTITY'S FORM PAGE (SPEC-0005 desk chore 4, §2): the issuance
 * page's entity form, moved whole — the four fields in one column, *Record
 * legal entity*, and *Cancel* back to the list — beneath *Legal entities* in
 * the crumb, for the owner or an admin.
 *
 * THE OPERATOR TRAVELS IN THE HIDDEN FIELD, as on every desk form, and the
 * action proves it again from the form (`operatorFrom`). A refusal comes
 * back here with its banner — the entity's own codes, and the page-wide
 * `no_tenant` and `failed` — taken out of the URL once shown (P41).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function NewEntityPage({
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

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;
  const operator = await readDeskOperator(desk);

  return (
    <main className="flex max-w-xl flex-col gap-4">
      <PageHeader crumb={[{ text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) }]} title={ISSUER_WORDS.newEntity} />

      <Banner code={bannerFor(msg, "entity_")} />
      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      <p className="text-sm text-neutral-600">
        The company, fund or person that issues an asset. Verification is recorded by compliance, not here.
      </p>

      <form action={recordEntity} className="flex flex-col gap-3">
        <input type="hidden" name="slug" value={operator.slug} />
        <label htmlFor="legalName" className={labelClass}>
          Legal name
        </label>
        <input id="legalName" name="legalName" required maxLength={200} className={inputClass} />

        <label htmlFor="entityKind" className={labelClass}>
          Kind
        </label>
        <select id="entityKind" name="entityKind" required defaultValue="company" className={inputClass}>
          <option value="company">Company</option>
          <option value="fund">Fund</option>
          <option value="trust">Trust</option>
          <option value="partnership">Partnership</option>
          <option value="public_body">Public body</option>
          <option value="natural_person">Natural person</option>
        </select>

        <label htmlFor="jurisdiction" className={labelClass}>
          Jurisdiction
        </label>
        <input
          id="jurisdiction"
          name="jurisdiction"
          required
          maxLength={2}
          // Derived, never restated. The browser check and the server check are
          // then the same rule by construction rather than by anyone
          // remembering to change two places (workflow rule 9).
          pattern={JURISDICTION_PATTERN}
          defaultValue={DEFAULT_JURISDICTION}
          className={`${inputClass} w-24 font-mono uppercase`}
        />
        <p className="-mt-1 text-xs text-neutral-500">
          Two-letter country code. A registration number is only unique within the register that
          issued it, so this is part of the entity&rsquo;s identity.
        </p>

        <label htmlFor="registrationRef" className={labelClass}>
          Registration number <span className="text-neutral-400">(leave blank for a person)</span>
        </label>
        <input id="registrationRef" name="registrationRef" maxLength={100} className={`${inputClass} font-mono`} />

        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            Record legal entity
          </button>
          <a href={entitiesPath(operator.slug)} className={cancelClass}>
            {ISSUER_WORDS.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}
