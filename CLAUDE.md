# Fiamora

White-label tokenised-securities platform (UK). This repo is **phase 0a: the
demo MVP** — a single Next.js modular monolith that is the smallest honest
version of a four-service target architecture. The target architecture, its
regulatory mapping and the phasing live in the founder's Cowork artifacts
(`newcouk-target-architecture`, `pcp-architecture-map`); ADRs in `docs/adr/`
carry everything the code needs to know.

## What this is (and isn't)

- One deployable: `apps/web` (Next.js App Router, TypeScript, Tailwind v4).
- Four modules inside it — `platform`, `ledger`, `compliance`, `chain` — each
  the seed of a future service. Boundaries are real: see
  `apps/web/src/modules/README.md` and ADR-0002.
- Phase 0a is **non-custodial**: test-mode payments, Polymesh **testnet**, no
  client money, no production keys. Anything that would hold real value is
  phase 2 and out of scope here.
- North star: the demo script in `docs/demo-script.md`. Every slice should
  advance a numbered step of it.

## Iron rules (never violate; reviewer enforces)

1. **Money** is `bigint` minor units + ISO 4217 currency code. No floats, no
   string arithmetic, no `parseFloat`. One rounding policy, in `ledger`.
   - Minor-unit **scale comes from the currency registry**
     (`apps/web/src/modules/ledger/money.ts`, ADR-0011), never from a literal.
     GBP is 2 digits, JPY 0, KWD 3 — so no `* 100`, no `toFixed(2)`, no
     `\.\d{1,2}` outside that file. Asserted in `money-boundary.test.ts`.
   - The currency code is load-bearing, not decoration: amounts sum only
     within one currency, and a group mixing currencies is rejected. GBP is
     the operating default, never an assumption.
2. **Tenancy**: every tenant-scoped table has `tenant_id` + RLS; all queries
   on them go through `withTenant` (`apps/web/src/db/index.ts`). Never trust a
   tenant id from user input — derive it from the session.
   - A new table means a new policy, keyed on **that table's own** tenant
     column — which is `id` on `tenants`, not `tenant_id`. `ENABLE` *and*
     `FORCE ROW LEVEL SECURITY`: the owner bypasses RLS without FORCE.
   - Policies compare against
     `nullif(current_setting('app.tenant_id', true), '')::uuid`. Without
     `nullif`, cleared context is an empty string and `''::uuid` raises
     rather than matching no rows.
3. **Append-only**: `events` and `verdicts` tables are INSERT-only.
   Corrections are new reversing entries, never UPDATE/DELETE.
4. **Every investor-facing gate** calls `compliance.evaluate(...)` and
   persists the verdict. No inline eligibility if-statements in `platform`.
5. **Module boundaries**: import other modules only via their `index.ts`; no
   cross-module table access. `ledger` and `compliance` stay framework-free
   (they will be rewritten in Rust — ADR-0003).
6. **Secrets**: only in `.env` (gitignored); `.env.example` documents keys
   with empty values. gitleaks runs pre-commit and in CI. Testnet demo keys
   are still secrets.
7. **Migrations only** via `pnpm db:generate` / `pnpm db:migrate`
   (drizzle-kit). Never hand-edit the database or the generated SQL history.

## Commands

```bash
pnpm install          # first run
pnpm repo:sync        # onto a current main; prune merged branches (rule 14)
pnpm db:up            # local Postgres 16 via docker compose
pnpm db:migrate       # apply migrations
pnpm db:replay        # drop and replay from 0000 (refuses a non-local target)
pnpm fixture:desk     # the desk's demo people and seats — dev only; FIXTURE_DATABASE=<name> on the shell
pnpm shots            # the desks per persona, as PNGs under docs/gates/ — needs the fixture; never in the gate
pnpm dev              # http://localhost:3000
pnpm test             # vitest
pnpm typecheck        # tsc --noEmit
pnpm lint
pnpm chain            # THE verification chain — see below
pnpm chain:walkthrough # the M1 acceptance narrative — TESTNET, mints, never in the gate
```

**`pnpm chain` is the verification chain**, and it is one object rather than a
remembered sequence: `clean` → `db:replay` (from `0000`) → `typecheck` → `lint`
→ `test` (under `CHAIN_GATE=1`) → `chain:rust` (fmt, clippy, cargo test, the
harness tests) → `smoke` → `smoke:https` → `smoke:webkit`, stopping at the
first non-zero exit. Evidence claims are made about *chains* — "three consecutive
chains at exit 0" — so there has to be something to run three times. It starts by
removing `.next`: a per-PR local `pnpm smoke` may keep its incremental cache for
speed, the chain may not, because a corrupted cache has already produced a
failure that had nothing to do with the code (#82).

**`pnpm chain:walkthrough` is not part of the chain and never will be.** It
drives M1 from nothing — a new legal entity, a new asset, then the burst — and
it mints on Polymesh testnet and takes minutes (testnet fees are free —
founder's correction, PR 8; the cost is round trips, real on-chain records and
an operator's attention, and it becomes a fee only on mainnet). C57 keeps it out of
the deterministic gate, and `scripts/__tests__/gate-boundary.test.mjs` is what
enforces that rather than this paragraph. It refuses to start on a non-testnet
network, and refuses while a `chain-gateway serve` is draining the queue —
that worker would claim the run's job and the script would then report an empty
queue. Its last step exports observer keys to a gitignored `.local` file for the
half only a person can do: watching the balance decrypt.

**Stop any running dev server before `pnpm chain`.** `clean` deletes `.next`
out from under a live server, which then fails in ways that have nothing to do
with the code. **And never run it while the founder drives a checkpoint** (rule
24): `db:replay` empties the database the drive is standing on.

**It is destructive, deliberately.** `db:replay` DROPS the local database's
`public` and `drizzle` schemas and rebuilds them from `0000` — every local row
goes, which is the point (evidence about a database that accumulated state is
evidence about the accumulation). Run `CHAIN_GATE_DATABASE=fiamora_scratch pnpm
test` with the scratch URLs, or `pnpm smoke`, for an ordinary check — the test
suite is always a gate, and refuses before any file runs a database the shell
did not name (R-15, gate chore 1); run `pnpm chain` when the claim is about a
chain. It also needs WebKit
installed for its last step (`pnpm exec playwright install webkit`), without
which the chain fails at `smoke:webkit` for a missing dependency rather than a
regression.

## Shell commands under an allow-list

Claude Code checks each part of a command chain against the allow-list
separately, and a variable assignment, or a `>` to a file outside the tree
(checked against the *Edit* rules), matches no rule — so a chain shaped that
way waits on a prompt that no rule could cover. A night run waited nine hours
on one (desk chore 8b, the founder's ruling 6.8 of 29 October). So, for every
Bash call: **one program per call, starting with an allow-listed name**
(`pnpm`, `git`, `gh`, `node`, `python3`, `shasum`, `cmp`, `ls`, `cat`, `grep`,
`sed`, `date`, `sleep`, `lsof`, `stat`, `wc`, `diff`, `head`, `tail`, `mkdir`,
`cp`, `mv`). A script of more than one line goes in the scratchpad and runs by
path — `python3 ⟨scratchpad⟩/x.py args` — and writes its own files from
inside. No leading assignments, no `&&` or `;` chains of separate steps, no
`$(…)`, no `>` to a file; `> /dev/null` is fine. A command that needs more
than that is a script.

## Workflow (how we build)

1. **Spec first**: `/spec <slice>` drafts `docs/specs/SPEC-NNNN-*.md`; the
   founder edits/approves it. No non-trivial work without a spec.
2. **Plan mode** for anything touching money, tenancy, auth, or migrations.
3. Implement with tests. Money-path tests must cover failure cases and
   idempotent replays, not just happy paths. Security tests must be
   mutation-free: assert the privilege (`has_schema_privilege`), never attempt
   the forbidden act — if the property regresses, the attempt *succeeds* and
   corrupts the thing under test. Prove they can fail before trusting them.
   **A test may drive a form; it may not supply the form's own parts.** `smoke`
   was passing `flow=invite` itself, so the hidden field carrying it could have
   been absent from the markup entirely, every assertion would still have gone
   green, and a real invitee would have fallen through to the issuer path — the
   silent tenant that invariant 1 exists to prevent. `submitForm` now carries a
   form's hidden inputs as a browser does. A harness that supplies the value
   under test is asserting against itself.
   **Test the guard, not the guarded — so the planted violation must not match
   the cleanup pattern.** The check has to be BROADER than the delete, or it can
   only ever catch a failed DELETE, never a too-narrow one. `smoke`'s cleanup
   deleted four fixed addresses and the per-run investor matched none of them,
   so eight users accumulated while the script logged "cleaned up after itself"
   every run. The first mutation written to prove the new check planted an
   address that *matched the delete pattern* — it was swept, the check passed,
   and what had been tested was the fix rather than the guard. Plant outside
   what the fix repairs; a violation the fix would have cleaned up anyway proves
   nothing about the assertion.
4. `/review` (or the `fiamora-reviewer` agent) before every PR. The founder
   reviews and merges — Claude never merges.
   **Every walk begins with the founder's own `pnpm smoke` on the scratch,
   green**, as its first read-back. The five names go on the shell as
   `services/chain/README.md`'s *Gating against a scratch database* gives them:
   `CHAIN_GATE_DATABASE=fiamora_scratch` and the four URLs. Gate chore 4 moved
   `pnpm smoke` and `pnpm smoke:https` out of CI, whose standard runner could
   not hold the walk (R-61), and gate chore 5 put them back in `build-test` on
   the 16 GB runner. So the per-change proof is three: CI's two smokes on every
   push; the Builder's three (`pnpm smoke`, `smoke:https`, `smoke:webkit`)
   before each PR body; and that smoke of the founder's at each walk — the last
   two on the walked head.
5. Decisions get ADRs (`/adr`). Deferred is a status, not a deletion —
   see ADR-0009 for the deferred register and extraction triggers.
6. **Closeout sweeps every PR body in the slice** for things flagged and not
   fixed. Each gets a fix or a tracked home with a scheduled vehicle. A merged
   PR description is not a tracked home — nobody reads it again.
7. **A merged PR's branch name is dead.** Before pushing to a branch that ever
   had a PR, check whether that PR merged: pushing afterwards silently
   *recreates* the branch, and the commit lands somewhere nobody is looking.
   Never reuse the name — branch afresh from `main`.
8. **A branch stacked on a squash-merged parent conflicts the moment the parent
   lands** — the tell is content colliding with itself. The fix is always
   `git rebase --onto <new-base> <old-parent>`, never manual resolution, which
   re-applies or drops work by hand. **Done means**: the branch's diff against
   the new base shows only this PR's own files; the parent's landed content is
   spot-verified present in the base; and the full verification chain —
   `pnpm chain` — has run against the new base. Hit three times — PR #43,
   PR #50, and the #46 near-miss.
9. **A fix applied by hand in more than two places is automatically a flagged
   item**, whether or not it is finished. Three copies means the fourth gets
   missed, and the copies that matter are the ones nobody remembered.
10. **An attempt-based test whose regression WRITES runs inside a transaction
    that always rolls back.** Rule 3 keeps *privilege* tests mutation-free by
    asserting the privilege instead of attempting the act. Constraint proofs are
    the case rule 3 does not cover: the refusal IS the assertion, so the attempt
    has to be made — and when the constraint regresses, that attempt succeeds
    and leaves the row behind. Twice now the row then blocked the constraint
    from being restored (ADR-0015's tenant FK, ADR-0016's status CHECK), turning
    a two-second mutation check into a hunt. Re-running the mutation must leave
    **zero** rows; if it does not, the test is not finished.
11. **Stage deliberately. Never `git add -A`.** Read `git status` before every
    commit and stage the paths the change is about. A commit carries only its
    own PR's story: PR #45 was scoped to a form fix and silently swept in an
    uncommitted ADR that had nothing to do with it — verbatim and unmodified, so
    nothing was corrupted, but it landed where no reader would look for it and
    the PR body described none of it. An unrelated file in a diff is a reviewer
    reading something nobody wrote a sentence about.
12. **A finding folds into a document only after it is verified.** Review and audit
    produce *candidates*; verification is what turns one into a finding. Folding
    unverified candidates into a spec, an ADR or a correction block is the same error as
    trusting a check that never ran — it spends the reader's attention on claims that do
    not hold, and buries the ones that do. The SPEC-0003 audit produced 28 candidates
    and 4 survived; the block written before verification finished had to be amended the
    same day. If a candidate must be recorded before it is verified, mark it as
    unverified.
13. Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`...), **signed off
    (`git commit -s`)**. Not enforced in CI: the rule and this line are the
    mechanism, which is enough if it is written down and was not while it
    lapsed. The last commit carrying the trailer before this week was `3db1493`
    (#25, 14 Aug) — roughly twenty went without it, unnoticed because nothing
    said it was required. #59 resumed the practice; this makes it deliberate.
14. **`pnpm repo:sync` at the start of every task, before branching — and again
    whenever the founder reports a merge.** A branch must be cut from a current
    `origin/main`: local `main` sat behind through three merges running, and a
    stale `main` does not announce itself — it makes a landed fix look absent,
    which reads in review as "it didn't land" rather than "you are looking at
    last week". That false alarm has been raised more than once, and a branch
    cut from the same stale base pays for it again later as rule 8's conflict.
15. **A guard checks the live system, never a hand-maintained mirror of it — and
    every guard is mutation-tested in the PR that introduces it, proven to go
    red.** The catalogue, the filesystem, the resolver, the rendered page: ask
    the thing itself. Both halves failed together, four times, in one review.
    `security-substrate` judged policy widening by whether a predicate contained
    the characters `tenant_id`, and never read `polwithcheck` at all — so a
    policy that let one tenant insert another's row passed. `module-boundaries`
    compared a path it built by hand, so `@/db/schema.js` walked through while
    `tsc` resolved it happily. `money-boundary` scanned a hardcoded `src`, and
    the harness that drives every money form sat outside it. Each of them passed
    while the property it named was FALSE, and each was mirror-shaped: one
    written list checked against another. A guard nobody has watched fail is a
    guard nobody has tested — and one that reads a mirror will agree with the
    mirror forever.
16. **Wherever a query picks among a tenant's possessions, at least one test
    keeps a second possession planted.** A fixture monoculture makes an
    arbitrary pick RIGHT BY ACCIDENT; the suite stays polycultural at every such
    site. `chain_settlements` recorded no asset, so three separate reads reached
    one by `join ... on ca.tenant_id = cs.tenant_id ... limit 1` — correct only
    while a tenant held exactly one tokenized asset. Every fixture created
    exactly one, so all three passed while misattributing holdings, and building
    a revert proof and a mediator affirmation against an asset the settlement
    had nothing to do with. Nothing was wrong with the tests except the shape of
    what they seeded. **And plant the decoy so it WINS**: inserted first, or
    rewritten to the end of the heap — a decoy an unordered pick would not
    return proves nothing, so assert that the guessing query would in fact
    reach it. Ruling 30. **A decoy is planted to win under the query's own
    plan — `explain` as the app role — not under the heap's order** (R16, G2
    of PR 11: `explain` showed the `assets` pick served from the index
    `(tenant_id, id)`, so the decoy's id had to lead, whatever the heap held).
17. **Assert only facts this process owns.** A test that asserts an outcome
    another process produces is asserting a wish. The refusal queue does not
    empty when an operator clicks it: the row leaves only when the sidecar
    writes `verdict_id`, on the chain's say-so — so a smoke with no sidecar
    asserting the row disappears was asserting someone else's work. The
    assertion failed, correctly, and the property that replaced it is better:
    CONVERGENCE, driven through the real form. When the boundary runs through
    the middle of a behaviour, say where it runs rather than claiming the whole
    of it — and prefer the property you can own to the one you wanted. Ruling 31.
18. **A guard only sees what renders — so plant the state that makes the
    guarded thing exist.** `assertActionsUnbound` catches the bound-action trap
    that has fired three times here, and it catches nothing on a form that is
    not on the page. The refusal form renders only when a settlement is awaiting
    one, so with an empty queue the new server action sat entirely outside the
    guard's reach while the page reported green. Planting the row is what puts
    the form inside it. Standing pattern for every new gated form: plant the
    state, render the thing, then let the guard see it. Ruling 31.
19. **The payload is part of the page, and only a negative assertion proves
    absence.** A server-component prop is PUBLISHED even when nothing renders
    it: Next serialises it into the RSC payload, so a page's true surface is its
    source, not its pixels. The investor surface was handed a raw
    `SettlementState` and mapped it in the component — correct on screen, with
    `"reverted"` sitting in the page source. **Domain vocabulary stops at the
    server boundary**: translate there, so only the reader's word ever crosses,
    and give every such surface a NEGATIVE sweep asserting the domain words
    never appear. The positive check — that "Returned" is present — passed
    throughout and could not have caught it. Ruling 31.
20. **Test the pair that diverges most.** A mapping is only provably present
    where its input and output differ. `settled → "Settled"` can never catch a
    dropped mapping, because the raw value reads as the translation; only
    `reverted → "Returned"` can. Pick the fixture whose translation is
    unmistakable, and mutation-prove it. The same logic as rule 16's decoy: a
    fixture that would pass either way tests nothing. Ruling 31.
21. **LOCAL GREEN IS NOT CI GREEN UNTIL THE TWO RUN THE SAME STEPS.** `pnpm
    chain` exited 0 for a whole checkpoint while CI failed at its first step,
    because the house chain ran no Rust step at all; every local report was
    true and silent about the half that broke. `chain:rust` and the parity
    guard that reads both sides are the mechanism. Ruling 46.
22. **A mutation is applied and undone by `scripts/mutate.mjs` and by nothing
    else; a `git checkout --`, `reset --hard` or `clean` never restores a file
    the Builder edited.** Measured on 22 September 2026, the second time under
    the prose rule: a checkout at the end of a mutation command took seven
    uncommitted fixes with it.
23. **A GUARD THAT COMPARES TWO LIVE SOURCES EARNS ITS KEEP ON DAY ONE.** The
    kind-parity guard (the DB CHECK against `drainable_kinds()`) caught a
    replay's duplicate on its first run; the boot table against `main.rs`'s
    arms and the DBML ledger against the migration SQL are the same shape.
24. **A HAND DRIVE SEALS THE DATABASE AND THE TREE FOR EVERYONE.** While the
    founder drives a checkpoint: no `pnpm chain`, no `db:replay`, no `cargo
    test`, no `vitest`, no commit, no checkout, no file under the tree
    touched. The handover is said both ways — "the database is mine" / "the
    database is yours". A gate's `db:replay` wiped an in-flight checkpoint
    database (asset 36) because the block had sealed only the tree. To gate
    during a drive, use the scratch-database recipe in `services/chain/README.md`.
25. **A PLAN CHECKED BY READING IS NOT CHECKED — CHECK IT AGAINST THE TREE.**
    Plan r6, checked by reading, carried 18 disagreements with the tree when
    swept: stale migration numbers and four test files that did not exist.
26. **`is_issuer` COMES FROM THE TABLE THE KEY WAS FOUND IN, NEVER FROM THE
    SIDE.** Deriving it from sender/receiver gave an investor sender a mint it
    never received; `our_leg_is_found_even_when_it_is_not_the_first` caught it.
27. **A FIXTURE NAMESPACE IS SHARED ACROSS FILES — ASSERT THE PARTITION.**
    `settlement_ref` prefixes, on-chain asset ids, key bytes and cursor lanes
    are global: the interpreter's `0xa0 + n` key met settle_preconditions'
    `0xc0 + n` at n = 33, and a scan's lane won the singleton cursor from the
    test that asserts it. State the ceiling in the fixture and assert it.
28. **UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST.** `chain:rust`, `pnpm
    chain`'s vitest and CI set `CHAIN_GATE=1`; a database-backed test that
    finds a URL missing, or a custody test that finds no `.env`, fails naming
    the rule rather than printing SKIPPED and passing. One text,
    `tests/common/gate.rs`, zero bytes in the production crate. Ruling 51.
29. **A HALT NAMES THE PRECONDITION IT CHECKED BEFORE IT ACCUSES A NEIGHBOUR.**
    An investor account with no leaf for the asset halted "the watcher's
    history is incomplete" when the act nobody had performed was
    `register_account_assets`; the halt now asks the chain first and says
    which. Ruling 50.
30. **A NEGATIVE SWEEP IS ONLY AS GOOD AS ITS KNOWLEDGE OF WHAT IT SWEEPS FOR —
    AND IT SEARCHES THE PAYLOAD REASSEMBLED, NOT THE STREAM AS CUT.** The
    investor-page sweep reads the operator's vocabulary from `shared.tsx` and
    `views.ts` rather than retyping it; Next streams the Flight payload across
    `<script>` chunks cut wherever it flushed, and a regex over raw HTML passed
    twice and failed twice on identical code until the chunks were re-joined.
    Commit 22.
31. **A GUARD THAT COMPARES A FETCHED BODY AGAINST A FILE READS THE
    JSON-DECODED `body` FROM THE API.** The body is stored as sent, newline
    included; `gh … -q .body` appends one byte of its own (18763 against 18762,
    twice on #123; 26,289 against 26,288 on #139, whose stored body was the file
    byte for byte). Founder addition 3, said right by gate chore 1.
32. **A DRAFT IS `git add`ED BEFORE ITS GATE — THE TRACKED-FILE SCANS CANNOT
    SEE IT OTHERWISE.** The scans ask git what is in the repository
    (`trackedSourceFiles()`, `git ls-files`), so an untracked file is in no
    scan at all: `scripts/mutate.mjs` and its test sat as drafts through every
    local gate, and the money-boundary guard met their two `Number(` for the
    first time in CI (run 36270890756 on `d749335`, fixed by `f4d2ab2`). Rule
    21 from the other side — the same steps, over different files. Stage by
    name (rule 11), then gate: the scans take their list from the index, so
    no commit is needed first. PR 11, the post-sitting commits.

## Framework traps (Next.js App Router)

Each cost a debugging round, and none of them produces an error: the route
returns 200 and the page renders, so there is nothing to grep for. Check these
before reaching for a debugger.

- **Closing over a render value BINDS a server action.** Next then encodes it
  without the `$ACTION_ID_…` hidden field an unbound form carries. Nothing
  breaks for a person clicking the button — and everything breaks for anything
  selecting a form by that field, which is how `pnpm smoke` drives every form in
  this app. Resolve the value *inside* the action instead. **Three occurrences,
  so rule 9 has fired**: the ruleset `shelver` factory (#48), and twice in
  SPEC-0003 step 2 (#52). Before writing `"use server"`, read what the closure
  captures.
- **A Server Component may not set a cookie during render.** Only an action or a
  route handler can. So anything whose *first* job is to store something — an
  invitation token, a return path — is a route handler, not a page, and that is
  a design constraint rather than a workaround.
- **`redirect()` works by throwing.** A refusal raised inside a `try` is caught
  by that block's own `catch` and rewritten into whatever generic message the
  catch reports — a designed refusal turned into a shrug. Decide before the
  `try`, or rethrow. The SPEC-0003 invite-lost refusal reported `error=failed`
  and read as a server fault (#52).

**A landing route that stores a credential validates nothing and discloses
nothing.** Answering "is this a real invitation?" at an unauthenticated endpoint
makes it an oracle for guessing tokens. It stores, it redirects, and the one
place that decides does the deciding — where the refusal can be typed, recorded
and rate-limited on its own terms.

## Extraction triggers (from ADR-0002/0009 — check before "just adding" infra)

- Client money or real custody keys arrive → `ledger`/`chain` extraction to
  Rust services begins. Do not bolt real-money handling onto the TS modules.
- A second consumer needs a module's interface → introduce protobuf contracts
  then (not before).
- A background workload outlives request/response → Postgres job table first;
  SQS only when volume demands it.

## Style

- TypeScript strict; zod at every boundary (API input, env, webhooks).
- Server components by default; client components only where interaction
  demands. No state libraries until a real need appears.
- Keep `platform` thin: it orchestrates; `ledger`/`compliance`/`chain` decide.
