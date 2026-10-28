import { z } from "zod";

/**
 * Shared chrome for the issuance sections (SPEC-0002 step 6, demo beat 3).
 *
 * Four forms live on one page, so a single `?error=` would let one section show
 * another's failure. Every code is namespaced by section and each section
 * renders only its own — see `bannerFor`.
 */

/**
 * Query params are request input, parsed like any other boundary.
 *
 * The same lesson as the marketplaces page's: indexing a plain object with an
 * unvalidated key reaches `Object.prototype`, so `?error=__proto__` returned a
 * non-string, React refused to render it, and the page 500'd.
 */
/**
 * TONE TRAVELS WITH THE MESSAGE, and it used to travel in a `GOOD` set beside it.
 *
 * That set was correct and it was the wrong shape: a second hand-maintained list
 * of the same codes, right until someone adds the twenty-eighth banner and does
 * not think to visit it. The failure is silent and one-directional — a success
 * forgotten from the set is delivered in the RED ERROR BOX, which is exactly the
 * defect the investor page carried for `order_accepted`. There is nowhere to put
 * a message here without a tone now, so there is nothing left to forget.
 */
/**
 * THE THREE CLASSES A MESSAGE CAN BE, and tone follows class rather than the
 * reverse (issue #92, house doctrine from SPEC-0004 C27).
 *
 *   `plain`   — it worked, or nothing is wrong. Neutral.
 *   `refusal` — the system DECIDED no. Expected, calm, actionable, and it
 *               carries no server-error sentinel because nothing went wrong.
 *   `fault`   — the system COULD NOT DECIDE. Trouble on our side, and the log
 *               line that accompanies it does carry the sentinel.
 *
 * There were two. `fault` is new, and its absence is why "Something went wrong"
 * had to declare itself a refusal — a vocabulary missing a class forces its
 * members to misdeclare, and then the misdeclaration reads as intentional.
 */
export type Tone = "plain" | "refusal" | "fault";

export const BANNERS = {
  // Legal entities
  entity_conflict: {
    tone: "refusal",
    text: "That registration already names a different company. Check the number, or use the existing entity.",
  },
  entity_invalid: {
    tone: "refusal",
    text: "Check the form: a legal name is required, and the jurisdiction is a two-letter code such as GB.",
  },
  entity_created: { tone: "plain", text: "Legal entity recorded." },
  entity_exists: { tone: "plain", text: "You already have that entity — nothing changed." },

  // Assets
  asset_name_taken: {
    tone: "refusal",
    text: "That issuer already has a different asset class by that name. Rename it, or edit the existing one.",
  },
  asset_invalid: {
    tone: "refusal",
    text: "Check the form: a name is required and the total supply must be a whole number above zero.",
  },
  asset_unknown_entity: { tone: "refusal", text: "That issuer no longer exists." },
  asset_created: { tone: "plain", text: "Asset class recorded." },
  asset_exists: { tone: "plain", text: "You already have that asset class — nothing changed." },

  // Rulesets
  ruleset_invalid: {
    tone: "refusal",
    text: "Check the form: choose at least one jurisdiction and one investor category, and the minimum must not exceed the maximum.",
  },
  ruleset_currency: {
    tone: "refusal",
    text: "Investment limits must both be in pounds — this platform settles in GBP only.",
  },
  ruleset_compiled: {
    tone: "plain",
    text: "Ruleset compiled and added to the library. Select it when you publish.",
  },
  ruleset_exists: {
    tone: "plain",
    text: "Those exact choices already had a version — nothing changed.",
  },
  ruleset_archived: {
    tone: "plain",
    text: "Ruleset archived. Offerings already pinned to it are unaffected.",
  },
  ruleset_unarchived: { tone: "plain", text: "Ruleset back on the shelf and selectable again." },
  ruleset_unknown: { tone: "refusal", text: "That ruleset version no longer exists." },

  // Offerings
  offering_invalid: {
    tone: "refusal",
    text: "Check the form: a name is required, the price is in pounds such as 12.50, and tokens offered must be a whole number above zero.",
  },
  offering_unknown_ruleset: {
    tone: "refusal",
    text: "That ruleset version does not exist for this tenant.",
  },
  offering_ruleset_archived: {
    tone: "refusal",
    text: "That ruleset was archived before this offering could publish — pick another, or unarchive it.",
  },
  offering_no_ruleset: {
    tone: "refusal",
    text: "Choose the ruleset this offering is judged against — a live offering permanently records the rules it was published under.",
  },
  // SPEC-0005 W1 — the requirement is the regime, stated either way.
  offering_no_requirement: {
    tone: "refusal",
    text: "Say whether a mediator reviews every subscription under this offering, and why, in your words — the requirement is pinned with the ruleset and never changes once live.",
  },
  offering_supply: {
    tone: "refusal",
    text: "That would offer more tokens than the asset has. Reduce the amount, or check what is already published.",
  },
  // SPEC-0004 P42 — a decision, not a fault: the asset already has a PUBLISHED
  // offering under that name (live, paused or completed), and two could not be
  // told apart on this panel or in any statement that cites them. The words
  // say what the rule does (F-C3).
  offering_name_taken: {
    tone: "refusal",
    text: "An offering of this asset has already been published under that name (live, paused or completed). Rename this draft so the two can be told apart.",
  },
  offering_unknown_asset: { tone: "refusal", text: "That asset no longer exists." },
  // DESK CHORE 4 (the order §11) — a publish posted from one asset's Offerings
  // tab naming an offering that is not that asset's: refused before the act.
  offering_not_on_asset: { tone: "refusal", text: "That offering is not one of this asset's. Publish it from its own asset's Offerings tab." },
  offering_unknown_marketplace: { tone: "refusal", text: "That marketplace no longer exists." },
  offering_created: {
    tone: "plain",
    text: "Offering drafted. Publish it when the terms are right.",
  },
  offering_published: { tone: "plain", text: "Offering is live." },

  // Whole-page
  invite_created: {
    tone: "plain",
    text: "Invitation created. Copy the link below — it is shown once.",
  },
  invite_invalid: {
    tone: "refusal",
    text: "Check the form: an email address and a marketplace are both required.",
  },
  invite_unknown_marketplace: { tone: "refusal", text: "That marketplace no longer exists." },

  no_tenant: {

    tone: "refusal",

    text: "No tenant found for this user — provisioning did not complete.",

  },
  // FAULT, not refusal (issue #92). "Something went wrong" is the definition of
  // a non-decision — the system did not conclude anything about the request. It
  // wore refusal tone because refusal was the only non-plain tone that existed,
  // which is how a vocabulary missing a class forces its members to misdeclare.
  failed: { tone: "fault", text: "Something went wrong on our side. Try again." },
  // A DECISION, and its own banner (issue #92, defect 1). ADR-0012 invariant 4:
  // an offering may not be priced in a currency its asset is not denominated in,
  // and phase 0a has no FX to convert with — so it is refused, not converted.
  //
  // Currently unreachable: this page has no denomination picker, every asset is
  // GBP-denominated, and `OFFERABLE` holds GBP alone. It gets richer wording
  // when the picker lands (ADR-0012's deferred entry). The alternative was to
  // keep pointing it at `failed`, which is now fault-class — rendering a rule
  // working correctly as a system wobble.
  // SPEC-0004 C9/C13 — the tokenize act's answers.
  asset_tokenize_queued: {
    tone: "plain",
    text: "Tokenization requested. The chain service will pick it up — this page shows its progress.",
  },
  asset_tokenize_already: {
    tone: "refusal",
    text: "That asset already has a chain asset. One domain asset has at most one.",
  },
  // RULING 21 — the ceiling at DECLARATION. Its wording deliberately mirrors
  // `asset_tokenize_ceiling` below: the same number, refused at the earlier of
  // the two moments, so an operator who meets one and then the other reads one
  // rule rather than two.
  asset_supply_ceiling: {
    tone: "refusal",
    text: "That supply is above the ceiling of 100,000,000 tokens per asset. Declare a supply at or below it.",
  },
  asset_tokenize_ceiling: {
    tone: "refusal",
    text: "That supply is above the ceiling of 100,000,000 tokens per asset.",
  },
  asset_tokenize_supply: {
    tone: "refusal",
    text: "Give a whole number of tokens above zero.",
  },
  // Reached when the posted asset id names nothing in this tenant. A refusal
  // rather than a fault: the tenant scope answered, and the answer was no.
  asset_tokenize_unknown: {
    tone: "refusal",
    text: "That asset does not belong to this tenant.",
  },
  offering_currency_mismatch: {
    tone: "refusal",
    text: "That offering's currency does not match the asset's denomination. Price it in the asset's currency.",
  },
  // SPEC-0004 R2 / ruling 31 — the settlement refusal's answers.
  //
  // "Recorded" and not "rejected": the verdict is written and the mediator has
  // been instructed, but nothing is refused ON CHAIN until the job drains and
  // the affirmation lands. A banner claiming the chain state would be claiming
  // something this page cannot see (C49).
  settlement_refused: {
    tone: "plain",
    text: "Refusal recorded. The chain service will sign the rejection — this page shows its progress.",
  },
  // The settlement is gone from the awaiting list: already judged, not this
  // tenant's, or not external. A refusal rather than a fault — the question was
  // asked and answered.
  settlement_not_refusable: {
    tone: "refusal",
    text: "That settlement is no longer awaiting a verdict. It may already have been judged.",
  },
  // A STALE FORM's answer. Not a fault and not a fresh success: the operator
  // pressed a button that had already done its work, and the honest reply is to
  // say so rather than repeat the first line.
  settlement_already_refused: {
    tone: "plain",
    text: "That refusal was already recorded. The chain service will sign it — nothing was recorded twice.",
  },
  settlement_refuse_invalid: {
    tone: "refusal",
    text: "Check the form: a settlement must be named.",
  },
} as const;

export type BannerCode = keyof typeof BANNERS;

export const issuanceSearchParams = z.object({
  msg: z.enum(Object.keys(BANNERS) as [BannerCode, ...BannerCode[]]).optional(),
  /*
   * NO `link` PARAM. An issued invitation link used to arrive here and be
   * rendered from the URL, which put a live token in the operator's history and
   * logs. It now travels in `invite-link-cookie.ts`, and its shape check moved
   * with it — the check always guarded the SCREEN rather than the transport, so
   * it belongs wherever the value now comes from.
   *
   * Removed rather than left unused: a parameter still parsed here is one a
   * future render can quietly start reading again.
   */
});

/**
 * A `?msg=` as a banner code, or nothing — looked up as an own key, never
 * through the prototype (the `?msg=__proto__` lesson). For a page whose `msg`
 * also carries other maps' keys (the asset page: the seat strip's, the act's,
 * the auditor's), so it cannot parse the query against `BANNERS` alone.
 */
export function bannerCodeOf(value: string | undefined): BannerCode | undefined {
  return value !== undefined && Object.hasOwn(BANNERS, value) ? (value as BannerCode) : undefined;
}

/** True when `msg` belongs to the named section, so sections stay quiet about
 *  each other's failures. */
export function bannerFor(msg: BannerCode | undefined, prefix: string): BannerCode | undefined {
  return msg && msg.startsWith(prefix) ? msg : undefined;
}

/**
 * The three classes, and the styling each carries.
 *
 * EXHAUSTIVE, AND THAT IS THE POINT (issue #92). This was a binary ternary —
 * `plain` or else the red box — so `refusal` was never named: it was simply
 * everything that was not `plain`. Adding a third value to such a shape does
 * nothing visible, because the new value silently takes the `else` branch and a
 * fault renders as a refusal. The bug survives the fix and the tests stay green.
 *
 * A total record cannot do that: a tone with no entry is a type error, not a
 * fallthrough. The `satisfies` clause is what makes the compiler check it.
 */
const TONE_STYLES = {
  plain: "rounded border border-neutral-300 p-3 text-sm",
  refusal: "rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800",
  fault: "rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700",
} satisfies Record<Tone, string>;

export function Banner({ code }: { code: BannerCode | undefined }) {
  if (!code) return null;
  const { tone, text } = BANNERS[code];
  return (
    <p className={TONE_STYLES[tone]} data-tone={tone}>
      {text}
    </p>
  );
}

/**
 * A CARD'S ONE MEASURE (SPEC-0005 desk chore 7, §3.5; R-35; addendum 1, A8):
 * the drawings' — a 1-px neutral-300 border, radius 4, 14 px above and below
 * and 16 px at the sides, 10 px from the head to the body. Once, here (rule
 * 9): `Card` reads it, and so do the two boxes the brief names as cards — the
 * Desk's asset cards and the library's entries. `card-measure.test.ts` holds
 * every other bordered box under `app/o` to being a control or named.
 * `Section`, a second bordered box at the old measure that nothing drew, went
 * with this.
 */
export const cardClass = "flex flex-col gap-2.5 rounded border border-neutral-300 px-4 py-3.5 text-sm";

/**
 * A CARD WITH A HEAD ROW (SPEC-0005 desk chore 5, the drawings): its title at
 * the left and, at the right, what belongs beside it — the card's act (*New
 * offering*), its aside (*newest first · …*) or the record's stored word in a
 * pill (the Terms card). The aside sits beside the title, as the pictures
 * draw it. Labelled by its title, as the tabs' sections were. At the
 * drawings' measure, `cardClass` (desk chore 7): the title keeps `text-lg` —
 * the drawing's 17 px has no step in the tree's scale — and the aside the
 * card's `text-sm`, the Table's text.
 */
export function Card({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {aside ? <div className="text-neutral-600">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * WHAT AN ACT CAME BACK TO, SAID IN ONE LINE (W1; desk chore 6): a
 * `role="status"` paragraph — the asset page's act and auditor keys, the
 * seats page's eight and its mask, the act pages' two. Once, here (rule 9):
 * four pages draw it.
 */
export function StatusLine({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded border border-neutral-300 bg-neutral-50 p-2 text-sm">
      {children}
    </p>
  );
}

/**
 * A RECORD, ROW BY ROW (desk chore 5's Terms card; desk chore 6's act pages,
 * §3.5, §3.6): each key in the column the Terms card measured — `w-28`,
 * muted — and its value beside it. Once, here (rule 9): three cards read it.
 */
export function RecordList({
  rows,
  keyWidth,
}: {
  rows: readonly (readonly [string, React.ReactNode])[];
  /**
   * A LIST WHOSE LONGEST KEY MEASURES PAST THE DEFAULT (desk chore 8a; addendum
   * 1, A3): its own width, said in its card's comment — the case card's
   * `settlement-time verdict`, 152 px, at `w-40`. One component, one default.
   */
  keyWidth?: "w-32" | "w-40";
}) {
  return (
    <dl className="flex flex-col gap-2">
      {rows.map(([key, value]) => (
        <div key={key} className="flex gap-4">
          <dt className={`${keyWidth ?? "w-28"} shrink-0 text-neutral-600`}>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Shown where a section cannot act yet, instead of a dead form. */
export function Blocked({ children }: { children: React.ReactNode }) {
  return <p className="rounded bg-neutral-50 p-3 text-sm text-neutral-600">{children}</p>;
}

/**
 * The largest value a Postgres `bigint` column holds. Token quantities are
 * bigint minor-unit-style integers, so the guard has to stop here rather than
 * at "some digits" — 30 digits parsed cleanly into a BigInt and then failed in
 * the driver as an unexplained error.
 */
export const MAX_BIGINT = 9223372036854775807n;

/** True when `raw` is a positive whole number a bigint column can store. */
export function isStorableTokenCount(raw: string): boolean {
  if (!/^\d{1,19}$/.test(raw)) return false;
  const value = BigInt(raw);
  return value > 0n && value <= MAX_BIGINT;
}

export const labelClass = "text-sm text-neutral-600";
export const inputClass = "rounded border border-neutral-300 p-2";
export const submitClass = "rounded bg-neutral-900 p-2 text-white";
export const emptyClass = "text-sm text-neutral-600";
/** A page's act in its head (desk chore 4): *New …*, a link to the form page — looks like the form's submit, goes where the form is. */
export const actionClass = "rounded bg-neutral-900 px-3 py-1 text-white";
/** A form page's way back: *Cancel*, a link to the page it came from. */
export const cancelClass = "text-sm underline underline-offset-4";
/**
 * A FORM PAGE'S FORM, AT ITS OWN MEASURE (desk chore 5, §3.8): the column's
 * width is the shell's now, set once, and a form keeps the width its fields
 * had — a flex column stretches every field to its container, so without a
 * measure of its own a form would run the 960 px column. Once, here: seven
 * form pages read it (rule 9).
 */
export const formClass = "flex max-w-xl flex-col gap-3";
/**
 * A REASON'S FORM, AT ITS CARD'S WIDTH (desk chore 6, §6.6; the order §3): a
 * reason is prose, not a column of fields, so its field takes the card it
 * sits in — the revoke and withdraw pages, as drawn. Named beside
 * `formClass` so `width.test.ts` can tell the two measures apart.
 */
export const reasonFormClass = "flex flex-col gap-3";

/**
 * A DEFAULT IS ONLY HONEST WHEN EXACTLY ONE VALID VALUE EXISTS.
 *
 * A `<select>` preselects its first option, so a data-driven picker with two or
 * more rows arrives already answered — and the answer is alphabetical accident
 * rather than intent. `required` cannot help, because something is always
 * selected. Submit without looking and the record is created against whichever
 * row happened to sort first, which is a mistake these forms can make silently:
 * nothing downstream can tell an unconsidered choice from a considered one.
 *
 * So where a choice exists the select starts on a disabled, empty-valued
 * option and `required` refuses the submission until someone picks. Empty so
 * `required` rejects it; disabled so it cannot be chosen deliberately. Where
 * exactly one value exists there is no choice to make, the preselect states a
 * fact, and a placeholder would be ceremony.
 *
 * Here rather than copied into each section because it now governs three
 * selects across two files — issuer on the asset form, asset and marketplace on
 * the offering form. CLAUDE.md workflow rule 9: a fix applied by hand in more
 * than two places is one where the fourth gets missed. The next data-driven
 * picker gets this by calling it, not by remembering it.
 *
 * The rule generalises past `<select>`: a default is a claim about what the
 * user probably wants, and that claim is only safe when there is nothing else
 * they could have wanted. Two nearby cases it deliberately does NOT change:
 *
 *  - `instrumentType` and `entityKind` carry explicit defaults
 *    (`"equity_share"`, `"company"`) over fixed lists where every option is
 *    valid. Those are stated choices, not first-option accidents — each
 *    survives a reordering of its options, which is the test that separates
 *    the two cases.
 *  - The asset's denomination is text rather than a picker at all (ADR-0012's
 *    deferred entry): the same rule taken further, since there is exactly one
 *    offerable currency and a picker would offer choices that cannot publish.
 */
export function choiceOf(
  count: number,
  placeholder: string,
): { defaultValue: string | undefined; placeholder: React.ReactNode } {
  if (count === 1) return { defaultValue: undefined, placeholder: null };
  return {
    defaultValue: "",
    placeholder: (
      <option value="" disabled>
        {placeholder}
      </option>
    ),
  };
}

/**
 * THE CHAIN'S FOUR STATES, in the operator's words — founder decision 1,
 * ruling 48. ONE home, imported by both panel sections.
 *
 * Shown BESIDE the record's word, never instead of it: our word and the chain's
 * state answer different questions, and the panel is the one surface where a
 * divergence between them has to be visible. The INVESTOR sees only ours (C52),
 * which is why this lives here and nothing under `/m/[slug]/invest` imports it.
 */
export const CHAIN_STATUS_WORDS: Record<number, string> = {
  0: "chain: pending",
  1: "chain: executed",
  2: "chain: rejected",
  3: "chain: finalized",
};

/**
 * `0xabcd…1234`. Keys and hashes are pseudonymous; full length is noise.
 * ONE home (rule 9): the chain panel and the refused-settlements history both
 * abbreviate, and two copies of a width are two widths.
 */
export function truncate(hex: string): string {
  return hex.length <= 18 ? hex : `${hex.slice(0, 10)}…${hex.slice(-6)}`;
}

/**
 * The chain's state, and a quiet mark when it has finished with the settlement.
 *
 * A COMPONENT RATHER THAN A MAP LOOKUP AT EACH SITE, because ruling 48 says one
 * home and a shared constant with the markup copied twice is two homes wearing
 * one name. `03` means the chain is done and has cleared its storage; it
 * changes nothing about our record, and an operator should be able to see that
 * it changed nothing — hence a mark, not a banner.
 */
export function ChainStatus({ status }: { status: number | null }) {
  if (status === null) return null;
  return (
    <>
      {" · "}
      <span className="font-mono">{CHAIN_STATUS_WORDS[status] ?? `chain: ${status}`}</span>
      {status === 3 ? <span className="ml-1 text-neutral-500">· cleared</span> : null}
    </>
  );
}
