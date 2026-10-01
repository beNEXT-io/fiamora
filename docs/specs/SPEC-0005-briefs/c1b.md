# C1b — the Desk · increment brief

**SPEC-0005 · Milestone 3 · Crawl · increment 2 of 13 · 30 September 2026 · the architect · awaiting the founder's "go" · builds on `main` at `ea51301` (C1a merged 15:08)**

**One sentence.** The plain list becomes a desk of cards, a person with seats at more than one operator gets a chooser at `/o`, sign-in lands each person where their standing says and stops handing an operator tenant to anyone who already holds a seat or a participation — and the founder sees it by signing in as the four people and one stranger.

## What you will be able to do

Sign in as Priya and land on a chooser that names the two operators she holds seats at; open Halford Demo's desk and see two cards — the asset, its issuer of record, its instrument and supply, your seats on it as pills — and the sentence that says what decides them. Sign in as Tom and land straight on Halford Demo's desk, one card, with ABC Fintech's marketplace listed as where he invests, not as a desk. Sign in as Ade and be told, on ABC Fintech's desk, that a membership is not a seat. Sign in as Martin and see his issuer seat beside his mediator seat. Sign in as a stranger and be given a tenant of your own and the old issuer page, exactly as today. Sign out from any of those pages. Nothing that C1a proved changes: the refusals, the decoys, the legacy pages.

## How you check it — ten clicks, fifteen minutes

1. `FIXTURE_DATABASE=fiamora pnpm fixture:desk` — prints the fixture as before, then **unseats** Priya and Tom from the two tenants that sign-in gave them on the 30th (`priya-…`, `tom-…`: one membership each, nothing else in them) and says so; a second run says *nothing to unseat*.
2. Sign in as `priya@halford.demo` → you land on **`/o`**: *Where you hold seats* — **Halford Demo Ltd** (mediator on 2, auditor on 1) and **ABC Fintech Ltd** (mediator on 1); *Where you invest* — nothing. No third operator.
3. Click Halford Demo → `/o/halford-demo/desk`: the sentence *What you can do here is decided by the seats you hold, asset by asset — not by your login*, then two cards — **Walkthrough Ordinaries** · Walkthrough Holdings Ltd · ordinary shares · supply 5,000 · not yet tokenised · **mediator**; **Riverside Loan Notes** · Riverside Developments Ltd · loan notes · supply 1,000 · not yet tokenised · **mediator · auditor**. Nothing of ABC. **Sign out** is on the page; press it.
4. Sign in as `tom@halford.demo` → you land straight on **`/o/halford-demo/desk`** (one operator, no chooser): one card, Walkthrough Ordinaries · **auditor**. Open `/o`: Halford Demo Ltd under *Where you hold seats*; **ABC Fintech** under *Where you invest*, a link to `/m/abc-fintech`, which opens as today. `/o/abc-fintech/desk` still says *You hold no seat here.*
5. Sign in as `ade@abc.demo` → you land on **`/o/abc-fintech/desk`**: no cards, *You belong to this operator but hold no seat on any of its assets.*; `/o` lists ABC Fintech Ltd as *owner · no seat*.
6. Sign in as `martin@halford.demo` → **`/o/halford-demo/desk`**: Walkthrough Ordinaries · **issuer · mediator**; Riverside Loan Notes · **mediator**. `/signed-in/issuance` still opens by URL, as it always has.
7. Sign in as `new@halford.demo`, an address never used → **`/signed-in`** with a tenant of your own, as today: a person with no seat, no membership and no participation is provisioned exactly as before.
8. Sign in as `priya@halford.demo` a second time → `/o` lists the same two operators and no `priya-…`: signing in did not provision her a tenant. (That is the rule; click 1 was the tidy-up of what the old rule did.)
9. In the terminal: `pnpm test` — the C1b tests green, C1a's ten still green; the PR's first test commit shows the new ones red and `typecheck` green (the stubs).
10. Open the PR's screenshots under `docs/gates/c1b/`: per persona, the landing after sign-in and the desk; the stranger's `/signed-in`; and C1a's four refusal pictures re-taken and still byte-identical to each other.

If any line reads differently, that is the finding; write it down in whatever form is quickest and stop there.

## The decisions this brief makes (veto here, not in the app)

- **The card's facts, and no more:** the asset's name; its issuer of record (the legal entity's name — ADR-0012: the operator runs the desk, the entity issues); the instrument in words (ordinary shares · loan notes · fund units · revenue share · other); the supply through **one formatter that takes (amount, decimals)** and prints exactly `decimals` places from integers, never a float — I-13's first line of code; *chain asset #id · code* when a `chain_assets` row exists, *not yet tokenised* when it does not; the person's seats on it as pills in the order issuer · mediator · auditor. No settlement counts, no queue, no tabs — C2 and C1c.
- **Cards are not links** until C1c gives them a page to open.
- **The desk's header:** the operator's name, the person (display name, else email), **Sign out** (the existing `POST /api/auth/sign-out`). The sentence above the cards is the charter's: *What you can do here is decided by the seats you hold, asset by asset — not by your login.*
- **The chooser at `/o`:** two lists. *Where you hold seats* — every operator the person holds a live seat or a membership at, its name, a line of what they hold there (`mediator on 2 · auditor on 1`, or `owner · no seat`), each a link to `/o/[slug]/desk`; *Where you invest* — every marketplace the person holds a participation on, a link to `/m/[slug]`. Nothing else is read; every tenant is read under its own context, all of them whatever the URL says, as `resolveDesk` does. A person with nothing in either list is sent to `/signed-in`.
- **The venue card lives on `/o`, not on an operator's desk.** A desk is one operator's and shows seats; a participation is the person's relationship with a venue, and Tom's on ABC must not open ABC's desk (C1a's decoy 2 stands).
- **The landing after sign-in — one function, `landingFor(userId)`, used by sign-in's completion and by `/sign-in`'s "already signed in" redirect:** the invite flow untouched (`/m/[slug]/invest`); otherwise, under `withUser`, the person's live seats, memberships and participations: any seat or membership at exactly one operator → that desk; at several → `/o`; none, but a participation on exactly one venue → `/m/[slug]`; on several → `/o`; none at all → `/signed-in`, provisioned as today.
- **No tenant for a person with standing.** `provisionTenantForUser` is called only on the *none at all* branch. Anyone who already holds a seat, a membership or a participation is never given an operator tenant by signing in — the rule C1a's walkthrough found missing (log row 31; sign-in's fork, `sign-in/page.tsx`, provisions on every non-invite completion today). The stranger's path is unchanged until the console owns tenant creation (R1).
- **The tidy-up is the fixture's, narrow and printed:** for the fixture's people only, a membership in a tenant that is not one of the fixture's operators and holds nothing but that one membership is removed; the tenant row and its `TenantCreated` event stay (events are append-only; an empty, memberless tenant is harmless and R1's *Reset the demo* will drop it). Refused outside dev like everything else in the script. It is the one deletion the fixture makes, and it names each one.
- **No persona switch.** Your ten clicks on the 30th took seventeen minutes through the stub; that is the switch. A dev-only switch would touch ADR-0008 and is a named decision if the stub ever proves too slow.
- **Screenshots under `docs/gates/c1b/`** by the same `pnpm shots`, extended: per persona the landing and the desk, the stranger's landing, C1a's four refusals re-taken. The Builder runs the fixture (with its tidy-up) before the shots, so the pictures show the choosers without the stray tenants.

## Lessons from C1a, written into this increment

- **The red test commit carries throwing stubs** of every exported name it needs (`throw new Error("C1b: not built")`), so `typecheck` and the chain stay green and the only red is the tests' own. C1a's commit 1 was red by construction until commit 3 (log row 23).
- **Before an unattended run, the founder pre-allows the Builder's `git push` and `gh pr create`** in VSCode's tool permissions, or expects the Builder to stop at the push — C1a waited ten hours on that dialog (00:32 → 10:28), not on a finding (log row 28).
- **The estimate counts everything that lands:** C1a was estimated at 900 lines for the table, the resolver, the route and the decoys, and merged at 3,026 because the fixture, the screenshot script and their tests (1,109) and the paperwork (444) are part of the increment too. This brief's size below counts them.
- **The charter's erratum rides in commit 0** (see the paperwork).

## What is out

Tabs, crumbs, the seat strip and the asset page (C1c); settlements, cases, holds, exceptions and the fuller fixture with a Halford Demo marketplace (C1d); the Inbox (W3); granting seats (W3); separation of duties (W4); the platform seat, the console and *Reset the demo* (R1); re-homing `/signed-in/issuance` (C1c); anything on the chain; styling beyond what a card needs to be read as a card.

## What the Builder writes first — red

In `apps/web/src/modules/platform/__tests__/desk.test.ts` and `apps/web/src/app/o/__tests__/`, named for their decoys: **1** Priya completes sign-in and no `tenants` row, no `memberships` row and no `TenantCreated` is written (red today); **2** a person with only a participation completes sign-in and nothing is provisioned (red today); **3** a stranger completes sign-in and is provisioned as before (green today, stays green); **4** the landings — Priya → `/o`, Tom → `/o/halford-demo/desk`, Ade → `/o/abc-fintech/desk`, the participant → `/m/<venue>`, the invitee → `/m/<slug>/invest`; **5** Priya's chooser lists Halford Demo and ABC Fintech and never a planted third tenant that holds an asset she has nothing in; **6** Tom's chooser lists ABC's marketplace under *Where you invest* and never under *Where you hold seats*; **7** the cards are the resolver's seats — Priya at Halford: A with [mediator], B with [mediator, auditor]; revoke B's auditor seat and B shows [mediator]; **8** a desk naming an asset the tenant cannot see is refused with the one sentence, with the issuer of record joined in; **9** the formatter — `(5000n, 0)` → `5,000`; `(1234567n, 6)` → `1.234567`; `(5000000n, 6)` → `5.000000`; no `Number(`, no float (I-13); **10** C1a's ten and the desk-page tests still green (the sweep). Then `scripts/mutate.mjs` on `landingFor` and the chooser's read, quoted in the PR.

## The paperwork that rides in the first commit

`docs/specs/SPEC-0005-briefs/c1b.md` — this brief; **the charter's erratum, 0.2.1** in `docs/specs/SPEC-0005-desk.md`: the version note gains *0.2.1 (30 Sep): §11's third journey and the fixture paragraph had asset A, Halford Demo's, invested in through ABC Fintech's marketplace, which the offering's same-tenant edges (ADR-0015) forbid; corrected to a Halford Demo marketplace, `/m/halford-demo`, which C1d plants — the Builder's catch during C1a*; the two sentences corrected (*Tom's other persona, an investor on Halford Demo's marketplace, invests through `/m/halford-demo/invest`*; *a real invest on `/m/halford-demo/invest` produces a real case on the desk*); the status line gains *C1a merged 30 Sep as `ea51301`*. Nothing else in the charter moves. Each file at its sum in the PR body.

## The loop, this time

Your "go" on this brief → the Builder builds on `spec-0005/c1b` from `main` at `ea51301` → commit 0 the paperwork; commit 1 the tests red with stubs; then the code, the fixture's tidy-up, the shots; a draft PR with this checklist unticked, *decisions taken*, the mutation output and the sums → CI green → the architect audits every commit read-only on your clone → your ten clicks → your "accepted" → you press the squash with the body from a summed file → one row in the log. The database stays the Builder's throughout; it touches nothing until your "go".

## Size

≈1,000–1,200 hand-written lines all told — the desk with its cards ≈250, the chooser and the landing ≈250, the fixture's tidy-up ≈80, the shots ≈80, the tests ≈450, the paperwork ≈80 — no migration, one Builder day; the estimate to be corrected by the merge, as always.

*— the architect, 30 September 2026*
