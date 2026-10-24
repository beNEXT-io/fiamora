import { Blocked, choiceOf, emptyClass } from "./shared";
import { ASSET_WORDS, ISSUER_WORDS } from "./words";

/** The publish form's facts on a draft: the act, the operator, the asset, and the versions on the shelf. */
export interface PublishView {
  action: (formData: FormData) => Promise<void>;
  slug: string;
  assetId: string;
  /** The AVAILABLE versions only: an archived one is not choosable (ADR-0016). */
  rulesets: readonly { version: string; label: string | null }[];
}

/** One offering's row, its words finished on the server. */
export interface OfferingRowView {
  id: string;
  /** The status, as the pill says it. */
  status: string;
  draft: boolean;
  name: string;
  /** Its orders' page beneath the asset — a live one's; a draft has no orders, so no link. */
  href: string | null;
  /** `offeringRowLine`: marketplace · price × tokens · pinned version · the requirement. */
  line: string;
}

/**
 * THE OFFERINGS TAB (SPEC-0005 desk chore 4, §3) — the owner's, an admin's or
 * the issuer seat's. One row per offering of this asset: the status pill, the
 * name (a link to its orders beneath the asset, for a live one), and the line
 * — the marketplace, price × tokens, the pinned version, the requirement as
 * published (W1).
 *
 * THE WRITES ARE A HOLDER OF THE OPERATOR'S (the brief §6.5): on a draft the
 * publish form — the ruleset, the mediator requirement and its reason, as
 * the issuance page had it, plus the asset beside the offering so the answer
 * lands back here — and *New offering*, the form's own page beneath the
 * asset. The issuer seat reads; it does not write (W4's question). Where
 * a write cannot happen yet, the sentence that says what comes first, with
 * the way to it.
 */
export function OfferingsTab({
  rows,
  publish,
  newOffering,
  compileFirst,
  marketplaceFirst,
}: {
  rows: readonly OfferingRowView[];
  /** The publish form's facts — a holder of the operator's; null for a seat. */
  publish: PublishView | null;
  /** *New offering*'s page — a holder's, where a marketplace exists to make it on. */
  newOffering: string | null;
  /** The compiler's page, where a draft waits and nothing is on the shelf to pin. */
  compileFirst: string | null;
  /** The marketplace's form page, where none exists yet. */
  marketplaceFirst: string | null;
}) {
  const choice = publish ? choiceOf(publish.rulesets.length, "Select a ruleset…") : null;
  return (
    <section aria-label={ASSET_WORDS.tabs.offerings} className="flex flex-col gap-3 text-sm">
      {rows.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded border border-neutral-300 p-3">
              <span
                className={
                  row.draft
                    ? "rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600"
                    : "rounded bg-neutral-900 px-2 py-0.5 text-xs text-white"
                }
              >
                {row.status}
              </span>
              {row.href ? (
                <a href={row.href} className="font-medium underline underline-offset-4">
                  {row.name}
                </a>
              ) : (
                <span className="font-medium">{row.name}</span>
              )}
              <span className="w-full font-mono text-xs text-neutral-600">{row.line}</span>
              {row.draft && publish && choice ? (
                <form action={publish.action} className="flex w-full flex-wrap items-center gap-2">
                  <input type="hidden" name="slug" value={publish.slug} />
                  <input type="hidden" name="offeringId" value={row.id} />
                  <input type="hidden" name="assetId" value={publish.assetId} />
                  {/* Per draft: two drafts may publish under different rulesets,
                      the concurrent-tranche case ADR-0016 exists for. */}
                  <select
                    name="rulesetVersion"
                    required
                    aria-label="Ruleset"
                    defaultValue={choice.defaultValue}
                    className="rounded border border-neutral-300 px-2 py-1 text-xs"
                  >
                    {choice.placeholder}
                    {publish.rulesets.map((ruleset) => (
                      <option key={ruleset.version} value={ruleset.version}>
                        {ruleset.label ? `${ruleset.label} · ${ruleset.version}` : ruleset.version}
                      </option>
                    ))}
                  </select>
                  {/* THE MEDIATOR REQUIREMENT (SPEC-0005 W1), neither choice
                      preselected: the regime is the issuer's to state. */}
                  <fieldset className="flex items-center gap-2 text-xs">
                    <legend className="sr-only">Mediator</legend>
                    <label className="flex items-center gap-1">
                      <input type="radio" name="mediatorRequired" value="true" required />
                      a mediator is required
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="radio" name="mediatorRequired" value="false" required />
                      not required
                    </label>
                  </fieldset>
                  <input
                    name="mediatorRequirementReason"
                    required
                    maxLength={500}
                    aria-label="Why — the regime, in your words"
                    placeholder="why — the regime, in your words"
                    className="w-64 rounded border border-neutral-300 px-2 py-1 text-xs"
                  />
                  <button type="submit" className="rounded border border-neutral-900 px-3 py-1 text-xs">
                    Publish
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className={emptyClass}>None yet.</p>
      )}

      {compileFirst ? (
        <Blocked>
          Compile a ruleset first — publishing needs rules to pin. A live offering records the version it was judged against,
          and that record is permanent.{" "}
          <a href={compileFirst} className="underline underline-offset-4">
            {ISSUER_WORDS.compileRuleset}
          </a>
        </Blocked>
      ) : null}
      {marketplaceFirst ? (
        <Blocked>
          Create a marketplace first — an offering is made somewhere.{" "}
          <a href={marketplaceFirst} className="underline underline-offset-4">
            {ISSUER_WORDS.newMarketplace}
          </a>
        </Blocked>
      ) : null}
      {newOffering ? (
        <p>
          <a href={newOffering} className="underline underline-offset-4">
            {ISSUER_WORDS.newOffering}
          </a>
        </p>
      ) : null}
    </section>
  );
}
