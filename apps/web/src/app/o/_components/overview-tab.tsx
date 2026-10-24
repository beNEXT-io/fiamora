import type { ChainPanelView } from "@/modules/chain";
import { ChainPanel } from "./chain-panel";
import { ASSET_WORDS, ISSUER_WORDS } from "./words";

/** The Tokenize form's facts: the act, the operator and the asset for its hidden fields, and the whole supply shown. */
export interface TokenizeView {
  action: (formData: FormData) => Promise<void>;
  slug: string;
  assetId: string;
  /** The declared supply, formatted — shown, never typed (ruling 21). */
  supply: string;
}

/** One line of *Rulesets in use*, and where it leads — the library's entry, for a holder of the operator; nowhere for a seat. */
export interface RulesetInUseView {
  text: string;
  href: string | null;
}

/**
 * THE OVERVIEW TAB (SPEC-0005 desk chore 4, §3) — open for anyone the page
 * admits. What the retired Issue tab read, and what the issuance page's asset
 * row did:
 *
 *   THE CHAIN PANEL (C48) where the asset is tokenised — for a seat as for the
 *   operator: supply, the burst's evidence and service health are
 *   professionals' facts (rule 12's line is the investor's).
 *
 *   FOR A HOLDER OF THE OPERATOR, where the asset is not on chain: the
 *   TOKENIZE form where it has no chain row at all, the whole supply shown and
 *   not typed (ruling 21) — or, while a burst is in flight, the watcher's own
 *   word for where it got to (*tokenizing — creating*), never a second
 *   Tokenize mid-burst. A seat sees neither: nobody who is not the operator
 *   sees a form that writes.
 *
 *   THE ASSET'S DENOMINATION (addendum 3), for everyone the page admits,
 *   beneath the panel or the form: the currency every offering of it must be
 *   priced in — a fact the issuance page's asset row printed, re-homed.
 *
 *   *RULESETS IN USE* (the founder's ruling of 24 October), last: each
 *   version this asset's live offerings pin, its label and the offerings
 *   under it — a link to its entry in the library for a holder of the
 *   operator, the words alone for a seat, whom the library would refuse.
 *
 * Handed finished words and the act (rule 19): the translation is the page's.
 */
export function OverviewTab({
  panel,
  tokenize,
  inFlight,
  denomination,
  rulesetsInUse,
}: {
  panel: ChainPanelView | null;
  tokenize: TokenizeView | null;
  inFlight: string | null;
  /** `denominationLine` of the asset's own currency, finished on the server. */
  denomination: string;
  rulesetsInUse: readonly RulesetInUseView[];
}) {
  return (
    <section aria-label={ASSET_WORDS.tabs.overview} className="flex flex-col gap-3 text-sm">
      {panel ? <ChainPanel panel={panel} /> : null}
      {tokenize ? (
        <form action={tokenize.action} className="flex w-full items-baseline gap-2">
          {/* EVERY VALUE FROM THE FORM, never closed over (Framework traps).
              NAMED `tokenizeAssetId`, as it always was: a field name is part of
              the page's namespace, and the harness selects by it. */}
          <input type="hidden" name="slug" value={tokenize.slug} />
          <input type="hidden" name="tokenizeAssetId" value={tokenize.assetId} />
          <span className="text-xs text-neutral-500">Tokenize</span>
          <span className="font-mono text-xs text-neutral-900" data-testid={`tokenize-supply-${tokenize.assetId}`}>
            {tokenize.supply}
          </span>
          <span className="text-xs text-neutral-500">tokens</span>
          <button type="submit" className="rounded bg-neutral-900 px-3 py-1 text-xs text-white">
            Tokenize
          </button>
        </form>
      ) : null}
      {inFlight ? <p className="text-xs text-neutral-600">{inFlight}</p> : null}
      <p className="text-neutral-600">{denomination}</p>

      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{ISSUER_WORDS.rulesetsInUse}</h2>
        {rulesetsInUse.length === 0 ? (
          <p className="text-neutral-600">{ASSET_WORDS.noOfferings}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {rulesetsInUse.map((line) => (
              <li key={line.text}>
                {line.href ? (
                  <a href={line.href} className="underline underline-offset-4">
                    {line.text}
                  </a>
                ) : (
                  line.text
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
