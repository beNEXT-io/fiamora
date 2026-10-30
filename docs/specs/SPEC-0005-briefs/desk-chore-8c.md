# Desk chore 8c — one Settlements tab: the brief (29 October 2026, 11:5x GMT)

**For the founder · from the architect · SPEC-0005 · Milestone 3 · a chore of its own, raised at 8a's walk and carried in the register as R-44 · written from the tree at `main` `e5e4141` (desk chore 8b merged at 11:42, PR #149), every file named below read there on your clone · decision 52: this brief, your hour, then the order · one order, five or six commits, a short walk — the smallest of chore 8's three parts, and the one that finishes the shape you saw on the 28th**

## 0 · The rule

Your words at 8a's walk, at the Mediate tab: *we have a settlements tab which has a number of cards, and then we have a mediate tab that holds a list of settlements — I'm just wondering if we have made the right decision here.* The answer we settled on and the register now holds (R-44): the two tabs cut the same records by two authorities one tab apart — the operator's tab of two tables from SPEC-0004's ruling 31, and the mediator's one card titled *Settlements* — so a stranger's settlement appears on both, and a card named *Settlements* sits one tab away from a tab of that name. This chore folds them into **one *Settlements* tab for everyone who may read the asset's settlements**, with every act staying exactly where 8a and 8b put it: on a page of its own, gated by the seat that may take it. Charter §2a's rules do the rest — summary first, an act on its own page, explain at the act, a pill a stored word, amber for the one state that needs a person.

Two things ride along because they came out of 8b's walk and are too small for a chore of their own: the stacked Decision cell you ruled at *Show the 8 settled*, with its two neighbours; and the Builder's standing rule for its shell commands, in `CLAUDE.md`, so that a night run never again waits nine hours on a prompt no rule could cover.

## 1 · In one sentence

The Mediate tab's table becomes the asset's one *Settlements* tab — live for the operator's owner or admin, the mediator seat and the auditor seat, a stranger's settlement reading amber for the operator while it awaits their verdict — with the operator's *Refuse* a link on that settlement's case page, the operator-only tab and its two tables retired, *Mediate* leaving the tab row, the Desk's *raised by others* line becoming rows under *Awaiting you*, and the Audit tab's coverage disclosure taking the stacked cell you ruled.

## 2 · What exists — read from the tree

**Two tabs, two gates, one set of records.** `tabsFor` (`modules/platform/index.ts` 1302) draws six tabs from `ASSET_TABS` (1252) by `TAB_RULES`: *Settlements* live for `holdsOperator`, *Mediate* for the mediator seat, *Audit* for the auditor seat; a ghost says why (`owner or admin`, `no seat`; `words.ts` 220–231). The Mediate tab reads `listMediationQueue` (1902) — *every settlement of the asset, of both origins and in every state — nothing hidden* — through `mediatedAsset` → `seatedOn(desk, assetId, "mediator")` (the one refusal, the desk's); its docblock says it in so many words: *NOT THE OPERATOR'S QUEUE … this is one asset's every settlement, for that asset's mediator, with no act at all.* The Settlements tab reads the operator's two lists, tenant-wide and filtered to the asset on the page: `listIngestedForRefusal(tenantId)` (8346 — the strangers awaiting a verdict, with `refusalRecorded` from `compliance`) and `listJudgedExternal(tenantId)` (8380 — the judged ones with their grounds). Both tabs are tables now (8a): `mediate-tab.tsx` (51 lines) one card over `MEDIATE_TABLE_WORDS`' seven columns, `settlements-tab.tsx` (88) two cards over `SETTLEMENTS_WORDS`' four and five.

**The row already knows a stranger.** `MediationRow` (platform ~1340) carries `kind: "issuance" | "external"`, the `state`, the `parties`, the `verdict` — *SETTLE for an issuance, REFUSE_SETTLEMENT for an external* — and `party`, true where the viewer is behind the order or on the legs, so the grounds are withheld before anything is published. `verdictCell` (`words.ts`, the external branch) already reads an external row as `allowed · ⟨codes⟩`, `refused · ⟨codes⟩`, or `MEDIATE_WORDS.awaiting` — *awaiting a verdict* — in plain tone, for everyone. The case page (`cases/[settlementId]/page.tsx`, 128 lines) is gated by `readCaseFile` (2037), the same mediator seat; its decision card already carries, for an external, *the operator's verdict* and *the chain's answer* beside it (`decisionCardRows`, `words.ts` 2520–2538 — *two witnesses, kept apart*), and `chainAnswerWords` (2635) spells the chain's four answers once. The refuse page (`settlements/[settlementId]/refuse/page.tsx`, 95 lines) is 8a's `ActPage` in the Tokenize page's gate order, finding the settlement by id and this asset; `refuseIngestedSettlement` (8442) reads the awaiting list rather than the settlement by id, *so a settlement that has been judged, or is ours, or belongs to another tenant, is simply not here*; its post lands on `?tab=settlements&msg=settlement_refused` (the smoke asserts it, `smoke.mjs` 929).

**The Desk.** `desk/page.tsx` lists the mediator's awaiting cases as rows linking `casePath` (115, 8a's C1), and for the operator one line, `settlements raised by others awaiting your verdict: n` (145), linking the entities list — desk chore 4's addendum 1, *the way to an asset is through its entity*, written when the queue was a panel and the case a `?case=`.

**The Audit tab, after 8b.** The coverage disclosure's rows are `fmt(tokens) · auditRef(ref) · coverageDecision(row)` (`coverageCard`, `words.ts` ~2920), the Decision cell `coverageDecision`'s one sentence — `decided by Martin H. (DECIDE_SETTLEMENT · allowed) — Series A requires a mediator`, `level 1 — affirmed against the order-time verdict (INVEST · allowed)`, `judged at settlement time (SETTLE · allowed, the operator's recovery)` — wrapping to four lines in a column of about 180 px, as you saw; the refusals table's absent side an empty cell (`side(r, "receiver")` returning `""`); three sentences printing a block without `num`'s separators where every aside has them — `checksAtWords` (*the checks below are at the cursor, block 26482958 — …*), `capRefusalWords` (*block 99999999999 is above the projection's cursor, block 26482980 — …*) and `AUDIT_MESSAGES.attested`'s banner (*attested at block 26482940 — …*) — W2's spellings, kept byte for byte by 8b's A1, two of them the attestation file's own lines through `auditLinesFor`.

**The tests and the pictures that touch this.** `mediate-tab.test` 14, `settlements-tab.test` 17, `case-page.test` 12, `case-act-page.test` 8, `refuse-page.test` 4, `asset-tabs.test` 3, `desk-page.test` 12, `card-measure` 14 named in 9; the smoke's Settlements arc through the refuse page (`smoke.mjs` 852–929) and its Mediate arc through the case and act pages; the pictures `01-priya-asset-b-mediate`, `03-priya-asset-a-mediate`, `11-martin-asset-a-mediate-queue`, `13-tom-asset-a-mediate-ghost` in the demo set, `dc8-01` (the table), `dc8-05` (the refuse page), `dc8-06` (the two tables with an awaiting row), `dc8-07` (a stranger's case) and `10-priya-asset-b-queue-held` in the chain set.

**`CLAUDE.md`** (24,847 B, tracked): *Iron rules*, *Commands*, *Workflow*, *Framework traps*, *Extraction triggers*, *Style* — nothing yet about how the Builder's shell commands must be shaped to pass an allow-list; `.claude/settings.json` (779 B) is tracked, your `settings.local.json` is not.

## 3 · The pieces

### 3.1 · One tab, and who may read it (§6.1, §6.2)

`ASSET_TABS` loses `mediate`: five tabs — Overview · Offerings · Orders · Settlements · Audit. `TAB_RULES.settlements.live` becomes *the owner or an admin, the mediator seat, or the auditor seat* (§6.1 for the auditor), its ghost reason a new word — `no seat` is wrong for an owner who has none of the three and right for everyone else; the reason reads **`owner, mediator or auditor`** in the ghost's label, in the pattern `ghostLabel` already draws. `?tab=mediate` typed opens Overview, as `?tab=issue` does — a retired name.

The read behind the tab is `listMediationQueue` with its gate widened from `mediatedAsset` to a reader's gate — **`settlementsReaderOn(desk, assetId)`**: the operator's owner or admin, or a mediator or auditor seat on this asset, one refusal, the desk's. `readCaseFile` takes the same gate, so the case page opens for the same people. **The acts do not move**: `CaseFile.act` is computed for the viewer by W1's rule and the mediator seat (the platform's `decide` and `hold` keep their own gates); a reader who holds the operator and no mediator seat gets `act: closed` with the gate's refusal, and the decision card's head offers nothing of the mediator's — exactly as a party reads today. `party` stays per viewer.

The tab is `mediate-tab.tsx` renamed `settlements-tab.tsx` — the old file of that name retired with its two tables, `SETTLEMENTS_WORDS` folded into `MEDIATE_TABLE_WORDS` under one name, `SETTLEMENTS_TABLE_WORDS` (§3.9). One card, *Settlements*, the aside as 8a has it, the lead sentence amended for three readers (§6.7): *A case referred to a person is theirs to affirm, refuse or hold from its page; a settlement raised by others awaits the operator's verdict there; the rest are the engine's.* The seven columns and their widths unchanged.

### 3.2 · A stranger's row (§6.3)

`verdictCell`'s external branch gains the reader: an external settlement with no verdict and a pending state reads **`raised by others — awaiting your verdict`, amber,** for a reader who holds the operator — the one state on this tab that needs *this* person — and **`raised by others — awaiting the operator's verdict`, plain,** for a mediator or auditor; once our refusal is recorded, `refused · ⟨codes⟩` as today, the *Status* pill the chain's word (`pending` until the reject lands, then `rejected`); `allowed · ⟨codes⟩` where we let it through. The chain's answer in its four states is not a column: it is on the case page's decision card, where 8a put it, one click away. The Settlement cell for a stranger's row keeps 8a's words (`external → someone not on your books`, R-43's participation id until chore 9 names it).

### 3.3 · The case page for every reader; the operator's *Refuse* (§6.4)

The page as 8a built it, for the three readers. In the decision card's head, beside the mediator's links where the viewer holds that seat, **`Refuse` for a reader who holds the operator, on an external settlement awaiting our verdict** — `file.kind === "external"`, no verdict of ours recorded, the chain's status pending — linking the refuse page as it stands. The refuse page's *Cancel* and its landings move with the tab: *Cancel* back to the case page; a successful post to the case page with its banner (`?msg=settlement_refused`, the case page already parsing `msg`); the form's own answers back to the refuse page as 8a has them; `no-seat`-class refusals to the Settlements tab. `actOnCase`'s two tab landings (`no-seat`, `unknown`) point at `?tab=settlements`. Rule 3 holds: the refusal's sentence at the act, the record in the page's card.

For the auditor (§6.1), the page is read-only by construction — no seat of theirs opens an act — and the Audit tab's two references become links to it: the exceptions table's Settlement cell and the coverage disclosure's Reference cell, each through `casePath`. The crumb rule is 8a's: for a reader who holds the operator, else none, the heading naming the case.

### 3.4 · The Desk (§6.5)

*Awaiting you* becomes one list for everything awaiting the person: the mediator's referred cases as today, and — for the owner or an admin — the strangers' settlements awaiting the operator's verdict, each a row linking its case page, in `inboxRowLine`'s shape with the words *raised by others · awaiting your verdict*. The count in the heading counts both. The line `settlements raised by others awaiting your verdict: n` and its link to the entities list go; `inboxFor` carries the rows it already counts.

### 3.5 · The Audit tab's pass (§6.6)

**The stacked Decision cell** in the coverage disclosure, as you ruled: the first line who and the verdict, the second — muted, beneath — the action and the reason, `coverageDecision`'s one sentence cut at its own joints, nothing new said:

| today, one line | first line | beneath, muted |
|---|---|---|
| `decided by Martin H. (DECIDE_SETTLEMENT · allowed) — Series A requires a mediator` | `Martin H. · allowed` | `DECIDE_SETTLEMENT — Series A requires a mediator` |
| `level 1 — affirmed against the order-time verdict (INVEST · allowed)` | `level 1 · allowed` | `INVEST — affirmed against the order-time verdict` |
| `judged at settlement time (SETTLE · allowed, the operator's recovery)` | `at settlement time · allowed` | `SETTLE — the operator's recovery` |
| `decided under ⟨ACTION⟩ · allowed` | `allowed` | `⟨ACTION⟩` |
| the three uncovered sentences, amber | unchanged, one line | — |

`coverageDecision` keeps making the file's sentence; a `coverageDecisionCell` makes the two lines from the same row. **The absent side** in the refusals table reads `nothing of ours` in grey, never an empty cell. **The block numbers**: the card's three sentences take `num` — *the checks below are at the cursor, block 26,482,958 — …*, *block 99,999,999,999 is above the projection's cursor, block 26,482,980 — …*, *attested at block 26,482,940 — …* — and the attestation file keeps its own spelling, as the walk's third file shows it (§6.6).

### 3.6 · The Builder's standing rule — `CLAUDE.md` (§6.8)

A short section, *Shell commands under an allow-list*, landing at commit 0 with the paperwork, in these words or yours:

> Claude Code checks each part of a command chain against the allow-list separately, and a variable assignment or a redirect to a file outside the tree matches no rule. So: one program per Bash call, starting with an allow-listed name (`pnpm`, `git`, `gh`, `node`, `python3`, `shasum`, `cmp`, `ls`, `cat`, `grep`, `sed`, `date`, `sleep`, `lsof` and the rest of the list). Put any script of more than one line in the scratchpad and run it by path — `python3 ⟨scratchpad⟩/x.py args` — and write files from inside the script. No leading assignments, no `&&`/`;` chains of separate steps, no `$(…)`, no `>` to a file; `> /dev/null` is fine. A command that needs more than that is a script.

### 3.7 · The paths and the words

`settlementsTabPath` where `?tab=mediate` was spelled; `casePath`, `caseActPath` and the refuse page's path unchanged. `SETTLEMENTS_TABLE_WORDS` (the card, its aside, the lead, the seven columns, the ghost's reason), `verdictCell`'s two new sentences, `caseActs` gaining the operator's link, `inboxRowLine`'s stranger form, `coverageDecisionCell`, `NOTHING_OF_OURS`, the three block sentences with `num` — every one a row of the words table (§3.9).

### 3.8 · What this chore does not touch

The platform's writes — `decide`, `hold`, `refuseIngestedSettlement`, the audit's — and their gates; the attestation document and its route; the Overview, Offerings, Orders and seats pages; the chain layer. No migration. R-42, R-43 and R-45 stay where their rows put them.

### 3.9 · The words table — every sentence this chore writes, with its variants

| function | reads | says |
|---|---|---|
| `SETTLEMENTS_TABLE_WORDS.title` | — | `Settlements` |
| `SETTLEMENTS_TABLE_WORDS.lead` | — | `A case referred to a person is theirs to affirm, refuse or hold from its page; a settlement raised by others awaits the operator's verdict there; the rest are the engine's.` |
| `SETTLEMENTS_TABLE_WORDS.columns` | — | `Raised · Settlement · Tokens · Amount · Verdict · Status · Age` (8a's) |
| `ghostLabel("settlements")` | the standing | `Settlements · owner, mediator or auditor` |
| `verdictCell` — external, no verdict, pending, the reader holds the operator | `row.kind`, `row.verdict`, `row.state`, the reader | `raised by others — awaiting your verdict` **amber** |
| `verdictCell` — external, no verdict, pending, any other reader | the same | `raised by others — awaiting the operator's verdict` plain |
| `verdictCell` — external, decided | `row.verdict` | `refused · ⟨codes⟩` / `allowed · ⟨codes⟩` (8a's) |
| `caseActs` — the operator's | `file.kind`, `file.decision`, `file.chainStatus`, the reader | `Refuse` → the refuse page |
| `inboxRowLine` — a stranger's row | the inbox row | `⟨asset⟩ · raised by others · awaiting your verdict · ⟨age⟩` |
| `DESK_WORDS.awaiting` with the count | both lists | `Awaiting you · n` (as today, counting both) |
| `coverageDecisionCell` — a person's decision | the coverage row | `Martin H. · allowed` / `DECIDE_SETTLEMENT — Series A requires a mediator` |
| `coverageDecisionCell` — level 1 | the row | `level 1 · allowed` / `INVEST — affirmed against the order-time verdict` |
| `coverageDecisionCell` — settlement time | the row | `at settlement time · allowed` / `SETTLE — the operator's recovery` |
| `coverageDecisionCell` — decided under | the row | `allowed` / `⟨ACTION⟩` |
| `coverageDecisionCell` — uncovered | the row | the three amber sentences, one line (8b's) |
| `NOTHING_OF_OURS` | an absent side | `nothing of ours` muted |
| `checksAtWords` (the card's) | the cursor | `the checks below are at the cursor, block 26,482,958 — a settlement's state is current, not historical` |
| `capRefusalWords` (the card's) | the ask, the cursor | `block 99,999,999,999 is above the projection's cursor, block 26,482,980 — the projection cannot answer past what it has read` |
| `auditMessageOf("attested")` | the attestation | `attested at block 26,482,940 — a new attestation never edits an old one` |
| the refuse page's landings | the act's answer | the case page's banner `settlement refused — the chain's rejection lands when the runner signs it` (8a's sentence, re-homed) |

## 4 · Tests — red first, the decoys at commit 1

- **`words-table.test.ts`** — every row of §3.9 and its variants.
- **`asset-tabs.test`** — five tabs; *Settlements* live for each of the three standings and a ghost with its reason for a seat of another role and for a member with none; `?tab=mediate` opening Overview.
- **`settlements-tab.test`** re-aimed from `mediate-tab.test` and the retired file's 17 — the one card for each of the three readers; the stranger's row amber for the operator alone; no form; the retired tables' cases either carried to the case page's tests or struck with their reason.
- **`case-page.test`** — the page opening for the owner without a mediator seat (8a's twelfth 404 inverted, said as such), for the auditor, and still refusing a stranger, a mediator of another asset and a party's grounds; *Refuse* in the head for the operator on an awaiting external and for nobody else; no mediator's link for a reader without the seat (rule 16: a decoy — an external of another asset under this asset's address).
- **`refuse-page.test`** — *Cancel* and the landings as §3.3.
- **`desk-page.test`** — the strangers' rows under *Awaiting you* for the owner, counted in the heading; none for a mediator; the entities link gone.
- **`audit-tab.test`** and **`audit-words.test`** — the stacked cell's two lines, `nothing of ours`, the three sentences with their separators, the two references as links.
- **`card-measure`**: the Settlements tab's two cards leave, one arrives — 14 named in 9 unchanged by the Builder's reckoning, to be said.
- The platform's gate tests for `settlementsReaderOn` (three standings in, the rest refused), beside `seatedOn`'s.
- **`smoke-readers.test.mjs`**: `[source: a 404]`'s count after the arcs move.
- The gate before every commit; the hand check at the walk is R-15's refusal.

## 5 · The smoke and the pictures

The Settlements arc re-aimed: the refuse through the case page's link and the refuse page, landing on the case page; the Mediate arc's addresses to `?tab=settlements`; the operator reading the one tab with the awaiting row amber and the mediator reading it plain. **No `pnpm chain`**; the founder's binary quoted before and after as always. Pictures: `01`, `03`, `11` and `13` re-taken under their new names (`…-settlements…`), `dc8-01` and `dc8-06` re-taken as the one tab for the two readers, `dc8-07` with *Refuse* in its head as Martin, `dc8-09` with the stacked cell; new: `dc8-13` the tab as Tom, the auditor, `dc8-14` a stranger's case as the auditor with no act; the count the run's own.

## 6 · Rulings for the founder — each with my recommendation

**6.1 The auditor reads the settlements.** Does the auditor seat open the one Settlements tab, and a case page read-only from the Audit tab's rows? *Recommended: yes to both.* The auditor's checks are about these settlements; the cap table, the coverage table and the exceptions already name them; a reader who can see a reference should be able to open its record. Read-only costs nothing to enforce — no seat of theirs opens an act — and the rule becomes one sentence: *the asset's settlements are readable by the operator's owner or admin and by the mediator and auditor seats; the acts are by seat.*

**6.2 The issuer seat.** The same tab for the issuer seat? *Recommended: no.* The issuer's view of their issuances is the Orders tab; a settlement's verdicts, holds and exceptions are the mediator's and the auditor's business, and an issuer who also mediates (Martin) reads them through that seat. Three readers, not four, keeps the gate's sentence short.

**6.3 The stranger's row.** Amber for the operator while a stranger's settlement awaits their verdict, plain for everyone else, the chain's answer on the case page rather than a column? *Recommended: as written.* Rule 5: amber is the one state that needs *this* person.

**6.4 The operator's Refuse.** A link in the case page's decision card for a reader who holds the operator, the refuse page as it stands, its landings the case page? *Recommended: yes.* The record the operator refuses is the case; the act stays on its own page.

**6.5 The Desk.** The strangers awaiting the operator's verdict as rows under *Awaiting you*, counted with the mediator's, each to its case page — the count line and its link to the entities list retired? *Recommended: yes.* One list for everything awaiting a person; the entities list was the way in when the case was a `?case=`.

**6.6 The Audit tab's pass.** The stacked cell as §3.5 tables it; `nothing of ours` for an absent side; the three block sentences taking separators on the card while the attestation file keeps its own spelling? *Recommended: as written.* The file is a record; its format is its own, and a sentence on a card is a function of the record, not of the file.

**6.7 The lead sentence.** *A case referred to a person is theirs to affirm, refuse or hold from its page; a settlement raised by others awaits the operator's verdict there; the rest are the engine's.* *Recommended: as written* — one sentence for three readers, true for each.

**6.8 The Builder's rule in `CLAUDE.md`.** The paragraph of §3.6, at commit 0, beside the two `ask` rules in your `settings.local.json` (`Bash(rm *)`, `Bash(cargo *)`) that are yours to add? *Recommended: yes.* The rule cost us nine hours once; a paragraph the Builder reads every session is the cheapest fix there is.

**6.9 One order.** 8c as one order — five or six commits, a walk of six clicks? *Recommended: yes.* It is the smallest of the three.

## 7 · The charter at commit 0 — 0.2.24

§5 M-1: *Per asset on the Settlements tab, for the operator's owner or admin and the mediator and auditor seats; across assets on the Desk* — the Mediate tab's sentence of 8a made the one tab's. §7 I-1: five tabs by standing — *Settlements for the owner or an admin, the mediator seat or the auditor seat*. §3's page words where *Mediate* is named. **R-44 closed — desk chore 8c.** §16 Now. The status line through desk chore 8b (`e5e4141`); the version note. At the last commit: anything the build finds, in the register's shape.

## 8 · The loop

This brief → your hour → the order, with §0's stops for the Builder's reading, before the first commit (decision 52). Commit 0 the paperwork — the charter, `CLAUDE.md`'s paragraph; 1 the decoys; 2 the words and the platform's reader gate; 3 the tab and the case page; 4 the Desk and the refuse page's landings; 5 the Audit tab's pass; 6 the smoke, the pictures, the register and the body. Addenda by name and sum as always. The walk: the one tab as yourself (an owner who also mediates — both readings at once, nothing amber on your database), as Priya (plain), as Tom (read-only, a reference opened from the Audit tab); a stranger's case with *Refuse* in its head is the chain picture, your database holding none; the Desk; the stacked cell; the hand check.

## 9 · Size

About +900 −700 across some twenty files, half of it tests; the platform's change one gate function and the case file's act for a reader without the seat; `settlements-tab.tsx` and `mediate-tab.tsx` becoming one file; two pictures added, eight re-taken. A Builder morning, and the shortest walk of the three.

*— the architect, 29 October 2026, 11:5x GMT*
