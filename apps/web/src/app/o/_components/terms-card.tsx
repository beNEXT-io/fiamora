import type { ReactNode } from "react";
import { Card, RecordList } from "./shared";
import { TERMS_WORDS, type TermsCardView } from "./words";

/**
 * THE TERMS CARD (SPEC-0005 desk chore 7, §3.3, §6.9), beneath the Overview's
 * row, for everyone the page admits: the asset's terms as a record —
 *
 *   *denominated in* — the asset's own currency, its code and symbol; every
 *   offering of it must be priced in it (ADR-0012 invariant 4), which the key
 *   says, so the sentence's old tail retires here;
 *
 *   *rules* — one line per version this asset's live offerings pin: its label
 *   — a link to its entry in the library for a holder of the operator, the
 *   words alone for a seat, whom the library would refuse — its version
 *   muted beside it, and beneath, muted, what it applies to; *none yet —
 *   pinned when an offering is published* where nothing is;
 *
 *   *units* — one sentence for every asset: the chain's decimals are zero by
 *   constraint (`chain_assets_decimals_zero`).
 *
 * The denomination line and *Rulesets in use* that sat beneath the row
 * retired into it (the 25 October ruling's seventh point). Handed finished
 * words (rule 19): `termsCardView` built them on the server.
 */
export function TermsCard({ view }: { view: TermsCardView }): ReactNode {
  const rules =
    view.rules.length === 0 ? (
      <span className="text-neutral-600">{TERMS_WORDS.nonePinned}</span>
    ) : (
      <div className="flex flex-col gap-2">
        {view.rules.map((rule) => (
          <div key={rule.key} className="flex flex-col">
            <span>
              {rule.href ? (
                <a href={rule.href} className="underline underline-offset-4">
                  {rule.label}
                </a>
              ) : (
                rule.label
              )}{" "}
              <span className="text-xs text-neutral-600">{rule.version}</span>
            </span>
            <span className="text-xs text-neutral-600">{rule.explainer}</span>
          </div>
        ))}
      </div>
    );
  return (
    <Card title={TERMS_WORDS.title}>
      <RecordList
        rows={[
          [TERMS_WORDS.keys.denominatedIn, view.denominated],
          [TERMS_WORDS.keys.rules, rules],
          [TERMS_WORDS.keys.units, view.units],
        ]}
      />
    </Card>
  );
}
