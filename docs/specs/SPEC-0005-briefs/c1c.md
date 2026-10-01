# C1c — the asset page · increment brief

**SPEC-0005 · Milestone 3 · Crawl · increment 3 of 13 · written 1 October 2026, late evening, for the founder's morning · the architect · awaiting the founder's "go" · builds on `main` at `2d5a1c0` (C1b merged 1 Oct 22:29)**

**One sentence.** A card on the desk opens its asset's page — crumbs, a strip of who holds which seat on it, and three tabs, Issue · Mediate · Audit, each live only where you hold that seat and a ghost that says *no seat* where you don't — with the Issue tab reading the asset's facts, its chain panel and its offerings from the pages that exist today, and nothing written anywhere.

## What you will be able to do

Click Riverside Loan Notes on Priya's Halford desk and arrive at its page: *Desk › Riverside Loan Notes*, the operator and your name, a strip saying *your seats: mediator · auditor* and listing every seat on the asset — Martin H. · mediator; Priya S. · mediator, auditor — then the tabs. Mediate and Audit are live; Issue is a ghost marked *no seat*, which a link hides and shows. As Martin, Walkthrough Ordinaries opens on its Issue tab: the asset's facts, *not yet tokenised*, *offerings: none yet*, and one link to the issuance page where tokenising and offerings still happen. An asset you hold no seat on in this operator, an asset of another operator, or an id that is nobody's: the one refusal, the same bytes as every refusal since C1a. And `pnpm test` on your own database goes fully green, because the four assertions that counted whole tables now count only what they planted.

## How you check it — ten clicks, fifteen minutes

1. Sign in as `priya@halford.demo` → `/o` → Halford Demo Ltd → click **Riverside Loan Notes** → `/o/halford-demo/assets/<B's id>`: crumbs *Desk › Riverside Loan Notes* (Desk a link back); the header as the desk's; the strip — *Your seats: mediator · auditor* and *Seats on this asset: Martin H. · mediator · Priya S. · mediator, auditor*; tabs **Mediate** and **Audit** live, *Issue · no seat* ghosted; the page opens on Mediate, the first live tab, which says *Mediation arrives in C2 — the queue and the case file.*
2. Click **Audit**: *Audit arrives in C3 — the cap table at a block, the supply check, verdict coverage, exceptions.* Click **hide ghosts**: the Issue ghost disappears, the two live tabs stay; **show ghosts** brings it back.
3. Click **Walkthrough Ordinaries** on the same desk: strip *Your seats: mediator*; seats on it — Martin H. · issuer, mediator · Priya S. · mediator · Tom R. · auditor; Mediate live, Issue and Audit ghosts. Sign out.
4. Sign in as `martin@halford.demo` → Walkthrough Ordinaries → opens on **Issue**: the facts line (*Walkthrough Holdings Ltd · ordinary shares · supply 5,000 · not yet tokenised*), *Offerings: none yet*, and the link *Tokenize and manage offerings on the issuance page →* which opens `/signed-in/issuance` as it always has; Mediate live, Audit a ghost.
5. Same session → type `/o/halford-demo/assets/<C's id>` (ABC's asset, under Halford's address) → **You hold no seat here.**; `/o/halford-demo/assets/not-an-id` → the same words, the same status; `/o/abc-fintech/assets/<A's id>` → the same. Sign out.
6. Sign in as `tom@halford.demo` → `/o/halford-demo/assets/<B's id>` (he holds a seat at Halford, but not on B) → **You hold no seat here.**; `/o/halford-demo/assets/<A's id>` opens: *Your seats: auditor*, Audit live, Issue and Mediate ghosts. Sign out.
7. Sign in as `ade@abc.demo` → ABC's desk (no cards) → type `/o/abc-fintech/assets/<C's id>` → the page opens by his membership: *Your seats: none*, *Seats on this asset: Priya S. · mediator*, three ghosts, and *You belong to this operator but hold no seat on this asset.* Sign out.
8. On any desk, the cards are now links and nothing else on a card is: hover shows `/o/<slug>/assets/<id>`.
9. In the terminal: `pnpm test` on your `fiamora` database — **all green**, the two that failed on the 1st included: the whole-table counts now count the rows each test planted.
10. The PR's screenshots under `docs/gates/c1c/`: the asset pages per persona and tab, the ghost toggle, the three refusals of click 5 — one picture, the same bytes as C1a's and C1b's refusals.

If any line reads differently, that is the finding; write it down in whatever form is quickest and stop there.

## The decisions this brief makes (veto here, not in the app)

- **The route** is the design page's: `/o/[slug]/assets/[assetId]`, the asset's id in the address (it is not a slug and gets none).
- **Who may open an asset's page:** a person with a live seat on *that asset*, or a membership of the operator. A seat elsewhere in the same operator does not open it (Tom on B is refused). Anyone else — another operator's asset, an id that is nobody's, a slug that is nobody's — gets the one refusal, the same words and status as C1a's (`DeskRefusal`): the page cannot be used to learn which assets exist. The resolver is `resolveAsset(desk, assetId)` on top of `resolveDesk`, the asset read under the desk's tenant — the composite key and the policy are the check, as the design page's decoy 3 says.
- **The seat strip:** the person's own roles on this asset first; then every live seat on it — display name, else email, and the roles — oldest grant first; a revoked seat absent. Visible to anyone who can open the page: a mediator should know who the auditor is. Granting and revoking are W3's; the strip is read-only.
- **The tabs:** Issue · Mediate · Audit, in that order; live when the person holds that role on this asset; otherwise a ghost that reads *no seat*, not a link. A link toggles `?ghosts=hidden` — a query parameter, because the page carries no client JavaScript (the house rule its tests enforce). The page opens on the first live tab; a member with no seat sees three ghosts and the sentence *You belong to this operator but hold no seat on this asset.*
- **The Issue tab is read-only and re-homes the reads, not the writes:** the card's facts line; the existing `ChainPanel` component when the asset is tokenised (through the chain seam's `chainPanelFor`, with the asset's orders, exactly as the issuance page feeds it); the asset's offerings — name, marketplace, status — read-only; and one link, for issuer seat-holders, to `/signed-in/issuance` where Tokenize and the offering forms stay. Moving the writes is its own bite, ruled when this tab has been seen.
- **Mediate and Audit are one sentence each** — what arrives in C2 and C3 — with no counts; the queue is C2's.
- **Cards become links** to the asset page, and only the card's title is a link.
- **The whole-table counts are scoped, in their own commit:** the four the Builder found counting whole tables — `invitations.test.ts:214`, `settlement-refusal.test.ts:253` and two more in `invitations` and `orders` that a Rust run's leftovers tripped — plus the smoke's verdict count (`smoke.mjs:2044`); each counts the rows the test itself planted, so the suite is green on a lived-in database as well as a clean one. Register item R-3 closed. (The Rust tests' fixtures left on the gate database, R-2, are the chain side's and wait for a chore PR there; the `TenantCreated` repair, R-1, waits for R1.)
- **No new fixture rows:** C1d is the fuller fixture. The Issue tab is thin in the demo until then — *not yet tokenised*, *offerings: none yet* — and says so honestly.
- **Screenshots under `docs/gates/c1c/`** by `pnpm shots`, extended: per persona the asset pages and tabs, the ghost toggle both ways, the three refusals.

## Lessons from C1a and C1b, written in

- **Throwing stubs** in the red test commit; **the push and the PR are allowed** (the repository's own ask rule was the dialog — fixed 1 Oct, carried in C1b's commit 0).
- **The estimate counts everything** — and the two bites so far merged at three times their drawn size even so. This brief's size below is written at the measured rate, not the hoped one.
- **The PR body is assembled from the commit list at the end**, not from a head drafted mid-build: C1b's table was short a row because the row for the commit in flight was never written. The Builder checks the table against `git log` before setting the body.

## What is out

Writing anything (Tokenize, offerings, grants — W3 and a later bite); the queue, cases, holds (C2); the audit reads (C3); settlements, exceptions and the fuller fixture (C1d); the Inbox (W3); separation of duties (W4); the console (R1); re-styling beyond what tabs and a strip need; anything on the chain.

## What the Builder writes first — red

In `apps/web/src/modules/platform/__tests__/asset-page.test.ts` and `apps/web/src/app/o/__tests__/asset-page.test.tsx`, named for their decoys: **1** the forged route — Priya at `/o/abc-fintech/assets/<A>` refused byte-equal to an unknown asset id and to an unknown slug; **2** a seat elsewhere in the operator does not open the page — Tom on B refused; **3** a membership opens it with three ghosts and the sentence — Ade on C; **4** tabs by seats — Priya on B: Mediate and Audit live, Issue a ghost; Martin on A: Issue and Mediate live, Audit a ghost; the default tab the first live one; **5** `?ghosts=hidden` removes the ghosts and leaves the live tabs; **6** the strip lists every live seat on the asset oldest first with names, never a revoked one (planted), never a seat on another asset; **7** the Issue tab's offerings are this asset's only (an offering planted on the sibling asset in the same tenant does not appear) and the chain panel renders only when tokenised; **8** the desk's cards link to the asset page and nothing else on a card is a link; **9** the scoped counts — each of the five assertions passes with a stranger's row planted in its table (the lived-in-database decoy) and still fails when its own test leaks a row; **10** C1a's and C1b's suites still green (the sweep). Then `scripts/mutate.mjs` on `resolveAsset` and the tab rule, quoted in the PR.

## The paperwork that rides in the first commit

`docs/specs/SPEC-0005-briefs/c1c.md` — this brief; **the charter's erratum 0.2.2** in `docs/specs/SPEC-0005-desk.md`: the status line's "Nothing in this page is built; the Builder starts on the founder's 'go' on C1a's brief." becomes *C1a (30 Sep, `ea51301`) and C1b (1 Oct, `2d5a1c0`) are built and merged; the rest is proposal, built one brief at a time on the founder's "go".*; §10a's F-2 guards gain one sentence — *the card prints `assets.total_supply` at the chain row's exponent, so when decimals per asset arrive the unit of `assets.total_supply` is ruled with the asset's own `decimals`*; and a new **§17 Register** with four rows and their vehicles — R-1 the `TenantCreated` repair narrowed by C1b (R1, the console owning tenant creation); R-2 the Rust interpreter tests' fixtures left on the gate database (`interpret.rs:2258`; a chain chore PR); R-3 the whole-table counts (closed by this increment's commit 1); R-4 the F-2 supply-unit note (F-2's day). The version note gains the 0.2.2 sentence. Each file at its sum in the PR body.

## The loop, this time

Your "go" → the Builder on `spec-0005/c1c` from `main` at `2d5a1c0` → commit 0 the paperwork; commit 1 the five counts scoped (red first: the planted stranger row makes each red before the scoping); commit 2 the ten tests red behind stubs; then the resolver, the page and its tabs, the cards as links, the shots; the draft PR with this checklist unticked, *decisions taken*, the mutation output and the sums, the commit table checked against `git log` → CI green → the architect's audit on your clone → your ten clicks → "accepted" → your press with the body from a summed file → one row in the log.

## Size

≈1,100–1,400 hand-written lines all told at the measured rate — the resolver and the strip's read ≈150, the page with its tabs ≈300, the cards as links ≈10, the scoped counts ≈40, the tests ≈600, the shots ≈80, the paperwork ≈100 — no migration, one Builder day; corrected by the merge, as always.

*— the architect, 1 October 2026, 22:46 BST*
