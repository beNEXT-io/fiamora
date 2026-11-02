# Desk chore 10 — publish on chain only (brief, 2 November 2026, 12:1x GMT)

**For the founder · from the architect · the first desk chore after the Walk · R-56 (raised at W4's walk), carrying R-53's reword and R-54's sentence · written from the tree at `main` `6b7d205dca764d74e9d857c2d9e2161374c42975` (W4 merged, 11:49), every line below read there on your clone · no Rust; your `serve`, database and dev server untouched by the Builder; your one step at the walk is the press itself — no migration unless ruling 3.2 asks for one**

## 0 · The rule

**An offering is published only on an asset that is on chain.** Today `publishOffering` checks the ruleset, the currency, the supply ceiling and the name, and nothing about the asset's chain half — so at W4's walk a seat-only issuer published *Series C* on Riverside Loan Notes, which has never been tokenised. An order under it would be accepted and its money posted, and the platform would then try to raise the chain work and be refused `AssetNotOnChain` — logged as a decision, not a fault, because the interlock (architect ruling, 26 August) refuses to settle into an asset whose chain half is not complete. The order would sit accepted and unsettled, and the re-raise that would complete it when the asset is later tokenised was deliberately not built (ruling 18: its trigger is the first accepted order observed without a settlement after its asset's burst completed). The gap is not a security hole — nobody can do what they should not — but it is a promise the desk makes to an investor that the chain cannot keep. This chore closes it where the promise is made: at publication.

## 1 · What is, read on the clone

- **The interlock's predicate** is in one place, the seam's `settle` (`modules/chain/seam.ts` ~425–445): a `chain_assets` row whose `burst_state` is `complete` *with* an `on_chain_asset_id`; "both halves checked, not just the row's existence: a burst that reached `registering` has a row and no asset on chain". The desk's word for the same fact is `isTokenised` (`platform/index.ts` 568–578) — *tokenised, in one place*, read through the seam's `chainAssetsByAsset(tenantId)`, which the Desk's cards, the asset page and the Audit tab already use.
- **`publishOffering`** (`platform/index.ts` 4869 at W4's head): the offering's asset read under the tenant; `assertMemberOrIssuer` answering the standing; R-55's refusal; `resolveForPublish`; then the transaction with the supply ceiling and the pin. The chain half is never asked.
- **`publishDraft`** (`actions.ts`) maps the platform's typed errors to `?msg=` codes on the form page (`offering_no_requirement`, `offering_invalid`, `offering_supply`, `offering_currency_mismatch` …); the publish page (`offerings/[offeringId]/publish/page.tsx`) draws the ruleset select, the requirement's radios (one for a seat) and the reason.
- **The investor's page** (`m/[slug]/invest/page.tsx`) lists `listEligibleOfferings(userId, slug)` — under `withUser` alone, no tenant context anywhere (B11; ADR-0013) — as `VisibleOffering { id, name, assetName, pricePerTokenMinor, currency, tokensOffered, rulesetVersion }`; nothing about the asset's chain half reaches it.
- **The planted worlds publish on assets that are not on chain, on purpose.** The mediation world leaves `on_chain_asset_id` null on every `chain_assets` row ("NO ON-CHAIN ID, unless the caller asks under the gate" — R-6: a gateway's seat catalogue reads every id it finds, on whatever database the suite runs); the smoke plants its asset's `chain_assets` row at `burst_state 'complete'` with no id, and sets an id only in its W2 block, on the gate's database alone; the plain fixture's Walkthrough Ordinaries carries C1d's live tranche and **no `chain_assets` row at all** — only `FIXTURE_CHAIN=1` plants a chain half, and only for Riverside. Their published offerings are planted by SQL, not through `publishOffering`, so a gate at publication does not touch them; but every place that *publishes through the act* on a planted asset — the smoke's owner and Nadia publishes, `offerings.test.ts`, `tree-pages`' publish pages — meets the new gate and must stand on an asset the predicate admits.
- **R-53.** §3's issuer row's *Never* cell: *Authors a mediation decision on its own asset where the operator's SoD policy forbids it*. As built and as ruled (6.3; addendum 1 E): *forbid* refuses the grant and reports an overlap already in place; a person holding both still decides, the card saying so. The row and the build disagree in one cell.
- **R-54.** `seat_failed` (`words.ts` 369): *the act could not be recorded — nothing was written; try again*. The seats' three acts write their event after the transaction commits and let its fault throw, so a fault there leaves the act done, the event lost, and the person told nothing was written. W4's policy act got the true sentence (*the act did not finish — the policy in force is the one above*); the seats' did not.
- **The reason rule** (both the policy's and the seats' acts) refuses only a blank: at the walk *"...."* was recorded as a reason.

## 2 · What the chore builds

**2.1 · The gate.** One seam question, asked twice: `ChainSeam.assetOnChain(ref)` (or the name the Builder gives it) answers whether the asset's chain half is complete — the interlock's own predicate, lifted out of `settle` so both doors read one text. `publishOffering` asks it after `assertMemberOrIssuer` and before `resolveForPublish`, and refuses with a typed error of its own (`AssetNotOnChainError` in the offerings' family) — nothing written, the draft a draft. `publishDraft` maps it to `?msg=offering_not_on_chain` on the form page: ***publish after the asset is tokenised — an order under this offering could not settle until it is***. The publish page says the same sentence in place of the form when the asset is not on chain (the reader sees why before pressing anything; the platform refuses regardless). The Offerings tab's *Publish* link stays — the page is where the sentence lives. `createOffering` is untouched: a draft promises nothing.

**2.2 · The investor's page.** For an offering already live on an asset that is not on chain — *Series C* on your database; C1d's tranche on the plain fixture — the investor sees the truth beside the price: ***settles when the asset is issued on chain***, a muted line, never a filter (ruling 3.2 decides whether this half ships now). The question for the Builder's reading: how the page learns the asset's chain half under `withUser` alone — through a seam read the participant's policies admit, or a participant-read policy on `chain_assets` by a migration 0065 in the house shape; if neither is small, this half is deferred and the body says so.

**2.3 · R-53.** §3's issuer row's *Never* cell reworded to what is built: *Is granted the mediator seat on its own asset where the operator's duties policy forbids it (the invitation or the acceptance refused); where it already holds both, the desk says so on every surface and the operator revokes one — the decision stays the mediator's until then*. R-53 closed on that reword; R-16's cell quoting the retired before-W1 sentence corrected in the same pass (chain chore 4's carry).

**2.4 · R-54.** `seat_failed` made true in W4's shape: ***the act did not finish — the seats above are as they stand; if yours is not there, try again*** — and the seats' three acts given the audit's shape for their event: the fault collected and returned rather than thrown, so a committed act never reports itself as not written. R-54 closed. (Ruling 3.3 sets the scope.)

**2.5 · The charter at 0.2.30.** The version note's entry; §3's issuer row (2.3); §4's publish step — *publishes, on an asset that is on chain*; §17 R-56 raised and closed, R-53 and R-54 closed; §16 *Now* desk chore 10, *Next* the Run.

**2.6 · Tests, the smoke, the pictures.** `offerings.test.ts`: the refusal by name on an asset with no row, on one whose burst is in flight, admission on one complete with an id; the planted assets the tests publish on given their complete half under the test's own guard. `tree-pages`: the publish page's sentence for the owner and for Nadia on an asset not on chain, the form on one that is; the crafted post refused by the code. `words-table`: the sentence by name. The smoke: the run's asset given its id before the publishes it already makes (the W2 block's mechanism, under the same guard), and a refusal read on a second, untokenised asset of the run's. Pictures under `docs/gates/desk-chore-10/`: `dc10-01` the publish page refusing on Riverside (the fixture's B without `FIXTURE_CHAIN`), `dc10-02` the investor's page with the line (if 2.2 ships).

## 3 · Rulings asked of the founder

**3.1 · The predicate.** *(a)* The interlock's — a complete burst with an on-chain id — **recommended**: one predicate, two doors, no window in which a published offering cannot settle. *(b)* A `chain_assets` row alone (tokenisation requested): cheaper for the planted worlds, but an order placed while the burst runs still meets `AssetNotOnChain` with no re-raise.

**3.2 · The investor's page.** *(a)* The line *settles when the asset is issued on chain* — **recommended**, if the read is small; deferred by the Builder's reading if it needs a migration. *(b)* Hide such offerings — not recommended: it would hide C1d's tranche from the plain fixture's investor journey. *(c)* Nothing on the investor's page; the gate alone.

**3.3 · R-54's scope.** *(a)* The sentence alone — **recommended** for this chore. *(b)* The sentence and the audit's shape for the three acts' events (collected and returned).

**3.4 · The reason's floor.** *(a)* None — **recommended**: a reason is the recorder's to own, and *"...."* is on the record under his name. *(b)* A floor of a few characters for the policy's and the seats' acts alike.

**3.5 · Series C and Riverside at the walk.** *(a)* **Recommended:** as Priya, press *Tokenize* on Riverside Loan Notes — the issuer seat's third write, never yet pressed live — and watch the burst on `serve`'s console (minutes; testnet fees); Series C becomes an honest offering and the line of 3.2 disappears from it. *(b)* Leave Riverside as it is; Series C keeps its line.

**3.6 · The clock.** Order today after the rulings; the build about three hours; the walk fifteen minutes — or tomorrow.

## 4 · The walk — yours, on your database

No migration unless 3.2 (a) asks for one. As Priya on Riverside Loan Notes: a second draft, *Series D*, and its publish page — the sentence, no form; the Offerings tab's *Publish* leading back to it. As Tom: the invest page with Series C's line (if 3.2 (a)). Then 3.5: Priya's *Tokenize* on Riverside, the burst on the console, Series D's publish page now the form, Series D published with a mediator required. Read-backs and the press as always, the tag `desk-chore-10-walked`.

## 5 · Size, loop

About 600 lines with 3.2 (a) and the tests, about 450 without; half a day. The loop's three rules; the Builder's reading first; addendum within the hour; its one report at the end.

*— the architect, 2 November 2026, 12:1x GMT*
