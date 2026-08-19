import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { DEFAULT_JURISDICTION, JURISDICTION_PATTERN } from "@/modules/compliance";
import {
  InvalidRequestError,
  LegalEntityConflictError,
  type LegalEntitySummary,
  createLegalEntity,
  getTenantForUser,
} from "@/modules/platform";
import {
  Banner,
  type BannerCode,
  Section,
  bannerFor,
  emptyClass,
  inputClass,
  labelClass,
  submitClass,
} from "./shared";

/**
 * The issuer of record (ADR-0012). First link in beat 3's chain.
 *
 * `verification_status` is displayed, never edited: compliance owns
 * verification truth and platform only projects it (B15). Nothing on this page
 * moves it off `unverified`, which is why it renders as a plain label rather
 * than a control.
 */
export function LegalEntitySection({
  entities,
  msg,
}: {
  entities: LegalEntitySummary[];
  msg: BannerCode | undefined;
}) {
  async function create(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");

    // Derived from the session's membership, never read from the form (A3).
    const owned = await getTenantForUser(actor.userId);
    if (!owned) redirect("/signed-in/issuance?msg=no_tenant");

    const ref = String(formData.get("registrationRef") ?? "").trim();

    let created: boolean;
    try {
      const result = await createLegalEntity({
        tenantId: owned.id,
        actorUserId: actor.userId,
        legalName: String(formData.get("legalName") ?? ""),
        entityKind: String(formData.get("entityKind") ?? ""),
        jurisdiction: String(formData.get("jurisdiction") ?? ""),
        // Absent rather than empty: a natural person has no registration, and
        // "" would be a value the uniqueness rule would try to dedup on.
        ...(ref ? { registrationRef: ref } : {}),
      });
      created = result.created;
    } catch (cause) {
      if (cause instanceof LegalEntityConflictError) {
        redirect("/signed-in/issuance?msg=entity_conflict");
      }
      if (cause instanceof InvalidRequestError) redirect("/signed-in/issuance?msg=entity_invalid");
      logDriverError("platform", "createLegalEntity", cause);
      redirect("/signed-in/issuance?msg=failed");
    }

    redirect(`/signed-in/issuance?msg=${created ? "entity_created" : "entity_exists"}`);
  }

  return (
    <Section
      title="Legal entities"
      hint="The company, fund or person that issues an asset. Verification is recorded by compliance, not here."
    >
      <Banner code={bannerFor(msg, "entity_")} />

      {entities.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {entities.map((entity) => (
            <li
              key={entity.id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded border border-neutral-300 p-3"
            >
              <span className="flex-1 font-medium">{entity.legalName}</span>
              <span className="text-xs text-neutral-600">{entity.entityKind.replace("_", " ")}</span>
              <span className="font-mono text-xs text-neutral-600">
                {entity.jurisdiction}
                {entity.registrationRef ? ` · ${entity.registrationRef}` : ""}
              </span>
              <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">
                {entity.verificationStatus.replace("_", " ")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={emptyClass}>None yet.</p>
      )}

      <form action={create} className="flex flex-col gap-3">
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
        <input
          id="registrationRef"
          name="registrationRef"
          maxLength={100}
          className={`${inputClass} font-mono`}
        />

        <button type="submit" className={submitClass}>
          Record legal entity
        </button>
      </form>
    </Section>
  );
}
