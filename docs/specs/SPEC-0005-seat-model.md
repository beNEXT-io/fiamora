# The seat model — the one design page before increment 1

**SPEC-0005 · design page for C1a · 29 September 2026 · the architect · for the founder's "go" and the Builder's first commit**

**Why this page exists.** The charter's working method designs nothing in advance except the one thing that touches the security boundary: a person holding seats in several tenants, with the right tenant bound to each request under row-level security. Everything on the desk rests on it, and it is the kind of thing that is cheap to get right first and expensive to get right later. This page says what is built, what is *not* built, and the tests that must be red before the code exists. Facts about the tree are at `1a61b70`.

---

## 1 · What exists, and what the model must not break

- **The session carries the person, never the tenant.** `Session` is `{ userId, subject, email, issuer, absoluteExpiry }` (`apps/web/src/auth/session.ts:54`); the comment says why: "the tenant is deliberately NOT here: it is derived from membership on each use (A3), so a membership change cannot be outlived by a stale cookie." The seat model keeps this exactly.
- **Two database contexts.** `withTenant(tenantId, tx)` sets `app.tenant_id` transaction-locally and every tenant-scoped policy keys on it (`apps/web/src/db/index.ts:210–217`); `withUser(userId, tx)` sets `app.user_id`, a *SELECT-only widening* that lets a person find their own rows before any tenant context exists — introduced for `memberships` by migrations `0004` and `0006` (`… OR user_id = nullif(current_setting('app.user_id', true), '')::uuid`, SELECT only, never INSERT/UPDATE/DELETE).
- **The one thing to retire.** `getTenantForUser` (`apps/web/src/modules/platform/index.ts:222–234`) answers "which tenant" with the *first* membership — `.limit(1)`. That is the assumption the desk breaks: a person may hold seats in several tenants, and the request must say which.
- **Roles as they stand.** `memberships.role ∈ owner | admin | member` (`schema.ts:146`), only `owner` ever assigned. A membership stays what it is: *this person belongs to this operator*. Seats are added beside it, not instead of it.
- **Tenants have slugs** (`tenants.slug`, unique, "subdomain-safe", `schema.ts:93–104`) — the desk's routes can name a tenant by slug the way the marketplace names one by `/m/[slug]`.
- **Every new table is born with RLS enabled and forced** (C22; the drift guard is `apps/web/src/db/__tests__/security-substrate.test.ts`), with composite same-tenant foreign keys (ADR-0015), and the chain service's role `fiamora_chain` holds no grant on domain tables (C21). Migrations run to `0055`; the seat table is `0056`.
- **The chain's seats are a different thing** — `chain_asset_seats` is key material per asset (`schema.ts:2248`). Nothing on this page touches it. *The platform holds the key; the person holds the seat.*

## 2 · The model

**A seat is (person, asset, role), granted and revocable, inside one tenant.**

```
seats
  id               uuid pk
  tenant_id        uuid not null                      -- RLS keys on it
  asset_id         uuid not null                      -- composite FK (tenant_id, asset_id) → assets  (ADR-0015)
  user_id          uuid not null → users.id           -- the person (global identity)
  role             text not null  check in ('issuer','mediator','auditor')
  granted_by       uuid not null → users.id
  granted_at       timestamptz not null default now()
  revoked_at       timestamptz null
  revoked_by       uuid null → users.id
  note             text null
  unique (tenant_id, asset_id, user_id, role) where revoked_at is null   -- one live seat per role per asset per person
```

- **RLS, enabled and forced at birth.** Two policies, copied from `memberships`' shape: `seats_tenant_isolation` (all commands, `tenant_id = app.tenant_id`) and the SELECT-only self-read (`OR user_id = app.user_id`), so a person can list their own seats across tenants under `withUser` and nothing else. `fiamora_app` gets SELECT/INSERT/UPDATE (revocation is an UPDATE of `revoked_at`, never a DELETE); `fiamora_chain` gets nothing.
- **Revocation is a row, not a deletion.** A revoked seat stays as history; the partial unique index lets the same seat be granted again later as a new row.
- **The investor's seat is derived, not stored.** A participation with standing on a marketplace *is* the investor's seat (ADR-0016). No `investor` value in the enum; the Desk derives investor cards from `participations`.
- **The platform seat is R1's.** A person who works for Fiamora will hold a `platform_seats` row (not tenant-scoped, the `chain_service_status` precedent) that opens the console. Not in C1a; named here so nobody puts a `platform` value into `seats.role`.
- **A membership is not a seat.** Owner and admin memberships grant and revoke seats (I-2 of the charter, D-5); they do not by themselves confer a tab on an asset. In the demo tenant the founder's owner membership will hold seats explicitly, like anyone else.

## 3 · The binding — which tenant, decided per request

**The route names the tenant; the session proves the person; the resolver proves the seat or membership; only then does `withTenant` run.**

- **Route scheme.** The desk lives under `/o/[slug]/…` — `o` for operator, ADR-0012's word — beside the marketplace's `/m/[slug]/…`: `/o/[slug]/desk` (C1a, a plain list; C1b, the Desk), `/o/[slug]/assets/[assetId]` (C1c), `/o/[slug]/inbox` (W3). A person with desks in several tenants moves between them by URL; `/o` alone lists the tenants the person has any seat or membership in (a chooser, C1b).
- **The resolver** (`resolveDesk(session.userId, slug)` in `platform`): (1) under `withUser`, read the person's live seats and memberships — the self-read policies are what make this lawful before a tenant is bound; (2) find the tenant whose slug matches *among those rows*; nothing else may look up a tenant by slug on the person's behalf; (3) if none, refuse in one sentence ("You hold no seat here") with the same status as an unknown slug, so a slug's existence is not learnable from the desk; (4) return `{ tenantId, seats: [{assetId, role}], membership: role | null }` and let the page run `withTenant(tenantId, …)` for everything it renders.
- **Nothing in the render reads outside `withTenant`**, and the seats it renders by are the resolver's, not a second query — one source of truth per request.
- **`getTenantForUser` and `.limit(1)` stay** for the legacy pages (`/signed-in`, `/signed-in/issuance`) until C1c re-homes them; no new code calls it. The founder's existing walkthroughs are untouched by C1a.
- **Landing after sign-in** (C1b, not C1a): any live seat or membership → `/o` (one tenant: straight to its desk); none but a participation → the marketplace as today; none at all → today's `/signed-in` behaviour.

## 4 · The decoy tests — named now, red first

The fixture C1a seeds: two operators — **Halford Demo Ltd** (`halford-demo`) and **ABC Fintech Ltd** (`abc-fintech`); three assets — **A** Walkthrough Ordinaries and **B** Riverside Loan Notes in Halford Demo, **C** Cinecity Fund units in ABC Fintech; four people — **Martin H.** (issuer A, mediator A, mediator B; owner of Halford Demo), **Priya S.** (mediator A, mediator B, auditor B; *and* mediator C in ABC Fintech), **Tom R.** (auditor A; an investor participation on ABC Fintech's marketplace), **Ade O.** (owner of ABC Fintech; no seat). Every test below is written against this fixture and shown red before the migration and the resolver exist.

1. **The cross-tenant decoy, both ways.** Priya holds seats in both tenants. `/o/halford-demo/desk` lists A and B and never C; `/o/abc-fintech/desk` lists C and never A or B. The decoy row is Priya's own seat in the *other* tenant — the same `user_id`, planted to win if any query forgets `tenant_id`.
2. **No seat, no view.** Tom on `/o/abc-fintech/desk` → refused ("You hold no seat here"); the response is indistinguishable from `/o/no-such-operator/desk`. Tom on `/o/halford-demo/desk` → A only.
3. **The forged route.** `/o/abc-fintech/assets/<A's id>` for Priya → refused; A is Halford Demo's, and under ABC Fintech's tenant context the row does not exist — the composite key and the policy, not an `if`.
4. **Revoked means gone.** Revoke Priya's mediator seat on B; her Halford desk lists A only; the revoked row is still in the table with `revoked_by` and the clock.
5. **Membership is not a seat.** Ade (owner of ABC Fintech, no seat) sees ABC Fintech's desk with *no* assets and the sentence that says why; Martin's owner membership in Halford Demo confers nothing on B that his mediator seat does not.
6. **The investor's seat is derived.** Tom's desk shows nothing for ABC Fintech (his participation is not a seat); C1b will render it as a card with a link to the marketplace, C1a proves it is not a desk seat.
7. **The self-read is SELECT-only.** Under `withUser` alone, an INSERT into `seats` fails; under `withTenant` for the wrong tenant, a grant for another tenant's asset fails at the composite key.
8. **The chain role is blind.** As `fiamora_chain`, `select count(*) from seats` is refused (C21's pattern).
9. **Born secure.** `security-substrate.test.ts` sees `seats` with RLS enabled *and forced* and the two policies named; the drift guard's expected-policies list gains the row before the migration exists, so the guard is the first red.
10. **The legacy path is untouched.** `/signed-in/issuance` still opens for the founder's existing tenant by the old resolver — a regression test, green before and after.

Each test is a Vitest case under `apps/web/src/modules/platform/__tests__/seats.test.ts` (and the guard's list), planted to win, shown red in the PR's first commit after the paperwork and green in the commit that builds the thing — the house's red-first rule, with the mutation helper (`scripts/mutate.mjs`, R39) run on the resolver once it is green.

## 5 · What C1a deliberately does not decide

Who may grant a seat through the UI (W3, by invitation — D-5); the platform seat (R1); separation-of-duties policy (W4 — C1a stores any combination, the fixture's Martin included, and says nothing); the sign-in landing (C1b); cards, tabs, styling (C1b, C1c); anything on the chain.

## 6 · Size and shape

One migration (`0056_seats.sql`, RLS at birth, the partial unique, the composite key); the schema entry; the resolver and its refusal; one route rendering an unstyled list; the fixture script (`pnpm fixture:desk`, dev-only, refusing to run against a database whose name is not the shell's — `CHAIN_GATE_DATABASE`'s precedent); ten tests. ≈900 hand-written lines, a Builder day, a ten-minute walkthrough.

*— the architect*
