import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { readFormDraft } from "@/app/_lib/form-draft-cookie";
import {
  DUTIES,
  REASON_FLOOR,
  REFERRAL_GROUNDS,
  type ReferralSetting,
  ownsOrAdministers,
  policyOf,
  readDeskOperator,
  tokenExponentOf,
  typedTokenAmount,
} from "@/modules/platform";
import { ClearFlash } from "../../../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../../../_components/offering-desk";
import { assetPath, entitiesPath, entityPath, groundField, seatsPath } from "../../../../../_components/operator-form";
import { PageHeader } from "../../../../../_components/page-header";
import { StatusLine, cancelClass, inputClass, labelClass, submitClass } from "../../../../../_components/shared";
import { ISSUER_WORDS, POLICY_KEEPS_DRAFT, POLICY_WORDS, REFERRAL_WORDS, SEAT_WORDS, policyFacts, policyMessageOf } from "../../../../../_components/words";
import { recordAssetPolicy } from "../../actions";

/**
 * *CHANGE THE POLICY* (SPEC-0005 W4, ruling 6.4; the brief §3.2 — R2a, stop 2 (b); drawing 2) — the policy's form, a
 * page of its own beneath the seats page: both keys of one record, one reason, one version.
 *
 * THE GATE, THE REVOKE PAGE'S: the session; the desk the slug names, for its owner or an admin alone; the asset among
 * the desk's (`assetsAt`), its entity for the crumb. Anything else is the one 404 with the operator's own pages'
 * sentence (`not-found.tsx`): a seat holder — the issuer seat and the mediator seat among them, since the policy
 * governs them — a plain member, a stranger, another operator's asset, an id that is nobody's or not one. Decided
 * outside any `try`.
 *
 * THE HEAD: the crumb *Legal entities › ⟨entity⟩ › ⟨asset⟩ › Seats*; the heading; the facts line, the policy in force
 * — *In force: duties: permit with warning · referral: the offering decides · v1 · the default · ⟨clock⟩* — which
 * stays: nothing stands beneath it to say the same (addendum 3).
 *
 * THE FORM, TWO COLUMNS (drawing 2; addendum 2, B — the founder's words): on the left the duties' two words, each bold
 * before its sentence; on the right *Referral — who decides a subscription*, four levels numbered as the charter
 * counts them, each *Level ⟨n⟩ · ⟨name⟩* bold before its meaning: *A person decides*, *The offering decides* (the
 * default), *Conditions decide* with its four boxes beneath — a first-time counterparty; above ⟨N⟩ units; a sample,
 * one in every ⟨N⟩ subscriptions; an open finding by an auditor — and *An agent decides* (level 3, R2b), drawn like the
 * others. THE FOUR BOXES SERVE LEVEL 3 AS WELL: they stay under level 2, and at level 3 what they refer the agent
 * decides first (0070's CHECK asks for one under either, and the act refuses neither without one). Whatever the level,
 * an offering that requires a mediator refers every subscription (the issuer's floor, addendum 2, A). What is in force checked and filled; beneath, one reason, *Record policy*, and *Cancel* back to the
 * seats page. No script: a number beside an unticked box is the act's to ignore, a ticked box without its number the
 * act's to refuse.
 *
 * POSTED: `recordAssetPolicy`, unbound, the form's hidden fields its own — never closed over (the bound-action trap).
 * A refusal comes back HERE with its sentence and, after the reason's floor, the grounds or a fault, the
 * form holding what was typed (R1c's draft, read back only for this asset); success lands on the seats page with the
 * version recorded.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers. */
const policySearchParams = z.object({ msg: z.string().optional() });

/** The settings drawn above the grounds' boxes, and the one drawn beneath them (drawing 2). */
const ABOVE_THE_GROUNDS: readonly ReferralSetting[] = ["every", "offering", "grounds"];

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
  const [current, exponent] = await Promise.all([policyOf(desk.tenantId, asset.id), tokenExponentOf(desk.tenantId, asset.id)]);
  const query = policySearchParams.safeParse(await searchParams);
  const message = policyMessageOf(query.success ? query.data.msg : undefined);
  // WHAT WAS TYPED, after a refusal that keeps it, and only for this asset — a fresh visit opens on what is in force.
  const held = message !== null && POLICY_KEEPS_DRAFT.includes(message) ? await readFormDraft("policy") : null;
  const draft = held !== null && held.assetId === asset.id ? held : null;
  const seats = seatsPath(operator.slug, asset.id);

  const duties = draft?.duties ?? current.duties;
  const setting = draft?.referral ?? current.referral.setting;
  const ticked: readonly string[] = draft ? (draft.grounds ?? "").split(" ") : current.referral.grounds;
  const threshold = draft ? (draft.threshold ?? "") : current.referral.threshold === null ? "" : (typedTokenAmount(current.referral.threshold, exponent) ?? "");
  const sample = draft ? (draft.sample ?? "") : current.referral.sample === null ? "" : String(current.referral.sample);

  /** A radio's sentence: its lead bold, then what it means (addendum 2, B; the console's act pages, commit 5) — in the label's own colour. */
  const led = (sentence: { strong: string; rest: string }) => (
    <span>
      <strong className="font-semibold">{sentence.strong}</strong>
      {sentence.rest}
    </span>
  );

  /** One setting's radio, its sentence beside it — the one chosen checked. */
  const settingRadio = (value: ReferralSetting) => (
    <label key={value} className="flex items-start gap-2">
      <input type="radio" name="referral" value={value} required defaultChecked={value === setting} className="mt-1" />
      {led(REFERRAL_WORDS.sentence[value])}
    </label>
  );

  return (
    <main className="flex flex-col gap-4">
      <PageHeader
        crumb={[
          { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
          { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
          { text: asset.name, href: assetPath(operator.slug, asset.id) },
          { text: SEAT_WORDS.seats, href: seats },
        ]}
        title={POLICY_WORDS.heading}
        facts={policyFacts(current)}
      />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>
      {message ? <StatusLine>{POLICY_WORDS[message]}</StatusLine> : null}

      {/* THE ACT'S ROW, `ActPage`'s shape (`width.test.ts`): the two columns and the reason each a full line of it, the
          button and *Cancel* side by side. EVERY VALUE FROM THE PAGE, never closed over — the action is unbound. */}
      <form action={recordAssetPolicy} className="flex flex-wrap items-center gap-4 text-sm">
        <input type="hidden" name="slug" value={operator.slug} />
        <input type="hidden" name="assetId" value={asset.id} />
        {/* `basedOn`, the version this page shows: a press after someone else recorded is refused, never obeyed. */}
        <input type="hidden" name="basedOn" value={String(current.version)} />
        <div className="grid w-full gap-6 md:grid-cols-2">
          <fieldset className="flex flex-col gap-2">
            <legend className={`${labelClass} mb-2`}>{POLICY_WORDS.dutiesLegend}</legend>
            {DUTIES.map((word) => (
              <label key={word} className="flex items-start gap-2">
                <input type="radio" name="duties" value={word} required defaultChecked={word === duties} className="mt-1" />
                {led(word === "permit" ? POLICY_WORDS.permitSentence : POLICY_WORDS.forbidSentence)}
              </label>
            ))}
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className={`${labelClass} mb-2`}>{REFERRAL_WORDS.legend}</legend>
            {ABOVE_THE_GROUNDS.map((value) => settingRadio(value))}
            {/* THE GROUNDS' BOXES, each by its own name (`groundField`) — the act reads them under the grounds' settings alone. */}
            <div className="ml-6 flex flex-col gap-2">
              {REFERRAL_GROUNDS.map((ground) => (
                // A GROUND WITH A NUMBER wraps around its field; one without keeps its words beside its box, as a radio's do.
                <label key={ground} className={ground === "threshold" || ground === "sample" ? "flex flex-wrap items-center gap-2" : "flex items-start gap-2"}>
                  <input
                    type="checkbox"
                    name={groundField(ground)}
                    defaultChecked={ticked.includes(ground)}
                    className={ground === "threshold" || ground === "sample" ? undefined : "mt-1"}
                  />
                  {ground === "first-time" ? <span>{REFERRAL_WORDS.firstTimeBox}</span> : null}
                  {ground === "threshold" ? (
                    <>
                      <span>{REFERRAL_WORDS.above}</span>
                      <input
                        name="threshold"
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        defaultValue={threshold}
                        aria-label={REFERRAL_WORDS.thresholdField}
                        className={`${inputClass} w-32`}
                      />
                      <span>{REFERRAL_WORDS.units}</span>
                    </>
                  ) : null}
                  {ground === "sample" ? (
                    <>
                      <span>{REFERRAL_WORDS.sampleBox}</span>
                      <input
                        name="sample"
                        type="number"
                        min={2}
                        step={1}
                        inputMode="numeric"
                        defaultValue={sample}
                        aria-label={REFERRAL_WORDS.sampleField}
                        className={`${inputClass} w-24`}
                      />
                      <span>{REFERRAL_WORDS.sampleBoxTail}</span>
                    </>
                  ) : null}
                  {ground === "exception" ? <span>{REFERRAL_WORDS.exception}</span> : null}
                </label>
              ))}
            </div>
            {/* THE AGENT (R2b), drawn like the others, beneath the boxes it shares with level 2 (drawing 2). */}
            {settingRadio("agent")}
          </fieldset>
        </div>
        <label className="flex w-full flex-col gap-1">
          <span className={labelClass}>{POLICY_WORDS.reason}</span>
          {/* THE REASON'S FLOOR AS A COURTESY (desk chore 10, ruling 3.4): the platform's own number, and the platform the gate. */}
          <textarea
            name="reason"
            required
            minLength={REASON_FLOOR}
            maxLength={1000}
            rows={3}
            aria-label={POLICY_WORDS.reasonPlaceholder}
            placeholder={POLICY_WORDS.reasonPlaceholder}
            defaultValue={draft?.reason ?? ""}
            className={`${inputClass} w-full`}
          />
          <span className="text-xs text-neutral-600">{POLICY_WORDS.reasonHelper}</span>
        </label>
        <button type="submit" className={submitClass}>
          {POLICY_WORDS.button}
        </button>
        <a href={seats} className={cancelClass}>
          {ISSUER_WORDS.cancel}
        </a>
      </form>
    </main>
  );
}
