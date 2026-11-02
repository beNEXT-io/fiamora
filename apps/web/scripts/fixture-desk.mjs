/**
 * THE DESK'S FIXTURE — two operators, three assets, six people and their
 * seats (SPEC-0005 C1a; `docs/specs/SPEC-0005-seat-model.md` §4, the brief's
 * list of people and e-mails; W4 added the fifth, Nadia K. — an officer of
 * Riverside Developments Ltd, issuer on B and nothing else, so the demo shows a
 * professional who is not the operator doing the issuer's work — and each
 * asset's v1 duties policy, `permit`, the platform's; R1a added the sixth, Sam
 * F. — platform staff, one platform seat and nothing else, so the console has
 * a person who is not an operator's).
 *
 *   FIXTURE_DATABASE=fiamora pnpm fixture:desk
 *
 * # Why this exists
 *
 * The desk is a person's view, so it cannot be looked at without people. This
 * plants the ones the walkthroughs are written against, so that every
 * walkthrough starts from the same place (charter I-11): sign in as one of
 * them through the stub, open `/o/halford-demo/desk` or `/o/abc-fintech/desk`.
 *
 * # DEV ONLY, BY CONSTRUCTION — four refusals, in this order, before anything
 * # is read or written
 *
 *   1. PRODUCTION. `NODE_ENV=production` is refused first and without looking
 *      at anything else — the stub identity provider's precedent: it refuses
 *      to CONSTRUCT, it does not carry a comment saying "dev only". A demo
 *      operator with five people who sign in by reading a console is not a
 *      degraded fixture in production; it is five open doors.
 *   2. NO OWNER URL. Seeding is the owner's (ADR-0010); there is no fallback.
 *   3. A HOST THAT IS NOT LOCAL. `db:replay`'s rail, and without its `--force`:
 *      there is no throwaway cloud cluster that needs a demo operator.
 *   4. A DATABASE THE SHELL DID NOT NAME. `FIXTURE_DATABASE` must be set ON
 *      THE SHELL and must equal the database the URL resolves to —
 *      `CHAIN_GATE_DATABASE`'s precedent (5(g)). It is read BEFORE `.env` is
 *      loaded, so a line in a file cannot stand in for the person typing it.
 *
 * The line it prints first names the database and where the URL came from,
 * never the URL: that carries a password.
 *
 * # What it writes
 *
 * As the owner, in ONE transaction, and BY NATURAL KEY — a tenant by its slug,
 * a person by their address, a seat by (tenant, asset, person, role) among the
 * live ones. A row that is already there is FOUND and left exactly as it is; a
 * row that is not is PLANTED with the fixture's fixed id and the fixture's
 * fixed clock. So a second run plants nothing and says so, and a person who
 * signed in before the fixture ran keeps the id they were given.
 *
 * IT ADDS, AND MAKES ONE DELETION. It revokes nothing and updates nothing;
 * the app's role could not delete a seat if it tried, and the owner does not
 * here. The one deletion is the tidy-up below (`unseat`, C1b): a membership
 * sign-in gave one of the fixture's people in an operator of their own,
 * before sign-in learned to land by standing. Putting the demo BACK is
 * nobody's yet: the console's reset is parked (item 81, 2 Nov; R1a struck it
 * from the charter's §12), and this is not it.
 *
 * # The platform layer (C1d) — planted on every run
 *
 * Halford Demo's own venue (`/m/halford-demo`, *Halford Demo*), Tom's place on
 * it, his VERIFIED STANDING there, and one live tranche on Walkthrough
 * Ordinaries — so a real invest on the existing pages produces a real
 * settlement the desk can show. Standing is exactly the rows the invest page
 * reads before it shows an offering and takes an order (`readParticipantStanding`,
 * `listEligibleOfferings`, `submitOrder`), planted as the smoke's own investor
 * acquires them: the invitation he redeemed, the operator's KYC case decided
 * `approved` in GB, the GRANT_VERIFICATION verdict that judged it — written
 * BEFORE the grant it accounts for, as `applyCaseOutcome` orders them — and the
 * participation stamped verified, in GB, declared `professional`. His ABC
 * participation stays as C1a planted it: joined, never verified (KYC is once
 * per operator, B8).
 *
 * The tranche is pinned to a ruleset the fixture finds BY ITS DEFINITION —
 * `compileRuleset`'s own get-or-create key — or plants: GB, professional, from
 * one unit's price to the whole tranche's. The tree has no "current" ruleset
 * (ADR-0016: an offering selects one at publish, and `publishOffering` refuses
 * a "latest"), so the fixture selects its own, and its band admits the 100
 * units of the brief's click 8. Its version takes the fixture's date.
 *
 * AS ROWS, NOT THROUGH THE MODULES. `createOffering`, `publishOffering`,
 * `compileRuleset` and `applyCaseOutcome` run as the app's role in
 * transactions of their own, so a fixture that called them could not keep its
 * one-transaction promise — a failure after them would leave half a demo
 * behind. The rows have the modules' shapes, and two of the invariants
 * `publishOffering` enforces are checked here before the tranche is written:
 * the asset's denomination is the tranche's currency, and the published
 * allocations of A plus this one stay within A's supply. NOT THE THIRD, since
 * desk chore 10 (R-56): an offering publishes only on an asset that is on
 * chain, and A has no chain row on the plain fixture (`FIXTURE_CHAIN` gives one
 * to Riverside alone). The tranche is planted live anyway, as an offering live
 * from before the gate — the state R-56 leaves standing (ruling 3.2): an order
 * under it is accepted, its money posted, and its settlement refused
 * `AssetNotOnChain`, as Series C's would be until its asset is tokenised.
 *
 * W3 ADDS TWO ROWS AT ABC (the order §4.14): a pending seat invitation —
 * Ade O. invites Priya to Cinecity Fund units as its auditor — whose expiry
 * is set from the planting and refreshed on every run, never dated from the
 * fixture's clock; and Tom's auditor seat on C, revoked by Ade with its
 * reason, found again by its id. So C's strip shows its three states and
 * Ade's Inbox has an invitation under its heading.
 *
 * # The chain layer (C1d) — only with FIXTURE_CHAIN=1, and never where a gateway watches
 *
 * Riverside Loan Notes (B) tokenised: its `chain_assets` row, the one seat
 * the tokenise job records (index 0, the platform key as mediator AND
 * auditor), the burst's four steps as evidence anchored to that row —
 * `register_accounts`, `create_asset`, `register_account_assets`,
 * `mint_asset` (desk chore 7, so the evidence page has a burst to show), an
 * issuer account for its legal entity and an investor account
 * for Tom's Halford participation, a draft tranche on B that exists only in
 * this layer, and FOUR SETTLEMENTS — pending·platform, settled·platform,
 * rejected·external (its revert job failed three times on "no recorded
 * mediator seat": the open exception of §11's auditor journey) and
 * reverted·external — with their orders, verdicts, legs, jobs and evidence,
 * shaped as the gateway and the platform write them. Every reference is
 * thirty-two bytes opening with the fixture's id prefix, so no chain will
 * ever emit one, and ENDING IN ITS OWN TAG AND NUMBER, so every short form
 * differs; the layer's orders open with the prefix's first six characters and
 * two of their own, for the same reason (desk chore 9, R-40 (a)); every clock
 * is the fixture's, and the issuer's account is registered at the burst's
 * `register_accounts` (R-40 (b)).
 *
 * B'S REGISTER (desk chore 9, the order §0.8): `chain_holdings_events` for the
 * two settlements of the layer that delivered — the settled·platform one and
 * W1's affirmed case — a claim's two deltas each, the issuer's account minus
 * and Tom's plus, at the layer's own coordinates, clocked at each settlement's
 * `settled_at`. A rejected settlement moved nothing, so the stranger holds no
 * row and B's register is Tom alone, 300; the second holder, the key-only
 * holder and the hundred-row cut are the Holders tab's table tests over a
 * synthetic register, never this fixture's.
 *
 * WHY IT IS GUARDED: the gateway's watcher reads every
 * `chain_assets.on_chain_asset_id` into its seat catalogue — the largest
 * bounds the decryption search, each supply the amount search (`watcher.rs`,
 * `seat_catalogue`) — so an invented asset is a hazard to any database a
 * gateway USES, whether or not one is running at the moment.
 *
 * THE FIFTH REFUSAL, read before any write and before any BEGIN, asks two
 * things of the database itself. FIRST, does a gateway use it? An on-chain
 * asset the fixture did not plant could only have been written by one, so
 * any `chain_assets` row with an on-chain id that is not the layer's own
 * refuses the PLANT, naming the ids found (the founder's ruling of 2 Oct,
 * after click 2 planted the layer on his database while his gateway was
 * stopped — a heartbeat answers "is one running NOW?", and his is used
 * whenever he starts it). The SWEEP is not refused by them, so a database
 * that received the layer before this guard can always be cleaned. SECOND,
 * as a belt, is one running? A heartbeat in `chain_service_status` younger
 * than ten minutes refuses the layer — planted or swept — and when both
 * apply, the heartbeat's sentence is the one given. Either way, one sentence
 * that says why, and the platform layer is not run. Where the layer is
 * planted, B's on-chain id is still chosen BELOW the largest already in the
 * table and not in use, read not typed — on a database the guard lets
 * through that is 1, and the choice stays as the brief's belt. The founder's
 * database keeps its gateway and never gets this layer: its settlements come
 * from the real path.
 *
 * `FIXTURE_CHAIN=sweep` removes the layer's rows and nothing else — the
 * platform layer and the people stay — children first, with a check broader
 * than its delete, naming what it removed. It is the fixture's second
 * deletion, and it deletes the layer's own verdicts and, since desk chore 9,
 * its own rows of `chain_holdings_events` — both INSERT-only for the app and
 * the gateway: lawful only because the layer is never history — refused where
 * a gateway watches, and never planted on the founder's database.
 *
 * A DATABASE PLANTED BEFORE DESK CHORE 9 holds the layer under its old ids and
 * references (R-40 (a)'s re-cut). Planting over it is refused — a duplicate
 * key, nothing kept — so sweep first: the sweep finds the layer's orders by
 * their client reference as well as their ids, and takes an old layer whole
 * (measured on the scratch: 0 rows of the layer remain, and the plant after
 * it is the new layer, its attestation re-cut).
 *
 * # What it does not plant, and says so
 *
 * No event in the platform layer: the fixture is not history (the brief's
 * rule), so the `VerificationStarted`, `VerificationApproved`,
 * `CategorisationDeclared`, `RulesetCreated`, `OfferingCreated` and
 * `OfferingPublished` events the modules would have appended are absent, and
 * nothing that reads them reads the demo. THE CHAIN LAYER WRITES THE FEW ITS
 * READERS NEED (W2 §7, below): W1's required offering's `OfferingPublished`
 * — so its line names who pinned it and when — the decisions'
 * `SettlementDecided` but one, left out on purpose, the returned order's
 * `OrderReturned`, and the events of B's auditor's two rows. No ledger row in
 * the platform layer, and none in the chain layer but W1's (below). In the chain layer: no
 * `chain_events` (the watcher's harvest) — so no settlement carries a chain
 * status, which would need the harvest's payloads forged (R-40 (c), a later
 * fixture chore's) — and no claim or counter update after the C1d settled
 * settlement: its leg's receiver still reads `affirmed`, while its register
 * rows (desk chore 9) agree with its `settled` state and the supply check.
 * (The burst's evidence, anchored to B's row, it plants since desk chore 7;
 * B's register since desk chore 9.)
 *
 * # W1 — B's second offering, at required (SPEC-0005 W1, decoy (i))
 *
 * The chain layer gives B a live offering whose issuer requires a mediator,
 * with its reason, and four cases under it — decided by Priya (affirmed), its
 * DECIDE_SETTLEMENT verdict linked, the decision row, its mediate job done;
 * refused by Priya, both sides' reverts done, the ledger's `order.accepted`
 * and its `order.refused` mirror; a hold Priya took that has expired; one
 * referred and pending — each order Tom's, each with its referral row, so the
 * gate's pictures show every state without the founder's rows.
 *
 * # Chain chore 4 — B's third offering, at not required, and two cleared cases
 *
 * A CLEARED CASE NEEDS AN OFFERING THAT DOES NOT REFER: every subscription
 * under Series 2 is referred, because its issuer requires a mediator, so a
 * cleared case under it would be a row the platform could not write. So B
 * gains *Riverside Loan Notes — Series 3*, live, requiring no mediator — with
 * its reason, as publication requires one either way (an offering with none
 * reads as published before W1) — pinned to the same ruleset, and two of Tom's
 * orders under it, each referral
 * `cleared` and each settlement born with its order's INVEST verdict — the
 * verdict `raiseChainWork` passes for a cleared order, the mediator pending.
 * `cleared` stands between the two affirmations — the sender's in, the
 * receiver's not yet, no mediate job — a case a person may still take (a hold,
 * a refusal, an affirmation) before the engine affirms it; `cleared-engine`,
 * both affirmed and the engine's mediate job queued under `S:V0`, is one a
 * person may not — the engine's affirmation is in flight. The layer plants no hand on either; a
 * person's act lays one. B reads *Offerings · 3*, *Orders · 8*.
 *
 * What prints at the end is READ BACK from the database, not recited from the
 * list below.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

import { FIXTURE_DEFAULT_REASON, plantDefaultPolicy } from "./_default-policy.mjs";
import { databaseName, sourceOf, targetLine } from "./_gate-target.mjs";
import { HEARTBEAT_SQL, heartbeatRefusal } from "./_gateway-live.mjs";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", ""]);

/** The fixture's clock: fixed, so two databases planted a year apart agree. */
const T0 = Date.parse("2026-09-29T09:00:00.000Z");
const at = (minutes) => new Date(T0 + minutes * 60_000).toISOString();

/**
 * The fixture, under a namespace. With no argument it is the real one — the
 * names and addresses the brief fixes. The script's own test plants it under
 * other names, because a test that planted and then swept `halford-demo` would
 * sweep the founder's.
 */
export function deskFixture({
  idPrefix = "de5cf1a7",
  slugPrefix = "",
  emailSuffix = "demo",
  tokenLabel = "desk-fixture",
  chainCode = "RIVERB",
} = {}) {
  const id = (group, n) => `${idPrefix}-${group}-4000-8000-0000000000${n}`;
  /**
   * AN ORDER OF THE CHAIN LAYER'S, CUT SO ITS SHORT FORM IS ITS OWN (desk chore 9, R-40 (a); addendum 1, L): the
   * evidence page prints an order by its first eight characters, which for every other id here is the namespace
   * itself — so the layer's orders open with the prefix's first six and two of their own. The namespaces stay
   * apart (rule 27): the real `de5cf1…`, the fixture test's `de5c7e…` and `de5cc1…`; none of the heads is `a7`,
   * `57` or `d0`, so no order's id is any namespace's own.
   */
  const orderId = (head, group, n) => `${idPrefix.slice(0, 6)}${head}-${group}-4000-8000-0000000000${n}`;
  const operators = {
    halford: { id: id("0001", "01"), name: "Halford Demo Ltd", slug: `${slugPrefix}halford-demo`, createdAt: at(0) },
    abc: { id: id("0001", "02"), name: "ABC Fintech Ltd", slug: `${slugPrefix}abc-fintech`, createdAt: at(1) },
  };
  const people = {
    martin: { id: id("0002", "01"), email: `martin@halford.${emailSuffix}`, displayName: "Martin H." },
    priya: { id: id("0002", "02"), email: `priya@halford.${emailSuffix}`, displayName: "Priya S." },
    tom: { id: id("0002", "03"), email: `tom@halford.${emailSuffix}`, displayName: "Tom R." },
    ade: { id: id("0002", "04"), email: `ade@abc.${emailSuffix}`, displayName: "Ade O." },
    // W4 (ruling 6.7): an officer of Riverside Developments Ltd — issuer on B and nothing else at Halford: no
    // membership, no other seat. The professional who is not the operator, doing the issuer's own writes (3.5).
    nadia: { id: id("0002", "05"), email: `nadia@halford.${emailSuffix}`, displayName: "Nadia K." },
    // R1a (stop 7): platform staff — one platform seat and nothing else: no membership, no seat, no participation.
    // The charter's §2, *platform staff are not an operator's people*, made flesh for the pictures and a dev server.
    sam: { id: id("0002", "06"), email: `sam@fiamora.${emailSuffix}`, displayName: "Sam F." },
  };
  /**
   * THE PLATFORM SEATS (R1a, 0065): Sam's, the fixture's own — `granted_by` null, as a bootstrap's is (nobody inside
   * granted it), its note *the fixture*, its clock the fixed one. Group 0029. The founder's own seat is the
   * bootstrap's (`pnpm console:seat`), never the fixture's (ruling 3.2).
   */
  const platformSeats = [{ id: id("0029", "01"), person: "sam", note: "the fixture", grantedAt: at(2) }];
  const memberships = [
    { id: id("0003", "01"), operator: "halford", person: "martin", role: "owner", createdAt: at(2) },
    { id: id("0003", "02"), operator: "abc", person: "ade", role: "owner", createdAt: at(3) },
  ];
  // The issuers of record (ADR-0012): the operator runs the desk, a legal
  // entity issues the asset. One per asset, so no two assets share a name
  // under one issuer.
  const entities = {
    walkthrough: { id: id("0004", "01"), operator: "halford", legalName: "Walkthrough Holdings Ltd", kind: "company", ref: "DESK0001", createdAt: at(4) },
    riverside: { id: id("0004", "02"), operator: "halford", legalName: "Riverside Developments Ltd", kind: "company", ref: "DESK0002", createdAt: at(5) },
    cinecity: { id: id("0004", "03"), operator: "abc", legalName: "Cinecity Fund LP", kind: "fund", ref: "DESK0003", createdAt: at(6) },
  };
  const assets = {
    A: { id: id("0005", "0a"), operator: "halford", entity: "walkthrough", name: "Walkthrough Ordinaries", instrument: "equity_share", supply: "5000", createdAt: at(10) },
    B: { id: id("0005", "0b"), operator: "halford", entity: "riverside", name: "Riverside Loan Notes", instrument: "bond_note", supply: "1000", createdAt: at(11) },
    C: { id: id("0005", "0c"), operator: "abc", entity: "cinecity", name: "Cinecity Fund units", instrument: "fund_unit", supply: "100000", createdAt: at(12) },
  };
  // W4 (addendum 1, A): EACH ASSET'S V1 DUTIES POLICY — `permit`, the platform's (author null), in the fixture's own
  // words, written beside the asset as 0064 writes one for every asset that exists. Group `0028`, the asset's letter.
  const policies = Object.fromEntries(
    Object.entries(assets).map(([key, asset]) => [key, { id: id("0028", `0${key.toLowerCase()}`), asset: key, createdAt: asset.createdAt }]),
  );
  // ABC's marketplace, and Tom's place on it. Not a seat — that is the point.
  const marketplace = { id: id("0006", "01"), operator: "abc", name: "ABC Fintech", slug: `${slugPrefix}abc-fintech`, createdAt: at(13) };
  const invitation = {
    id: id("0007", "01"),
    person: "tom",
    invitedBy: "ade",
    // The hash of a label, not of a token anybody holds: no link opens this.
    tokenHash: createHash("sha256").update(`${tokenLabel}:tom`).digest("hex"),
    createdAt: at(14),
    expiresAt: at(14 + 7 * 24 * 60),
    redeemedAt: at(20),
  };
  const participation = { id: id("0008", "01"), person: "tom", createdAt: at(20) };
  // Martin holds issuer AND mediator on A on purpose: the demo operator permits
  // it, and since W4 the desk says so — the warning on A's seats page, its
  // Seats card and, where his act is open, its case page. Priya holds seats in
  // both operators. Ade holds none. NADIA (W4) holds B's issuer seat and nothing
  // else, granted by Martin — seat `0a`, because `09` is Tom's revoked seat on C
  // (`revokedSeat` below; addendum 1, D).
  const seats = [
    ["01", "martin", "A", "issuer"],
    ["02", "martin", "A", "mediator"],
    ["03", "martin", "B", "mediator"],
    ["04", "priya", "A", "mediator"],
    ["05", "priya", "B", "mediator"],
    ["06", "priya", "B", "auditor"],
    ["07", "priya", "C", "mediator"],
    ["08", "tom", "A", "auditor"],
    ["0a", "nadia", "B", "issuer"],
  ].map(([n, person, asset, role], index) => ({
    id: id("0009", n),
    person,
    asset,
    role,
    grantedAt: at(30 + index),
  }));

  // THE PLATFORM LAYER (C1d). Halford Demo's own venue, NEWER than ABC's and
  // given the LOWER id — so a chooser listing venues by id would read it
  // first, and only oldest-first reads "ABC Fintech · Halford Demo" (rule 16).
  const venue = { id: id("0006", "00"), operator: "halford", name: "Halford Demo", slug: `${slugPrefix}halford-demo`, createdAt: at(40) };
  const venueInvitation = {
    id: id("0007", "02"),
    person: "tom",
    invitedBy: "martin",
    tokenHash: createHash("sha256").update(`${tokenLabel}:tom:halford-demo`).digest("hex"),
    createdAt: at(41),
    expiresAt: at(41 + 7 * 24 * 60),
    redeemedAt: at(42),
  };
  // The operator's case, decided: KYC is once per operator (B8). The reference
  // is the hash of a label, not of anything a provider issued — no webhook
  // can drive it.
  const verification = {
    id: id("000a", "01"),
    person: "tom",
    operator: "halford",
    providerRefHash: createHash("sha256").update(`${tokenLabel}:tom:halford-demo:verification`).digest("hex"),
    jurisdiction: "GB",
    createdAt: at(43),
    decidedAt: at(44),
  };
  const verificationVerdict = { id: id("000b", "01"), createdAt: at(44) };
  const venueParticipation = { id: id("0008", "02"), person: "tom", investorCategory: "professional", createdAt: at(42) };
  const offering = {
    id: id("000d", "01"),
    operator: "halford",
    asset: "A",
    name: "Walkthrough Ordinaries — Tranche 1",
    tokensOffered: "1000",
    pricePerTokenMinor: "150",
    currency: "GBP",
    createdAt: at(46),
  };
  // THE RULESET THE TRANCHE IS PINNED TO: GB, professional, from one unit's
  // price to the whole tranche's — so the 100 units of the brief's click 8
  // are inside the band. Canonical as `compileRuleset` writes a definition.
  const ruleset = {
    id: id("000c", "01"),
    operator: "halford",
    date: new Date(T0).toISOString().slice(0, 10),
    label: "Halford Demo — professional investors in GB",
    definition: {
      allowedJurisdictions: ["GB"],
      investorCategories: ["professional"],
      minInvestment: { minor: offering.pricePerTokenMinor, currency: offering.currency },
      maxInvestment: {
        minor: (BigInt(offering.pricePerTokenMinor) * BigInt(offering.tokensOffered)).toString(),
        currency: offering.currency,
      },
    },
    createdAt: at(45),
  };
  // W3 — ABC'S STRIP IN ITS THREE STATES, AND ITS OWNER'S INBOX AN INVITATION
  // TO SHOW (the order §4.14; addendum 1, ruling 17). Ade invites Priya to C as
  // its AUDITOR — she already holds C's mediator seat (the Builder's reading of
  // the brief, item 12); the token is the hash of a label, so no link opens it.
  // Its expiry is set from the planting, never from T0: the fixture's clock is
  // weeks behind, and a row dated from it would read expired on the walk.
  const seatInvitation = {
    id: id("0025", "01"),
    asset: "C",
    person: "priya",
    role: "auditor",
    invitedBy: "ade",
    tokenHash: createHash("sha256").update(`${tokenLabel}:priya:C:auditor`).digest("hex"),
    invitedAt: at(50),
  };
  // …and a seat revoked with its reason: Tom's, as C's auditor, granted and
  // ended by Ade — history on the strip, nothing on anyone's desk.
  const revokedSeat = {
    id: id("0009", "09"),
    person: "tom",
    asset: "C",
    role: "auditor",
    by: "ade",
    grantedAt: at(48),
    revokedAt: at(49),
    reason: "engagement ended",
  };
  // THE CHAIN LAYER (C1d), for B only. Its bytes are the fixture's own: a key
  // is the hash of a label in this namespace, and a settlement reference or a
  // block hash opens with the id prefix's four bytes — no chain will ever emit
  // one. Clocks continue from the platform layer's.
  const bytes = (label) => createHash("sha256").update(`${tokenLabel}:${label}`).digest();
  // THE TAG AND THE NUMBER AT THE TAIL (desk chore 9, R-40 (a)): a reference's short form is its first four bytes
  // and its last three, so each ends in its own number (`…d00001`); the namespace's four bytes stay at the head,
  // where both sweeps' checks read them.
  const namespaced = (tag, n) => Buffer.from(`${idPrefix}${"0".repeat(48)}${tag}${String(n).padStart(4, "0")}`, "hex");
  /** The burst's `register_accounts` — the clock the issuer's account is registered at (desk chore 9, R-40 (b)). */
  const accountsRegistered = at(60.25);
  const chain = {
    asset: {
      id: id("0010", "01"),
      asset: "B",
      code: chainCode,
      supply: "1000",
      maxSeats: 2,
      createdAt: at(60),
      completedAt: at(61),
    },
    seat: { id: id("0011", "01"), index: 0, accountKey: bytes("seat:account"), encryptionKey: bytes("seat:encryption"), observedAt: at(61) },
    // THE BURST, AS EVIDENCE (desk chore 7; addendum 1, A1 (i)): the four
    // extrinsics the tokenise job submits, in the order it submits them, each
    // recorded as `record_evidence` records one — anchored to B's chain row,
    // never to a settlement. Between the row's creation (60) and its
    // completion (61), the mint observed in the completion's own minute; a
    // block each, below the settlements' first (1001). A burst has no
    // reference on chain: `ref` is the layer's own, in the fixture's
    // namespace, for its evidence's bytes alone.
    burst: {
      ref: namespaced("dc07", 1),
      steps: [
        { id: id("0026", "01"), step: "register_accounts", block: 997, events: "AccountRegistered", observedAt: accountsRegistered },
        { id: id("0026", "02"), step: "create_asset", block: 998, events: "AssetCreated", observedAt: at(60.5) },
        { id: id("0026", "03"), step: "register_account_assets", block: 999, events: "AccountAssetRegistered", observedAt: at(60.75) },
        { id: id("0026", "04"), step: "mint_asset", block: 1000, events: "AssetMinted", observedAt: at(61) },
      ],
    },
    issuerAccount: {
      id: id("0012", "01"),
      entity: "riverside",
      accountKey: bytes("issuer:riverside:account"),
      encryptionKey: bytes("issuer:riverside:encryption"),
      derivationLabel: `${tokenLabel}:issuer:riverside`,
      // REGISTERED BY THE BURST'S `register_accounts` (R-40 (b)), one clock: never before B's chain row existed.
      registeredAt: accountsRegistered,
    },
    investorAccount: {
      id: id("0012", "02"),
      person: "tom",
      accountKey: bytes("investor:tom:account"),
      encryptionKey: bytes("investor:tom:encryption"),
      derivationLabel: `${tokenLabel}:investor:tom:halford-demo`,
      registeredAt: at(59),
    },
    stranger: bytes("stranger:account"),
    // A DRAFT tranche on B — pinned, so the verdicts its orders carry can name
    // the ruleset they were judged against; draft, so no investor sees it.
    tranche: {
      id: id("0013", "01"),
      asset: "B",
      name: "Riverside Loan Notes — Tranche 1",
      tokensOffered: "500",
      pricePerTokenMinor: "100",
      currency: "GBP",
      createdAt: at(62),
    },
    // The four settlements, in the order the desk's journeys meet them.
    settlements: [
      {
        key: "pending",
        id: id("0015", "01"),
        origin: "platform",
        state: "pending",
        ref: namespaced("c1d0", 1),
        order: { id: orderId("01", "0014", "01"), tokens: "100", clientRef: `${tokenLabel}-b-1`, createdAt: at(63) },
        investVerdict: { id: id("0018", "01"), createdAt: at(63) },
        leg: { amount: "100", sender: "affirmed", receiver: "pending", mediator: "pending" },
        createdAt: at(64),
        jobs: [{ id: id("0016", "01"), kind: "settle", state: "done", attempts: 1, createdAt: at(63), lastAttemptAt: at(64) }],
        evidence: [{ id: id("0017", "01"), step: "create_settlement", block: 1001, events: "SettlementCreated", observedAt: at(64) }],
      },
      {
        key: "settled",
        id: id("0015", "02"),
        origin: "platform",
        state: "settled",
        ref: namespaced("c1d0", 2),
        order: { id: orderId("02", "0014", "02"), tokens: "200", clientRef: `${tokenLabel}-b-2`, createdAt: at(70) },
        investVerdict: { id: id("0018", "02"), createdAt: at(70) },
        settleVerdict: { id: id("0018", "03"), createdAt: at(72) },
        leg: { amount: "200", sender: "affirmed", receiver: "affirmed", mediator: "affirmed" },
        createdAt: at(71),
        settledAt: at(75),
        jobs: [
          { id: id("0016", "02"), kind: "settle", state: "done", attempts: 1, createdAt: at(70), lastAttemptAt: at(71) },
          { id: id("0016", "03"), kind: "mediate", state: "done", attempts: 1, outcome: "affirmed", createdAt: at(72), lastAttemptAt: at(74) },
        ],
        evidence: [
          { id: id("0017", "02"), step: "create_settlement", block: 1002, events: "SettlementCreated", observedAt: at(71) },
          { id: id("0017", "03"), step: "mediator_affirmation", block: 1003, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorAffirmed", observedAt: at(74) },
        ],
      },
      {
        key: "rejected",
        id: id("0015", "03"),
        origin: "external",
        state: "rejected",
        disposition: "recorded",
        ref: namespaced("c1d0", 3),
        refuseVerdict: { id: id("0018", "04"), createdAt: at(81) },
        leg: { amount: "50", sender: "affirmed", receiver: "pending", mediator: "rejected" },
        createdAt: at(80),
        rejectedAt: at(82),
        jobs: [
          { id: id("0016", "04"), kind: "ingest", state: "done", attempts: 1, createdAt: at(80), lastAttemptAt: at(80) },
          { id: id("0016", "05"), kind: "mediate", state: "done", attempts: 1, outcome: "rejected", createdAt: at(81), lastAttemptAt: at(82) },
          // THE OPEN EXCEPTION: three attempts, and the gateway's own words.
          { id: id("0016", "06"), kind: "revert", state: "failed", attempts: 3, lastError: "no recorded mediator seat", createdAt: at(83), lastAttemptAt: at(88) },
        ],
        evidence: [
          { id: id("0017", "04"), step: "mediator_affirmation", block: 1004, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(82) },
        ],
      },
      {
        key: "reverted",
        id: id("0015", "04"),
        origin: "external",
        state: "reverted",
        disposition: "cleared",
        ref: namespaced("c1d0", 4),
        refuseVerdict: { id: id("0018", "05"), createdAt: at(91) },
        leg: { amount: "30", sender: "pending", receiver: "pending", mediator: "rejected", senderRevertedAt: at(95) },
        createdAt: at(90),
        rejectedAt: at(92),
        revertedAt: at(95),
        jobs: [
          { id: id("0016", "07"), kind: "ingest", state: "done", attempts: 1, createdAt: at(90), lastAttemptAt: at(90) },
          { id: id("0016", "08"), kind: "mediate", state: "done", attempts: 1, outcome: "rejected", createdAt: at(91), lastAttemptAt: at(92) },
          { id: id("0016", "09"), kind: "revert", state: "done", attempts: 1, createdAt: at(93), lastAttemptAt: at(95) },
        ],
        evidence: [
          { id: id("0017", "05"), step: "mediator_affirmation", block: 1005, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(92) },
          { id: id("0017", "06"), step: "sender_revert_affirmation", block: 1006, events: "AccountStateLeafInserted, ConfidentialAssets(SenderAffirmationReverted", observedAt: at(95) },
        ],
      },
    ],
  };
  // W1 — B'S SECOND OFFERING, AT REQUIRED, AND ITS FOUR CASES (decoy (i)); AND
  // CHAIN CHORE 4's TWO CLEARED CASES, under B's third offering (below).
  // Each order Tom's, each decision and hold Priya's under her mediator seat
  // on B; every clock from the platform layer's, like the rest of the layer.
  const affirmedSteps = (n, base, observedAt) => [
    { id: id("001e", `${n}1`), step: "create_settlement", block: base, events: "SettlementCreated", observedAt },
    { id: id("001e", `${n}2`), step: "sender_affirmation", block: base + 1, events: "SenderAffirmed", observedAt },
    { id: id("001e", `${n}3`), step: "receiver_affirmation", block: base + 2, events: "ReceiverAffirmed", observedAt },
  ];
  chain.w1 = {
    offering: {
      id: id("0019", "01"),
      asset: "B",
      name: "Riverside Loan Notes — Series 2",
      tokensOffered: "400",
      pricePerTokenMinor: "100",
      currency: "GBP",
      required: true,
      reason: "this offering's regime requires a review of every subscription",
      createdAt: at(99),
    },
    cases: [
      {
        key: "affirmed",
        id: id("001b", "01"),
        ref: namespaced("c1d0", 5),
        state: "settled",
        order: { id: orderId("a1", "001a", "01"), tokens: "100", clientRef: `${tokenLabel}-b-w1-1`, createdAt: at(100) },
        investVerdict: { id: id("001c", "01"), createdAt: at(100) },
        referral: { id: id("001f", "01") },
        settleVerdict: { id: id("001c", "02"), createdAt: at(104) },
        decision: {
          id: id("0020", "01"), act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN", note: "checked against the register",
          verdict: { id: id("001c", "03"), createdAt: at(105) }, decidedAt: at(105),
        },
        // SETTLED THE WHOLE WAY: both sides finalized, so all six steps are implied — and evidenced.
        leg: { sender: "finalized", receiver: "finalized", mediator: "affirmed" },
        createdAt: at(101),
        settledAt: at(110),
        jobs: [
          { id: id("001d", "01"), kind: "settle", state: "done", attempts: 1, createdAt: at(100), lastAttemptAt: at(101) },
          { id: id("001d", "02"), kind: "mediate", state: "done", attempts: 1, outcome: "approved", createdAt: at(105), lastAttemptAt: at(108) },
        ],
        evidence: [
          ...affirmedSteps(1, 1007, at(102)),
          { id: id("001e", "14"), step: "mediator_affirmation", block: 1010, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorAffirmed", observedAt: at(108) },
          { id: id("001e", "15"), step: "receiver_claim", block: 1011, events: "ReceiverClaimed", observedAt: at(109) },
          { id: id("001e", "16"), step: "sender_update_counter", block: 1012, events: "SenderCounterUpdated", observedAt: at(110) },
        ],
      },
      {
        key: "refused",
        id: id("001b", "02"),
        ref: namespaced("c1d0", 6),
        state: "reverted",
        order: { id: orderId("a2", "001a", "02"), tokens: "60", clientRef: `${tokenLabel}-b-w1-2`, createdAt: at(120) },
        investVerdict: { id: id("001c", "04"), createdAt: at(120) },
        referral: { id: id("001f", "02") },
        settleVerdict: { id: id("001c", "05"), createdAt: at(123) },
        decision: {
          id: id("0020", "02"), act: "refuse", reasonCode: "DECISION_SOURCE_OF_FUNDS_UNCLEAR", note: "the source of funds was not shown",
          verdict: { id: id("001c", "06"), createdAt: at(124) }, decidedAt: at(124),
        },
        // BOTH SIDES REVERTED: both parties are ours, and both had affirmed (I-7).
        leg: { sender: "affirmed", receiver: "affirmed", mediator: "rejected", senderRevertedAt: at(128), receiverRevertedAt: at(129) },
        createdAt: at(121),
        rejectedAt: at(126),
        revertedAt: at(130),
        // THE MONEY RETURNED: the ledger's mirror of the order's consideration (R-18).
        refusedPosting: true,
        jobs: [
          { id: id("001d", "03"), kind: "settle", state: "done", attempts: 1, createdAt: at(120), lastAttemptAt: at(121) },
          { id: id("001d", "04"), kind: "mediate", state: "done", attempts: 1, outcome: "rejected", createdAt: at(124), lastAttemptAt: at(126) },
          { id: id("001d", "05"), kind: "revert", side: "sender", state: "done", attempts: 1, createdAt: at(127), lastAttemptAt: at(128) },
          { id: id("001d", "06"), kind: "revert", side: "receiver", state: "done", attempts: 1, createdAt: at(127), lastAttemptAt: at(129) },
        ],
        evidence: [
          ...affirmedSteps(2, 1013, at(122)),
          { id: id("001e", "24"), step: "mediator_affirmation", block: 1016, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(126) },
          { id: id("001e", "25"), step: "sender_revert_affirmation", block: 1017, events: "AccountStateLeafInserted, ConfidentialAssets(SenderAffirmationReverted", observedAt: at(128) },
          { id: id("001e", "26"), step: "receiver_revert_affirmation", block: 1018, events: "ConfidentialAssets(ReceiverAffirmationReverted", observedAt: at(129) },
        ],
      },
      {
        key: "hold-expired",
        id: id("001b", "03"),
        ref: namespaced("c1d0", 7),
        state: "pending",
        order: { id: orderId("a3", "001a", "03"), tokens: "30", clientRef: `${tokenLabel}-b-w1-3`, createdAt: at(140) },
        investVerdict: { id: id("001c", "07"), createdAt: at(140) },
        referral: { id: id("001f", "03") },
        // AN HOUR'S HOLD, FROM THE FIXTURE'S CLOCK — long expired by any reader's.
        hold: { id: id("0021", "01"), reasonCode: "HOLD_AWAITING_COUNTERPARTY", note: "waiting on the registrar", createdAt: at(150), expiresAt: at(210) },
        leg: { sender: "affirmed", receiver: "affirmed", mediator: "pending" },
        createdAt: at(141),
        jobs: [{ id: id("001d", "07"), kind: "settle", state: "done", attempts: 1, createdAt: at(140), lastAttemptAt: at(141) }],
        evidence: affirmedSteps(3, 1019, at(142)),
      },
      {
        key: "referred",
        id: id("001b", "04"),
        ref: namespaced("c1d0", 8),
        state: "pending",
        order: { id: orderId("a4", "001a", "04"), tokens: "20", clientRef: `${tokenLabel}-b-w1-4`, createdAt: at(160) },
        investVerdict: { id: id("001c", "08"), createdAt: at(160) },
        referral: { id: id("001f", "04") },
        leg: { sender: "affirmed", receiver: "affirmed", mediator: "pending" },
        createdAt: at(161),
        jobs: [{ id: id("001d", "08"), kind: "settle", state: "done", attempts: 1, createdAt: at(160), lastAttemptAt: at(161) }],
        evidence: affirmedSteps(4, 1022, at(162)),
      },
      // CHAIN CHORE 4 (the order §0.10; addendum 1, F) — TWO CLEARED CASES, under
      // B's third offering, which requires no mediator: the referral `cleared`,
      // the settlement born with the order's INVEST verdict as `raiseChainWork`
      // passes it (`verdict_id` the invest verdict, `verdict_allowed` true), the
      // mediator pending. `cleared` stands between the two affirmations — the
      // sender's in, the receiver's not yet — the moment a person may take it
      // before the engine affirms (both affirmed with no hand, the interpreter
      // would already have raised its job: a state the system no longer reaches,
      // the review's catch); `cleared-engine` has both and the engine's job,
      // queued and keyed `S:V0` — the engine's affirmation in flight.
      {
        key: "cleared",
        cleared: true,
        id: id("001b", "05"),
        ref: namespaced("c1d0", 9),
        state: "pending",
        order: { id: orderId("a5", "001a", "05"), tokens: "40", clientRef: `${tokenLabel}-b-w1-5`, createdAt: at(170) },
        investVerdict: { id: id("001c", "09"), createdAt: at(170) },
        referral: { id: id("001f", "05") },
        // THE SENDER'S AFFIRMATION IN, THE RECEIVER'S NOT YET — and its two steps evidenced.
        leg: { sender: "affirmed", receiver: "pending", mediator: "pending" },
        createdAt: at(171),
        jobs: [{ id: id("001d", "09"), kind: "settle", state: "done", attempts: 1, createdAt: at(170), lastAttemptAt: at(171) }],
        evidence: affirmedSteps(5, 1025, at(172)).slice(0, 2),
      },
      {
        key: "cleared-engine",
        cleared: true,
        id: id("001b", "06"),
        ref: namespaced("c1d0", 10),
        state: "pending",
        order: { id: orderId("a6", "001a", "06"), tokens: "25", clientRef: `${tokenLabel}-b-w1-6`, createdAt: at(180) },
        investVerdict: { id: id("001c", "0a"), createdAt: at(180) },
        referral: { id: id("001f", "06") },
        leg: { sender: "affirmed", receiver: "affirmed", mediator: "pending" },
        createdAt: at(181),
        jobs: [
          { id: id("001d", "0a"), kind: "settle", state: "done", attempts: 1, createdAt: at(180), lastAttemptAt: at(181) },
          // THE ENGINE'S, RAISED AT THE SECOND AFFIRMATION and not yet drained.
          { id: id("001d", "0b"), kind: "mediate", state: "queued", attempts: 0, outcome: "approved", createdAt: at(183), lastAttemptAt: null },
        ],
        evidence: affirmedSteps(6, 1028, at(182)),
      },
    ],
  };
  // CHAIN CHORE 4 — B'S THIRD OFFERING, LIVE, AT NOT REQUIRED (addendum 1, F). A
  // cleared case needs an offering that does not refer: every subscription
  // under Series 2 is referred, because its issuer requires a mediator. Pinned
  // to the same ruleset; the two cleared cases' orders are Tom's under it.
  // ITS REASON, as publication requires one either way: an offering with none reads as published before W1.
  chain.w1.clearedOffering = {
    id: id("0019", "02"),
    asset: "B",
    name: "Riverside Loan Notes — Series 3",
    tokensOffered: "100",
    pricePerTokenMinor: "100",
    currency: "GBP",
    required: false,
    reason: "this offering's regime asks for no review of a subscription",
    createdAt: at(165),
  };
  // DESK CHORE 9 — B'S REGISTER (the order §0.8; addendum 1, D, K): a claim's two deltas for each settlement of
  // the layer that delivered — C1d's settled·platform settlement and W1's affirmed case — at the layer's own fixed
  // coordinates, each clock the settlement's `settled_at`. Nothing else moved tokens: a rejected settlement's
  // revert releases affirmations, so the stranger holds nothing, and B's register is Tom alone.
  chain.register = [
    {
      name: "settled · platform",
      settlement: chain.settlements.find((s) => s.key === "settled"),
      block: 1003,
      eventIndex: 2,
      rows: [{ id: id("0027", "01") }, { id: id("0027", "02") }],
    },
    {
      name: "affirmed · W1",
      settlement: chain.w1.cases.find((c) => c.key === "affirmed"),
      // ITS `receiver_claim` BLOCK: the claim is the delivery (ruling 42(c)).
      block: 1011,
      eventIndex: 1,
      rows: [{ id: id("0027", "03") }, { id: id("0027", "04") }],
    },
  ];
  // W2 — B'S AUDITOR'S TWO WRITES, AND THE EVENTS THE FIXTURE NEVER WROTE
  // (SPEC-0005 W2 §7, decoy (m)). Priya — B's auditor, seat 0009-06 — has
  // explained the stranger's revert exception and attested B once, at the
  // shots' cursor, over the fixture's month. And the events W1 noticed
  // missing are written as the app writes them, each by its reference — all
  // but the affirmed case's `SettlementDecided`, LEFT OUT ON PURPOSE, so B
  // shows one `event` exception, open: §12's one open exception beside one
  // prior attestation.
  chain.w2 = {
    explained: {
      id: id("0022", "01"),
      settlement: "rejected",
      side: "sender",
      note: 'the revert job failed three times on "no recorded mediator seat"; the stranger\'s settlement carries no seat of ours — left open for the platform\'s answer',
      createdAt: at(220),
      event: { id: id("0024", "04"), type: "ExceptionStatusSet" },
    },
    attestation: {
      id: id("0023", "01"),
      block: "2000",
      // The cursor as the read found it — a minute before the auditor attested.
      cursorAt: at(239),
      periodFrom: "2026-09-01",
      periodTo: "2026-09-29",
      finding: "first attestation of Riverside Loan Notes: one exception, explained",
      createdAt: at(240),
      event: { id: id("0024", "05"), type: "AssetAttested" },
    },
    // THE PIN'S EVENT: B's required offering published by the operator's owner, at its own clock.
    published: { id: id("0024", "01"), by: "martin" },
    decided: { refused: id("0024", "02") },
    returned: { refused: id("0024", "03") },
    withoutEvent: "affirmed",
  };
  return {
    operators,
    people,
    platformSeats,
    memberships,
    entities,
    assets,
    policies,
    marketplace,
    invitation,
    participation,
    seats,
    chain,
    venue,
    venueInvitation,
    verification,
    verificationVerdict,
    venueParticipation,
    ruleset,
    offering,
    seatInvitation,
    revokedSeat,
  };
}

/**
 * Why this run may not proceed, or null. Pure: it reads nothing but what it is
 * handed, so every refusal is tested without a database.
 */
export function refusal({ nodeEnv, url, named, source }) {
  if (nodeEnv === "production") {
    return (
      "NODE_ENV is production. The desk's fixture is six people who sign in through the stub " +
      "provider and a demo operator for them to sit in; it is not planted in production, whatever " +
      "else is set."
    );
  }
  if (!url) {
    return "MIGRATION_DATABASE_URL is not set. The fixture is planted as the owner role (ADR-0010); there is no fallback.";
  }
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(host)) {
    return `the target host is \`${host}\`, which is not local. The fixture is for a developer's own database.`;
  }
  const resolved = databaseName(url);
  const name = (named ?? "").trim();
  if (!name) {
    return (
      `the shell has not named the database. MIGRATION_DATABASE_URL resolves to ${resolved} (${source}); ` +
      `if that is the database you mean, say so:\n\n    FIXTURE_DATABASE=${resolved} pnpm fixture:desk\n`
    );
  }
  if (name !== resolved) {
    return (
      `the shell named FIXTURE_DATABASE=${name}, but MIGRATION_DATABASE_URL resolves to ${resolved} ` +
      `(${source}). Nothing was touched. Name the database you mean, or point the URL at ${name}.`
    );
  }
  return null;
}

/**
 * Plants what is missing and finds what is there, inside the caller's
 * transaction. Returns what it did, row by row. Ids it FINDS replace the
 * fixture's own in `fixture`, so every later row points at the row that exists.
 */
export async function plant(client, fixture) {
  const report = { planted: [], found: [] };
  const one = async (text, values) => (await client.query(text, values)).rows[0];
  const settle = (row, existing, label) => {
    if (existing) {
      row.id = existing.id;
      report.found.push(label);
    } else {
      report.planted.push(label);
    }
    return !existing;
  };
  const { operators, people, entities, assets, marketplace, invitation, participation } = fixture;

  for (const operator of Object.values(operators)) {
    const existing = await one(`select id from tenants where slug = $1`, [operator.slug]);
    if (settle(operator, existing, `operator ${operator.slug}`)) {
      await client.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4)`, [
        operator.id,
        operator.name,
        operator.slug,
        operator.createdAt,
      ]);
    }
  }

  for (const person of Object.values(people)) {
    const existing = await one(`select id from users where email = $1`, [person.email]);
    if (settle(person, existing, `person ${person.email}`)) {
      await client.query(`insert into users (id, email, display_name, created_at) values ($1, $2, $3, $4)`, [
        person.id,
        person.email,
        person.displayName,
        at(1),
      ]);
    }
  }

  // R1a: A PLATFORM SEAT BY ITS PERSON — one live seat per person (`platform_seats_live_key`), found or planted.
  for (const platformSeat of fixture.platformSeats) {
    const holder = people[platformSeat.person];
    const existing = await one(`select id from platform_seats where user_id = $1 and revoked_at is null`, [holder.id]);
    if (settle(platformSeat, existing, `platform seat ${holder.email}`)) {
      await client.query(`insert into platform_seats (id, user_id, granted_by, granted_at, note) values ($1, $2, null, $3, $4)`, [
        platformSeat.id,
        holder.id,
        platformSeat.grantedAt,
        platformSeat.note,
      ]);
    }
  }

  for (const membership of fixture.memberships) {
    const tenantId = operators[membership.operator].id;
    const userId = people[membership.person].id;
    const existing = await one(
      `select id from memberships where tenant_id = $1 and user_id = $2 and role = $3 order by created_at, id limit 1`,
      [tenantId, userId, membership.role],
    );
    const label = `membership ${people[membership.person].email} ${membership.role} of ${operators[membership.operator].slug}`;
    if (settle(membership, existing, label)) {
      await client.query(
        `insert into memberships (id, tenant_id, user_id, role, created_at) values ($1, $2, $3, $4, $5)`,
        [membership.id, tenantId, userId, membership.role, membership.createdAt],
      );
    }
  }

  for (const entity of Object.values(entities)) {
    const tenantId = operators[entity.operator].id;
    const existing = await one(
      `select id from legal_entities where tenant_id = $1 and jurisdiction = 'GB' and registration_ref = $2`,
      [tenantId, entity.ref],
    );
    if (settle(entity, existing, `issuer ${entity.legalName}`)) {
      await client.query(
        `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref, created_at)
         values ($1, $2, $3, $4, 'GB', $5, $6)`,
        [entity.id, tenantId, entity.legalName, entity.kind, entity.ref, entity.createdAt],
      );
    }
  }

  for (const asset of Object.values(assets)) {
    const tenantId = operators[asset.operator].id;
    const entityId = entities[asset.entity].id;
    const existing = await one(
      `select id from assets where tenant_id = $1 and legal_entity_id = $2 and lower(name) = lower($3)`,
      [tenantId, entityId, asset.name],
    );
    if (settle(asset, existing, `asset ${asset.name}`)) {
      await client.query(
        `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [asset.id, tenantId, entityId, asset.name, asset.instrument, asset.supply, asset.createdAt],
      );
    }
  }

  // W4 (addendum 1, A): EACH ASSET'S V1, by its natural key — (tenant, asset, version 1). On a database 0064 found
  // the assets on, the migration's row is FOUND and left as it is; on a replayed one the fixture's is PLANTED.
  for (const [key, policy] of Object.entries(fixture.policies ?? {})) {
    const asset = assets[key];
    const tenantId = operators[asset.operator].id;
    const existing = await one(`select id from asset_policies where tenant_id = $1 and asset_id = $2 and version = 1`, [tenantId, asset.id]);
    if (settle(policy, existing, `duties policy v1 on ${asset.name}`)) {
      await plantDefaultPolicy(client, { tenantId, assetId: asset.id, reason: FIXTURE_DEFAULT_REASON, id: policy.id, createdAt: policy.createdAt });
    }
  }

  {
    const tenantId = operators[marketplace.operator].id;
    const existing = await one(`select id, tenant_id from marketplaces where slug = $1`, [marketplace.slug]);
    if (existing && existing.tenant_id !== tenantId) {
      throw new Error(
        `the marketplace address ${marketplace.slug} is already held by another operator — the fixture will not share it`,
      );
    }
    if (settle(marketplace, existing, `marketplace /m/${marketplace.slug}`)) {
      await client.query(
        `insert into marketplaces (id, tenant_id, name, slug, created_at) values ($1, $2, $3, $4, $5)`,
        [marketplace.id, tenantId, marketplace.name, marketplace.slug, marketplace.createdAt],
      );
    }

    const invited = people[invitation.person];
    const found = await one(`select id from invitations where token_hash = $1`, [invitation.tokenHash]);
    if (settle(invitation, found, `invitation to ${invited.email}`)) {
      await client.query(
        `insert into invitations
           (id, tenant_id, marketplace_id, email, token_hash, expires_at, status, invited_by, redeemed_at, redeemed_by, created_at)
         values ($1, $2, $3, $4, $5, $6, 'redeemed', $7, $8, $9, $10)`,
        [
          invitation.id,
          tenantId,
          marketplace.id,
          invited.email,
          invitation.tokenHash,
          invitation.expiresAt,
          people[invitation.invitedBy].id,
          invitation.redeemedAt,
          invited.id,
          invitation.createdAt,
        ],
      );
    }

    const joined = await one(
      `select id from participations where tenant_id = $1 and marketplace_id = $2 and user_id = $3`,
      [tenantId, marketplace.id, people[participation.person].id],
    );
    if (settle(participation, joined, `participation of ${people[participation.person].email} on /m/${marketplace.slug}`)) {
      await client.query(
        `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id, created_at)
         values ($1, $2, $3, $4, $5, $6)`,
        [participation.id, tenantId, marketplace.id, people[participation.person].id, invitation.id, participation.createdAt],
      );
    }
  }

  for (const seat of fixture.seats) {
    const asset = assets[seat.asset];
    const tenantId = operators[asset.operator].id;
    const userId = people[seat.person].id;
    const existing = await one(
      `select id from seats
        where tenant_id = $1 and asset_id = $2 and user_id = $3 and role = $4 and revoked_at is null`,
      [tenantId, asset.id, userId, seat.role],
    );
    if (settle(seat, existing, `seat ${people[seat.person].email} ${seat.role} on ${asset.name}`)) {
      // Granted by the operator's owner — the one membership each operator has.
      const owner = fixture.memberships.find((m) => m.operator === asset.operator && m.role === "owner");
      // THE FIXTURE'S ID, UNLESS HISTORY HOLDS IT. A seat that was revoked is
      // still a row, and it still carries the id it was planted with; the seat
      // granted AGAIN is a new row beside it, so it takes an id of its own and
      // the clock of the day it is granted rather than the fixture's.
      const taken = await one(`select id from seats where id = $1`, [seat.id]);
      await client.query(
        `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, note)
         values (coalesce($1, gen_random_uuid()), $2, $3, $4, $5, $6, coalesce($7, now()),
                 'the desk''s fixture (pnpm fixture:desk)')`,
        [
          taken ? null : seat.id,
          tenantId,
          asset.id,
          userId,
          seat.role,
          people[owner.person].id,
          taken ? null : seat.grantedAt,
        ],
      );
    }
  }

  return report;
}

/**
 * THE TIDY-UP — the one deletion the fixture makes, narrow and printed
 * (SPEC-0005 C1b, the brief's decisions). Until C1b, signing one of the
 * fixture's people in through `/sign-in` handed them an operator tenant of
 * their own (M3 log row 31: `priya-…` and `tom-…` on the founder's database),
 * and that tenant would now sit on their chooser as a desk they hold nothing
 * at. For each of the fixture's people, every membership in a tenant that is
 * NOT one of the fixture's operators AND holds nothing but that one
 * membership is deleted, and the line printed says so.
 *
 * "NOTHING" IS ASKED OF THE LIVE SCHEMA, NOT OF A LIST (rule 15): every table
 * carrying a `tenant_id` column is counted for that tenant — `memberships`
 * must hold exactly this one row; `events` is left out, because the
 * TenantCreated event stays (append-only, iron rule 3); everything else must
 * hold zero. A tenant holding anything else is LEFT, and the line names what
 * it holds. The tenant row itself stays either way: an empty, memberless
 * tenant is harmless (the console's reset that would drop it is parked —
 * item 81).
 *
 * Runs inside the fixture's transaction, after the fixture settles, under
 * the same four refusals. A second run finds nothing and says so.
 */
export async function unseat(client, fixture) {
  const operatorIds = Object.values(fixture.operators).map((operator) => operator.id);
  const lines = [];

  const { rows: scoped } = await client.query(
    `select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'tenant_id' order by table_name`,
  );
  const tables = scoped.map((row) => row.table_name).filter((table) => table !== "memberships" && table !== "events");
  if (tables.length === 0) throw new Error("the schema names no tenant-scoped table — the tidy-up cannot know what a tenant holds");

  for (const person of Object.values(fixture.people)) {
    const { rows: strays } = await client.query(
      `select m.id, m.tenant_id, t.slug from memberships m join tenants t on t.id = m.tenant_id
        where m.user_id = $1 and not (m.tenant_id = any($2::uuid[]))
        order by t.created_at, t.id`,
      [person.id, operatorIds],
    );
    for (const stray of strays) {
      const holds = [];
      const others = (
        await client.query(`select count(*)::int as n from memberships where tenant_id = $1 and id <> $2`, [
          stray.tenant_id,
          stray.id,
        ])
      ).rows[0].n;
      if (others > 0) holds.push(`${others} other membership${others === 1 ? "" : "s"}`);
      for (const table of tables) {
        const n = (await client.query(`select count(*)::int as n from "${table}" where tenant_id = $1`, [stray.tenant_id]))
          .rows[0].n;
        if (n > 0) holds.push(`${n} ${table}`);
      }
      if (holds.length > 0) {
        lines.push(`left ${person.email} in ${stray.slug}: it holds ${holds.join(", ")}`);
        continue;
      }
      await client.query(`delete from memberships where id = $1`, [stray.id]);
      lines.push(`unseated ${person.email} from ${stray.slug} (one membership, nothing else; the tenant row and its event stay)`);
    }
  }

  if (lines.length === 0) lines.push("nothing to unseat");
  return lines;
}

const ROLE_ORDER = ["issuer", "mediator", "auditor"];

/** The fixture as the DATABASE holds it — what the last lines print. */
export async function readBack(client, fixture) {
  const tenantIds = Object.values(fixture.operators).map((o) => o.id);
  const userIds = Object.values(fixture.people).map((p) => p.id);
  const operators = (
    await client.query(`select id, name, slug from tenants where id = any($1::uuid[]) order by created_at, id`, [tenantIds])
  ).rows;
  const assets = (
    await client.query(
      `select a.id, a.name, t.name as operator, e.legal_name as issuer
         from assets a join tenants t on t.id = a.tenant_id join legal_entities e on e.id = a.legal_entity_id
        where a.tenant_id = any($1::uuid[]) order by a.created_at, a.id`,
      [tenantIds],
    )
  ).rows;
  const people = (
    await client.query(`select id, email, display_name from users where id = any($1::uuid[]) order by email`, [userIds])
  ).rows;
  const memberships = (
    await client.query(
      `select m.user_id, m.role, t.name as operator from memberships m join tenants t on t.id = m.tenant_id
        where m.user_id = any($1::uuid[]) and m.tenant_id = any($2::uuid[])`,
      [userIds, tenantIds],
    )
  ).rows;
  const participations = (
    await client.query(
      `select p.user_id, m.slug, p.verified_at, p.jurisdiction, p.investor_category
         from participations p join marketplaces m on m.id = p.marketplace_id
        where p.user_id = any($1::uuid[]) and p.tenant_id = any($2::uuid[])
        order by p.created_at, p.id`,
      [userIds, tenantIds],
    )
  ).rows;
  const offerings = (
    await client.query(
      `select o.name, m.slug, m.name as venue, a.name as asset, a.total_supply::text as supply,
              o.tokens_offered::text as tokens, o.price_per_token_minor::text as price, o.currency,
              o.status, o.ruleset_version
         from offerings o join marketplaces m on m.id = o.marketplace_id join assets a on a.id = o.asset_id
        where o.tenant_id = any($1::uuid[])
        order by o.created_at, o.id`,
      [tenantIds],
    )
  ).rows;
  const seats = (
    await client.query(
      `select s.user_id, s.role, a.name as asset, t.slug as operator
         from seats s join assets a on a.id = s.asset_id join tenants t on t.id = s.tenant_id
        where s.user_id = any($1::uuid[]) and s.tenant_id = any($2::uuid[]) and s.revoked_at is null
        order by a.created_at, a.id, s.granted_at, s.id`,
      [userIds, tenantIds],
    )
  ).rows;
  // R1a: the live platform seats the fixture's people hold.
  const platformSeats = (
    await client.query(`select user_id from platform_seats where user_id = any($1::uuid[]) and revoked_at is null order by granted_at, id`, [userIds])
  ).rows;
  return { operators, assets, people, memberships, participations, seats, offerings, platformSeats };
}

/** The lines the founder reads, from `readBack`'s rows. */
export function describeFixture({ operators, assets, people, memberships, participations, seats, offerings = [], platformSeats = [] }) {
  const lines = [];
  const pad = (text, width) => String(text).padEnd(width);
  lines.push("  operators");
  for (const o of operators) lines.push(`    ${pad(o.name, 20)} /o/${o.slug}/desk`);
  lines.push("  assets");
  for (const a of assets) lines.push(`    ${pad(a.name, 26)} ${pad(a.operator, 20)} issuer of record: ${a.issuer}`);
  lines.push("  people, and the seats each holds");
  for (const p of people) {
    const held = new Map();
    for (const s of seats.filter((row) => row.user_id === p.id)) {
      const key = `${s.asset} (${s.operator})`;
      held.set(key, [...(held.get(key) ?? []), s.role]);
    }
    const belongs = [
      ...memberships.filter((m) => m.user_id === p.id).map((m) => `${m.role} of ${m.operator}`),
      // R1a: staff, not an operator's people — the console, said beside the rest.
      ...platformSeats.filter((s) => s.user_id === p.id).map(() => "a platform seat — the console"),
    ];
    const invests = participations
      .filter((x) => x.user_id === p.id)
      .map((x) =>
        x.verified_at
          ? `a participation on /m/${x.slug}, verified (${x.jurisdiction}, ${x.investor_category}) — not a seat`
          : `a participation on /m/${x.slug} — not a seat`,
      );
    lines.push(`    ${pad(p.display_name ?? "", 10)} ${pad(p.email, 22)} ${[...belongs, ...invests].join("; ")}`);
    if (held.size === 0) lines.push(`      ${pad("", 10)} holds no seat`);
    for (const [asset, roles] of held) {
      const ordered = ROLE_ORDER.filter((role) => roles.includes(role));
      lines.push(`      ${pad("", 10)} ${asset} · ${ordered.join(", ")}`);
    }
  }
  // MINOR UNITS, AS THE COLUMNS HOLD THEM: the currency registry that formats
  // money is TypeScript, and a second formatter here would be the second money
  // grammar iron rule 1 forbids.
  if (offerings.length > 0) {
    lines.push("  offerings");
    for (const o of offerings) {
      lines.push(
        `    ${o.name} on /m/${o.slug} (${o.venue}) — ${o.asset}, ${o.tokens} of ${o.supply} at ${o.price} ${o.currency} minor units each, ${o.status}` +
          (o.ruleset_version ? `, ruleset ${o.ruleset_version}` : ""),
      );
    }
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* C1d — the platform layer and the chain layer                        */
/* ------------------------------------------------------------------ */

/** What `FIXTURE_CHAIN` asks for: "off" (unset), "plant" (1), "sweep" — or null, which is not a mode. */
export function chainMode(value) {
  const asked = (value ?? "").trim();
  if (asked === "") return "off";
  if (asked === "1") return "plant";
  if (asked === "sweep") return "sweep";
  return null;
}

/**
 * THE FIFTH REFUSAL, pure: why the chain layer may not be planted or swept on
 * this database, or null. A function of the mode, the freshest heartbeat's age
 * in whole seconds (null when no gateway has ever reported), the instance that
 * wrote it, the database's name, and the on-chain ids `chain_assets` holds
 * that are not the layer's own (`foreignOnChainIds` — bigints or pg's strings,
 * or null when not read). A live heartbeat answers first; foreign ids refuse
 * the plant only.
 */
export function chainRefusal({ mode, heartbeatAgeSeconds, instance, database, foreignOnChainIds = null }) {
  if (mode === "off") return null;
  // A LIVE GATEWAY ANSWERS FIRST — the rule the cursor harness obeys too, in
  // one text (`_gateway-live.mjs`; C3 addendum 2, ruling 1(a)).
  const live = heartbeatRefusal({ subject: `FIXTURE_CHAIN=${mode === "plant" ? "1" : "sweep"}`, database, heartbeatAgeSeconds, instance });
  if (!live) {
    // BUT IS ONE USED HERE? An on-chain asset the fixture did not plant was
    // written by a gateway, which will read this table again when it next
    // runs. It refuses the plant only — never the sweep that cleans.
    if (mode !== "plant" || !foreignOnChainIds || foreignOnChainIds.length === 0) return null;
    const named = foreignOnChainIds
      .map((held) => BigInt(held))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((held) => `#${held}`)
      .join(", ");
    return (
      `FIXTURE_CHAIN=1 is refused on ${database}: chain_assets already holds ` +
      `${foreignOnChainIds.length === 1 ? "an on-chain asset" : "on-chain assets"} the fixture did not plant — ${named} — ` +
      `so a gateway has written here and will read here again; the fixture's chain rows are not rows this database ` +
      `may hold, so nothing was written and the platform layer was not run.`
    );
  }
  return (
    `${live}, and its watcher's seat catalogue reads every ` +
    `chain_assets.on_chain_asset_id and bounds its search by the largest — a fixture's chain rows are not rows this ` +
    `database may hold or lose while it watches, so nothing was written and the platform layer was not run.`
  );
}

/**
 * THE FIXTURE'S ON-CHAIN ID, pure: below the largest id already in the table
 * and not in use, from the ids `chain_assets` holds; 1 when it holds none.
 */
export function chooseOnChainId(ids) {
  const taken = new Set(ids.map((held) => BigInt(held)));
  if (taken.size === 0) return 1n;
  let largest = 0n;
  for (const held of taken) if (held > largest) largest = held;
  // THE SMALLEST FREE POSITIVE ID BELOW THE LARGEST: lower than every real
  // one wherever the real ones start above 1, and never the new largest.
  for (let candidate = 1n; candidate < largest; candidate += 1n) {
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error(
    `no on-chain id below the largest (${largest}) is free — the chain layer would raise the watcher's bound, so it is not planted`,
  );
}

/**
 * The platform layer, inside the caller's transaction and after `plant` — so
 * the operators, the people and the assets carry the ids the database holds.
 * BY NATURAL KEY, as the rest of the fixture: a row that is there is FOUND and
 * left as it is; a row that is not is PLANTED with the fixture's id and clock.
 * Returns the labels in the order the rows are written: `planted`, `found`,
 * and `rows` — every label with which it was.
 */
export async function plantPlatformLayer(client, fixture) {
  const report = { planted: [], found: [], rows: [] };
  const one = async (text, values) => (await client.query(text, values)).rows[0];
  const settle = (row, existing, label) => {
    if (existing) row.id = existing.id;
    (existing ? report.found : report.planted).push(label);
    report.rows.push({ label, planted: !existing });
    return !existing;
  };
  const { operators, people, assets, venue, venueInvitation, verification, verificationVerdict, venueParticipation, ruleset, offering } = fixture;
  const halford = operators[venue.operator];
  const tom = people[venueParticipation.person];
  const inviter = people[venueInvitation.invitedBy];

  // 1 · THE VENUE — by its address, which no other operator may hold.
  const heldVenue = await one(`select id, tenant_id from marketplaces where slug = $1`, [venue.slug]);
  if (heldVenue && heldVenue.tenant_id !== halford.id) {
    throw new Error(`the marketplace address ${venue.slug} is already held by another operator — the fixture will not share it`);
  }
  if (settle(venue, heldVenue, `marketplace /m/${venue.slug} — ${venue.name}, of ${halford.slug}`)) {
    await client.query(`insert into marketplaces (id, tenant_id, name, slug, created_at) values ($1, $2, $3, $4, $5)`, [
      venue.id,
      halford.id,
      venue.name,
      venue.slug,
      venue.createdAt,
    ]);
  }

  // 2 · THE INVITATION HE REDEEMED — a participation names one.
  const invited = await one(`select id from invitations where token_hash = $1`, [venueInvitation.tokenHash]);
  if (settle(venueInvitation, invited, `invitation to ${tom.email} on /m/${venue.slug}, redeemed`)) {
    await client.query(
      `insert into invitations
         (id, tenant_id, marketplace_id, email, token_hash, expires_at, status, invited_by, redeemed_at, redeemed_by, created_at)
       values ($1, $2, $3, $4, $5, $6, 'redeemed', $7, $8, $9, $10)`,
      [
        venueInvitation.id,
        halford.id,
        venue.id,
        tom.email,
        venueInvitation.tokenHash,
        venueInvitation.expiresAt,
        inviter.id,
        venueInvitation.redeemedAt,
        tom.id,
        venueInvitation.createdAt,
      ],
    );
  }

  // 3 · THE OPERATOR'S CASE, DECIDED — his approved case here, if he has one.
  const decided = await one(
    `select id, decided_at, jurisdiction from kyc_cases
      where tenant_id = $1 and user_id = $2 and status = 'approved'
      order by decided_at desc, id desc limit 1`,
    [halford.id, tom.id],
  );
  if (settle(verification, decided, `verification case of ${tom.email} at ${halford.slug} — approved, ${decided?.jurisdiction ?? verification.jurisdiction}`)) {
    await client.query(
      `insert into kyc_cases (id, tenant_id, user_id, status, provider_ref_hash, jurisdiction, decided_at, created_at)
       values ($1, $2, $3, 'approved', $4, $5, $6, $7)`,
      [verification.id, halford.id, tom.id, verification.providerRefHash, verification.jurisdiction, verification.decidedAt, verification.createdAt],
    );
  }
  const caseDecidedAt = decided?.decided_at ?? verification.decidedAt;
  const caseJurisdiction = decided?.jurisdiction ?? verification.jurisdiction;

  // 4 · THE VERDICT THAT JUDGED IT, before the grant it accounts for — under
  // the reference `applyCaseOutcome` records, so one case has one verdict.
  const reference = `grant.verification:${verification.id}`;
  const judged = await one(`select id from verdicts where tenant_id = $1 and reference = $2`, [halford.id, reference]);
  if (settle(verificationVerdict, judged, `verdict GRANT_VERIFICATION for ${tom.email} at ${halford.slug} — allowed`)) {
    await client.query(
      `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
       values ($1, $2, $3, 'GRANT_VERIFICATION', true, '[]'::jsonb, null, $4::jsonb, $5, $6)`,
      [
        verificationVerdict.id,
        halford.id,
        tom.id,
        JSON.stringify({ caseId: verification.id, outcome: "approved", jurisdiction: caseJurisdiction }),
        reference,
        verificationVerdict.createdAt,
      ],
    );
  }

  // 5 · THE PARTICIPATION, stamped verified as the case's approval stamps it,
  // and declared. Found unverified, it is LEFT so: the fixture updates nothing.
  const joined = await one(
    `select id, verified_at from participations where tenant_id = $1 and marketplace_id = $2 and user_id = $3`,
    [halford.id, venue.id, tom.id],
  );
  const standingLabel = `participation of ${tom.email} on /m/${venue.slug} — verified, ${caseJurisdiction}, ${venueParticipation.investorCategory}`;
  if (
    settle(
      venueParticipation,
      joined,
      joined && !joined.verified_at ? `${standingLabel} — FOUND NOT VERIFIED, and left so: the fixture updates nothing` : standingLabel,
    )
  ) {
    await client.query(
      `insert into participations
         (id, tenant_id, marketplace_id, user_id, invitation_id, investor_category, jurisdiction, verified_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        venueParticipation.id,
        halford.id,
        venue.id,
        tom.id,
        venueInvitation.id,
        venueParticipation.investorCategory,
        caseJurisdiction,
        caseDecidedAt,
        venueParticipation.createdAt,
      ],
    );
  }

  // 6 · THE RULESET, found by its definition as `compileRuleset` finds one,
  // else planted under the fixture's date and the next free number.
  const definition = JSON.stringify(ruleset.definition);
  const compiled = await one(`select id, version from rulesets where tenant_id = $1 and definition = $2::jsonb`, [halford.id, definition]);
  if (compiled) {
    ruleset.version = compiled.version;
  } else {
    const next = await one(
      `select coalesce(max(split_part(version, '.', 2)::int), 0) + 1 as n
         from rulesets where tenant_id = $1 and version ~ ('^' || $2 || '\\.[0-9]+$')`,
      [halford.id, ruleset.date],
    );
    ruleset.version = `${ruleset.date}.${next.n}`;
  }
  const band = ruleset.definition;
  if (
    settle(
      ruleset,
      compiled,
      `ruleset ${ruleset.version} at ${halford.slug} — ${band.allowedJurisdictions.join(", ")}; ${band.investorCategories.join(", ")}; ` +
        `${band.minInvestment.minor} to ${band.maxInvestment.minor} ${band.minInvestment.currency} minor units`,
    )
  ) {
    await client.query(
      `insert into rulesets (id, tenant_id, version, definition, status, label, created_at)
       values ($1, $2, $3, $4::jsonb, 'available', $5, $6)`,
      [ruleset.id, halford.id, ruleset.version, definition, ruleset.label, ruleset.createdAt],
    );
  }

  // 7 · THE LIVE TRANCHE ON A — by its name on the asset, as `publishOffering`
  // keeps one live name per asset.
  const asset = assets[offering.asset];
  const tranche = await one(
    `select id, ruleset_version from offerings where tenant_id = $1 and asset_id = $2 and lower(name) = lower($3)`,
    [halford.id, asset.id, offering.name],
  );
  const pinned = tranche?.ruleset_version ?? ruleset.version;
  const trancheLabel =
    `offering ${offering.name} on /m/${venue.slug} — ${offering.tokensOffered} of ${asset.supply} units at ` +
    `${offering.pricePerTokenMinor} ${offering.currency} minor units each, live, ruleset ${pinned}`;
  if (!tranche) {
    // `publishOffering`'s invariants, before the row is written: the asset is
    // denominated in the tranche's currency, and what is published of it plus
    // this tranche stays within its supply (ADR-0012 invariants 1 and 4). Not
    // desk chore 10's — A is not on chain here; the tranche stands as an
    // offering live from before the gate (R-56; see the docblock above).
    const held = await one(`select total_supply::text as supply, denomination_currency as currency from assets where id = $1`, [asset.id]);
    if (held.currency !== offering.currency) {
      throw new Error(`${asset.name} is denominated in ${held.currency}, not ${offering.currency} — the tranche would be refused at publish`);
    }
    const published = await one(
      `select coalesce(sum(tokens_offered), 0)::text as allocated from offerings
        where asset_id = $1 and status in ('live', 'paused', 'completed')`,
      [asset.id],
    );
    if (BigInt(published.allocated) + BigInt(offering.tokensOffered) > BigInt(held.supply)) {
      throw new Error(
        `${asset.name} has ${published.allocated} of ${held.supply} units published already — ${offering.tokensOffered} more would oversell it`,
      );
    }
  }
  if (settle(offering, tranche, trancheLabel)) {
    await client.query(
      `insert into offerings
         (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
       values ($1, $2, $3, $4, $5, 'live', $6, $7, $8, $9, $10)`,
      [
        offering.id,
        halford.id,
        asset.id,
        venue.id,
        offering.name,
        offering.pricePerTokenMinor,
        offering.currency,
        offering.tokensOffered,
        ruleset.version,
        offering.createdAt,
      ],
    );
  }

  // 8 · W3 — A PENDING SEAT INVITATION ON C, by its token's hash. IN DATE FROM
  // THE PLANTING, and refreshed on every run (ruling 17), so the walk finds it
  // pending whenever the fixture last ran — a row that ended stays ended.
  const { seatInvitation, revokedSeat } = fixture;
  const seatAsset = assets[seatInvitation.asset];
  const abc = operators[seatAsset.operator];
  const invitee = people[seatInvitation.person];
  const seatInviter = people[seatInvitation.invitedBy];
  const heldInvitation = await one(`select id from seat_invitations where token_hash = $1`, [seatInvitation.tokenHash]);
  if (
    settle(
      seatInvitation,
      heldInvitation,
      `seat invitation to ${invitee.email}, ${seatInvitation.role} on ${seatAsset.name}, from ${seatInviter.email} — pending`,
    )
  ) {
    await client.query(
      `insert into seat_invitations (id, tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by, invited_at)
       values ($1, $2, $3, $4, $5, $6, now() + interval '7 days', 'pending', $7, $8)`,
      [seatInvitation.id, abc.id, seatAsset.id, seatInvitation.role, invitee.email.toLowerCase(), seatInvitation.tokenHash, seatInviter.id, seatInvitation.invitedAt],
    );
  } else {
    await client.query(`update seat_invitations set expires_at = now() + interval '7 days' where id = $1 and state = 'pending'`, [
      heldInvitation.id,
    ]);
  }

  // 9 · W3 — A REVOKED SEAT ON C, FOUND THROUGH THE HISTORY PATH: by the id it
  // was planted with, as a revoked seat keeps it (the seats loop above) — the
  // live key no longer answers for it.
  const revokedAsset = assets[revokedSeat.asset];
  const holder = people[revokedSeat.person];
  const revoker = people[revokedSeat.by];
  const heldSeat = await one(`select id from seats where id = $1`, [revokedSeat.id]);
  if (settle(revokedSeat, heldSeat, `revoked seat of ${holder.email}, ${revokedSeat.role} on ${revokedAsset.name} — "${revokedSeat.reason}"`)) {
    await client.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, revoked_at, revoked_by, note)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $6, $9)`,
      [
        revokedSeat.id,
        operators[revokedAsset.operator].id,
        revokedAsset.id,
        holder.id,
        revokedSeat.role,
        revoker.id,
        revokedSeat.grantedAt,
        revokedSeat.revokedAt,
        revokedSeat.reason,
      ],
    );
  }

  return report;
}

/**
 * The chain layer for B, inside the caller's transaction and after the
 * platform layer (its orders are Tom's, at Halford Demo's venue; its verdicts
 * cite the platform layer's ruleset). BY NATURAL KEY again — B's chain row by
 * its asset, a settlement by its reference, an order by its client reference,
 * a verdict by its reference, a job by (kind, reference), an evidence row by
 * (settlement, step) — so a second run finds every row and plants none.
 * Returns `{ planted, found, rows, onChainAssetId, largest }`.
 */
/**
 * AN EVIDENCE ROW'S BYTES, as the layer builds every one — a settlement's
 * steps (C1d, W1) and B's burst (desk chore 7): the first twenty-eight bytes
 * of its anchor's reference, which open with the fixture's id prefix, then
 * the block number in four. No chain will ever emit one, no two blocks share
 * one, and the sweep's check broader than its delete finds every one by its
 * first four bytes. The extrinsic hash is the same bytes. ONE CONSTRUCTION
 * (rule 9): the burst would have been its third copy.
 */
const evidenceBytes = (ref, block) => Buffer.from(`${ref.toString("hex").slice(0, 56)}${block.toString(16).padStart(8, "0")}`, "hex");

/** A reference as the desk shortens it — its first four bytes and its last three (desk chore 9, R-40 (a)). */
const shortRef = (ref) => `${ref.toString("hex").slice(0, 8)}…${ref.toString("hex").slice(-6)}`;

/**
 * AN INCLUDED EXTRINSIC'S EVENTS, as the gateway's line carries them: the fee
 * withdrawn, the pallet's own event — the one that says the step happened —
 * the fee deposited and paid, and success.
 */
const eventsLine = (event) =>
  `Balances(Withdraw, ConfidentialAssets(${event}, Balances(Deposit, TransactionPayment(TransactionFeePaid, System(ExtrinsicSuccess`;

export async function plantChainLayer(client, fixture) {
  const report = { planted: [], found: [], rows: [], onChainAssetId: null, largest: null };
  const one = async (text, values) => (await client.query(text, values)).rows[0];
  const settle = (row, existing, label) => {
    if (existing) row.id = existing.id;
    (existing ? report.found : report.planted).push(label);
    report.rows.push({ label, planted: !existing });
    return !existing;
  };
  /**
   * A ROW FOUND BY ITS NATURAL KEY MUST BE THE LAYER'S OWN. A real chain row
   * for B, a real issuer account for its entity, a real investor account for
   * Tom's place, a real offering of the tranche's name: the layer will not
   * hang settlements on them, and its sweep — which deletes by the layer's own
   * ids — could not take them back. Refused, naming the row.
   */
  const ours = (existing, row, what) => {
    if (existing && existing.id !== row.id) {
      throw new Error(`${what} is already there and is not the fixture's (${existing.id}) — the chain layer plants only rows its sweep can take back`);
    }
    return existing;
  };
  const { operators, people, entities, assets, venueParticipation, ruleset, venue, chain } = fixture;
  const asset = assets[chain.asset.asset];
  const halford = operators[asset.operator];
  const tom = people[venueParticipation.person];
  const entity = entities[asset.entity];

  // 1 · B ON THE CHAIN — its id read from the table, never typed.
  const held = ours(
    await one(`select id, on_chain_asset_id::text as on_chain_id from chain_assets where asset_id = $1`, [asset.id]),
    chain.asset,
    `${asset.name}'s chain row`,
  );
  if (held) {
    report.onChainAssetId = BigInt(held.on_chain_id);
  } else {
    const ids = (await client.query(`select on_chain_asset_id::text as id from chain_assets where on_chain_asset_id is not null`)).rows.map(
      (row) => row.id,
    );
    report.onChainAssetId = chooseOnChainId(ids);
    report.largest = ids.length === 0 ? null : ids.map((id) => BigInt(id)).reduce((a, b) => (a > b ? a : b));
  }
  const tokenised =
    `${asset.name} tokenised as chain asset #${report.onChainAssetId} · ${chain.asset.code} — complete, supply ${chain.asset.supply}` +
    (held ? "" : report.largest === null ? " (the table held no on-chain id)" : ` (below the largest in the table, ${report.largest})`);
  if (settle(chain.asset, held, tokenised)) {
    await client.query(
      `insert into chain_assets
         (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, chain_total_supply, max_seats, burst_state, created_at, completed_at)
       values ($1, $2, $3, $4, $5, 0, $6, $6, $7, 'complete', $8, $9)`,
      [chain.asset.id, halford.id, asset.id, report.onChainAssetId.toString(), chain.asset.code, chain.asset.supply, chain.asset.maxSeats, chain.asset.createdAt, chain.asset.completedAt],
    );
  }

  // 2 · THE SEAT THE TOKENISE JOB RECORDS: one platform key at index 0,
  // mediator and auditor both (`create_asset`; `seat_catalogue`'s own note).
  const seated = await one(`select id from chain_asset_seats where chain_asset_id = $1 and seat_index = $2`, [chain.asset.id, chain.seat.index]);
  if (settle(chain.seat, seated, `seat ${chain.seat.index} on ${chain.asset.code} — the platform key, mediator and auditor`)) {
    await client.query(
      `insert into chain_asset_seats (id, tenant_id, chain_asset_id, seat_index, account_key, encryption_key, is_mediator, is_auditor, observed_at, created_at)
       values ($1, $2, $3, $4, $5, $6, true, true, $7, $7)`,
      [chain.seat.id, halford.id, chain.asset.id, chain.seat.index, chain.seat.accountKey, chain.seat.encryptionKey, chain.seat.observedAt],
    );
  }

  // 2b · THE BURST, AS EVIDENCE (desk chore 7): its four steps, each as
  // `record_evidence` writes one — anchored to B's chain row, found again by
  // its step on that row.
  for (const row of chain.burst.steps) {
    const seen = await one(`select id from chain_evidence where chain_asset_id = $1 and step = $2`, [chain.asset.id, row.step]);
    if (settle(row, seen, `evidence ${row.step} of the burst on ${chain.asset.code}, block ${row.block}`)) {
      const block = evidenceBytes(chain.burst.ref, row.block);
      await client.query(
        `insert into chain_evidence
           (id, tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash, events, observed_at, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
        [row.id, halford.id, chain.asset.id, row.step, block, row.block, block, eventsLine(row.events), row.observedAt],
      );
    }
  }

  // 3 · THE ACCOUNTS — the issuer's for B's legal entity, Tom's for his place here.
  const issuer = ours(
    await one(`select id from chain_issuer_accounts where legal_entity_id = $1`, [entity.id]),
    chain.issuerAccount,
    `an issuer account for ${entity.legalName}`,
  );
  if (settle(chain.issuerAccount, issuer, `issuer account for ${entity.legalName}`)) {
    await client.query(
      `insert into chain_issuer_accounts
         (id, tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label, registered_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $7)`,
      [chain.issuerAccount.id, halford.id, entity.id, chain.issuerAccount.accountKey, chain.issuerAccount.encryptionKey, chain.issuerAccount.derivationLabel, chain.issuerAccount.registeredAt],
    );
  }
  const investor = ours(
    await one(`select id from chain_investor_accounts where participation_id = $1`, [venueParticipation.id]),
    chain.investorAccount,
    `an investor account for ${tom.email} on /m/${venue.slug}`,
  );
  if (settle(chain.investorAccount, investor, `investor account for ${tom.email} on /m/${venue.slug}`)) {
    await client.query(
      `insert into chain_investor_accounts
         (id, tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label, registered_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $7)`,
      [chain.investorAccount.id, halford.id, venueParticipation.id, chain.investorAccount.accountKey, chain.investorAccount.encryptionKey, chain.investorAccount.derivationLabel, chain.investorAccount.registeredAt],
    );
  }
  // The keys the legs name are the accounts' AS THE DATABASE HOLDS THEM.
  const issuerKey = (await one(`select account_public_key as key from chain_issuer_accounts where id = $1`, [chain.issuerAccount.id])).key;
  const tomKey = (await one(`select account_public_key as key from chain_investor_accounts where id = $1`, [chain.investorAccount.id])).key;

  // 4 · THE DRAFT TRANCHE ON B, which exists only in this layer.
  const tranche = chain.tranche;
  const drafted = ours(
    await one(`select id from offerings where tenant_id = $1 and asset_id = $2 and lower(name) = lower($3)`, [halford.id, asset.id, tranche.name]),
    tranche,
    `an offering named ${tranche.name} on ${asset.name}`,
  );
  if (settle(tranche, drafted, `offering ${tranche.name} — draft, ${tranche.tokensOffered} at ${tranche.pricePerTokenMinor} ${tranche.currency} minor units, ruleset ${ruleset.version}`)) {
    await client.query(
      `insert into offerings
         (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
       values ($1, $2, $3, $4, $5, 'draft', $6, $7, $8, $9, $10)`,
      [tranche.id, halford.id, asset.id, venue.id, tranche.name, tranche.pricePerTokenMinor, tranche.currency, tranche.tokensOffered, ruleset.version, tranche.createdAt],
    );
  }

  // 5 · THE FOUR SETTLEMENTS, each with what the platform and the gateway
  // would have written around it.
  const verdictRow = async (verdict, values, label) => {
    const existing = await one(`select id from verdicts where tenant_id = $1 and reference = $2`, [halford.id, values.reference]);
    if (settle(verdict, existing, label)) {
      await client.query(
        `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9, $10)`,
        [verdict.id, halford.id, values.subjectId, values.action, values.allowed, JSON.stringify(values.reasons), values.rulesetVersion, JSON.stringify(values.context), values.reference, verdict.createdAt],
      );
    }
    return verdict.id;
  };

  for (const s of chain.settlements) {
    const name = `${s.state} · ${s.origin}`;
    let orderId = null;
    if (s.order) {
      const consideration = (BigInt(s.order.tokens) * BigInt(tranche.pricePerTokenMinor)).toString();
      const invest = await verdictRow(
        s.investVerdict,
        {
          subjectId: tom.id,
          action: "INVEST",
          allowed: true,
          reasons: [],
          rulesetVersion: ruleset.version,
          context: {
            offeringId: tranche.id,
            tokens: s.order.tokens,
            amountMinor: consideration,
            currency: tranche.currency,
            investorCategory: venueParticipation.investorCategory,
            jurisdiction: "GB",
          },
          reference: `order.evaluated:${s.order.id}`,
        },
        `verdict INVEST for ${tom.email}'s order on ${tranche.name} (${name}) — allowed`,
      );
      const ordered = await one(`select id from orders where tenant_id = $1 and participation_id = $2 and offering_id = $3 and client_ref = $4`, [
        halford.id,
        venueParticipation.id,
        tranche.id,
        s.order.clientRef,
      ]);
      if (settle(s.order, ordered, `order by ${tom.email}: ${s.order.tokens} of ${tranche.name}, accepted (${name})`)) {
        await client.query(
          `insert into orders
             (id, tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, created_at, decided_at)
           values ($1, $2, $3, $4, $5, 'accepted', $6, $7, $8, $9, $10, $10)`,
          [s.order.id, halford.id, venueParticipation.id, tranche.id, invest, s.order.tokens, tranche.pricePerTokenMinor, tranche.currency, s.order.clientRef, s.order.createdAt],
        );
      }
      orderId = s.order.id;
    }

    const existing = await one(`select id from chain_settlements where settlement_ref = $1`, [s.ref]);
    const label = `settlement ${shortRef(s.ref)} — ${name}${s.disposition ? `, ${s.disposition}` : ""}`;
    const fresh = settle(s, existing, label);

    // ITS VERDICT: the settlement-time SETTLE for the settled platform one
    // (the reference `judgeSettlement` records), REFUSE_SETTLEMENT — no
    // defendant, no rulebook — for the external ones; none yet for the pending.
    let verdictId = null;
    let verdictAllowed = null;
    if (s.settleVerdict) {
      verdictId = await verdictRow(
        s.settleVerdict,
        {
          subjectId: tom.id,
          action: "SETTLE",
          allowed: true,
          reasons: [],
          rulesetVersion: ruleset.version,
          context: { settlementId: s.id, orderId, offeringId: tranche.id, tokens: s.order.tokens },
          reference: `settlement.judged:${s.id}`,
        },
        `verdict SETTLE on the ${name} settlement — allowed`,
      );
      verdictAllowed = true;
    }
    if (s.refuseVerdict) {
      verdictId = await verdictRow(
        s.refuseVerdict,
        {
          subjectId: null,
          action: "REFUSE_SETTLEMENT",
          allowed: false,
          reasons: ["UNKNOWN_COUNTERPARTY"],
          rulesetVersion: null,
          context: { settlementId: s.id, legs: [{ legId: 0, sender: "ours", receiver: "unknown" }] },
          reference: `settlement.refused:${s.id}`,
        },
        `verdict REFUSE_SETTLEMENT on the ${name} settlement`,
      );
      verdictAllowed = false;
    }

    if (fresh) {
      await client.query(
        `insert into chain_settlements
           (id, tenant_id, origin, order_id, chain_asset_id, settlement_ref, domain_state, verdict_id, verdict_allowed,
            ingest_disposition, created_at, settled_at, rejected_at, reverted_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [s.id, halford.id, s.origin, orderId, chain.asset.id, s.ref, s.state, verdictId, verdictAllowed, s.disposition ?? null, s.createdAt, s.settledAt ?? null, s.rejectedAt ?? null, s.revertedAt ?? null],
      );
      // ONE LEG: issuer to Tom for ours; Tom to a stranger for the external
      // ones — Tom's account is ours, which is why a revert is ours to drive.
      const [sender, receiver] = s.origin === "platform" ? [issuerKey, tomKey] : [tomKey, chain.stranger];
      await client.query(
        `insert into chain_settlement_legs
           (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount,
            sender_status, receiver_status, mediator_status, sender_reverted_at, created_at)
         values ($1, $2, 0, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [halford.id, s.id, sender, receiver, s.leg.amount, s.leg.sender, s.leg.receiver, s.leg.mediator, s.leg.senderRevertedAt ?? null, s.createdAt],
      );
    }

    // ITS JOBS, under the references their producers use: `settle` by the
    // order, `mediate` by settlement and verdict, `ingest` by the settlement,
    // `revert` by settlement and side.
    for (const job of s.jobs) {
      const domainRef =
        job.kind === "settle" ? orderId : job.kind === "mediate" ? `${s.id}:${verdictId}` : job.kind === "revert" ? `${s.id}:sender` : s.id;
      const params =
        job.kind === "settle"
          ? { assetId: asset.id, legalEntityId: entity.id, participationId: venueParticipation.id, tokens: s.order.tokens }
          : job.kind === "mediate"
            ? { verdictId, outcome: job.outcome }
            : null;
      const queued = await one(`select id from chain_jobs where kind = $1 and domain_ref = $2`, [job.kind, domainRef]);
      if (settle(job, queued, `job ${job.kind} on the ${name} settlement — ${job.state}${job.lastError ? ` after ${job.attempts} attempts: "${job.lastError}"` : ""}`)) {
        await client.query(
          // A FAILED JOB AS THE GATEWAY LEAVES ONE (chain chore 4's review): its retry scheduled, as `jobs::failed`
          // always schedules it — a failed row with none is one that ended, and the count of failing jobs leaves it out.
          `insert into chain_jobs
             (id, tenant_id, kind, domain_ref, params, settlement_id, state, attempts, last_attempt_at, last_error, created_at, next_attempt_at)
           values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11,
                   case when $7 = 'failed' then $9::timestamptz + interval '8 minutes' end)`,
          [job.id, halford.id, job.kind, domainRef, params === null ? null : JSON.stringify(params), s.id, job.state, job.attempts, job.lastAttemptAt, job.lastError ?? null, job.createdAt],
        );
      }
    }

    // ITS EVIDENCE, as the gateway records an included extrinsic: the step,
    // the chain's events in the order it emits them, and block bytes of the
    // fixture's namespace.
    for (const row of s.evidence) {
      const seen = await one(`select id from chain_evidence where settlement_id = $1 and step = $2`, [s.id, row.step]);
      if (settle(row, seen, `evidence ${row.step} on the ${name} settlement`)) {
        const block = evidenceBytes(s.ref, row.block);
        await client.query(
          `insert into chain_evidence
             (id, tenant_id, settlement_id, step, extrinsic_hash, block_number, block_hash, events, observed_at, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
          [
            row.id,
            halford.id,
            s.id,
            row.step,
            block,
            row.block,
            block,
            eventsLine(row.events),
            row.observedAt,
          ],
        );
      }
    }
  }

  await plantW1Cases(client, fixture, { report, one, settle, ours, verdictRow, issuerKey, tomKey });
  await plantRegister(client, fixture, { one, settle, ours, issuerKey, tomKey });
  await plantW2Rows(client, fixture, { report, one, settle, ours });
  return report;
}

/**
 * DESK CHORE 9 — B'S REGISTER, AS THE INTERPRETER WRITES IT (the order §0.8;
 * addendum 1, D, K): for each settlement of the layer that delivered, the
 * claim's two deltas at the claim's coordinates — the issuer's account minus,
 * Tom's plus — `settlement_id` the settlement's, `block_time` and
 * `observed_at` its `settled_at`; written `on conflict do nothing` on the
 * coordinates' key, and found again by its coordinates on a second run. A
 * row found there that is not the layer's is refused, as every row is.
 *
 * C1d's settled settlement records no claim — its receiver's leg `affirmed`,
 * no `receiver_claim` evidence — where the gateway moves balances only at the
 * claim (`interpret.rs`, ruling 42(c)): its rows agree with its `settled`
 * state and the supply check, not with its leg, and the audit's evidence card
 * already says the claim is missing. The leg is left as it is (addendum 1, K).
 */
async function plantRegister(client, fixture, { one, settle, ours, issuerKey, tomKey }) {
  const { operators, assets, chain } = fixture;
  const halford = operators[assets[chain.asset.asset].operator];
  for (const claim of chain.register) {
    const s = claim.settlement;
    const tokens = BigInt(s.leg.amount ?? s.order.tokens);
    for (const [row, key, delta, who] of [
      [claim.rows[0], issuerKey, -tokens, "the issuer's account"],
      [claim.rows[1], tomKey, tokens, "Tom's account"],
    ]) {
      const found = ours(
        await one(`select id from chain_holdings_events where block_number = $1 and event_index = $2 and account_public_key = $3`, [claim.block, claim.eventIndex, key]),
        row,
        `a register row at block ${claim.block}, event ${claim.eventIndex}`,
      );
      if (settle(row, found, `register: ${who} ${delta > 0n ? "+" : "−"}${delta > 0n ? delta : -delta} at block ${claim.block}:${claim.eventIndex} — the ${claim.name} settlement`)) {
        await client.query(
          `insert into chain_holdings_events
             (id, tenant_id, chain_asset_id, account_public_key, delta, settlement_id, block_number, event_index, observed_at, block_time, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $9)
           on conflict (block_number, event_index, account_public_key) do nothing`,
          [row.id, halford.id, chain.asset.id, key, delta.toString(), s.id, claim.block, claim.eventIndex, s.settledAt],
        );
      }
    }
  }
}

/**
 * W1 — B'S SECOND OFFERING, AT REQUIRED, AND ITS FOUR CASES (SPEC-0005 W1,
 * decoy (i)), planted inside the chain layer's own transaction and found or
 * planted row by row like the rest of it. The rows are the ones the platform
 * and the gateway would have written: the offering live with its requirement
 * (its `OfferingPublished` written with W2's rows, §7); per case Tom's order with its
 * INVEST verdict, its referral, its consideration posted; the settlement born
 * without a verdict, its legs, jobs and evidence; for the decided ones the
 * rules' second run, Priya's DECIDE_SETTLEMENT verdict linked on the row, her
 * decision; for the refusal both reverts and the ledger's mirror; for the
 * expired case Priya's hold.
 */
async function plantW1Cases(client, fixture, { report, one, settle, ours, verdictRow, issuerKey, tomKey }) {
  const { operators, people, assets, entities, venueParticipation, ruleset, venue, chain } = fixture;
  const w1 = chain.w1;
  const asset = assets[w1.offering.asset];
  const halford = operators[asset.operator];
  const tom = people[venueParticipation.person];
  const priya = people.priya;
  const entity = entities[asset.entity];

  // THE OFFERINGS, live, each requirement pinned beside its ruleset: Series 2's
  // a mediator for every subscription, with its reason; Series 3's none (chain
  // chore 4), so its orders clear.
  for (const offering of [w1.offering, w1.clearedOffering]) {
    const required = offering.required;
    const published = ours(
      await one(`select id from offerings where tenant_id = $1 and asset_id = $2 and lower(name) = lower($3)`, [halford.id, asset.id, offering.name]),
      offering,
      `an offering named ${offering.name} on ${asset.name}`,
    );
    const requirement = `${required ? "a mediator required" : "no mediator required"}: "${offering.reason}"`;
    if (settle(offering, published, `offering ${offering.name} — live, ${offering.tokensOffered} at ${offering.pricePerTokenMinor} ${offering.currency} minor units, ruleset ${ruleset.version}, ${requirement}`)) {
      await client.query(
        `insert into offerings
           (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version,
            mediator_required, mediator_requirement_reason, created_at)
         values ($1, $2, $3, $4, $5, 'live', $6, $7, $8, $9, $10, $11, $12)`,
        [offering.id, halford.id, asset.id, venue.id, offering.name, offering.pricePerTokenMinor, offering.currency, offering.tokensOffered, ruleset.version, required, offering.reason, offering.createdAt],
      );
    }
  }

  // PRIYA'S MEDIATOR SEAT ON B, AS THE TABLE HOLDS IT — what a decision and a hold name.
  const seat = await one(
    `select id from seats where tenant_id = $1 and asset_id = $2 and user_id = $3 and role = 'mediator' and revoked_at is null`,
    [halford.id, asset.id, priya.id],
  );
  if (!seat) throw new Error(`${priya.email} holds no live mediator seat on ${asset.name} — the platform layer plants it first`);

  /**
   * One posting, found by its reference or planted — the ledger's two legs, its accounts by their identity, in
   * the CURRENCY OF THE OFFERING it posts for (chain chore 4: two offerings now, so the caller names it).
   */
  const posting = async (reference, kind, legs, currency, createdAt, label) => {
    const seen = await one(`select 1 as found from ledger_entries where tenant_id = $1 and reference = $2`, [halford.id, `${reference}#debit`]);
    if (seen) {
      report.found.push(label);
      report.rows.push({ label, planted: false });
      return;
    }
    report.planted.push(label);
    report.rows.push({ label, planted: true });
    const groupId = randomUUID();
    for (const leg of legs) {
      const account = await one(
        `insert into ledger_accounts (tenant_id, kind, external_ref, currency, created_at) values ($1, $2, $3, $4, $5)
         on conflict (tenant_id, kind, external_ref, currency) do update set kind = excluded.kind
         returning id`,
        [halford.id, leg.kind, leg.externalRef, currency, createdAt],
      );
      await client.query(
        `insert into ledger_entries (tenant_id, group_id, account_id, direction, amount_minor, currency, reference, kind, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [halford.id, groupId, account.id, leg.direction, leg.amount, currency, `${reference}#${leg.direction}`, kind, createdAt],
      );
    }
  };

  for (const c of w1.cases) {
    const name = `${c.key} · W1`;
    const offering = c.cleared ? w1.clearedOffering : w1.offering;
    const consideration = (BigInt(c.order.tokens) * BigInt(offering.pricePerTokenMinor)).toString();
    const invest = await verdictRow(
      c.investVerdict,
      {
        subjectId: tom.id,
        action: "INVEST",
        allowed: true,
        reasons: [],
        rulesetVersion: ruleset.version,
        context: {
          offeringId: offering.id, tokens: c.order.tokens, amountMinor: consideration, currency: offering.currency,
          investorCategory: venueParticipation.investorCategory, jurisdiction: "GB",
        },
        reference: `order.evaluated:${c.order.id}`,
      },
      `verdict INVEST for ${tom.email}'s order on ${offering.name} (${name}) — allowed`,
    );
    const ordered = await one(`select id from orders where tenant_id = $1 and participation_id = $2 and offering_id = $3 and client_ref = $4`, [
      halford.id, venueParticipation.id, offering.id, c.order.clientRef,
    ]);
    if (settle(c.order, ordered, `order by ${tom.email}: ${c.order.tokens} of ${offering.name}, accepted (${name})`)) {
      await client.query(
        `insert into orders
           (id, tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, created_at, decided_at)
         values ($1, $2, $3, $4, $5, 'accepted', $6, $7, $8, $9, $10, $10)`,
        [c.order.id, halford.id, venueParticipation.id, offering.id, invest, c.order.tokens, offering.pricePerTokenMinor, offering.currency, c.order.clientRef, c.order.createdAt],
      );
    }
    // THE REFERRAL: the requirement spoke at acceptance, and the order is its key.
    // Its outcome the case's (chain chore 4): `cleared` under Series 3, as
    // `referralFor` writes it — the switch, a null reason, the order's verdict.
    const outcome = c.cleared ? "cleared" : "referred";
    const referred = await one(`select id from referrals where tenant_id = $1 and order_id = $2`, [halford.id, c.order.id]);
    if (settle(c.referral, referred, `referral of ${tom.email}'s order on ${offering.name} — ${outcome} (${name})`)) {
      await client.query(
        `insert into referrals (id, tenant_id, order_id, offering_id, outcome, detail, created_at) values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
        [
          c.referral.id, halford.id, c.order.id, offering.id, outcome,
          JSON.stringify({ mediatorRequired: offering.required, mediatorRequirementReason: offering.reason, verdictId: invest }),
          c.order.createdAt,
        ],
      );
    }
    // ITS CONSIDERATION, POSTED AT ACCEPTANCE as `postConsideration` posts it.
    await posting(
      `order.accepted:${c.order.id}`,
      "order.accepted",
      [
        { kind: "participant_commitment", externalRef: venueParticipation.id, direction: "debit", amount: consideration },
        { kind: "offering_subscription", externalRef: offering.id, direction: "credit", amount: consideration },
      ],
      offering.currency,
      c.order.createdAt,
      `posting order.accepted for ${tom.email}'s order on ${offering.name} — ${consideration} ${offering.currency} minor units (${name})`,
    );

    // THE DECIDED ONES: the rules' second run, then Priya's verdict. A CLEARED
    // one is born with its order's: the INVEST verdict rides the settle intent
    // and the gateway writes it on the row (chain chore 1, R-10).
    let verdictId = c.cleared ? invest : null;
    let verdictAllowed = c.cleared ? true : null;
    if (c.settleVerdict) {
      await verdictRow(
        c.settleVerdict,
        {
          subjectId: tom.id, action: "SETTLE", allowed: true, reasons: [], rulesetVersion: ruleset.version,
          context: { settlementId: c.id, orderId: c.order.id, offeringId: offering.id, tokens: c.order.tokens },
          reference: `settlement.judged:${c.id}`,
        },
        `verdict SETTLE on the ${name} settlement — allowed`,
      );
    }
    if (c.decision) {
      verdictAllowed = c.decision.act === "affirm";
      verdictId = await verdictRow(
        c.decision.verdict,
        {
          subjectId: tom.id, action: "DECIDE_SETTLEMENT", allowed: verdictAllowed, reasons: [c.decision.reasonCode], rulesetVersion: ruleset.version,
          context: {
            settlementId: c.id, orderId: c.order.id, offeringId: offering.id, referralId: c.referral.id, decisionId: c.decision.id,
            author: { kind: "person", seatId: seat.id, userId: priya.id }, note: c.decision.note,
          },
          // ITS OWN DECISION'S REFERENCE, as `decide` records one (addendum 3, #1).
          // RULE 9, FLAGGED (addendum 4, #10): this file runs under plain node, outside
          // `typecheck`, and cannot import `platform`'s TypeScript — so it carries the one
          // literal whose source is `decidedReference` (`src/modules/platform/index.ts`).
          // `fixture-desk.test.mjs` pins every planted row against that definition.
          reference: `settlement.decided:${c.id}:${c.decision.id}`,
        },
        `verdict DECIDE_SETTLEMENT by ${priya.email} on the ${name} settlement — ${verdictAllowed ? "allowed" : "refused"}`,
      );
    }

    const existing = await one(`select id from chain_settlements where settlement_ref = $1`, [c.ref]);
    if (settle(c, existing, `settlement ${shortRef(c.ref)} — ${c.state} · platform, ${outcome} (${name})`)) {
      await client.query(
        `insert into chain_settlements
           (id, tenant_id, origin, order_id, chain_asset_id, settlement_ref, domain_state, verdict_id, verdict_allowed,
            created_at, settled_at, rejected_at, reverted_at)
         values ($1, $2, 'platform', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [c.id, halford.id, c.order.id, chain.asset.id, c.ref, c.state, verdictId, verdictAllowed, c.createdAt, c.settledAt ?? null, c.rejectedAt ?? null, c.revertedAt ?? null],
      );
      await client.query(
        `insert into chain_settlement_legs
           (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount,
            sender_status, receiver_status, mediator_status, sender_reverted_at, receiver_reverted_at, created_at)
         values ($1, $2, 0, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [halford.id, c.id, issuerKey, tomKey, c.order.tokens, c.leg.sender, c.leg.receiver, c.leg.mediator, c.leg.senderRevertedAt ?? null, c.leg.receiverRevertedAt ?? null, c.createdAt],
      );
    }
    for (const job of c.jobs) {
      const domainRef = job.kind === "settle" ? c.order.id : job.kind === "mediate" ? `${c.id}:${verdictId}` : `${c.id}:${job.side}`;
      const params =
        job.kind === "settle"
          ? {
              assetId: asset.id, legalEntityId: entity.id, participationId: venueParticipation.id, tokens: c.order.tokens,
              // A CLEARED ORDER'S INTENT CARRIES ITS VERDICT, both keys, as `ChainSeam.settle` writes them.
              ...(c.cleared ? { verdictId: invest, outcome: "approved" } : {}),
            }
          : job.kind === "mediate"
            ? { verdictId, outcome: job.outcome }
            : null;
      const queued = await one(`select id from chain_jobs where kind = $1 and domain_ref = $2`, [job.kind, domainRef]);
      if (settle(job, queued, `job ${job.kind}${job.side ? ` (${job.side})` : ""} on the ${name} settlement — ${job.state}`)) {
        await client.query(
          `insert into chain_jobs
             (id, tenant_id, kind, domain_ref, params, settlement_id, state, attempts, last_attempt_at, created_at)
           values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)`,
          [job.id, halford.id, job.kind, domainRef, params === null ? null : JSON.stringify(params), c.id, job.state, job.attempts, job.lastAttemptAt, job.createdAt],
        );
      }
    }
    for (const row of c.evidence) {
      const seen = await one(`select id from chain_evidence where settlement_id = $1 and step = $2`, [c.id, row.step]);
      if (settle(row, seen, `evidence ${row.step} on the ${name} settlement`)) {
        const block = evidenceBytes(c.ref, row.block);
        await client.query(
          `insert into chain_evidence
             (id, tenant_id, settlement_id, step, extrinsic_hash, block_number, block_hash, events, observed_at, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
          [
            row.id, halford.id, c.id, row.step, block, row.block, block,
            eventsLine(row.events),
            row.observedAt,
          ],
        );
      }
    }
    if (c.hold) {
      const held = await one(`select id from holds where id = $1`, [c.hold.id]);
      if (settle(c.hold, held, `hold by ${priya.email} on the ${name} settlement — ${c.hold.reasonCode}, expired`)) {
        await client.query(
          `insert into holds (id, tenant_id, settlement_id, seat_id, user_id, reason_code, note, expires_at, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [c.hold.id, halford.id, c.id, seat.id, priya.id, c.hold.reasonCode, c.hold.note, c.hold.expiresAt, c.hold.createdAt],
        );
      }
    }
    if (c.decision) {
      const decided = await one(`select id from decisions where tenant_id = $1 and settlement_id = $2`, [halford.id, c.id]);
      if (settle(c.decision, decided, `decision by ${priya.email} on the ${name} settlement — ${c.decision.act}, ${c.decision.reasonCode}`)) {
        await client.query(
          `insert into decisions (id, tenant_id, settlement_id, verdict_id, verdict_allowed, author_kind, seat_id, user_id, act, reason_code, note, decided_at)
           values ($1, $2, $3, $4, $5, 'person', $6, $7, $8, $9, $10, $11)`,
          [c.decision.id, halford.id, c.id, verdictId, verdictAllowed, seat.id, priya.id, c.decision.act, c.decision.reasonCode, c.decision.note, c.decision.decidedAt],
        );
      }
    }
    if (c.refusedPosting) {
      // THE MONEY RETURNED — the legs of `order.accepted`, reversed.
      await posting(
        `order.refused:${c.order.id}`,
        "order.refused",
        [
          { kind: "participant_commitment", externalRef: venueParticipation.id, direction: "credit", amount: consideration },
          { kind: "offering_subscription", externalRef: offering.id, direction: "debit", amount: consideration },
        ],
        offering.currency,
        c.revertedAt,
        `posting order.refused for ${tom.email}'s order on ${offering.name} — the consideration returned (${name})`,
      );
      // AND THE ORDER RETURNED beside its money, as `completeDecision` leaves one (addendum 3, #5).
      const returned = await client.query(`update orders set status = 'returned' where id = $1 and status = 'accepted'`, [c.order.id]);
      const label = `order by ${tom.email} on ${offering.name} — returned (${name})`;
      (returned.rowCount ? report.planted : report.found).push(label);
      report.rows.push({ label, planted: returned.rowCount > 0 });
    }
  }
}

/*
 * THE EVENT CHECK'S FOUR REFERENCES — RULE 9, FLAGGED (W2 addendum 2, #5): this
 * file runs under plain node, outside `typecheck`, and cannot import
 * `platform`'s TypeScript — so it carries ONE literal of each, whose sources are
 * `decidedEventReference`, `returnedEventReference`, `exceptionEventReference`
 * and `attestationEventReference` (`src/modules/platform/index.ts`), used by the
 * plant and the sweep alike. `fixture-desk.test.mjs` pins every planted event
 * against those definitions (W1's #10 pattern).
 */
const decidedEventReference = (settlementId) => `settlement.decided:${settlementId}`;
const returnedEventReference = (orderId) => `order.returned:${orderId}`;
const exceptionEventReference = (rowId) => `exception:${rowId}`;
const attestationEventReference = (attestationId) => `attestation:${attestationId}`;

/**
 * W2 — B'S AUDITOR'S TWO WRITES AND THE EVENTS THE FIXTURE NEVER WROTE (SPEC-0005
 * W2 §7, decoy (m)), planted inside the chain layer's own transaction, found
 * or planted row by row, each in the app's own shape:
 *
 *   - THE EVENTS (W1's "Noticed, not touched"): `OfferingPublished` for B's
 *     required offering, in its owner's name at the offering's clock;
 *     `SettlementDecided` for each decision but the affirmed case's, which is
 *     left out ON PURPOSE (B's one open `event` exception, R-22);
 *     `OrderReturned` for the refused case's returned order. Each found by its
 *     reference and refused if it is not the layer's own (`ours`).
 *   - PRIYA'S ROW: the stranger's sender-side revert exception, explained
 *     under her auditor seat at the fixture's clock — and its
 *     `ExceptionStatusSet`.
 *   - THE ATTESTATION: B at the shots' cursor over the fixture's month,
 *     its results, its exceptions in scope and its document planted as
 *     LITERALS (addendum 1, ruling 15(c); `attestationRecord`), its sum
 *     computed here from the document — and its `AssetAttested`.
 */
async function plantW2Rows(client, fixture, { one, settle, ours }) {
  const { operators, people, assets, chain, ruleset } = fixture;
  const { w1, w2 } = chain;
  const asset = assets[chain.asset.asset];
  const halford = operators[asset.operator];
  const priya = people.priya;

  /** One event, found by its reference or planted — the layer's own id, the app's shape, the fixture's clock. */
  const event = async (row, label) => {
    const seen = ours(await one(`select id from events where tenant_id = $1 and reference = $2`, [halford.id, row.reference]), row, `the event ${row.reference}`);
    if (settle(row, seen, label)) {
      await client.query(
        `insert into events (id, tenant_id, stream, type, payload, actor_user_id, reference, created_at)
         values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)`,
        [row.id, halford.id, row.stream, row.type, JSON.stringify(row.payload), row.actorUserId, row.reference, row.createdAt],
      );
    }
  };

  // THE PIN'S EVENT: what `publishOffering` writes beside the requirement it pins.
  const offering = w1.offering;
  await event(
    {
      id: w2.published.id, stream: `offering:${offering.id}`, type: "OfferingPublished",
      payload: { offeringId: offering.id, rulesetVersion: ruleset.version, mediatorRequired: true, mediatorRequirementReason: offering.reason },
      actorUserId: people[w2.published.by].id, reference: `offering.published:${offering.id}`, createdAt: offering.createdAt,
    },
    `event OfferingPublished for ${offering.name}, by ${people[w2.published.by].email}`,
  );

  // THE DECISIONS' EVENTS, AS `completeDecision` WRITES THEM — all but one.
  for (const c of w1.cases.filter((c) => c.decision)) {
    if (c.key === w2.withoutEvent) {
      // LEFT OUT ON PURPOSE: the affirmed case's `SettlementDecided` is the one
      // event this fixture does not write, so B's audit raises one `event`
      // exception, open, and its case file offers "complete the decision".
      continue;
    }
    const decided = await one(`select id, verdict_id, seat_id, user_id from decisions where settlement_id = $1`, [c.id]);
    if (!decided) throw new Error(`the ${c.key} · W1 settlement carries no decision — W1's cases are planted first`);
    await event(
      {
        id: w2.decided[c.key], stream: `settlement:${c.id}`, type: "SettlementDecided",
        payload: {
          settlementId: c.id, decisionId: decided.id, verdictId: decided.verdict_id, act: c.decision.act,
          reasonCode: c.decision.reasonCode, seatId: decided.seat_id, note: c.decision.note,
        },
        actorUserId: decided.user_id, reference: decidedEventReference(c.id), createdAt: c.decision.decidedAt,
      },
      `event SettlementDecided for the ${c.key} · W1 settlement`,
    );
    if (c.refusedPosting) {
      await event(
        {
          id: w2.returned[c.key], stream: `order:${c.order.id}`, type: "OrderReturned",
          payload: { orderId: c.order.id, settlementId: c.id, decisionId: decided.id, posting: `order.refused:${c.order.id}` },
          actorUserId: decided.user_id, reference: returnedEventReference(c.order.id), createdAt: c.revertedAt,
        },
        `event OrderReturned for the ${c.key} · W1 order`,
      );
    }
  }

  // PRIYA'S AUDITOR SEAT ON B, AS THE TABLE HOLDS IT — what her row and her attestation name.
  const seat = await one(
    `select id from seats where tenant_id = $1 and asset_id = $2 and user_id = $3 and role = 'auditor' and revoked_at is null`,
    [halford.id, asset.id, priya.id],
  );
  if (!seat) throw new Error(`${priya.email} holds no live auditor seat on ${asset.name} — the platform layer plants it first`);

  // HER ROW: the stranger's sender-side revert, explained (the key is `exceptionKey`'s spelling).
  const row = w2.explained;
  const settlement = chain.settlements.find((s) => s.key === row.settlement);
  const key = `revert:${settlement.id}:${row.side}`;
  if (settle(row, await one(`select id from exceptions where id = $1`, [row.id]), `exception ${key} — explained by ${priya.email}`)) {
    await client.query(
      `insert into exceptions (id, tenant_id, asset_id, key, kind, settlement_id, account_key, status, note, seat_id, user_id, created_at)
       values ($1, $2, $3, $4, 'revert', $5, null, 'explained', $6, $7, $8, $9)`,
      [row.id, halford.id, asset.id, key, settlement.id, row.note, seat.id, priya.id, row.createdAt],
    );
  }
  await event(
    {
      id: row.event.id, stream: `settlement:${settlement.id}`, type: row.event.type,
      payload: {
        exceptionId: row.id, key, kind: "revert", status: "explained", note: row.note,
        assetId: asset.id, accountKey: null, seatId: seat.id, recordedAt: row.createdAt,
      },
      actorUserId: priya.id, reference: exceptionEventReference(row.id), createdAt: row.createdAt,
    },
    `event ExceptionStatusSet for ${key}`,
  );

  // HER ATTESTATION: literals, and the sum of the document computed here.
  const attested = w2.attestation;
  const record = attestationRecord(fixture);
  const documentSha256 = createHash("sha256").update(record.document, "utf8").digest("hex");
  if (settle(attested, await one(`select id from attestations where id = $1`, [attested.id]), `attestation of ${asset.name} at block ${attested.block} by ${priya.email} — sha256 ${documentSha256}`)) {
    await client.query(
      `insert into attestations
         (id, tenant_id, asset_id, block, period_from, period_to, finding, results, exceptions, document, document_sha256, seat_id, user_id, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13, $14)`,
      [
        attested.id, halford.id, asset.id, attested.block, attested.periodFrom, attested.periodTo, attested.finding,
        JSON.stringify(record.results), JSON.stringify(record.exceptions), record.document, documentSha256, seat.id, priya.id, attested.createdAt,
      ],
    );
  }
  await event(
    {
      id: attested.event.id, stream: `asset:${asset.id}`, type: attested.event.type,
      payload: {
        attestationId: attested.id, block: attested.block, periodFrom: attested.periodFrom, periodTo: attested.periodTo,
        documentSha256, attestedAt: attested.createdAt,
      },
      actorUserId: priya.id, reference: attestationEventReference(attested.id), createdAt: attested.createdAt,
    },
    `event AssetAttested for the attestation of ${asset.name}`,
  );
}

/**
 * B'S ATTESTATION AS IT WAS MADE — W2 addendum 1, ruling 15(c): LITERALS,
 * nothing rendered at plant time, no `tsx` step. The results and the
 * exceptions in scope as `readAudit` returned them on the layer's state at the
 * shots' cursor (block 2000, read a minute before Priya attested), and the
 * document the real renderer made of that read — generated once by a script
 * that is not committed, and written here in the fixture's own terms (its
 * references, its ids, its names and clocks), so every namespace plants its
 * own record. The literal is the record: a stored attestation keeps its words
 * when the tab's change. `fixture-desk.test.mjs` pins the results against
 * `readAudit` on the planted state, and the sum is computed from the document
 * at plant time — `sha256(document) === document_sha256` by construction.
 *
 * RE-CUT AT DESK CHORE 9 (addendum 1, D): the layer now plants B's register —
 * Tom's 300, at blocks 1003 and 1011, before the attestation's 2000 — so a
 * record that said *in positions 0* and carried the supply's exception never
 * saw what the register says it should have. The results, the exceptions in
 * scope and the document are the real renderer's again, of the same read on
 * the layer as it now stands (the script not committed, as before; the
 * renderer's own fences round the note and the finding, W2 addendum 2's).
 */
function attestationRecord(fixture) {
  const { assets, chain, people } = fixture;
  const { w1, w2 } = chain;
  const asset = assets[chain.asset.asset];
  const priya = people.priya.displayName;
  const s = Object.fromEntries(chain.settlements.map((x) => [x.key, x]));
  const c = Object.fromEntries(w1.cases.map((x) => [x.key, x]));
  const hex = (ref) => `0x${ref.toString("hex")}`;
  /** A reference as the panels truncate it. */
  const short = (ref) => `${hex(ref).slice(0, 10)}…${hex(ref).slice(-6)}`;
  /** A clock as the panels stamp it. */
  const stamped = (iso) => iso.slice(0, 16).replace("T", " ");
  const explained = w2.explained;
  const attested = w2.attestation;

  const results = {
    block: attested.block,
    supply: { declared: "1000", chainReported: "1000", settled: "300", inPositions: "300", agree: true, disagreements: [] },
    coverage: {
      settled: 2,
      covered: 2,
      rows: [
        { settlementRef: hex(s.settled.ref), tokens: "200", kind: "settlement-time", covered: true, decidedBy: null },
        { settlementRef: hex(c.affirmed.ref), tokens: "100", kind: "person", covered: true, decidedBy: priya },
      ],
    },
    refusals: [
      { settlementRef: hex(s.rejected.ref), tokens: "50", revert: "not-completed", sides: [{ side: "sender", revert: "not-completed" }] },
      { settlementRef: hex(s.reverted.ref), tokens: "30", revert: "completed", sides: [{ side: "sender", revert: "completed" }] },
      {
        settlementRef: hex(c.refused.ref),
        tokens: "60",
        revert: "completed",
        sides: [{ side: "sender", revert: "completed" }, { side: "receiver", revert: "completed" }],
      },
    ],
    // W3's FLOOR (R-24): the settled 200 — its legs still affirmed — expects its claim and its counter: 29 → 31.
    // CHAIN CHORE 4's TWO CLEARED CASES carry every step they imply — `cleared` two, `cleared-engine` three: 31 → 36, 24 → 29.
    evidence: {
      settlements: 10,
      expected: 36,
      present: 29,
      missing: [
        { settlementRef: hex(s.pending.ref), steps: ["sender_affirmation"] },
        { settlementRef: hex(s.settled.ref), steps: ["sender_affirmation", "receiver_affirmation", "receiver_claim", "sender_update_counter"] },
        { settlementRef: hex(s.rejected.ref), steps: ["sender_affirmation"] },
        { settlementRef: hex(s.reverted.ref), steps: ["sender_affirmation"] },
      ],
    },
    // DESK CHORE 9: Tom alone, the two settlements that delivered.
    capTable: {
      block: attested.block,
      holders: [{ accountKey: hex(chain.investorAccount.accountKey), name: people.tom.displayName, tokens: "300" }],
      inPositions: "300",
      unissued: "700",
    },
  };

  // NEWEST FIRST, as the read listed them: the supply's at the cursor, the
  // lost event at its decision's clock, then each settlement's by its own.
  const open = (key, kind, ref) => ({ key, kind, settlementRef: ref === null ? null : hex(ref), status: "open", latest: null });
  const exceptions = [
    // NO SUPPLY EXCEPTION SINCE DESK CHORE 9: the register's 300 agrees with the 300 settled.
    open(`event:${c.affirmed.id}:SettlementDecided`, "event", c.affirmed.ref),
    open(`evidence:${s.reverted.id}:sender_affirmation`, "evidence", s.reverted.ref),
    {
      key: `revert:${s.rejected.id}:${explained.side}`,
      kind: "revert",
      settlementRef: hex(s.rejected.ref),
      status: "explained",
      latest: { by: priya, at: explained.createdAt, note: explained.note },
    },
    open(`evidence:${s.rejected.id}:sender_affirmation`, "evidence", s.rejected.ref),
    open(`evidence:${s.settled.id}:sender_affirmation`, "evidence", s.settled.ref),
    open(`evidence:${s.settled.id}:receiver_affirmation`, "evidence", s.settled.ref),
    open(`evidence:${s.settled.id}:receiver_claim`, "evidence", s.settled.ref),
    open(`evidence:${s.settled.id}:sender_update_counter`, "evidence", s.settled.ref),
    open(`evidence:${s.pending.id}:sender_affirmation`, "evidence", s.pending.ref),
  ];

  const document = `${[
    `# Attestation — ${asset.name}`,
    "",
    `${asset.name} · block ${attested.block} (the projection's cursor at the read) · period ${attested.periodFrom} – ${attested.periodTo} · attested by ${priya} (auditor) · ${stamped(attested.createdAt)} UTC · attestation ${attested.id}`,
    "",
    "## Cap table",
    "",
    `as at block ${attested.block} — the projection's cursor, 1 min ago`,
    `the checks below are at the cursor, block ${attested.block} — a settlement's state is current, not historical`,
    `one holder — ${people.tom.displayName} · 300`,
    `unissued 700 of 1,000 — with ${fixture.entities[asset.entity].legalName}`,
    "",
    "## Supply check",
    "",
    "declared 1,000 (the platform) · chain-reported 1,000 (read back from the chain) · settled 300 (the asset's settled platform settlements) · in positions 300 · the four agree",
    "",
    "## Verdict coverage",
    "",
    "2 settled · 2 carry the decision that signed them",
    `200 tokens · ${short(s.settled.ref)} · judged at settlement time (SETTLE · allowed, the operator's recovery)`,
    `100 tokens · ${short(c.affirmed.ref)} · decided by ${priya} (DECIDE_SETTLEMENT · allowed) — ${w1.offering.name} requires a mediator`,
    "refusals: 3 — 2 reverts completed, 1 not",
    `50 tokens · ${short(s.rejected.ref)} · sender: revert not completed — the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"`,
    `30 tokens · ${short(s.reverted.ref)} · sender: revert completed`,
    `60 tokens · ${short(c.refused.ref)} · sender: revert completed · receiver: revert completed`,
    "",
    "## Evidence completeness",
    "",
    "10 settlements · 36 steps expected · 29 present with block hashes",
    "the six steps: create · sender · receiver · mediator · claim · counter",
    `${short(s.pending.ref)} · missing sender_affirmation`,
    `${short(s.settled.ref)} · missing sender_affirmation`,
    `${short(s.settled.ref)} · missing receiver_affirmation`,
    `${short(s.settled.ref)} · missing receiver_claim — the chain has not shown it yet`,
    `${short(s.settled.ref)} · missing sender_update_counter — the chain has not shown it yet`,
    `${short(s.rejected.ref)} · missing sender_affirmation`,
    `${short(s.reverted.ref)} · missing sender_affirmation`,
    "",
    "## Exceptions in scope",
    "",
    `event · ${short(c.affirmed.ref)} · open`,
    `evidence · ${short(s.reverted.ref)} · open`,
    `revert · ${short(s.rejected.ref)} · explained · ${priya} · ${stamped(explained.createdAt)} UTC — note:`,
    "```text",
    explained.note,
    "```",
    `evidence · ${short(s.rejected.ref)} · open`,
    `evidence · ${short(s.settled.ref)} · open`,
    `evidence · ${short(s.settled.ref)} · open`,
    `evidence · ${short(s.settled.ref)} · open`,
    `evidence · ${short(s.settled.ref)} · open`,
    `evidence · ${short(s.pending.ref)} · open`,
    "",
    "## Finding",
    "",
    "```text",
    attested.finding,
    "```",
    "",
    `rendered from the record at ${stamped(attested.createdAt)} UTC; the Audit tab prints this file's SHA-256`,
  ].join("\n")}\n`;

  return { results, exceptions, document };
}

/**
 * The chain layer's own sweep, inside the caller's transaction: the layer's
 * rows and nothing else — never the platform layer, never the people —
 * CHILDREN FIRST, by the fixture's ids and natural keys. Then a CHECK BROADER
 * THAN THE DELETE (rule 10): every row that still bears a mark of the layer —
 * B's chain row by its asset or its code, a settlement by its reference's
 * namespace bytes, a leg or an account by the layer's keys, a job or a verdict
 * naming a settlement of B, an order or a tranche on B by name. Returns
 * `{ removed, left }`, table by table.
 */
export async function sweepChainLayer(client, fixture) {
  const { operators, assets, chain } = fixture;
  const asset = assets[chain.asset.asset];
  const halford = operators[asset.operator];
  const prefix = Buffer.from(chain.settlements[0].ref.subarray(0, 4));

  // THE LAYER'S OWN ROWS, BY ITS OWN IDS AND BYTES — a row it found and
  // refused to own was never planted, so there is nothing of anyone else's
  // here to take.
  const settlementIds = (
    await client.query(`select id from chain_settlements where settlement_ref = any($1::bytea[]) or chain_asset_id = $2`, [
      chain.settlements.map((s) => s.ref),
      chain.asset.id,
    ])
  ).rows.map((row) => row.id);
  const w1 = chain.w1;
  // THE LAYER'S ORDERS BY THEIR CLIENT REFERENCE AS WELL AS THEIR IDS (desk chore 9): R-40 (a)'s re-cut gave them new
  // ids, so a database planted before it holds them under the old — found here by the reference the layer gives each,
  // under the operator, and swept as the layer's own, their postings, referrals and events with them.
  const layerOrders = [...chain.settlements.filter((s) => s.order).map((s) => s.order), ...w1.cases.map((c) => c.order)];
  const foundOrders = new Map(
    (await client.query(`select client_ref, id from orders where tenant_id = $1 and client_ref = any($2::text[])`, [halford.id, layerOrders.map((o) => o.clientRef)])).rows.map(
      (row) => [row.client_ref, row.id],
    ),
  );
  const orderIdOf = (order) => foundOrders.get(order.clientRef) ?? order.id;
  const orderIds = [...new Set([...layerOrders.map((o) => o.id), ...layerOrders.map(orderIdOf)])];
  const verdictIds = [
    ...chain.settlements.flatMap((s) => [s.investVerdict, s.settleVerdict, s.refuseVerdict].filter(Boolean).map((v) => v.id)),
    ...w1.cases.flatMap((c) => [c.investVerdict, c.settleVerdict, c.decision?.verdict].filter(Boolean).map((v) => v.id)),
  ];
  const jobIds = [...chain.settlements.flatMap((s) => s.jobs.map((job) => job.id)), ...w1.cases.flatMap((c) => c.jobs.map((job) => job.id))];
  const postingReferences = w1.cases.flatMap((c) =>
    [`order.accepted:${orderIdOf(c.order)}`, ...(c.refusedPosting ? [`order.refused:${orderIdOf(c.order)}`] : [])].flatMap((ref) => [`${ref}#debit`, `${ref}#credit`]),
  );

  const removed = {};
  const remove = async (table, text, values) => {
    removed[table] = (await client.query(text, values)).rowCount ?? 0;
  };
  // W2's ROWS FIRST: an exception names a settlement and a seat, an
  // attestation the asset and a seat. Every auditor's row on B is the layer's
  // history — B is audited only while this layer tokenises it — so its rows
  // go by the asset, and their events by their references below.
  const w2 = chain.w2;
  const auditorReferences = [
    ...(await client.query(`select id from exceptions where asset_id = $1 or settlement_id = any($2::uuid[])`, [asset.id, settlementIds])).rows.map((row) =>
      exceptionEventReference(row.id),
    ),
    ...(await client.query(`select id from attestations where asset_id = $1`, [asset.id])).rows.map((row) => attestationEventReference(row.id)),
  ];
  await remove("exceptions", `delete from exceptions where asset_id = $1 or settlement_id = any($2::uuid[])`, [asset.id, settlementIds]);
  await remove("attestations", `delete from attestations where asset_id = $1`, [asset.id]);
  // W1's DESK ROWS NEXT: a decision names a verdict and a seat, a hold a seat,
  // a referral an order and the offering. A PERSON'S HAND (chain chore 4,
  // 0063) beside them: it names a settlement, a seat and a verdict, and the
  // layer plants none — a person's act on the layer's cases lays one.
  await remove("decisions", `delete from decisions where settlement_id = any($1::uuid[])`, [settlementIds]);
  await remove("holds", `delete from holds where settlement_id = any($1::uuid[])`, [settlementIds]);
  await remove("chain_mediation_hands", `delete from chain_mediation_hands where settlement_id = any($1::uuid[])`, [settlementIds]);
  await remove("referrals", `delete from referrals where order_id = any($1::uuid[])`, [orderIds]);
  await remove("ledger_entries", `delete from ledger_entries where tenant_id = $1 and reference = any($2::text[])`, [halford.id, postingReferences]);
  // The offerings' own accounts go with the offerings; Tom's commitment is his
  // place's identity, which the platform layer's own order may share.
  await remove("ledger_accounts", `delete from ledger_accounts where tenant_id = $1 and external_ref = any($2::text[])`, [
    halford.id,
    [w1.offering.id, w1.clearedOffering.id],
  ]);
  // B'S REGISTER (desk chore 9): its rows name B's chain row and the layer's settlements, so they go before both.
  await remove(
    "chain_holdings_events",
    `delete from chain_holdings_events where chain_asset_id = $1 or settlement_id = any($2::uuid[]) or id = any($3::uuid[])`,
    [chain.asset.id, settlementIds, chain.register.flatMap((claim) => claim.rows.map((row) => row.id))],
  );
  await remove("chain_evidence", `delete from chain_evidence where settlement_id = any($1::uuid[]) or chain_asset_id = $2`, [settlementIds, chain.asset.id]);
  await remove("chain_jobs", `delete from chain_jobs where id = any($1::uuid[]) or settlement_id = any($2::uuid[])`, [jobIds, settlementIds]);
  await remove("chain_settlement_legs", `delete from chain_settlement_legs where settlement_id = any($1::uuid[])`, [settlementIds]);
  await remove("chain_settlements", `delete from chain_settlements where id = any($1::uuid[])`, [settlementIds]);
  await remove("orders", `delete from orders where id = any($1::uuid[])`, [orderIds]);
  // AND WHAT A PERSON'S ACT ON THE LAYER'S CASES WROTE (W1): the rules' second
  // run and a decision's verdict name the settlement in their context, and the
  // act's events stream on it — the layer's history on a database that is
  // never anyone's history, like the rest of what this sweep takes.
  const layerSettlements = [...new Set([...settlementIds, ...chain.settlements.map((s) => s.id), ...w1.cases.map((c) => c.id)])];
  await remove(
    "verdicts",
    `delete from verdicts where id = any($1::uuid[]) or (tenant_id = $2 and (context->>'settlementId') = any($3::text[]))`,
    [verdictIds, halford.id, layerSettlements],
  );
  // AND W2's (§7): the events the layer now writes — the pin's, the decisions',
  // the returned order's, the auditor's rows' — on the layer's streams or by
  // their references, and whatever a person's act wrote on those streams.
  // `asset:<B>` GOES WHOLE (W2 addendum 2, nit i): the attestation's event and
  // an asset-level finding's stream there — and so would an app-created B's
  // `AssetCreated`, were the fixture ever to adopt one. Confined, as the whole
  // layer is, by its refusals: never where a gateway watches or has written.
  const layerStreams = [
    ...layerSettlements.map((id) => `settlement:${id}`),
    ...orderIds.map((id) => `order:${id}`),
    `offering:${w1.offering.id}`,
    `asset:${asset.id}`,
  ];
  const layerReferences = [
    `offering.published:${w1.offering.id}`,
    ...w1.cases.flatMap((c) => [decidedEventReference(c.id), returnedEventReference(orderIdOf(c.order))]),
    exceptionEventReference(w2.explained.id),
    attestationEventReference(w2.attestation.id),
    ...auditorReferences,
  ];
  await remove("events", `delete from events where tenant_id = $1 and (stream = any($2::text[]) or reference = any($3::text[]))`, [
    halford.id,
    layerStreams,
    layerReferences,
  ]);
  await remove("offerings", `delete from offerings where id = any($1::uuid[])`, [[chain.tranche.id, w1.offering.id, w1.clearedOffering.id]]);
  await remove("chain_investor_accounts", `delete from chain_investor_accounts where id = $1`, [chain.investorAccount.id]);
  await remove("chain_issuer_accounts", `delete from chain_issuer_accounts where id = $1`, [chain.issuerAccount.id]);
  await remove("chain_asset_seats", `delete from chain_asset_seats where chain_asset_id = $1`, [chain.asset.id]);
  await remove("chain_assets", `delete from chain_assets where id = $1`, [chain.asset.id]);

  // BROADER THAN THE DELETE (rule 10): by the layer's MARKS, not its ids — its
  // code, its key bytes, its references' namespace bytes, its tranche's name,
  // its client references, the settlements its verdicts and jobs name.
  const left = (
    await client.query(
      `select
         (select count(*) from chain_assets where code = $1 or id = $2)::int as chain_assets,
         (select count(*) from chain_asset_seats where encryption_key = $3 or chain_asset_id = $2)::int as chain_asset_seats,
         (select count(*) from chain_issuer_accounts where account_public_key = $4)::int as chain_issuer_accounts,
         (select count(*) from chain_investor_accounts where account_public_key = $5)::int as chain_investor_accounts,
         (select count(*) from chain_settlements where substring(settlement_ref from 1 for 4) = $6)::int as chain_settlements,
         (select count(*) from chain_settlement_legs
           where sender_account_key = any($7::bytea[]) or receiver_account_key = any($7::bytea[]))::int as chain_settlement_legs,
         (select count(*) from chain_jobs where id = any($8::uuid[]) or domain_ref like any($9::text[]))::int as chain_jobs,
         (select count(*) from chain_evidence where substring(block_hash from 1 for 4) = $6)::int as chain_evidence,
         (select count(*) from chain_holdings_events
           where account_public_key = any($7::bytea[]) or chain_asset_id = $2)::int as chain_holdings_events,
         (select count(*) from offerings where asset_id = $10 and lower(name) = lower($11))::int as offerings,
         (select count(*) from orders where tenant_id = $12 and client_ref = any($13::text[]))::int as orders,
         (select count(*) from verdicts
           where id = any($14::uuid[]) or (tenant_id = $12 and (context->>'settlementId') = any($15::text[])))::int as verdicts,
         (select count(*) from offerings where asset_id = $10 and lower(name) = lower($16))::int as w1_offerings,
         (select count(*) from referrals where tenant_id = $12 and order_id::text = any($17::text[]))::int as referrals,
         (select count(*) from decisions where tenant_id = $12 and settlement_id::text = any($15::text[]))::int as decisions,
         (select count(*) from holds where tenant_id = $12 and settlement_id::text = any($15::text[]))::int as holds,
         (select count(*) from chain_mediation_hands where tenant_id = $12 and settlement_id::text = any($15::text[]))::int as chain_mediation_hands,
         (select count(*) from offerings where asset_id = $10 and lower(name) = lower($21))::int as cleared_offerings,
         (select count(*) from ledger_entries where tenant_id = $12 and reference like any($18::text[]))::int as ledger_entries,
         (select count(*) from exceptions where asset_id = $10 or settlement_id::text = any($15::text[]))::int as exceptions,
         (select count(*) from attestations where asset_id = $10)::int as attestations,
         (select count(*) from events where tenant_id = $12 and (stream = any($19::text[]) or reference like any($20::text[])))::int as events`,
      [
        chain.asset.code,
        chain.asset.id,
        chain.seat.encryptionKey,
        chain.issuerAccount.accountKey,
        chain.investorAccount.accountKey,
        prefix,
        [chain.issuerAccount.accountKey, chain.investorAccount.accountKey, chain.stranger],
        jobIds,
        [...settlementIds, ...chain.settlements.map((s) => s.id), ...w1.cases.map((c) => c.id), ...orderIds].map((id) => `${id}%`),
        asset.id,
        chain.tranche.name,
        halford.id,
        [...chain.settlements.filter((s) => s.order).map((s) => s.order.clientRef), ...w1.cases.map((c) => c.order.clientRef)],
        verdictIds,
        [...settlementIds, ...chain.settlements.map((s) => s.id), ...w1.cases.map((c) => c.id)],
        w1.offering.name,
        orderIds,
        orderIds.flatMap((id) => [`order.accepted:${id}%`, `order.refused:${id}%`]),
        layerStreams,
        // ANY REFERENCE NAMING ONE OF THE LAYER'S IDS, wherever it streams — broader than the delete's exact references.
        [...layerSettlements, ...orderIds, w1.offering.id, w2.explained.id, w2.attestation.id].map((id) => `%${id}%`),
        w1.clearedOffering.name,
      ],
    )
  ).rows[0];
  return { removed, left };
}

/**
 * THE WHOLE RUN ON ONE CLIENT — what `main` calls, and what the tests drive.
 *
 * With `chain` other than "off", THE FIFTH REFUSAL COMES FIRST, BEFORE ANY
 * WRITE AND BEFORE ANY `BEGIN`: the freshest heartbeat in
 * `chain_service_status` is read and judged by `chainRefusal`, and a refusal
 * returns its sentence with nothing sent but that read — the platform layer
 * is not run either. Then ONE transaction: the desk's rows (`plant`), the
 * platform layer, the chain layer when asked, the read-back and the tidy-up;
 * or, for "sweep", the chain layer's sweep and nothing else. A failure rolls
 * the whole of it back and is rethrown.
 *
 * Returns `{ refused, lines, report }`: the sentence when refused, else the
 * lines `main` prints and what each part did.
 */
export async function runFixture(client, fixture, { chain = "off", database }) {
  if (chain !== "off") {
    // FIRST THE TABLE, for the plant: every on-chain asset that is not the
    // layer's own row — a gateway's, by the only thing that could have
    // written it. Then the heartbeat. Both before any BEGIN.
    const foreign =
      chain === "plant"
        ? (
            await client.query(
              `select on_chain_asset_id::text as id from chain_assets
                where on_chain_asset_id is not null and id <> $1
                order by on_chain_asset_id`,
              [fixture.chain.asset.id],
            )
          ).rows.map((row) => row.id)
        : null;
    const { rows } = await client.query(HEARTBEAT_SQL);
    const refused = chainRefusal({
      mode: chain,
      heartbeatAgeSeconds: rows[0]?.age ?? null,
      instance: rows[0]?.instance ?? null,
      database,
      foreignOnChainIds: foreign,
    });
    if (refused) return { refused, lines: [], report: null };
  }

  await client.query("begin");
  try {
    const { rows } = await client.query(`select to_regclass('public.seats') is not null as present`);
    if (!rows[0].present) {
      throw new Error(
        `there is no \`seats\` table on ${database} — migration 0056 is not applied. Run pnpm db:migrate, then this again.`,
      );
    }
    if (chain === "sweep") {
      const swept = await sweepChainLayer(client, fixture);
      // A SWEEP NARROWER THAN ITS CHECK REMOVES NOTHING: rolled back whole, and
      // the run fails naming what the check still found (rule 10).
      const left = Object.entries(swept.left).filter(([, n]) => n > 0);
      if (left.length > 0) {
        throw new Error(
          `the chain layer's sweep is narrower than its check — ${left.map(([table, n]) => `${n} ${table}`).join(", ")} still bear the layer's marks; rolled back, nothing removed`,
        );
      }
      await client.query("commit");
      return { refused: null, lines: sweptLines(swept), report: { chain: swept } };
    }
    const desk = await plant(client, fixture);
    const platform = await plantPlatformLayer(client, fixture);
    const chained = chain === "plant" ? await plantChainLayer(client, fixture) : null;
    const held = await readBack(client, fixture);
    const unseated = await unseat(client, fixture);
    await client.query("commit");

    const lines = ["", ...describeFixture(held), ""];
    if (desk.planted.length === 0) {
      lines.push(`  nothing changed: all ${desk.found.length} rows were already there.`);
    } else {
      lines.push(`  planted ${desk.planted.length} rows, found ${desk.found.length} already there:`);
      for (const label of desk.planted) lines.push(`    + ${label}`);
    }
    lines.push(`  the platform layer — planted ${platform.planted.length}, already there ${platform.found.length}:`);
    for (const row of platform.rows) lines.push(row.planted ? `    + ${row.label}` : `    already there: ${row.label}`);
    if (chained) lines.push(...chainLines(chained));
    else lines.push("  chain layer not planted: FIXTURE_CHAIN is not set");
    for (const line of unseated) lines.push(`  ${line}`);
    lines.push("");
    return { refused: null, lines, report: { desk, platform, chain: chained } };
  } catch (cause) {
    await client.query("rollback").catch(() => {});
    throw cause;
  }
}

/** The chain layer's lines, from what `plantChainLayer` returned — the platform layer's voice. */
function chainLines(chained) {
  const lines = [`  the chain layer (FIXTURE_CHAIN=1) — planted ${chained.planted.length}, already there ${chained.found.length}:`];
  for (const row of chained.rows) lines.push(row.planted ? `    + ${row.label}` : `    already there: ${row.label}`);
  return lines;
}

/** The sweep's lines, from what `sweepChainLayer` returned. */
function sweptLines(swept) {
  const removed = Object.entries(swept.removed).filter(([, n]) => n > 0);
  return [
    "",
    removed.length === 0
      ? "  the chain layer swept (FIXTURE_CHAIN=sweep): nothing of it was there"
      : `  the chain layer swept (FIXTURE_CHAIN=sweep): removed ${removed.map(([table, n]) => `${n} ${table}`).join(", ")}`,
    "  checked, broader than the delete: 0 rows of the layer remain",
    "  the platform layer and the people were not touched",
    "",
  ];
}

async function main() {
  // READ BEFORE `.env` IS LOADED: only the shell can name the database, and
  // only the shell can ask for the chain layer — `loadEnvFile` sets absent
  // keys alone, so a value present now came from the person typing.
  const fromShell = process.env.MIGRATION_DATABASE_URL;
  const named = process.env.FIXTURE_DATABASE;
  const asked = process.env.FIXTURE_CHAIN;
  if (process.env.NODE_ENV !== "production" && existsSync(".env")) process.loadEnvFile(".env");

  const dryRun = process.argv.includes("--dry-run");
  const url = process.env.MIGRATION_DATABASE_URL;
  const source = sourceOf(fromShell, url);

  const refused = refusal({ nodeEnv: process.env.NODE_ENV, url, named, source });
  if (refused) {
    console.error(`\n✗ FIXTURE REFUSED: ${refused}\n`);
    process.exit(1);
  }
  const chain = chainMode(asked);
  if (chain === null) {
    console.error(
      `\n✗ FIXTURE REFUSED: FIXTURE_CHAIN=${asked} is not a mode — 1 plants the chain layer, sweep removes it, and unset plants neither.\n`,
    );
    process.exit(1);
  }

  const database = databaseName(url);
  console.error(`\n  ${targetLine("fixture", url, source)} — named by the shell`);
  if (dryRun) {
    console.log(`  dry run: would plant the desk's fixture on ${database} — nothing done`);
    if (chain === "off") console.log("  chain layer not planted: FIXTURE_CHAIN is not set");
    if (chain === "plant") console.log(`  dry run: FIXTURE_CHAIN=1 would plant the chain layer on ${database}, unless a gateway's heartbeat there is under ten minutes old`);
    if (chain === "sweep") console.log(`  dry run: FIXTURE_CHAIN=sweep would sweep the chain layer from ${database}, unless a gateway's heartbeat there is under ten minutes old`);
    return;
  }

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const result = await runFixture(client, deskFixture(), { chain, database });
    if (result.refused) {
      console.error(`\n✗ FIXTURE REFUSED: ${result.refused}\n`);
      process.exitCode = 1;
      return;
    }
    for (const line of result.lines) console.log(line);
  } catch (cause) {
    console.error(`\n✗ FIXTURE FAILED, and nothing was kept: ${cause instanceof Error ? cause.message : cause}\n`);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
