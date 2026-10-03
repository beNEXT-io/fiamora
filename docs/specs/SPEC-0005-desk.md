# SPEC-0005 — The desk: seats, mediation, audit

**Milestone 3 charter — draft 0.2, the ruled version · 29 September 2026 · the architect** *(0.1 written from the tree on the 29th; 0.1.1 and 0.1.2 added the future requirements F-1 and F-2 at the founder's request; 0.2 records the founder's ruling — every decision in §15 as recommended — and the points settled in conversation the same evening: the ratchet, verdict drift, the policy's version history and report, the dial turned only by a person, a hold's expiry as a reminder, and C1 split into four bites; 0.2.1 (30 Sep): §11's third journey and the fixture paragraph had asset A, Halford Demo's, invested in through ABC Fintech's marketplace, which the offering's same-tenant edges (ADR-0015) forbid; corrected to a Halford Demo marketplace, `/m/halford-demo`, which C1d plants — the Builder's catch during C1a; 0.2.2 (1 Oct): the status line; the F-2 sentence; §17; 0.2.3 (2 Oct): §12's two layers; the status line; §17 R-5, R-6; 0.2.4 (3 Oct): §12 uses; §17 R-7–R-10. This is the version the Builder files as `docs/specs/SPEC-0005-desk.md`.)*

**Status:** ruled — the founder, 29 September 2026: "I'm happy with your recommendations as specified in section 15. Let's proceed accordingly." C1a (30 Sep, `ea51301`), C1b (1 Oct, `2d5a1c0`), C1c (2 Oct, `e234a80`) and C1d (3 Oct, `44ffd20`) are built and merged; the rest is proposal, built one brief at a time on the founder's "go". Facts about the tree are cited to file and line at `1a61b70` (main, PR 11 merged); everything else is proposal. The working method of 27 September stands — small increments, half-page briefs, a founder walkthrough closes each one — so this page is deliberately the *thin* part: the model, the powers, the invariants, the words, and the decisions. It is not a specification of screens; screens arrive one increment at a time, and the wireframes (Seats Wireframe v1.3, Marketplace Wireframe v2) remain the pictures this page refers to.

---

## 1 · What we are building

The professionals' portal — **the desk** — where the people who work for an operator issue assets and offerings, mediate the settlements those offerings raise, and audit what the chain then holds. It serves primary issuance now. It is shaped so that secondary trading, when it comes, is a **new kind of settlement on the same desk**: the same seats, the same queue, the same case file, the same audit — not a second portal. The investor's side (the marketplace, `/m/[slug]`) is untouched by this milestone and is used as it stands to generate the cases the desk works on.

The founder's framing, kept in its own words: the mediator is "ultimately a human … a human is the final decision-maker"; the auditor works "after the fact"; "one particular person could wear the hats of different roles depending on how they have been invited"; and the two portals are one platform with "two major parts — primary issuance … [then] secondary trading."

## 2 · The model — the words we will use everywhere

ADR-0012 already fixed the issuance vocabulary and this page extends it rather than replacing it. Two of its rulings matter more than they did: **tenant = operator** ("the platform customer operating one or more marketplaces … stop calling tenants issuers"), and the **legal entity is the issuer of record**. The marketplace is ADR-0012's *venue axis* — "where assets are offered and traded, under venue rules" — which is why "venue" is a spec word and "marketplace" the product word.

| Word | Exists? | What it is on the desk |
|---|---|---|
| **Operator** | yes (`tenants`) | The organisation that runs marketplaces and employs the people who hold seats. ABC Fintech Ltd is an operator. |
| **Platform** | yes (Tier-0, ADR-0019) | Fiamora itself: holds every key (`chain_asset_seats` seat 0 is mediator *and* auditor for every asset), runs the sidecar, owns the console. Platform staff are not an operator's people. |
| **Person** | yes (`users`, `memberships` owner·admin·member, `schema.ts:105,146`) | A login. Today a person belongs to the *first* tenant a membership names (`platform/index.ts:222–234`, `.limit(1)`); the seat model replaces that. |
| **Seat** | **new** | (person, asset, role, grant). A person holds seats; a seat is on one asset; a seat has one role — **issuer**, **mediator** or **auditor**. Granted by the operator's owner/admin, recorded (who, when, until, policy check), revocable. *The platform holds the key; the person holds the seat.* A **platform seat** (person, platform) opens the console. The **investor's** seat is derived, never granted: a participation on a marketplace with standing (`participations`, ADR-0016). |
| **Asset** | yes (`assets`, `chain_assets`) | One fungible class of security issued by one legal entity — the thing seats are on and settlements move. |
| **Offering** | yes (`offerings`) | Asset × marketplace × terms, with a `ruleset_version`. The issuer seat's work. |
| **Settlement** | yes (`chain_settlements`, `schema.ts:1541`) | The spine. `origin` platform \| external; `domain_state` pending \| settled \| rejected \| reverted (the investor sees Settling · Settled · Not completed · Returned); legs with sender/receiver/mediator status (`:1737`); names its asset (ruling 30) and carries the verdict it was signed against (`verdict_id` + `verdict_allowed`, ruling 26). **New:** a **kind** — *issuance* (origin platform, from an order), *external* (raised by others) now; *transfer*, *redemption*, *trade* later. |
| **Verdict** | yes (`verdicts`, `schema.ts:1167`; `compliance/index.ts:1062`) | subject · action · allowed · reasons · ruleset version · context · reference. Actions today: `VIEW_OFFERING INVEST SELL WITHDRAW SETTLE` (ruleset-judged), `GRANT_PARTICIPATION GRANT_VERIFICATION`, `REFUSE_SETTLEMENT` (`:55–112`). The verdict runs twice (ADR-0020): at order time and, as `SETTLE`, at settlement time. |
| **Decision** | **new** | A verdict with an **author**: `rule_engine` \| `person` (which seat) \| `agent` (later). The mediator's human act *is* a persisted verdict; the platform's key then signs against it exactly as it does today. ADR-0020 decision 2 is unchanged: no persisted verdict, no signature. |
| **Referral policy** | **new** | Per asset, per settlement kind: which of the rule engine's *allowed* verdicts may be acted on alone and which go to a person first. Level 1 (the demo): clean cases affirmed; first-time counterparties, amounts above a threshold, verdict drift (the settlement-time verdict differs from the order-time one in reasons or ruleset version), an open audit exception on the asset, and a sample referred — the sample's draw recorded with its seed. Level 0: everything referred (the rule engine advises). Level 2+: an agent first in the queue, then deciding, the dial earned by its record. The policy is versioned — every change a new version with its author; every referral cites the version that referred it — and **the dial is turned only by a person** (an agent may propose, with the evidence). The policy applies only to a yes: a refusal stands (the ratchet, I-14). |
| **Hold** | **new** | A person's act on a not-yet-signed settlement: "not yet", with a reason code, a note and an expiry. Ours, off-chain; nothing moves on chain while the key has not signed, and nothing is undone when the hold ends. Expiry is a reminder, never a decision: the case returns to the top of the queue marked "hold expired"; a hold can be renewed, each a new row; the asset's policy may cap the total time held before escalation to the operator admin. The investor sees *Settling* throughout. |
| **Case** | **new (a view)** | The settlement's file, composed at read time from records that already exist: the order (if ours), both verdicts, the referral, holds, the decision, the legs' affirmations, the evidence rows (`chain_evidence`, `:2173`: step, extrinsic, block, events, observed-at), and the audit's exceptions and attestation. One object, rendered three ways — the issuer's evidence screen (exists: Verdict · Ledger · Events, `orders/detail/[orderId]`), the mediator's case panel, the auditor's exception. |
| **Exception** | **new** | What the auditor's checks raise: a typed finding on an asset at a block. Read by mediators (it may feed the referral policy) and issuers. |
| **Attestation** | **new** | The auditor's human act: "I have read the checks for asset X at block N over period P; findings: …" — signed by the seat, timestamped by the measured clock, exportable. |
| **Marketplace / venue** | yes | The investor's surface; "venue" reserved for the day it also trades. |

The chain's seats and the desk's seats are different things and the words must never blur: `chain_asset_seats` (`schema.ts:2248`) are *key material per asset* (account key, encryption key, `is_mediator`, `is_auditor`), observed from the chain; the desk's seats are *people with powers*. In M3 every chain seat is the platform's (ADR-0019). A person's mediator seat means "this person may author decisions the platform's key will sign for this asset"; it does not put a key in their hands.

## 3 · The roles and their powers

This is the matrix the increments are built to satisfy. "Sees" is what the seat renders; "does" is what it may write; "never" is enforced, not advised.

| Seat | Sees | Does | Never | On chain |
|---|---|---|---|---|
| **Issuer** (on an asset) | The asset, its legal entity, its offerings, rulesets, invitations, orders, the evidence screen, the chain panel; the asset's exceptions and attestations | Creates and publishes offerings, compiles rulesets, invites investors (exists on `/signed-in/issuance`); proposes a referral policy | Authors a mediation decision on its own asset where the operator's SoD policy forbids it; edits any record of a settlement | Nothing — the platform tokenises and mints on the issuer's instruction (`chain_jobs`: tokenize, settle …) |
| **Mediator** (on an asset) | The asset's queue (referred and held settlements), the case file, the decision history with grounds and codes, the asset's exceptions | Affirms, refuses or holds a referred settlement — each a decision with a reason code and a note; refuses a settlement raised by others (exists: the operator's queue, ruling 31) | Affirms without a persisted verdict; affirms a settlement it is a counterparty to; alters a decision once signed (a change is a new decision); sees a queue of an asset it holds no seat on | The platform's key signs the mediator affirmation *against the decision* (ADR-0020 d2); every refusal is followed by the platform driving the sender's revert (ADR-0020 d4) |
| **Auditor** (on an asset) | The cap table at a block (the projection, ADR-0018), the supply check, verdict coverage, evidence completeness, the decision history, the exceptions | Raises exceptions; attests; exports | Changes any record it reads; affirms, refuses or holds anything; reads another tenant's asset | The auditor key is the platform's (Tier-0); the human seat reads what the platform decrypts. Whether a human auditor ever holds a key of their own is a later decision (D-11) |
| **Operator admin** (membership owner/admin) | Every asset of the tenant; who holds which seat; the policies | Grants and revokes seats; sets the referral policy and the SoD policy per asset; manages marketplaces | Holds a seat that the SoD policy forbids without the visible warning the policy prescribes | — |
| **Platform staff** (platform seat) | The console: tenants, chain service status (`chain_service_status`: fresh / stale / none), jobs, keys, the demo | Resets the demo fixture; runs one-shot service commands (M4 makes them scheduled) | Acts inside a tenant's queue as if holding a seat there | Tier-0 custody (ADR-0019) |
| **Investor** (derived) | The marketplace only | Invests, sees orders and holdings (exists) | Sees the desk | Holds through the platform's provisioned account |

Separation of duties is **policy, not code**: the demo operator permits issuer + mediator on the same asset and the desk says so on the seat strip; a real operator sets *forbid*. The one rule that is code everywhere: a mediator never decides a settlement in which they are a party (I-6).

## 4 · The settlement lifecycle — the spine, with who acts where

The chain's four states collapse to our four (`schema.ts:1541`, the comment on `domain_state`), and the desk's decisions sit between "raised" and "signed". Nothing below moves a state the chain already owns; the new rows are the referral, the hold and the decision.

| Step | What happens | Who / what acts | Exists? |
|---|---|---|---|
| 1 Raised | An order is accepted (`submitOrder`, verdict-first) → a `settle` job → `SettlementCreated`; or a stranger raises one on chain and the watcher ingests it (`origin = external`, `ingest_disposition`) | the platform | yes |
| 2 Judged | The verdict's second run: `SETTLE` (`judgeSettlement`, `platform/index.ts:3554`) for ours; external ones await a verdict in the operator's queue | the rule engine | yes |
| 3 Referred or cleared | The asset's referral policy decides: **affirm now** (author `rule_engine`) or **refer** (a queue row with the grounds: first-time counterparty, above threshold, sampled, an open exception on the asset) | the rule engine under policy | **new (W1)** |
| 4 Decided | A mediator opens the case, reads the grounds, and **affirms**, **refuses** or **holds** — a decision with a reason code and a note. A held case returns to the queue at expiry, marked. | a person (later an agent) | **new (W1)** |
| 5 Signed | The platform's key signs the mediator affirmation against the persisted decision (`mediate` job; the FK `(tenant_id, verdict_id, verdict_allowed)` refuses the absent, the cross-tenant and the mismatched, ruling 26) | the platform | yes |
| 6 Executed → settled | Legs affirm; `Executed` means every affirmation is in, *not* that the asset moved; **settled** follows the receiver's claim (ruling 42(c), `claimed_at`) | the chain, the platform's claim | yes |
| 6′ Rejected → reverted | A refusal is signed with `accept = false`; the platform drives the sender's revert; `reverted` when the last leg lands | the platform | yes (the on-chain half is a walkthrough item, spec 18) |
| 7 Audited | After the fact: cap table at a block, supply, verdict coverage, evidence completeness → exceptions → attestation | the auditor's checks, then a person | **new (C3, W2)** |

Two things the founder should notice. A **hold** is cheap and safe because the chain cannot proceed without the platform's signature: holding is simply *not signing yet*. And step 3 is where the **dial** lives — level 0 refers everything (a human mediator, fully manual), level 1 is the demo, and an agent later becomes an author kind at step 4, with the referral policy deciding what it may decide alone.

## 5 · The mediator — requirements

- **M-1 The queue.** Every settlement awaiting a person is one row: asset, kind, counterparties as the platform knows them, amount, grounds for referral, age, held-by. Per asset on the Mediate tab; across assets in the Inbox. Ordered by age; nothing is hidden by default.
- **M-2 The case panel.** Opens the case file (§2): both verdicts with codes and ruleset version, the referral's grounds, the legs and their statuses, the evidence rows so far, prior decisions and holds, any open exception on the asset. Rule 12 stands: codes and grounds on this surface, plain words to the investor.
- **M-3 The decision.** Affirm · Refuse · Hold, each requiring a reason code from a small controlled list and allowing a note; recorded as a verdict with author `person` and the seat id; the measured clock; immutable — a change is a new decision that supersedes. Affirm and Refuse raise the `mediate` job exactly as the rule engine's decisions do today; Hold raises nothing and sets an expiry.
- **M-4 The referral policy.** Per asset, per kind; a level and its parameters (threshold amount in the offering's currency, sample rate with the draw's seed recorded, "first time this counterparty", "verdict drift", "while an exception is open"). Every change is a new version with its author; a referral cites its version. Who may set it is D-1; only a person ever changes it (I-15).
- **M-8 The policy report.** Derived on demand from the referral and decision rows, never stored as numbers: referrals by ground, outcomes of the decisions that closed them, time in queue, holds and their durations — per asset, per policy version, per period; exportable; the evidence on which the dial is moved, and what a regulator asks for (W3).
- **M-5 Settlements raised by others.** Today's queue ("Settlements raised by others", `ingested-section.tsx:182`; refuse only, default-refuse under `NO_APPROVAL_PATH_FOR_EXTERNAL_SETTLEMENTS`, ruling 31) becomes a kind in the same queue with the same case panel. The approve path is D-3.
- **M-6 The dial.** Level 0 → 1 now; the `agent` author kind ruled now, built in R2; whatever the level, a person can take any not-yet-signed case; whatever the author, a decision may be stricter than the rule engine and never looser (I-14) — a wrong refusal is corrected by a new verdict on corrected facts, never by an override.
- **M-7 Separation.** The seat strip shows every seat the person holds on the asset; a case in which the person is a counterparty is shown but cannot be decided by them (I-6); SoD policy warnings are visible, not modal.

## 6 · The auditor — requirements

- **A-1 Read-only by construction.** The auditor seat's writes are exceptions and attestations, nothing else; the database role the desk uses for auditor reads holds no other grant (the pattern of ADR-0010).
- **A-2 The cap table at a block.** Holders and positions from the projection (ADR-0018; durability proven by restore, C46), as at a chosen block; totals; the diff against the previous attestation's block.
- **A-3 The supply check.** Declared (`assets.total_supply`) · minted · committed · summed positions, and whether they agree — the `mint-audit` one-shot's result as stored. "Run the audit now" waits for `serve` (M4); until then the check shows its last run and its age, stated, never dressed as health (C48a's rule).
- **A-4 Verdict coverage.** Every settled settlement of the asset carries a settlement-time verdict and the decision that signed it; every refusal carries a revert that completed. Gaps are exceptions.
- **A-5 Evidence completeness.** For each settlement, the expected `chain_evidence` steps are present with block hashes; a missing step is an exception, not a dash.
- **A-6 Exceptions.** A typed, dated list per asset: kind, settlement or holder, block, detail, status (open / explained / closed), who closed it and why. An open exception is visible to the asset's mediators and may be a referral ground (M-4).
- **A-7 The attestation.** Asset, block, period, the checks' results as at that block, the exceptions in scope, a free-text finding, the seat, the measured clock; exportable as a file; a new attestation never edits an old one.
- **A-8 What the auditor sees decrypted.** In M3, balances as the platform's auditor key decrypts them, for the assets the seat is on and no other. A human auditor's own key is D-11.

## 7 · The issuer and the operator admin — requirements

Most of the issuer's work exists on `/signed-in/issuance` as one long page (legal entity, asset, settlements raised by others, rulesets, invitations, offerings, chain panel — `issuance/page.tsx:221–232`). M3 re-homes it under the asset's **Issue** tab without changing what it does, and adds the seat and policy administration.

- **I-1 The asset page.** Crumbs Desk › asset; a seat strip; tabs by the seats held (Issue · Mediate · Audit), the others shown as ghosts with "no seat" and a toggle to hide them.
- **I-2 Seats.** The operator admin grants and revokes seats from the asset page: a professional invitation by email (D-5), accepted at sign-in, recorded. The Desk's cards derive from seats.
- **I-3 Policies.** Referral policy (M-4) and SoD policy per asset, with the warning text the desk shows when SoD permits what a real operator would forbid.
- **I-4 The evidence screen** (exists) becomes the issuer's rendering of the case file; nothing removed.

## 8 · The console — requirements (Run)

- **R-1** A platform seat opens Console: tenants, service status (`chain_service_status`: fresh / stale / none, one row per instance), jobs by state, the Tier-0 custody summary, and **Reset the demo** (§12).
- **R-2** Platform staff never act inside a tenant's queue from the console; to mediate a demo asset they hold a seat on it like anyone else.

## 9 · Invariants — true from increment 1, each with a red-first test

1. **I-1 No seat, no view.** A request renders only what the session's seats in *the tenant the request names* allow. Decoy tests: a person with a mediator seat on tenant A's asset, and a membership in tenant B, sees nothing of B's assets on A's desk and nothing of A's on B's — red first.
2. **I-2 The tenant is bound per request, never by the first membership.** `withTenant` (`db/index.ts:210`, `set_config('app.tenant_id')`) is called with the tenant the route names after the session proves a seat or membership there; `getTenantForUser`'s `.limit(1)` is retired. A person with seats in several tenants switches tenant by URL, not by a hidden default.
3. **I-3 No signature without a persisted decision** (ADR-0020 d2, ruling 26). A human decision is a verdict row first; the `mediate` job cites it; the schema refuses a mismatch.
4. **I-4 A decision is immutable; a change is a new decision** — and every decision carries author kind, seat, reason code, the measured clock.
5. **I-5 The auditor seat writes only exceptions and attestations.**
6. **I-6 A person never decides a settlement they are a party to.** Code, in every tenant, regardless of SoD policy.
7. **I-7 Every refusal is followed by a revert** (ADR-0020 d4) — a refusal that leaves a balance locked is an exception the auditor sees.
8. **I-8 Codes for professionals, words for investors** (rule 12). No reason code reaches `/m/[slug]`.
9. **I-9 A hold changes nothing on chain and hides nothing.** A held settlement is still pending to the investor, still in the queue, still ingested if the chain moves.
10. **I-10 The settlement names its asset and its kind.** Ruling 30 extended: `kind` is a column, not a join.
11. **I-11 The demo fixture is deterministic and resettable**; every walkthrough starts from the same place.
12. **I-12 The platform's auditor seat on an asset is never relinquished** (§10a); whatever else moves, Fiamora keeps the reading power that makes the register of holdings possible.
13. **I-13 No code assumes `decimals = 0`.** Token quantities are minor units with the asset's exponent; one formatter, one parser, no floats (§10a F-2, C26).
14. **I-14 The ratchet.** The referral policy applies only to an allowed verdict; a person or an agent may turn a yes into a no or a hold, never a no into a yes. A refusal is corrected by correcting the facts and recording a new verdict.
15. **I-15 The dial is turned by a person, never by the thing it constrains.** A referral policy changes only by a human act, recorded as a new version; an agent may propose a change with its evidence and never apply one.

## 10 · Secondary trading — what we do now, and what we deliberately do not

The founder's context: part two of the platform lets investors trade tokens with each other, and the same mediator and auditor roles will mediate and audit those trades. On this chain a secondary trade is what the desk already calls an *external* settlement: an instruction between two accounts, both of which may be ours, that the platform's mediator key must affirm before it executes. SPEC-0004 left the approve path for such settlements "deliberately NOT ruled … Trigger: the charter" (spec item 17, `SPEC-0004-chain-slice.md:1399`; closeout register `:181`). This is that charter, so it must at least say what it is not deciding.

**Done now, because it is cheap and it is the difference between "a new kind" and "a rewrite":**

- The queue, the case file, the decision and the referral policy are keyed on the **settlement**, never on the order (an order exists only for issuance).
- `kind` is a column on the settlement (I-10); every desk surface filters and labels by it; a trade will be a value, not a table.
- A decision's verdict names a **subject and a counterparty** (`context`), so a two-party judgment has somewhere to live; `SELL` already exists as an action word (`compliance/index.ts:76–82`).
- The rules a settlement is judged under belong to the **asset**, so that "may this person hold this asset" is answerable for a buyer who never subscribed. Today the only ruleset binding is the offering's (`offerings.ruleset_version`), and an asset may have several offerings. Spec item 17 says the path is "pinned through the asset's own offering, since `chain_assets.offering_id` already exists" — **it does not**: `chain_assets` at `1a61b70` carries `asset_id`, `supply`, `chain_total_supply`, `max_seats`, `burst_state` and no offering column (`schema.ts:1325–1440`; the sentence arrived with #123). A finding for the register, and a small design point for D-3: an asset needs a governing ruleset of its own, or a designated offering, before a transfer can be judged.
- The cap table at a block (A-2) and the holder register (ADR-0018) already describe positions that change hands; nothing in the audit assumes the issuer is always the sender.
- Referral policy is per **(asset, kind)**, so trade thresholds and issuance thresholds are different numbers from day one.
- I-6 is written for two parties, not one.
- "Venue" stays reserved.

**Not now:** an order book, matching, price discovery, quotes; the payment leg (delivery-versus-payment in fiat or a stablecoin — today the money side is the ledger's balanced entries and D2's bank transfer); market-abuse surveillance and best execution; a secondary marketplace UI; and the regulatory perimeter of operating a trading venue in the UK, which is a different activity from arranging a primary raise and needs advice before it needs code. The approve path for external settlements (D-3) is the one item where "now" and "later" meet.

## 10a · Future requirements noted 29 September — key custody (F-1) and token divisibility (F-2)

**F-1.** The founder: the platform holds every key and does every signature today because it is convenient, user-friendly and good enough for the demonstration; at some future time the platform must be able to **relinquish control of keys** so that individuals control them on their own behalf — through a separate wallet, or a custodian who manages private keys for the user — and **AI agents may be trusted with certain keys** so they can audit or mediate quickly. Not to be done lightly; carefully thought through when the time comes; not in M3. ADR-0019 decision 5 (managed key custody: threshold service, qualified custodian, browser-wallet self-custody; "counsel first"; "KMS-shaped from day one so the swap is an adapter") is the recorded path, and self-custody of a confidential asset needs its own spike because the holder must hold the proving state, not only the key.

**What M3 does so that F-1 meets no blocker — cheap now, expensive later:**

1. **A custody mode on every chain account** (`chain_investor_accounts`, `chain_issuer_accounts`): `platform` implemented; `custodian`, `self`, `agent` reserved. A person is never the key; a key is an attribute of an account with a history.
2. **Three records, not one:** the desk's seat (a person's power), the chain's seat (key material on the asset), and the *signing arrangement* (which key signs for which account or seat, under which custody mode). A custodian or an agent's key store is a new row in the third, never a rewrite of the first two.
3. **"Awaiting signature" is a named state** in the lifecycle (§4) and the case file, built for no one in M3. A custodian's or wallet's signature is asynchronous and may be declined; a hold already teaches the desk that "not signed yet" is normal.
4. **`kind` reserves `migration`:** moving a holding from a platform-held account to a self-held one is a settlement between two accounts of the same beneficial owner, mediated and audited like any other.
5. **The platform's auditor seat is never relinquished** (an invariant, I-12). It is what keeps the register of holdings (ADR-0018) readable whoever holds the account keys; account keys may leave, the auditor's eyes stay.
6. **The free second slot is reserved by policy** (`max_seats` is 2; Fiamora's key takes slot 0 as both roles; seats are fixed at `create_asset`, no rotation, no recovery). Default: an independent auditor's key (regulator, external auditor, a client who insists). A second *mediator* key only by an explicit per-asset ruling at creation, because every settlement then waits for that signature too (`pending_affirms = 2 × legs + mediators`). A key on a seat is decided the day the asset is born or by asset migration, never later.
7. **Refusal cleanup is the platform's only while it holds the sender's keys** (ADR-0020 d4; SPEC-0004's closed-holder-set argument rests on it). With self-custody the promise becomes "the sender is asked; the auditor flags a revert that does not land" — A-4 already covers it.
8. **Agents in two stages.** An agent as an *author of decisions* (author kind `agent`, R2) needs no key: the platform's key signs against its persisted verdict exactly as for a person. An agent *holding a key* is F-1's custody slice plus a seat provisioned at the asset's creation — stage two, later.

**F-2. Token divisibility.** The founder's requirement, in his words: "the user has the perception that they can specify fractional token amounts even if behind-the-scenes we are using integer calculations only" — real numbers to six decimal places, six being the Polymesh convention; the money-side trick (integers in minor units, the point put in and taken out only at the edges), which Substrate chains and the confidential-asset pallet already do — the leg amount is a `u64` count and the asset's `decimals` is display metadata. Not now. The facts, from the tree: every `createAsset` sends `decimals = 0` and a CHECK pins it (C13, `SPEC-0004-chain-slice.md:273`; `schema.ts` on `chain_assets.decimals`); on-chain amounts are integer counts, `u64`, crossing the seam as integers or strings and never floats (C26, `:363–368`); the supply ceiling of **100,000,000 tokens per asset** (founder ruling R3, reaffirmed at G0 15 Sep) is not a chain limit — the pallet's own `maxTotalSupply` is 2⁴⁸−1 — but a **decryption-cost choice**: Fiamora decrypts every leg as mediator and auditor, the cost is a discrete-log search that is flat at ~1 ms up to 10⁸ and then climbs (0.22 s at 10¹², 1.9 s at 10¹³, 6.8 s at 2⁴⁵; re-measured PR 10, flat edge 2·10⁸ under release — `SPEC-0004-chain-slice.md:81–116`, `docs/gates/pr-10-decrypt-curve.md`). **Decimals are paid for in decryption time**: at six places one token is 10⁶ on-chain units, so a leg of 100 tokens sits at the flat zone's edge and a leg of 10⁶ tokens costs about a quarter of a second, on every settlement, forever. Divisibility is therefore a per-asset budget — `supply × 10^decimals` against the measured curve — and a founder ruling on the ceiling **in minor units**, with the curve as the price list, when the time comes.

**What M3 does so that F-2 meets no blocker:**

1. **Token quantities are (minor units, decimals), like money is (minor units, currency).** `assets.total_supply`, `offerings.tokens_offered`, `orders.tokens`, `chain_settlement_legs.amount` and the projection's positions are read as minor units from now on — a doctrine line, no migration, since `decimals = 0` makes them equal to counts today — the card prints `assets.total_supply` at the chain row's exponent, so when decimals per asset arrive the unit of `assets.total_supply` is ruled with the asset's own `decimals`. ADR-0011's money already lives this way (exponent-agnostic; 0-dp and 3-dp fixtures), so the pattern is in the house.
2. **One formatter, one parser.** Every display of a token quantity on the desk (cap table, supply check, case panel, holdings) and on the marketplace ("You hold N", "units → £") goes through a single function that takes the asset's `decimals`; nothing in the code assumes zero. The CHECK pins the data; this pins the code. C26's ban on floats stands and is what makes six places safe later.
3. **Rounding is ruled once, at the order boundary.** Consideration = tokens in minor units × price in money minor units ÷ 10^decimals, rounded to the currency's minor unit by a stated rule (recommend round-half-even), the rule recorded on the offering, the residue a ledger fact never dropped; Σ considerations = Σ ledger entries is an auditor check (A-4's neighbour).
4. **Decimals are per asset, chosen at tokenisation, immutable after** (the chain fixes them at creation, as it fixes the seats), and constrained by `instrument_type`: an equity share is indivisible in UK company law, so `equity_share → 0`; fund units are routinely fractional, so `fund_unit → 0–6`; loan notes trade in denominations, so `bond_note → 0` unless the issue says otherwise; `revenue_share` the issuer's choice. Existing assets stay whole; a change is a new asset (an asset migration, as with seats). Counsel confirms the instrument rules before the first divisible asset.
5. **Tokens are authoritative; money follows.** An order names a token quantity; the money is derived. Where an investor types money ("invest £1,250"), the marketplace converts to tokens by the offering's rule and shows the tokens before the order is placed.
6. **The reference UI's `toSmallestUnit()` (`parseFloat`, `Math.floor(amount × 10^decimals)`) remains the counter-exhibit** (C26); parsing "12.345678" into minor units is string arithmetic, never a float.

## 11 · The journeys — a day in the life, against the demo fixture

These are the stories the increments make clickable; each becomes the walkthrough checklist for the increment that lands it.

**Priya, mediator on Riverside Loan Notes (B) and Walkthrough Ordinaries (A).** She signs in and lands on the Desk: two cards, and the Inbox shows 3 waiting. She opens the Inbox: a first-time counterparty on B (referred, grounds `FIRST_COUNTERPARTY` — the referral and decision codes in these stories are proposed words, not the tree's), an order above B's £25,000 threshold, and a sampled clean case on A. She opens the first: the case panel shows the order-time verdict (allowed, ruleset 2026-09-01.2), the settlement-time verdict (allowed), the legs (sender affirmed, receiver pending, mediator pending), no evidence yet beyond `SettlementCreated`. She affirms with reason `COUNTERPARTY_REVIEWED` and a note; the row leaves the queue; within a minute the case shows the `mediate` job done and the evidence row for the affirmation. The second she holds for 24 hours (`AWAITING_SOURCE_OF_FUNDS`); the investor still sees *Settling*. The third she affirms. Her decisions appear in the history with her name, not "the rule engine". *(C2 read-only shows the queue and the panel; W1 adds her three buttons.)*

**Tom, auditor on A.** He opens A › Audit. The cap table as at block 41,880: seven holders, 4,300 of 5,000 units in positions, 700 unissued; the supply check's last run (2 h ago) agrees four ways. Verdict coverage: one exception — settlement `…9c1e` was refused on 25 Sep and its revert has not landed; status open. He reads the case, sees the revert job queued and failing on `no recorded mediator seat`, leaves the exception open with a note, and attests the month for A at that block with one finding. The attestation is in the history and downloadable. Priya, opening A's queue tomorrow, sees "1 open exception on this asset" beside the sampled case. *(C3 read-only; W2 adds the attestation and the exception's status.)*

**Martin, issuer on A and (in the demo) mediator on A too.** He publishes an offering on A. Tom's other persona, an investor on Halford Demo's marketplace, invests through the existing `/m/halford-demo/invest`; the order is accepted; a settlement is raised; A's level-1 policy refers it because the amount is above threshold. On the desk Martin sees the case in A › Mediate with the seat strip's warning: *you hold issuer and mediator seats on this asset — the demo operator permits this; a real operator would not.* He affirms it. The investor sees *Settling* then *Settled*; Martin's evidence screen shows the same case. *(C1 gives him the desk, the asset page and the tabs; the warning is W4; his affirm is W1.)*

**Ade, operator admin at ABC Fintech.** From C › seats she invites Priya as mediator on Cinecity Fund by email; Priya accepts at her next sign-in and C appears on her Desk. Ade sets C's referral policy to level 1 with a £10,000 threshold; the change is in the policy's history with her name. *(C1 for the seat model and the seed; the invitation and policy screens are W3/W4.)*

**Platform staff.** Console: service fresh (last heartbeat 12 s), 2 jobs queued, 0 failed; Reset the demo puts every asset and settlement back to the fixture's state. *(R1.)*

## 12 · The demo fixture — a requirement, not an afterthought

Two operators (Halford Demo Ltd; ABC Fintech Ltd), three assets (A Walkthrough Ordinaries, B Riverside Loan Notes, C Cinecity Fund), settlements in every domain state and of both origins, at least one held case, one open exception, one prior attestation, four personas holding the seats the journeys need, and the existing investor portal wired so that a real invest on `/m/halford-demo/invest` produces a real case on the desk. Seeded by a script from a fixed clock, resettable from the console (R-1), and the same on the founder's Mac as in CI. Built in C1 and grown by every later increment. The fixture has two layers: the platform layer everywhere; the chain layer only where no gateway uses the database, because the watcher's seat catalogue reads every on-chain id it finds (C1d); a held case arrives with W1 and a prior attestation with W2.

## 13 · Glossary

**Seat** — a person's role on one asset (issuer, mediator, auditor), granted and recorded; or the platform seat. **Case** — a settlement and everything recorded about it. **Decision** — a persisted verdict with an author (rule engine, person, agent). **Referral** — the policy's act of sending a settlement to a person. **Hold** — a person's "not yet", with expiry. **Affirm / Refuse** — the decision's two outcomes, then signed by the platform's key. **Exception** — an auditor's typed finding. **Attestation** — an auditor's signed statement at a block. **Settling · Settled · Not completed · Returned** — the investor's words for pending · settled · rejected · reverted. **Operator** — the tenant. **Platform** — Fiamora. **Marketplace** — the investor's surface; **venue** — its spec name, reserved for trading. **Kind** — issuance, external now; transfer, redemption, trade later.

## 14 · Out of scope for M3

The marketplace slices S1–S7 (the offering page, acknowledgements, signing, request to participate, funding, statements); the deploy slice (M4) and "run the audit now"; an agent author (R2 builds the kind, not the agent); e-mail notifications; a human auditor's own key; the approve path for external settlements beyond what D-3 rules; anything secondary-trading beyond §10's "done now" list.

## 15 · Decisions for the founder

Each with the architect's recommendation. **Ruled by the founder on 29 September 2026: all thirteen as recommended.** Kept in full so the reasoning stays with the ruling.

- **D-1 Who sets the referral policy?** *Recommend:* the operator admin, per asset; a mediator may propose; every change recorded with its author. Not the issuer alone (it is the issuer's settlements being referred).
- **D-2 What is a hold, and how long?** *Recommend:* ours and off-chain; a reason code and an expiry (default 24 h, max 5 days per hold); at expiry the case returns to the top of the queue marked "hold expired" — a reminder, never a decision; renewable, each a row; an optional per-asset cap on total time held, after which the case escalates to the operator admin; the chain's own expiry, if any, is measured in M3 and the default set below it.
- **D-3 The approve path for external settlements (spec item 17).** *Recommend:* rule the word now — `TRANSFER`, ruleset-judged, subject = the receiver, counterparty in context, judged under a ruleset that belongs to the asset (a governing ruleset per asset, or a designated offering — the column item 17 relies on does not exist, §10) — and build it only when secondary trading is chartered. Until then the default-refuse posture stands and its rows stay findable. Ruling the word costs nothing and keeps item 17 honest.
- **D-4 Operator vs platform.** *Recommend:* adopt ADR-0012's words on the desk: the operator is the tenant; the console is the **platform's**; the wireframe's "Console (operators only)" becomes "Console (platform staff)". The persona "operator" in the Seats Wireframe is renamed.
- **D-5 How seats are granted.** *Recommend:* by the operator's owner/admin, through a professional invitation by e-mail — the existing invitation mechanism with a `kind` (investor · seat) rather than a second table — accepted at sign-in, recorded, revocable from the asset page.
- **D-6 The attestation's scope.** *Recommend:* per asset, at a block, over a period the auditor states; monthly is a convention, not a rule.
- **D-7 SoD defaults.** *Recommend:* a real operator's default is *forbid* issuer + mediator on the same asset; the demo operator's is *permit with warning*; I-6 (a party never decides) is code everywhere.
- **D-8 Author kinds.** *Recommend:* `rule_engine | person | agent` ruled now; `agent` unused until R2.
- **D-9 Notifications in M3.** *Recommend:* none; the Inbox count is the notification. E-mail on referral is a later increment.
- **D-10 The case file.** *Recommend:* a view composed at read time in M3; new tables only for seats, referrals and holds, decisions' authorship, exceptions and attestations.
- **D-11 A human auditor's own key.** *Recommend:* later, with the deploy slice or the secondary milestone; Tier-0 stays the auditor key in M3.
- **D-12 The order.** *Recommend:* C1a → C1b → C1c → C1d → C2 → C3 → W1 → W2 → W3 → W4 → R1 → R2 → R3, desk-first as the founder ruled on 29 Sep; the marketplace slices queue behind R3. C1 is split four ways so the first bite is small: C1a the seat model with its design page and decoy tests (`SPEC-0005-seat-model.md`), C1b the Desk, C1c the asset page, C1d the fuller fixture.
- **D-13 The free second seat.** *Recommend:* reserved by policy for an independent auditor's key; a second mediator key only by an explicit per-asset ruling at creation (§10a item 6). Recorded per asset when it is tokenised.

## 16 · The backlog — Now / Next / Later

**Now (Crawl).** C1a the seat model: the `seats` table born with RLS, the tenant bound per request from `/o/[slug]/…`, ten decoy tests red first, a plain list by seats, the fixture's people and assets (a Builder day). C1b the Desk: cards by seats, the investor card as a link to the marketplace, the `/o` chooser, the sign-in landing, a dev-only persona switch if the stub is too slow. C1c the asset page: crumbs, the seat strip, the tabs shown or ghosted by seats, the issuance page re-homed under Issue. C1d the fuller fixture: settlements in every state and both origins, a held case, an open exception, a prior attestation, the investor portal wired to produce real cases. C2 Mediation read-only: the queue and the case panel on the fixture. C3 Audit read-only: the cap table at a block, the supply check as stored, verdict coverage, evidence completeness, exceptions listed.

**Next (Walk).** W1 the referral policy at level 1 and the human decision (the first write; the mediate job raised from a person's decision). W2 the attestation and exception status. W3 the Inbox across assets and professional invitations. W4 separation of duties as policy with the warning.

**Later (Run).** R1 the console and Reset the demo. R2 the agent author kind and the dial. R3 demo polish. Then the marketplace slices S1–S7; then M4 (deploy) with the prologue-under-release measurement taken during M3; then secondary trading, its own charter.

Each increment: a half-page brief (what you will be able to do; how you check it in five to ten clicks; the decisions the brief makes, so they are vetoed there and not in the app; what is out; the tests written red first), the founder's "go", a branch from `main`, a draft PR with CI green, the architect's audit of every commit read-only on the founder's clone, the founder's click-through against the brief's checklist, fix-ups as new commits, the founder's "accepted" and his press of the merge. Every UI increment ships its own screenshots, generated by a Playwright script against the fixture and committed with the PR; any decision the Builder had to take beyond the brief is listed in the PR under *decisions taken*. The log gains a row per increment; the roadmap is redrawn weekly; a live sitting only where an increment signs on chain (W1 is the first, and it can be short).

## 17 · Register

Findings reported and not yet fixed, each with the vehicle that closes it — a merged PR body is not a tracked home (CLAUDE.md, workflow rule 6).

| id | found | what | vehicle |
|---|---|---|---|
| R-1 | 1 Oct 2026, C1b commit 4 | The `TenantCreated` repair narrowed: `recordTenantCreated` on every sign-in repaired an event lost between provisioning's two transactions (ADR-0005); it now runs only on the none-at-all branch, so a person whose tenant was provisioned and whose event was lost lands on that tenant's desk next time and is never repaired. | R1, the console owning tenant creation |
| R-2 | 1 Oct 2026, C1b | The Rust interpreter tests' fixtures are left on the gate database (`services/chain/gateway/src/interpret.rs:2258`, namespace `aa11bb00-…`: 32 tenants, 6 invitations, 58 settlements on `fiamora_scratch`) and not swept. | a chain chore PR |
| R-3 | 1 Oct 2026, C1b | Five assertions count whole tables and fail on a lived-in database: `invitations.test.ts:214`, `settlement-refusal.test.ts:253`, two more in `invitations` and `orders` that a Rust run's leftovers trip, and the smoke's verdict count (`smoke.mjs:2044`). | **closed** — C1c, commits 1–2 (`e234a80`) |
| R-4 | 1 Oct 2026, C1c's brief | The F-2 supply-unit note (§10a, guard 1): the card prints `assets.total_supply` at the chain row's exponent, so when decimals per asset arrive the unit of `assets.total_supply` is ruled with the asset's own `decimals`. | F-2's day |
| R-5 | 2 Oct 2026, C1c commit 6 | The segment's `not-found` boundary is pre-rendered in every `/o` page's Flight payload, so "You hold no seat here." is in the source of every desk and asset page a person can open. No data crosses with it; it is Next's mechanism, not a leak — but a negative sweep for the bare words matches every page. | every negative sweep names what it sweeps for (CLAUDE.md rule 30) |
| R-6 | 2 Oct 2026, C1d's brief | The gateway watcher's seat catalogue (`services/chain/gateway/src/watcher.rs`, `seat_catalogue`) reads every `chain_assets.on_chain_asset_id`, bounds the decryption search by the largest and the amount search by each supply, so fixture rows are a hazard to a running watcher. The fixture's chain layer is refused where a gateway's heartbeat is under ten minutes old, and takes an id below the largest. | the chain chore PR with R-2, if the fixture ever needs the watcher to skip its rows |
| R-7 | 3 Oct 2026, C2's brief | The readback healing is tenant-blind: migration 0037's `FOR SELECT TO fiamora_chain USING (true)` lets each tenant's `heal_readbacks` pass find every tenant's unhealed asset and tag it wrong; the seat insert then collides under the wrong tenant and RLS refuses it, the first refusal ends the pass, the count never falls. | the chain chore PR with R-2 |
| R-8 | 3 Oct 2026, C2's brief | A halted watcher is revived only by a restart: after five failed node connects `serve` sets a flag and never retries the watch until restarted; the drain keeps running. | the chain chore PR |
| R-9 | 3 Oct 2026, C2's brief | The heartbeat outlives a long lap: written once per loop, so a catch-up harvest or a two-extrinsic job runs past the 120 s staleness threshold and the panel says "not draining" while the worker drains. | the chain chore PR |
| R-10 | 3 Oct 2026, the C1d walkthrough | The live settlement never completes: `judgeSettlement` raises the mediate job but nothing calls it, so a clean platform settlement stops with both parties affirmed and no mediator affirmation. | **closed** — C2 |

## Appendix — the facts this page rests on (main at `1a61b70`)

| Fact | Where |
|---|---|
| Tables: tenants, users, memberships (owner·admin·member), marketplaces, invitations, participations, legal_entities, assets, offerings, orders, events, ledger_accounts, ledger_entries, rulesets, kyc_cases, verdicts, chain_assets, chain_issuer_accounts, chain_investor_accounts, chain_settlements, chain_settlement_legs, chain_holdings_events, chain_jobs, chain_evidence, chain_asset_seats, chain_account_states, chain_service_status, chain_events, chain_watcher_cursor | `apps/web/src/db/schema.ts:93–2566` |
| `chain_settlements`: origin, order_id, chain_asset_id (ruling 30), domain_state pending·settled·rejected·reverted, verdict_id + verdict_allowed (ruling 26), ingest_disposition recorded·unindexed·cleared, claimed_at (ruling 42(c)) | `schema.ts:1541–1736` |
| Legs: sender/receiver status pending·affirmed·rejected·finalized; mediator status pending·affirmed·rejected | `schema.ts:1737–1886` |
| Verdicts: subject, action, allowed, reasons, ruleset_version, context, reference; rulesets: version, definition (jurisdictions, categories, min/max), status | `schema.ts:1167, 1004` |
| Actions and reason codes; `evaluate`; `recordVerdict` | `apps/web/src/modules/compliance/index.ts:55–112, 852, 1062, 1527` |
| The verdict's second run; the operator's queue for settlements raised by others; refuse | `apps/web/src/modules/platform/index.ts:3554, 3694–3760` |
| First-membership tenant selection; per-request tenant binding | `platform/index.ts:222–234`; `apps/web/src/db/index.ts:210–217` |
| The operator's page and its sections; the evidence screen | `apps/web/src/app/signed-in/issuance/page.tsx:221–232`; `signed-in/orders/detail/[orderId]/page.tsx:60–135` |
| Chain seats: key material per asset, is_mediator, is_auditor | `schema.ts:2248` |
| Evidence: step, extrinsic hash, block number and hash, events, observed_at; append-only | `schema.ts:2173` |
| Jobs: tokenize, provision_investor_account, settle, mediate, claim, revert; queued·running·done·failed | `schema.ts:1974` |
| The verdict runs twice; refuse by default; every rejection followed by a revert; mediation is not a pre-trade gate | `docs/adr/0020-the-verdict-runs-twice.md:33–55` |
| Tenant = operator; legal entity = issuer of record; the venue axis | `docs/adr/0012-issuance-domain-model.md:21–60` |
| The approve path for external settlements — "Trigger: the charter" | `docs/specs/SPEC-0004-chain-slice.md:1399`; `SPEC-0004-closeout.md:181` |
| Routes today: `/`, `/sign-in`, `/signed-in`, `/signed-in/issuance`, `/signed-in/orders/[offeringId]`, `/signed-in/orders/detail/[orderId]`, `/m/[slug]`, `/m/[slug]/invest` | `apps/web/src/app/**/page.tsx` |

*— the architect, 29 September 2026*
