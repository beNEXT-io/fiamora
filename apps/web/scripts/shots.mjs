/**
 * THE DESKS AND THE ASSET PAGES, PER PERSONA, AS PICTURES — and as a check
 * (SPEC-0005 C1a, C1b, C1c, C1d, C2, C3, W1).
 *
 *   FIXTURE_DATABASE=<name> pnpm fixture:desk   # first — plants, and unseats
 *   pnpm shots
 *
 * # What it does
 *
 * Boots the dev server, signs in as each of the fixture's four people and
 * one stranger THROUGH THE SIGN-IN PAGE, in a browser — the address typed,
 * the code read from the server's own terminal, which is the stub provider's
 * delivery channel, and typed back — checks THE PAGE SIGN-IN LANDS ON, then
 * opens the desks and the asset pages as each of them, and saves one PNG per
 * line of the brief's checklist that has a screen, under `docs/gates/desk-chore-8c/`.
 *
 * CUMULATIVE FROM C1D: one run photographs the desk as it stands — C1d's
 * pictures re-taken where they still hold, and C2's added: the Mediate tab's
 * queue on Walkthrough Ordinaries with Tom's pending settlement as its row
 * (Martin's, and Priya's — she mediates A too), its case file open, and the
 * tab a ghost for Tom, who holds no mediator seat there. The demo run reads a
 * database where the C1d walkthrough tokenised A and left Tom's order pending
 * (R-10, ruled to the chain PR after C2), so A's card names its chain id —
 * matched, never typed — and the Issue tab carries the chain panel. The
 * folders stay per increment: this run writes `docs/gates/c3/`, and the
 * earlier increments' folders keep the pictures their PRs were merged with.
 *
 * THE CHAIN RUN (`SHOTS_CHAIN=1`), on a database where the fixture's chain
 * layer is planted — never the founder's: Martin's Halford desk, B's card
 * reading "chain asset #<id> · RIVERB", and Priya on B, where the Issue tab is
 * a ghost and no chain panel is hers — and, from C2, her Mediate tab on B
 * listing the fixture's four settlements, and the rejected external's case
 * file with the chain's answer beside ours. Written under
 * `docs/gates/c3/chain/`, each file named first by the database it was taken
 * on, so nobody mistakes them for the demo.
 *
 * FROM W1, CUMULATIVE INTO `docs/gates/w1/` (the order's commit 7): C3's
 * pictures re-taken in W1's words — the Mediate tab's lead and order, a case
 * accepted before W1 reading "before W1", the gate's sentence where the act is
 * not — and W1's own, on the chain run, where B carries the fixture's W1
 * cases: the queue with a referred, an expired-hold and two decided rows; the
 * referred case's file with the act offered; that case HELD THROUGH ITS FORM
 * — the reason chosen, the hour typed, Hold clicked, as a person does; the
 * queue saying who holds it; the affirmed case's decision with its signature's
 * block; the refused case's with the money's return posted; and B's audit
 * naming a person's decision for what it was. A hold raises nothing, so the
 * run needs no gateway (addendum 1). B holds no issuer seat in the fixture
 * (C1a's seats), so B's Issue tab is nobody's: the offering line's
 * "(before W1)" form is A's Issue tab's, and its other two forms are pinned
 * by the words decoy (g). Until W2 the fixture wrote no event, so B's
 * required offering read "pinned at publication" without the name and
 * clock; from W2 it writes the pin's (§7), and the case files name both.
 *
 * FROM W2, CUMULATIVE INTO `docs/gates/w2/` (the order's commit 9): every
 * picture re-taken in W2's words — the Audit tab with hands, the queue
 * counting the asset's open exceptions — and W2's own, on the chain run,
 * where B carries the fixture's W2 rows (§7): Priya's explanation of the
 * stranger's revert, on the tab and in the case file; B's one attestation
 * at block 2000 and the cap table's diff since it — its file FETCHED in the
 * run and its bytes' SHA-256 checked against the sum the page prints (the
 * brief's click 6); the one decision left without its event, open, and
 * "complete the decision" offered on its case; and the referred case's
 * provisional reading (R-21).
 *
 * FROM DESK CHORE 1, CUMULATIVE INTO `docs/gates/desk-chore-1/` (the order's
 * commit 4): every picture re-taken where the desk's pages moved — the
 * operator's two links on Martin's desk, the issuance link inside the desk,
 * a live offering's line a link to its orders — and the chore's own: the
 * issuance and marketplaces pages under the desk, Tranche 1's orders page
 * saying it has none (the platform layer plants no orders on A), and Tom
 * refused the issuance page in the one sentence; on the chain run, B's
 * tranche's orders and one order's evidence. The stranger lands on the desk
 * of the operator sign-in just made them — a pattern, its slug decided then.
 *
 * FROM W3, CUMULATIVE INTO `docs/gates/w3/` (the order §4.14): every
 * picture re-taken under the SHELL — the header and the row above each
 * page's own crumbs, so a picture's lines are `body`'s from W3 on — and W3's
 * own: the Inbox as the owner, a seat holder and an auditor read it; ABC's
 * strip in its three states (Priya's live seat with its revoke, the
 * fixture's pending invitation for her as auditor with its withdraw, Tom's
 * revoked seat as history), as the owner and as a seat holder; a stranger
 * refused at Halford's Inbox. A REFUSAL IS NOW ONE OF TWO PICTURES (the
 * order §2): a person with no standing at the slug sees the one sentence
 * bare — those pictures are still one picture, C1a's — and a person WITH
 * standing there, refused by a seat or a role, sees it under the shell's
 * header and row. On the chain run: Martin's Inbox holding B's two referred
 * cases, `Inbox · 2` in the row, and B's audit with the floor's two gaps
 * (R-24) — the chain has not shown them yet.
 * FROM DESK CHORE 3, CUMULATIVE INTO `docs/gates/desk-chore-3/` (the order
 * §9): every picture re-taken beside the SIDE MENU — the profile block's
 * summary (the operator above the person) and the menu's words lead each
 * picture's lines, the section labels in the capitals the design draws, and
 * Sign out is inside the closed block, so off the page — and every page under
 * its own heading: the asset's name and card line where its crumb was. The
 * Inbox's pictures are the Desk's now (`/inbox` redirects there). The chore's
 * own set, `dc3-…`: the owner's Desk with its queue and cards; the profile
 * block OPENED by its summary, on Priya, whom the fixture stands in two
 * operators; Issuance; Marketplaces; the asset with Issuance marked; an
 * offering; a stranger refused at the Desk; Ade's Desk with the invitation
 * pending — and on the chain run the case file, an order with its status
 * beside its title, and Priya's Desk counting what awaits her, with YOUR
 * ASSETS. A picture the set renamed is listed in the PR, by its old name.
 * FROM DESK CHORE 4, CUMULATIVE INTO `docs/gates/desk-chore-4/` (the order
 * §8): every picture re-taken where the issuance page split — the owner's
 * menu draws the TREE (Legal entities, each entity with its assets beneath
 * it, Rulesets; Marketplaces, Invitations), an asset page opens on OVERVIEW
 * with its six tabs by standing, an owner's asset page carries its ancestors
 * as its crumb, and the offering and order pages sit beneath their asset. The
 * chore's own, `dc4-…`: the Desk with the tree; the entities list; an entity
 * with its cards and their counts; A's Overview with Rulesets in use, a link
 * to the library's entry; A's Offerings; Marketplaces; Tranche 1's orders
 * beneath A; Priya's entity-less view of B — no tree, no crumb, the issuer's
 * and the operator's tabs ghosts saying why; the library with *pinned by*; a
 * form page; the Invitations page with the mask, after an invitation minted
 * THROUGH ITS FORM — the demo run's one write, to a per-run address nobody
 * holds, left behind as the chain run's hold is: the fixture is planted
 * afresh before a run, and the list's newest-first order keeps this run's at
 * its head; Tom's Overview — Rulesets in use as words, the library being the
 * operator's — and his refusal at the entities list; the stranger's sentence
 * there, bare. On the chain run: B's Overview with the chain panel; its
 * Offerings with the draft's publish form; its Orders; its Settlements — the
 * queue empty on the fixture, its two refusals beneath; the offering's orders
 * and one order beneath B, with their crumbs; and Priya on B's Overview — the
 * panel is a seat's too, Tokenize is not. From the order's addendum 3 every
 * Overview carries the asset's denomination, above Rulesets in use.
 * FROM DESK CHORE 5, CUMULATIVE INTO `docs/gates/desk-chore-5/` (the order
 * §7): every picture re-taken in the chore's words — every clock in a page's
 * body the body's (`29 Sep 2026, 09:30 UTC`), every status the one grey pill
 * with the stored word lower-case, a live list tab carrying its count, the
 * column at its one width — and the Offerings and Orders tabs and an
 * offering's page TABLES, read as `body`'s text reads a table: a row a line,
 * its cells a tab apart. The chore's own, `dc5-…`, the brief's §5 ten — eight
 * of them pictures this script already took, renamed into the set and listed
 * in the PR by their old names, and the publish page new: A's Offerings (one
 * live: the fixture plants one; the brief's two are the walkthrough's), B's
 * with the draft's Publish link, the draft's publish page, B's Orders, Series
 * 2's page with its Terms, a case file's clocks on the Mediate tab, the
 * library's pills, the entities' pills, the Desk at the new width, Tom's
 * ghosts without counts. The run writes nothing it did not before: the
 * publish page is photographed, not posted.
 * FROM DESK CHORE 6, CUMULATIVE INTO `docs/gates/desk-chore-6/` (the order
 * §6): every picture re-taken where the asset page moved — the strip's two
 * lines and its forms gone from every head, and every Overview opening on
 * its row of two with the SEATS CARD on the left: a row per person, the
 * reader's own marked *· you*, *Manage seats* for the operator and *All
 * seats* for a seat. The chore's own, `dc6-…`, the brief's §5 nine: A's
 * Overview as Martin and B's as Priya (`dc4-04` and `dc4-08`, renamed into
 * the set and listed in the PR by their old names); C's seats page as Ade,
 * its owner — Priya's live seat with *revoke*, the invite form, the
 * fixture's pending invitation with *withdraw*, Tom's revoked seat with its
 * reason — and as Priya, a seat holder, with no act (`w3-04`, renamed); A's
 * seats page after an invite minted THROUGH ITS FORM, the mask beneath it;
 * Priya's mediator seat's revoke page on B; C's invitation's withdraw page;
 * B's seats page with a refusal's sentence — an invite of an address already
 * seated, posted through the form, which writes nothing; and an asset nobody
 * holds a seat on, *No seats yet.* — planted for its one picture beneath
 * Walkthrough, in the fixture's id namespace, deleted as soon as it is taken
 * and its absence checked by its id and its name (addendum 1, A7). The
 * run's seat invitation writes `SeatInvited`, which no run can take back
 * (`events` is append-only), so once photographed it is withdrawn through
 * its own page, as an owner withdraws one: nothing pending is left for the
 * owner's Desk to count, and the chain run's first picture asks.
 * FROM DESK CHORE 7, CUMULATIVE INTO `docs/gates/desk-chore-7/`: every
 * picture re-taken under `Card`'s one measure (R-35) and every Overview in
 * its new cards — the row of Seats and ON CHAIN, then TERMS beneath it; the
 * chain panel, the Tokenize form, the denomination line and *Rulesets in
 * use* gone from it. The chore's own, `dc7-…`: A's Overview not tokenised,
 * *Tokenize* a link in the card's head (was dc6-01); B's Tokenize page; C's
 * Overview in flight, planted for its picture and gone after; B's Overview as
 * Priya, the Terms card with nothing pinned (was dc6-02) — and on the chain
 * run B's Overview as Martin and as Priya (was dc4-15, dc4-21), B's
 * evidence page with the fixture's burst, and B's card when something needs a
 * person: a disagreeing supply and a stopped worker, planted for its picture
 * and put back after it.
 * FROM C3, THE CHAIN RUN CARRIES THE AUDIT: Priya, B's auditor, on B's Audit
 * tab — the fixture's thinness read as its seven exceptions (the register
 * short of the settlements by 200, five evidence steps missing, the sender's
 * revert not completed) — and the same tab at a chosen block; Tom on A, which
 * the fixture never tokenises, reading "Not tokenised"; Martin on A, for whom
 * Audit is a ghost. THE RUN PLANTS THE INTERPRETER'S CURSOR IT NEEDS THROUGH
 * THE HARNESS (`_gateway-live.mjs`, C3 addendum 2, ruling 6), at block 2000,
 * with the harness's refusal — never over a live gateway — and removes it at
 * the end: no hand step. The age beside it is matched, never typed.
 *
 * AND FROM C3 THE DEMO RUN IS TAKEN ON THE SCRATCH'S PLATFORM LAYER (addendum
 * 2, ruling 6): the fixture planted without its chain layer, so A is not
 * tokenised and holds no settlement — its queue reads empty and its Audit
 * "Not tokenised". The pictures that need the founder's real rows — A's
 * register at a block, the 25-token case under INVEST with R-11's words — are
 * his walkthrough's, never the Builder's.
 *
 * THE STUB IS NOT WEAKENED to make this possible: no fixed code, no bypass, no
 * cookie forged by the script. The session each picture is taken under is one
 * the app issued to a browser that typed a code.
 *
 * THE ASSET IDS ARE LEARNED FROM THE DESK, never typed here: the cards are
 * links (C1c's click 8), so the first desk opened as Priya is read for its
 * anchors, and every asset page after is opened at the address a card gave.
 * A script that knew the ids would be asserting against itself.
 *
 * # It is a check as well as a camera
 *
 * A picture of the wrong thing is worse than no picture, so every shot states
 * what the page must say and the run FAILS where it does not:
 *
 *   - where sign-in landed — the path, per persona (C1b's rule);
 *   - the HTTP status Next sent — which the vitest suite cannot see;
 *   - the words in `<main>`, line for line, as the brief's checklist has them;
 *   - the anchors on a desk — exactly one per card, to the asset's page, and
 *     nothing else on a card a link (click 8);
 *   - what must NOT be in the page's source: the other operator's assets.
 *     The source is the markup PLUS the Flight payload, decoded and
 *     re-joined (`pageSource`, rule 30) — a server component's props are
 *     published even where nothing renders them (rule 19);
 *   - that the refusal at ABC's asset under Halford's address, at an id that
 *     is nobody's, at Halford's asset under ABC's address and at an asset the
 *     person holds no seat on are the same status, the same words and THE
 *     SAME BYTES: the refusal pictures are hashed and must agree — and the
 *     sum is printed beside C1a's, so a drift in the one sentence is seen.
 *
 * # The stranger
 *
 * A per-run address nobody has used, so sign-in finds no standing and
 * provisions a tenant as it always has (C1b's click 7); kept here because it
 * is the one persona that proves the legacy path still opens. Swept at the
 * end through the smoke's own sweep, with its check broader than its delete.
 *
 * # What it is not
 *
 * NOT PART OF THE GATE, and it never will be: it needs the fixture in the
 * developer's own database, it writes files into the tree, and it signs five
 * people in. STOP ANY RUNNING DEV SERVER FIRST. This boots its own, because
 * the codes arrive on the server's stdout and only a parent can read a
 * child's; two dev servers over one `.next` corrupt each other.
 *
 * WebKit, because it is the engine `pnpm smoke:webkit` already requires
 * (`pnpm exec playwright install webkit`) — nothing further to install.
 */
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { webkit } from "@playwright/test";
import pg from "pg";
import { holdCursor, holdStatus } from "./_gateway-live.mjs";

import { FIXTURE_DEFAULT_REASON, plantDefaultPolicy } from "./_default-policy.mjs";
import { databaseName } from "./_gate-target.mjs";
import { deskFixture } from "./fixture-desk.mjs";
import { assert, createHarness } from "./_harness.mjs";
import { pageSource } from "./_page-source.mjs";
import { sweepFixtures } from "./sweep-fixtures.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");

const PORT = Number.parseInt(process.env.SHOTS_PORT ?? "3220", 10);
const ORIGIN = `http://localhost:${PORT}`;
// `SHOTS_OUT` takes the pictures somewhere else — which is how this script's own
// checks are mutation-tested without the tree's PNGs being retaken by a run
// that was meant to fail.
const CHAIN_RUN = process.env.SHOTS_CHAIN === "1";
/**
 * CHAIN CHORE 3 — A SET OF ITS OWN (the order §0.11): `SHOTS_SET=chain-chore-3` on the chain run takes the halt's seven
 * pictures, and only them, into `docs/gates/chain-chore-3/`. The cumulative sets stay as desk chore 8c left them.
 */
const CC3_RUN = process.env.SHOTS_SET === "chain-chore-3";
if (CC3_RUN && !CHAIN_RUN) throw new Error("SHOTS_SET=chain-chore-3 is the chain run's: set SHOTS_CHAIN=1, on a database with the fixture's chain layer");
/**
 * DESK CHORE 9 — A SET OF ITS OWN (the order §0.10): `SHOTS_SET=desk-chore-9` on the chain run takes the Holders
 * tab's nine pictures — B is the fixture's one tokenised asset, its register Tom alone — into `docs/gates/desk-chore-9/`,
 * with the CSV read back against the table's row and the tab row measured for Martin, Tom and Priya.
 */
const DC9_RUN = process.env.SHOTS_SET === "desk-chore-9";
if (DC9_RUN && !CHAIN_RUN) throw new Error("SHOTS_SET=desk-chore-9 is the chain run's: set SHOTS_CHAIN=1, on a database with the fixture's chain layer");
/**
 * CHAIN CHORE 4 — A SET OF ITS OWN (the order §0.11; addendum 1, C): `SHOTS_SET=chain-chore-4` on the chain run takes
 * the cleared case's five pictures — the fixture's `cleared` and `cleared-engine` on B — into `docs/gates/chain-chore-4/`,
 * with the hold laid through the real act, its hand asked of the database, and both removed by id in the run's `finally`.
 */
const CC4_RUN = process.env.SHOTS_SET === "chain-chore-4";
if (CC4_RUN && !CHAIN_RUN) throw new Error("SHOTS_SET=chain-chore-4 is the chain run's: set SHOTS_CHAIN=1, on a database with the fixture's chain layer");
/**
 * W4 — A SET OF ITS OWN (the order §0.9; addendum 1, C, L): `SHOTS_SET=w4` on the chain run takes the duties policy's
 * nine pictures — A's Duties card (the Policy card since R2a), its policy page, the warning under permit and under forbid, the Overview's Seats
 * card, the case page's duties row (an issuer seat staged for Martin on B, the file named so), the invitation refused
 * by the policy, and Nadia's Desk and B's Offerings tab — into `docs/gates/w4/`.
 */
const W4_RUN = process.env.SHOTS_SET === "w4";
if (W4_RUN && !CHAIN_RUN) throw new Error("SHOTS_SET=w4 is the chain run's: set SHOTS_CHAIN=1, on a database with the fixture's chain layer");
/**
 * DESK CHORE 10 — A SET OF ITS OWN (the order §0.9): `SHOTS_SET=desk-chore-10` on the PLAIN fixture — Walkthrough
 * Ordinaries has no chain row there, the state the first picture wants — takes three: a draft's publish page saying
 * why in place of its form, and the policy page and a revoke page each refusing a nine-character reason — into
 * `docs/gates/desk-chore-10/`.
 */
const DC10_RUN = process.env.SHOTS_SET === "desk-chore-10";
if (DC10_RUN && CHAIN_RUN) throw new Error("SHOTS_SET=desk-chore-10 is the plain fixture's: unset SHOTS_CHAIN — Walkthrough must have no chain row");
/**
 * R1a — A SET OF ITS OWN (the order's stop 9; addendum 1, O): `SHOTS_SET=r1a` on the PLAIN fixture takes four — the
 * console's home as Sam F., the gateway's card drawn from a FRESH status row the set plants for it (the gateway as
 * production should see it, the card quiet) and removed after; the Operators page; the New operator form; and the
 * combined case, ruling 3.2's proof — Martin's desk with the profile block open and *Console* in it, Martin seated on
 * the run's own database for that one picture and unseated after it, and again in the run's finally — into
 * `docs/gates/r1a/`.
 */
const R1A_RUN = process.env.SHOTS_SET === "r1a";
if (R1A_RUN && CHAIN_RUN) throw new Error("SHOTS_SET=r1a is the plain fixture's: unset SHOTS_CHAIN — the console's pictures want no chain layer");
/**
 * R1b — A SET OF ITS OWN (the order's stop 8; addendum 1, P): `SHOTS_SET=r1b` on the PLAIN fixture takes five, as Sam
 * F. — the console's home with its three cards, the gateway fresh (r1b-01); the gateway card in both MISMATCH forms,
 * two instances planted so both stand in one frame (r1b-02); the Operators register under *without an owner*, an
 * ownerless operator planted for it (r1b-03); Halford Demo's page in the console (r1b-04); and the jobs page under
 * *awaiting a mediator*, a held case's yield planted beside a decided case's yield and its decision (r1b-05). Every
 * plant is taken back after its picture, and again in the run's finally, into `docs/gates/r1b/`. R1a's set stays as
 * history, not re-run (addendum 1, P): its home tiles and its button's verb are R1b's words now.
 */
const R1B_RUN = process.env.SHOTS_SET === "r1b";
if (R1B_RUN && CHAIN_RUN) throw new Error("SHOTS_SET=r1b is the plain fixture's: unset SHOTS_CHAIN — the console's pictures plant their own chain rows");
/**
 * R1c — A SET OF ITS OWN (the order's stop 10): `SHOTS_SET=r1c` on the PLAIN fixture takes six, as Sam F. — the jobs
 * page with Subject and State on Halford Demo's planted world: a tokenize done, a tokenize failed with its retry's
 * clock, and a held case and a decided case on real settlements and hands (r1c-01; addendum 1, A); Halford Demo's page with the Issuer column
 * (r1c-02); custody, an issuer account registered and one not and asset B under the platform's seat planted for it
 * (r1c-03); the seats, a colleague's seat granted and revoked planted beside Sam's (r1c-04); the invite form (r1c-05);
 * and the invitations page with one pending, planted (r1c-06). Every plant taken back after its picture, at the run's
 * start and in its finally, into `docs/gates/r1c/`. R1b's set stays as history, not re-run, as R1a's does: its r1b-04
 * reads the issuers' gap R1c retired, and its r1b-05 stands jobs on no settlement, which the hands' predicate reads
 * otherwise — the hands are planted here, in R1c's own jobs picture (addendum 1, A).
 */
const R1C_RUN = process.env.SHOTS_SET === "r1c";
if (R1C_RUN && CHAIN_RUN) throw new Error("SHOTS_SET=r1c is the plain fixture's: unset SHOTS_CHAIN — the console's pictures plant their own chain rows");
/**
 * CONSOLE CHORE 1 — A SET OF ITS OWN (the order's stop 9): `SHOTS_SET=console-chore-1` on the PLAIN fixture takes seven,
 * as Sam F., with R1c's plants reused (rule 9) — the jobs page as it opens with one subject needing a person (cc1-01),
 * every subject (cc1-02), one subject opened (cc1-03) and every job at twenty-five (cc1-04) over r1c-01's world;
 * custody over r1c-03's (cc1-05); the seats over r1c-04's colleague (cc1-06); the invitations with r1c-06's one pending
 * (cc1-07). Every plant taken back after its last picture, at the run's start and in its finally, into
 * `docs/gates/console-chore-1/`. R1c's set stays as history, not re-run.
 */
const CC1_RUN = process.env.SHOTS_SET === "console-chore-1";
if (CC1_RUN && CHAIN_RUN) throw new Error("SHOTS_SET=console-chore-1 is the plain fixture's: unset SHOTS_CHAIN — the console's pictures plant their own chain rows");
/**
 * CHAIN CHORE 5 — A SET OF ITS OWN (the order's stop 5 (b)): `SHOTS_SET=chain-chore-5` on the PLAIN fixture takes four, as
 * Sam F. — the jobs page with a stopped job and its two links (cc5-01), its retire page (cc5-02), the jobs page after
 * it is retired through that page, the banner and the row *retired* (cc5-03), and level three of a settlement whose
 * second stopped job was retried through its own page (cc5-04). Its own plants on Halford Demo's B, taken back after
 * the last picture, at the run's start and in its finally, into `docs/gates/chain-chore-5/`.
 */
const CC5_RUN = process.env.SHOTS_SET === "chain-chore-5";
if (CC5_RUN && CHAIN_RUN) throw new Error("SHOTS_SET=chain-chore-5 is the plain fixture's: unset SHOTS_CHAIN — the console's pictures plant their own chain rows");
/**
 * R2a — A SET OF ITS OWN (the order's stop 7 (b)): `SHOTS_SET=r2a` on the PLAIN fixture takes five, as Martin H. — the
 * Policy card's history, the top row in force (r2a-01); the policy page, the dial at conditions decide (r2a-02); the
 * Settlements tab with the conditions that held and the version (r2a-03); the cleared case's decision card naming the rules
 * (r2a-04); and the policy report (r2a-05). Its world planted on B in the namespace's unused group `0a2a` before the
 * first and taken back after the last, at the run's start and in its finally, into `docs/gates/r2a/`.
 */
const R2A_RUN = process.env.SHOTS_SET === "r2a";
if (R2A_RUN && CHAIN_RUN) throw new Error("SHOTS_SET=r2a is the plain fixture's: unset SHOTS_CHAIN — the set plants its own chain rows on B");
/**
 * R2b — A SET OF ITS OWN (the order's stop 6, as addendum 1, C keeps it): `SHOTS_SET=r2b` on the PLAIN fixture takes
 * three, as Martin H. — the policy page at level 3 (r2b-01); the case card affirmed by the agent (r2b-02); and the policy
 * report with *decided by an agent 1* (r2b-03). Its world planted on B in the namespace's unused group `0a2b` — B at
 * level 3, one of Tom's orders referred under it, and the agent's decision as `decideAsAgent` writes one: the rules'
 * second run, its verdict with the agent as author, the row, the hand, the event and the `mediate` job — before the
 * first and taken back after the last, at the run's start and in its finally, into `docs/gates/r2b/`.
 */
const R2B_RUN = process.env.SHOTS_SET === "r2b";
if (R2B_RUN && CHAIN_RUN) throw new Error("SHOTS_SET=r2b is the plain fixture's: unset SHOTS_CHAIN — the set plants its own chain rows on B");
const OUT = process.env.SHOTS_OUT
  ? path.resolve(process.env.SHOTS_OUT)
  : path.resolve(
      import.meta.dirname,
      "..",
      "..",
      "..",
      "docs",
      "gates",
      ...(CC3_RUN
        ? ["chain-chore-3"]
        : DC9_RUN
          ? ["desk-chore-9"]
          : CC4_RUN
            ? ["chain-chore-4"]
            : W4_RUN
              ? ["w4"]
              : DC10_RUN
                ? ["desk-chore-10"]
                : R1A_RUN
                  ? ["r1a"]
                  : R1B_RUN
                    ? ["r1b"]
                    : R1C_RUN
                      ? ["r1c"]
                      : CC1_RUN
                        ? ["console-chore-1"]
                        : CC5_RUN
                          ? ["chain-chore-5"]
                          : R2A_RUN
                            ? ["r2a"]
                            : R2B_RUN
                              ? ["r2b"]
                              : ["desk-chore-8c", ...(CHAIN_RUN ? ["chain"] : [])]),
    );
/** The chain run's pictures carry the database they were taken on, first. */
const PREFIX = CHAIN_RUN ? `${databaseName(process.env.MIGRATION_DATABASE_URL ?? "postgres://unset/unset")}-` : "";
const SHOWN = path.relative(path.resolve(import.meta.dirname, "..", "..", ".."), OUT);

/** C1a's refusal picture, which C1b re-took byte for byte. A drift is printed, not hidden. */
const REFUSAL_SUM_C1A = "c1e48592b2736cc65c9b403defa3361f547053bb3bc737abcef35cb024ffb1bc";

/**
 * A CARD'S ONE MEASURE, READ FROM ITS ONE HOME (desk chore 7, R-35; addendum 1,
 * A8): `cardClass` in `shared.tsx`, never retyped here (rule 15). Every reader
 * of it renders the constant whole, so a page whose markup carries
 * `class="<cardClass>"` shows a box at the measure — and the run counts the
 * pictures that do, rather than a person counting by eye.
 */
const CARD_CLASS = (() => {
  const shared = readFileSync(path.resolve(import.meta.dirname, "..", "src", "app", "o", "_components", "shared.tsx"), "utf8");
  const found = /^export const cardClass = "([^"]+)";$/m.exec(shared);
  assert(found, "shared.tsx exports no cardClass — the measure has moved, and this count with it");
  return found[1];
})();

/**
 * A RECORD LIST'S KEY COLUMN AT ITS DEFAULT, READ FROM ITS ONE HOME (desk chore
 * 8a, addendum 1, A3, §0.8): `RecordList`'s `<dt>` in `shared.tsx`, its
 * default width and the classes beside it — so the run counts the pictures
 * that show a record list at the default, `[record]`, rather than a person
 * counting by eye; `w-32` since this chore.
 */
const RECORD_CLASS = (() => {
  const shared = readFileSync(path.resolve(import.meta.dirname, "..", "src", "app", "o", "_components", "shared.tsx"), "utf8");
  const found = /<dt className=\{`\$\{keyWidth \?\? "(w-\d+)"\}([^`]*)`\}>/.exec(shared);
  assert(found, "shared.tsx's RecordList draws no default key width — the column has moved, and this count with it");
  return `${found[1]}${found[2]}`;
})();

const REFUSAL = ["You hold no seat here."];
/** The operator's own pages' one refusal (desk chore 1, §4.3), as the order has it. */
const OWNER_OR_ADMIN_ONLY = ["This page belongs to the operator's owner or an admin."];
/** The Desk's two headings (desk chore 3 §6): what awaits the person, then their cards. */
const AWAITING = "Awaiting you";
const SEATS_HEADING = "Your seats, by asset";
/** The Desk's queue lines (W3 §4.9, moved onto the Desk), as the brief has them. */
const NOTHING_WAITING = "nothing is waiting for you";
const INVITATIONS_PENDING = "seat invitations pending";
/** The fixture's W3 invitation on ABC's C (the order §4.14), on Ade's Desk: his invitation for Priya as auditor. */
const PRIYA_INVITED = /^Cinecity Fund units · priya@halford\.demo · auditor · invited by Ade O\. · age \d+ (d|h|min)$/;
const SENTENCE = "What you can do here is decided by the seats you hold, asset by asset — not by your login.";
/** The Settlements tab (C2; desk chore 8a, §3.1; one tab for its three readers since desk chore 8c): the card's lead, and an empty table's line. */
const LEAD = "A case referred to a person is theirs to affirm, refuse or hold from its page; a settlement raised by others awaits the operator's verdict there; the rest are the engine's.";
const EMPTY_QUEUE = "No settlements in this asset yet.";
/** The Settlements card's title and its aside — the order, and the open exceptions (W2's count, beside the queue since commit 7). */
const SETTLEMENTS_CARD = "Settlements";
const SETTLEMENTS_ASIDE = (open) => `oldest first · a case whose hold expired comes back to the top · open exceptions: ${open}`;
/** The four sentences C2 and C3 left for W2, retired (W2 decoy (l)): never in a page's source. */
const RETIRED = ["arrives with W2", "open until W2"];
/** An age is the page's own clock against the row's: matched, never typed. */
const AGE_ONLY = "age \\d+ (?:min|h|d)";
const AGE = `${AGE_ONLY} · not held`;
/** W1's grounds and holders, as the queue prints them. */
const REFERRED = "referred: the offering requires a mediator";
const W1_OFFERING = "Riverside Loan Notes — Series 2";
const W1_REASON = "this offering's regime requires a review of every subscription";
/** The Audit tab: its first heading — C3's read-only line retired with W2's hands — and an untokenised asset's one sentence. */
const CAP_TABLE = "Cap table";
const NOT_TOKENISED = "Not tokenised — nothing on chain to audit.";
/** The chain run's interpreter cursor, held on the scratch for the run — above every block the fixture's evidence names. */
const CURSOR = "2000";
/** A row's id as an exception's detail names it — the fixture's, matched, never typed. */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** A settlement's reference as the panels truncate it — the fixture's, matched, never typed. */
const REF = "0x[0-9a-f]{8}…[0-9a-f]{6}";
const TRANCHE = "Walkthrough Ordinaries — Tranche 1";
/** The fixture's one ruleset version, which Tranche 1 pins. */
const VERSION = "2026-09-29.1";
/**
 * A TABLE'S ROW AS `body`'S TEXT READS IT (desk chore 5, §3.4): one line, its
 * cells a tab apart — an empty last cell leaving nothing, as the line is trimmed.
 */
const ROW = (...cells) => cells.join("\t").trimEnd();
/** The Settlements table's head (desk chore 8a, §3.1): seven columns. */
const SETTLEMENTS_HEAD = ROW("Raised", "Settlement", "Tokens", "Amount", "Verdict", "Status", "Age");
/** An empty Settlements tab: the card, its aside with nothing open, the lead, the empty line — the demo's database holds no settlement. */
const SETTLEMENTS_EMPTY = [SETTLEMENTS_CARD, SETTLEMENTS_ASIDE("none"), LEAD, EMPTY_QUEUE];
/** The Offerings table's head: seven labels, the eighth column — a draft's Publish — unlabelled. */
const OFFERINGS_HEAD = ROW("Status", "Offering", "Marketplace", "Price", "Tokens", "Ruleset", "Mediator", "");
/** The Orders tab's head, and an offering's own page's, which has no Offering column. */
const ORDERS_HEAD = ROW("Placed", "Offering", "Investor", "Tokens", "Amount", "Status");
const OFFERING_ORDERS_HEAD = ROW("Placed", "Investor", "Tokens", "Amount", "Status");
// LIVE SINCE BEFORE W1: the Offerings table's row (desk chore 5) — the pill, the
// name, the venue, the price, the tokens, the pin, the requirement's third form.
const TRANCHE_ROW = ROW("live", TRANCHE, "Halford Demo", "£1.50", "1,000", VERSION, "not required (before W1)", "");
/** An offering's Terms card (desk chore 5, §3.6), as `body`'s text reads it: its title and stored word, then each row's key above its value. */
const TERMS = (status, price, tokens, ruleset, mediator) => [
  "Terms",
  status,
  "marketplace",
  "Halford Demo",
  "price",
  `${price} per token`,
  "tokens offered",
  tokens,
  "ruleset",
  ruleset,
  "mediator",
  mediator,
];
/** The fixture's one ruleset as the library labels it (C1a). */
const LABEL = "Halford Demo — professional investors in GB";
/**
 * THE ON CHAIN CARD (desk chore 7, §3.1), as `body`'s text reads it: its
 * title; its aside where it has one — the owner's *Tokenize*, the burst's own
 * word, the block it is as of; each row's key and its value; and *The
 * evidence ›* beneath them where the asset is on chain.
 */
const ON_CHAIN = (aside, rows, evidence = false) => ["On chain", ...(aside === null ? [] : [aside]), ...rows.flat(), ...(evidence ? ["The evidence ›"] : [])];
/** The card's one row where the asset is not on chain. */
const NOT_ON_CHAIN = [["chain asset", "not tokenised"]];
/**
 * THE ASSET'S TERMS CARD (desk chore 7, §3.3) — not an offering's, `TERMS` above — as `body`'s text reads it:
 * *denominated in* the asset's own currency; *rules*, each pinned version's
 * label and version on one line and what it applies to beneath; *units*, the
 * one sentence. Every fixture asset is in the default.
 */
const ASSET_TERMS = (rules, denominated = "GBP (£)") => ["Terms", "denominated in", denominated, "rules", ...rules, "units", "whole tokens — no fractions"];
/** A version the fixture's offering pins, as the *rules* row reads it. */
const RULE = (offerings) => [`${LABEL} version ${VERSION}`, `applies to ${offerings} — who may invest, and how much, on every subscription`];
const NONE_PINNED = ["none yet — pinned when an offering is published"];
const SIGN_OUT = "Sign out";

const A = "Walkthrough Ordinaries";
const A_LINE = "Walkthrough Holdings Ltd · ordinary shares · supply 5,000 · not yet tokenised";
const B = "Riverside Loan Notes";
const B_LINE = "Riverside Developments Ltd · loan notes · supply 1,000 · not yet tokenised";
const C = "Cinecity Fund units";
const C_LINE = "Cinecity Fund LP · fund units · supply 100,000 · not yet tokenised";

/**
 * THE SIDE MENU (desk chore 3 §1–§4), as `body`'s text reads it: the profile
 * block's summary — the operator above the person; its inside closed, so not
 * on the page, Sign out with it — then *Desk*, its count after it above zero,
 * then the sections, their labels in the capitals the design draws
 * (`innerText` reads the text-transform). The chain run's B holds two
 * referred cases awaiting a person (the fixture's hold-expired and referred),
 * so B's mediators — Martin and Priya — read the count.
 */
const desk = (n = 0) => (n > 0 ? `Desk · ${n}` : "Desk");
/**
 * THE OWNER'S TREE (desk chore 4 §1): under ISSUANCE, *Legal entities*, each
 * entity by name with its assets by name beneath it, then *Rulesets*; under
 * MARKETPLACES, *Marketplaces* and *Invitations*. Halford's two entities,
 * Riverside before Walkthrough; ABC's one.
 */
const RIVERSIDE = "Riverside Developments Ltd";
const WALKTHROUGH = "Walkthrough Holdings Ltd";
const CINECITY = "Cinecity Fund LP";
const HALFORD_TREE = ["Legal entities", RIVERSIDE, B, WALKTHROUGH, A, "Rulesets"];
const ABC_TREE = ["Legal entities", CINECITY, C, "Rulesets"];
const OWNER_MENU = (tree, n = 0) => [desk(n), "ISSUANCE", ...tree, "MARKETPLACES", "Marketplaces", "Invitations"];
const SEAT_MENU = (n, ...assets) => [desk(n), "YOUR ASSETS", ...assets];
const MARTIN_AT_HALFORD = (n = 0) => ["Halford Demo Ltd", "Martin H.", ...OWNER_MENU(HALFORD_TREE, n)];
const PRIYA_AT_HALFORD = (n = 0) => ["Halford Demo Ltd", "Priya S.", ...SEAT_MENU(n, A, B)];
const TOM_AT_HALFORD = ["Halford Demo Ltd", "Tom R.", ...SEAT_MENU(0, A)];
/** Tom's menu while the chain run's staged auditor's seat on B stands (desk chore 8c, A4). */
const TOM_AT_HALFORD_B = ["Halford Demo Ltd", "Tom R.", ...SEAT_MENU(0, A, B)];const PRIYA_AT_ABC = ["ABC Fintech Ltd", "Priya S.", ...SEAT_MENU(0, C)];
const ADE_AT_ABC = ["ABC Fintech Ltd", "Ade O.", ...OWNER_MENU(ABC_TREE)];
/** The owner's crumb above an asset (desk chore 4): its ancestors on one line, every step a link. */
const CRUMB = (...steps) => ["Legal entities", ...steps].join(" › ");
/**
 * THE SIX TABS BY STANDING (desk chore 4 §3; desk chore 8c, §3; desk chore 9,
 * §0.4), as the strip of links and ghosts reads: Overview for anyone;
 * Offerings and Orders the issuer seat's or the operator's; Holders the
 * operator's, the issuer seat's or the auditor seat's; Settlements the
 * operator's, a mediator's or an auditor's — one tab for its three readers,
 * Mediate gone into it; Audit by its seat — each ghost saying why, in ruling
 * 9.3's words. Every ghost stands: the toggle is gone, and no picture asks for
 * `?ghosts=hidden` (desk chore 5, addendum 3). Nobody the shots sign in holds
 * an issuer's seat alone, so no picture draws the Settlements ghost (`owner,
 * mediator or auditor`); the words table pins it.
 */
const ISSUER_GHOSTS = ["Offerings · issuer or admin", "Orders · issuer or admin"];
/**
 * HOLDERS, LIVE OR A GHOST (desk chore 9): live, it carries the holders at the
 * cursor — B's one, Tom, on the chain run, where B is on chain and the cursor
 * is held; no count on an asset with no register (addendum 1, A).
 */
const HOLDERS_ON_B = CHAIN_RUN ? "Holders · 1" : "Holders";
const HOLDERS_GHOST = "Holders · issuer, auditor or admin";
/**
 * THE OPERATOR'S FIVE, A LIVE LIST TAB CARRYING ITS COUNT (desk chore 5,
 * §3.7) — the fixture's numbers at the run's state, read off its rows by SQL
 * when this was written: A holds Tranche 1 and no orders on either layer; B
 * none on the platform layer, and on the chain layer the draft tranche and
 * W1's offering with Tom's six orders; C none. A ghost carries no count.
 */
const OWNER_TABS = (offerings, orders, holders = "Holders") => ["Overview", `Offerings · ${offerings}`, `Orders · ${orders}`, holders, "Settlements"];
const TABS = {
  priyaOnB: ["Overview", ...ISSUER_GHOSTS, HOLDERS_ON_B, "Settlements", "Audit"],
  priyaOnA: ["Overview", ...ISSUER_GHOSTS, HOLDERS_GHOST, "Settlements", "Audit · no seat"],
  tomOnA: ["Overview", ...ISSUER_GHOSTS, "Holders", "Settlements", "Audit"],
  // DESK CHORE 8c (addendum 1, A4): the auditor's seat the chain run stages for Tom on B, for dc8-13 and dc8-14.
  tomOnB: ["Overview", ...ISSUER_GHOSTS, HOLDERS_ON_B, "Settlements", "Audit"],
  martinOnA: [...OWNER_TABS(1, 0), "Audit · no seat"],
  martinOnB: [...(CHAIN_RUN ? OWNER_TABS(2, 6, HOLDERS_ON_B) : OWNER_TABS(0, 0)), "Audit · no seat"],
  adeOnC: [...OWNER_TABS(0, 0), "Audit · no seat"],
};
/** The Desk's head, every reader's (desk chore 3 §5): its title and the charter's sentence. */
const DESK_HEAD = ["Desk", SENTENCE];
/** A's head as its owner reads it (desk chore 4): the menu, A's ancestors as its crumb, its name, its card line, the tabs — the seats on a page of their own since desk chore 6. */
const MARTIN_ON_A = () => [...MARTIN_AT_HALFORD(), CRUMB(WALKTHROUGH), A, A_LINE, ...TABS.martinOnA];
/** An entity's row on the list (desk chore 4 §2), as `body`'s text reads it: its name, kind, register, its assets counted, its status. */
const ENTITY_ROW = (name, registration) => [name, "company", `GB · ${registration}`, "Assets · 1", "unverified"];

const HALFORD_ONLY = ["Walkthrough Ordinaries", "Riverside Loan Notes", "Halford Demo"];
const ABC_ONLY = ["Cinecity", "ABC Fintech"];
const EVERY_NAME = [...HALFORD_ONLY, ...ABC_ONLY];
/**
 * PRIYA STANDS IN BOTH OPERATORS, so from desk chore 3 her profile block names
 * the other on every page — a switch to her own other desk, not the other
 * operator's data (§4). What must never reach her page's source is the other
 * operator's ASSETS.
 */
const HALFORD_ASSETS = ["Walkthrough Ordinaries", "Riverside Loan Notes"];
const ABC_ASSETS = ["Cinecity"];
// A chooser lists operators and venues, never assets.
const ASSET_NAMES = ["Walkthrough", "Riverside", "Cinecity"];

/** A text to match exactly inside a RegExp beside the fixture's matched values. */
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * DESK CHORE 6 — THE SEATS (the brief §3; the order §0.9): the strip's
 * constants become the Seats card's rows and the seats page's.
 *
 * THE OVERVIEW'S SEATS CARD, as `body`'s text reads it: its title, its link
 * by standing, then a row per person — a table no column labels, so no head
 * (§0.1) — the person, *· you* on the reader's own, and their roles in the
 * roles' order. The fixture's seats, the earliest grant first.
 */
const SEATS_CARD = (link, ...rows) => ["Seats", link, ...rows];
const SEATS_A_MARTIN = SEATS_CARD("Manage seats", ROW("Martin H. · you", "issuer · mediator"), ROW("Priya S.", "mediator"), ROW("Tom R.", "auditor"));
const SEATS_A_TOM = SEATS_CARD("All seats", ROW("Martin H.", "issuer · mediator"), ROW("Priya S.", "mediator"), ROW("Tom R. · you", "auditor"));
const SEATS_B_PRIYA = SEATS_CARD("All seats", ROW("Martin H.", "mediator"), ROW("Priya S. · you", "mediator · auditor"));
const SEATS_B_MARTIN = SEATS_CARD("Manage seats", ROW("Martin H. · you", "mediator"), ROW("Priya S.", "mediator · auditor"));
const SEATS_C_ADE = SEATS_CARD("Manage seats", ROW("Priya S.", "mediator"));
/**
 * THE SEATS PAGE (§3.3): *Seats on ⟨the asset⟩* and its sentence, then each
 * table in its card — its title, its head, its rows, the act column a holder
 * of the operator's *revoke* or *withdraw* and empty for a seat. The invite
 * card gives its title and its button — an input and a `<select>` give
 * `innerText` no line; the role's three choices are the page test's to pin,
 * from the markup — and its helper.
 */
const SEATS_ON = (asset) => `Seats on ${asset}`;
const SEATS_SENTENCE = "Granted and revoked by the operator's owner or an admin; every change keeps who, when and why.";
const LIVE_HEAD = ROW("Person", "Role", "Granted", "");
const INVITATIONS_HEAD = ROW("Address", "Role", "State", "When", "");
const REVOKED_HEAD = ROW("Person", "Role", "Revoked", "Reason");
const INVITE_CARD = [
  "Invite to a seat",
  "Invite",
  "The link is shown once to you, here, and sent by hand — no e-mail in M3. A pending invitation runs seven days.",
];
/** The invite card with the invite form's answer beneath the form that was filled (desk chore 8a, addendum 1, A2). */
const INVITE_CARD_ANSWERED = (answer) => [INVITE_CARD[0], INVITE_CARD[1], answer, ...INVITE_CARD.slice(2)];
/** The fixture's live seats on each asset, the earliest grant first; `act` is the owner's *revoke*, nothing for a seat. */
const LIVE_A = (act = "") => [
  ROW("Martin H. · martin@halford.demo", "issuer", "by Martin H. · 29 Sep 2026, 09:30 UTC", act),
  ROW("Martin H. · martin@halford.demo", "mediator", "by Martin H. · 29 Sep 2026, 09:31 UTC", act),
  ROW("Priya S. · priya@halford.demo", "mediator", "by Martin H. · 29 Sep 2026, 09:33 UTC", act),
  ROW("Tom R. · tom@halford.demo", "auditor", "by Martin H. · 29 Sep 2026, 09:37 UTC", act),
];
const LIVE_B = (act = "") => [
  ROW("Martin H. · martin@halford.demo", "mediator", "by Martin H. · 29 Sep 2026, 09:32 UTC", act),
  ROW("Priya S. · priya@halford.demo", "mediator", "by Martin H. · 29 Sep 2026, 09:34 UTC", act),
  ROW("Priya S. · priya@halford.demo", "auditor", "by Martin H. · 29 Sep 2026, 09:35 UTC", act),
];
const LIVE_C = (act = "") => [ROW("Priya S. · priya@halford.demo", "mediator", "by Ade O. · 29 Sep 2026, 09:36 UTC", act)];
/**
 * C'S RECORDS, THE FIXTURE'S (the order §0.9), read off its rows: Ade's
 * invitation for Priya as auditor, invited at 09:50 and pending — its expiry
 * the fixture's `now() + 7 days`, refreshed on every plant, so *expires in 7
 * days* on a run just after one; matched from 1 to 7, never typed — and
 * Tom's auditor seat, revoked by Ade at 09:49, "engagement ended".
 */
const PENDING_C = (act = "") =>
  new RegExp(
    `^${literal("priya@halford.demo\tauditor\tpending · invited by Ade O. · expires in ")}[1-7] days?${literal(`\t29 Sep 2026, 09:50 UTC${act ? `\t${act}` : ""}`)}$`,
  );
const REVOKED_C = ROW("Tom R. · tom@halford.demo", "auditor", "by Ade O. · 29 Sep 2026, 09:49 UTC", '"engagement ended"');

/**
 * A SEATS PAGE'S ROW'S ACT (desk chore 6): the row found by its cells' words
 * in the markup — exactly one — and the address its *revoke* or *withdraw*
 * leads to, beneath the seats page. Learned, never typed.
 */
function rowAct(html, cells, act, where) {
  const rows = html
    .split("<tr")
    .map((row) => row.split("</tr>")[0])
    .filter((row) => cells.every((cell) => row.includes(`>${cell}<`)));
  assert(rows.length === 1, `${where}: ${rows.length} rows carry ${JSON.stringify(cells)}, expected one`);
  const href = new RegExp(`href="([^"]*/seats/(?:invitations/)?[0-9a-f-]{36}/${act})"`).exec(rows[0])?.[1];
  assert(href !== undefined, `${where}: the row ${JSON.stringify(cells)} carries no ${act} link`);
  return href;
}

/**
 * AN ASSET NOBODY HOLDS A SEAT ON (dc6-09; addendum 1, A7): planted for its
 * one picture, in the fixture's id namespace, beneath Halford's Walkthrough
 * Holdings — the operator found by its slug and the entity by its name,
 * never typed — and deleted as soon as the picture is taken, its absence
 * then checked BROADER THAN THE DELETE (rule 10): no asset by its id or by
 * its name, under any operator. Nothing permanent in the fixture for a
 * picture. The run plants it, so its id is the run's own to know.
 */
const QUIET = { id: "de5cf1a7-0005-4000-8000-00000000000d", name: "Walkthrough Revenue Share", instrument: "revenue_share", supply: "300" };
const QUIET_LINE = `${WALKTHROUGH} · revenue share · supply 300 · not yet tokenised`;

/** One connection as the migration role — the fixture's own — for the plant and its removal; closed whatever happens. */
async function withDatabase(work) {
  const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function plantQuiet() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(
      `select t.id as tenant_id, e.id as entity_id
         from tenants t join legal_entities e on e.tenant_id = t.id
        where t.slug = 'halford-demo' and e.legal_name = $1`,
      [WALKTHROUGH],
    );
    assert(rows.length === 1, `no single ${WALKTHROUGH} at halford-demo to plant ${QUIET.name} beneath — is the fixture planted?`);
    await client.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values ($1, $2, $3, $4, $5, $6)`,
      [QUIET.id, rows[0].tenant_id, rows[0].entity_id, QUIET.name, QUIET.instrument, QUIET.supply],
    );
    // W4 (addendum 1, A): its v1, as every planted asset carries — `permit`, the platform's.
    await plantDefaultPolicy(client, { tenantId: rows[0].tenant_id, assetId: QUIET.id, reason: FIXTURE_DEFAULT_REASON });
  });
  log(`planted ${QUIET.name} beneath ${WALKTHROUGH}, for its one picture`);
}

/** Deletes the planted asset by its id, then asks for it by its id OR its name — broader than the delete. Returns the rows the delete took. */
async function unplantQuiet() {
  return withDatabase(async (client) => {
    // ITS POLICY FIRST (W4, 0064): a policy names its asset.
    await client.query(`delete from asset_policies where asset_id = $1`, [QUIET.id]);
    const { rowCount } = await client.query(`delete from assets where id = $1`, [QUIET.id]);
    const { rows } = await client.query(`select id from assets where id = $1 or lower(name) = lower($2)`, [QUIET.id, QUIET.name]);
    assert(rows.length === 0, `${QUIET.name} outlived its picture: ${rows.length} asset(s) by its id or its name`);
    return rowCount ?? 0;
  });
}

/**
 * C IN FLIGHT, FOR ITS ONE PICTURE (desk chore 7, dc7-06): a chain row for
 * Cinecity Fund units with no on-chain id — a burst between the gateway taking
 * the job and `create_asset` confirming: the columns `reconcile.rs` inserts
 * when it takes the job, at the state its update leaves while `create_asset`
 * is unconfirmed — in the fixture's id namespace, and deleted as soon as the picture is
 * taken, its absence then checked BROADER THAN THE DELETE (rule 10): by its
 * id, its code and its asset. Its id is in the fixture's chain-asset group
 * (`0010`, where B's row is `01`), as QUIET's is in the assets' (rule 27). No
 * on-chain id, so nothing a gateway could read (R-6), and nothing the
 * fixture's guard would call foreign.
 */
const IN_FLIGHT = { id: "de5cf1a7-0010-4000-8000-0000000000c7", code: "DC7INFLIGHT", state: "creating" };

async function plantInFlight() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(
      `select a.tenant_id, a.id, a.total_supply::text as supply
         from assets a join tenants t on t.id = a.tenant_id
        where t.slug = 'abc-fintech' and a.name = $1`,
      [C],
    );
    assert(rows.length === 1, `no single ${C} at abc-fintech to put in flight — is the fixture planted?`);
    await client.query(
      `insert into chain_assets (id, tenant_id, asset_id, code, decimals, supply, burst_state) values ($1, $2, $3, $4, 0, $5, $6)`,
      [IN_FLIGHT.id, rows[0].tenant_id, rows[0].id, IN_FLIGHT.code, rows[0].supply, IN_FLIGHT.state],
    );
  });
  log(`planted ${C} in flight — a chain row, ${IN_FLIGHT.state}, no id — for its one picture`);
}

/** Deletes the chain row planted on C by its id, then asks for one by its id, its code OR its asset — broader than the delete. Returns the rows the delete took. */
async function unplantInFlight() {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(`delete from chain_assets where id = $1`, [IN_FLIGHT.id]);
    const { rows } = await client.query(
      `select ca.id from chain_assets ca join assets a on a.id = ca.asset_id where ca.id = $1 or ca.code = $2 or a.name = $3`,
      [IN_FLIGHT.id, IN_FLIGHT.code, C],
    );
    assert(rows.length === 0, `the chain row planted on ${C} outlived its picture: ${rows.length} row(s) by its id, its code or its asset`);
    return rowCount ?? 0;
  });
}

// One address nobody has used: the stranger of C1b's click 7.
const STRANGER = `stranger-${randomUUID().slice(0, 6)}@halford.demo`;
// One address an invitation is minted to in the run (desk chore 4): nobody's, so nothing is redeemed.
const MINTED = `invitee-${randomUUID().slice(0, 6)}@halford.demo`;
// One address a seat invitation is minted to in the run (desk chore 6): nobody's — and withdrawn through its own page once photographed.
const MINTED_SEAT = `seat-${randomUUID().slice(0, 6)}@halford.demo`;
const ENDED = "photographed by the shots; nobody holds this address";

/**
 * THE IDS, LEARNED FROM THE DESK. Filled by the `learn` hooks on Priya's two
 * desks before any asset page is opened; a shot's `path` is a function of
 * them, so a run that failed to learn an id fails naming the card, not the
 * route.
 */
const ID = {
  A: null,
  B: null,
  C: null,
  caseReferred: null,
  caseAffirmed: null,
  caseRefused: null,
  // Desk chore 1: an offering's orders page and one order's, learned from their links.
  offeringA: null,
  offeringB: null,
  orderB: null,
  // Desk chore 5: B's draft tranche, learned from its Publish link.
  draftB: null,
  // Desk chore 4: an entity's page, learned from the entities list's link.
  walkthrough: null,
  // Desk chore 6: the act pages, each learned from its row's link on a seats page.
  withdrawC: null,
  revokePriyaB: null,
  withdrawMinted: null,
  // Desk chore 10: the pictures' draft on Walkthrough, made through its form before dc10-01.
  dc10Draft: null,
};
const at = (slug, which) => () => {
  assert(ID[which] !== null, `the id of ${which} was not learned from a desk's card before its page was opened`);
  return `/o/${slug}/assets/${ID[which]}`;
};

/** A cell's text as the body reads it: the tags gone, React's entities written back. */
const cellText = (html) => html.replace(/<[^>]+>/g, "").replaceAll("&amp;", "&").replaceAll("&#x27;", "'").replaceAll("&quot;", '"').trim();
/**
 * A case's id, learned from the Settlements table's row whose cells match — its
 * Settlement cell the link to the case's own page (desk chore 8a, §3.1) —
 * never typed. A row reads as the body reads one: its cells by tabs.
 */
function learnCase(html, row, where) {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((match) => ({
      line: [...match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => cellText(cell[1])).join("\t"),
      href: /href="([^"]*\/cases\/[0-9a-f-]{36})"/.exec(match[1])?.[1] ?? null,
    }))
    .filter((candidate) => candidate.href !== null);
  const found = rows.find((candidate) => row.test(candidate.line));
  assert(found, `${where}: no table row reads ${row} — the rows are ${JSON.stringify(rows.map((candidate) => candidate.line))}`);
  return found ? found.href.split("/cases/")[1] : null;
}
/** A case's own page, beneath its asset (desk chore 8a, §3.2). */
const atCase = (slug, which, key) => () => {
  assert(ID[key] !== null, `the case ${key} was not learned from a table row before its page was opened`);
  return `${at(slug, which)()}/cases/${ID[key]}`;
};
/** An act's own page, beneath its case (desk chore 8a, §3.2). */
const atAct = (slug, which, key, act) => () => `${atCase(slug, which, key)()}/${act}`;

/** The anchors on a page: href and text, the href read as a browser reads it. */
const anchorsOf = (html) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1].replaceAll("&amp;", "&"), m[2]]);

/**
 * A desk's cards are links and nothing else on a card is (click 8): the
 * anchors beneath *Your seats, by asset*, ALL of them, are one per card, to
 * this operator's asset route, with the card's title as the text. Returns the
 * ids by title. (From desk chore 3 the menu above lists a seat holder's assets
 * as links too, and the queue above the cards links its cases: neither is a
 * card's, so the read begins at the cards' own heading.)
 */
function learnCards(html, slug, titles, where) {
  const heading = html.indexOf(`>${SEATS_HEADING}<`);
  assert(heading >= 0, `${where}: no "${SEATS_HEADING}" heading above the cards`);
  const found = anchorsOf(html.slice(heading));
  const route = new RegExp(`^/o/${slug}/assets/([0-9a-f-]{36})$`);
  assert(
    found.length === titles.length && found.every(([href]) => route.test(href)),
    `${where}: the anchors are ${JSON.stringify(found)}, expected one per card to /o/${slug}/assets/<id> and nothing else`,
  );
  const ids = {};
  for (const [href, text] of found) {
    assert(titles.includes(text), `${where}: a card links "${text}", which is not a card here`);
    ids[text] = href.match(route)[1];
  }
  return ids;
}

/**
 * The people, in the order of the brief's checklist. `landing` is where sign-in
 * must put them (C1b's rule, kept as a check); `says` is `<main>`'s text, line
 * for line; `never` is what the page's SOURCE must not contain; `name` the
 * picture's file; `learn` reads something off the page for later shots.
 */
const PEOPLE = [
  {
    who: "priya",
    email: "priya@halford.demo",
    landing: { path: "/o", never: ASSET_NAMES },
    shots: [
      {
        name: "08-priya-halford-desk-cards-are-links",
        path: () => "/o/halford-demo/desk",
        status: 200,
        says: [...PRIYA_AT_HALFORD(), ...DESK_HEAD, AWAITING, NOTHING_WAITING, SEATS_HEADING, A, A_LINE, "mediator", B, B_LINE, "mediator · auditor"],
        never: ABC_ASSETS,
        learn: (html, where) => {
          const ids = learnCards(html, "halford-demo", [A, B], where);
          ID.A = ids[A];
          ID.B = ids[B];
        },
      },
      {
        name: "08b-priya-abc-desk-cards-are-links",
        path: () => "/o/abc-fintech/desk",
        status: 200,
        says: [...PRIYA_AT_ABC, ...DESK_HEAD, AWAITING, NOTHING_WAITING, SEATS_HEADING, C, C_LINE, "mediator"],
        never: HALFORD_ASSETS,
        learn: (html, where) => {
          ID.C = learnCards(html, "abc-fintech", [C], where)[C];
        },
      },
      // DESK CHORE 3 — THE PROFILE BLOCK, OPENED BY ITS SUMMARY as a person opens
      // it (§4): who she is, her role here, the operators she stands in — Halford
      // Demo before ABC Fintech, oldest first, this one ticked — and Sign out.
      {
        name: "dc3-02-priya-profile-open-two-operators",
        path: () => "/o/halford-demo/desk",
        status: 200,
        openProfile: true,
        says: [
          "Halford Demo Ltd",
          "Priya S.",
          "Priya S.",
          "priya@halford.demo",
          "mediator · auditor",
          "OPERATOR",
          "Halford Demo Ltd ✓",
          "mediator on 2 · auditor on 1",
          "ABC Fintech Ltd",
          "mediator on 1",
          SIGN_OUT,
          ...SEAT_MENU(0, A, B),
          ...DESK_HEAD,
          AWAITING,
          NOTHING_WAITING,
          SEATS_HEADING,
          A,
          A_LINE,
          "mediator",
          B,
          B_LINE,
          "mediator · auditor",
        ],
        anchorsInclude: [["/o/abc-fintech/desk", "ABC Fintech Ltd"]],
        never: ABC_ASSETS,
      },
      // DESK CHORE 6 — C'S SEATS PAGE AS A SEAT HOLDER READS IT (the brief's
      // dc6-04; was `w3-04-priya-asset-c-records`): her live seat, the
      // invitation pending — for her, as auditor — and Tom's revoked seat with
      // its reason: nothing is hidden. No crumb (she has no tree), no invite
      // form, and the act column empty: no form and no act's page in the source.
      {
        name: "dc6-04-priya-asset-c-seats-no-acts",
        path: () => `${at("abc-fintech", "C")()}/seats`,
        status: 200,
        says: [
          ...PRIYA_AT_ABC,
          SEATS_ON(C),
          SEATS_SENTENCE,
          "Live seats",
          LIVE_HEAD,
          ...LIVE_C(),
          "Invitations",
          INVITATIONS_HEAD,
          PENDING_C(),
          "Revoked seats",
          REVOKED_HEAD,
          REVOKED_C,
        ],
        never: [...HALFORD_ASSETS, "Breadcrumb", "Invite to a seat", 'name="act"', /\/seats\/[^"]*\/(?:revoke|withdraw)/],
      },
      // Click 1 — B's Settlements tab, by its link: since desk chore 4 every
      // page opens on Overview, and the issuer's tabs are ghosts saying why.
      // From C2 the tab is the queue, one tab for its three readers since desk
      // chore 8c (was `01-priya-asset-b-mediate`): B holds no settlement on the
      // demo's database.
      {
        name: "01-priya-asset-b-settlements",
        path: () => `${at("halford-demo", "B")()}?tab=settlements`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(),
          B,
          B_LINE,
          ...TABS.priyaOnB,
          ...SETTLEMENTS_EMPTY,
        ],
        never: [...ABC_ASSETS, ...RETIRED],
      },
      // DESK CHORE 4 — PRIYA'S ENTITY-LESS VIEW (the order §8): a seat holder's
      // menu with no tree and her page with no crumb — her way in is YOUR
      // ASSETS — opening on B's Overview: the tabs by her standing, and Rulesets
      // in use, none on the demo's database, where B has no live offering.
      // DESK CHORE 6 (was `dc4-08-priya-asset-b-overview-entity-less`): the
      // brief's dc6-02 — the Seats card as a seat holder reads it, her own row
      // *· you* and *All seats* to the same page.
      // DESK CHORE 7 (was `dc6-02-priya-asset-b-overview-all-seats`): the
      // brief's dc7-08 — the Terms card with nothing pinned, B's one offering a
      // draft; in the right cell the On chain card, B not on chain on the
      // demo's database and a seat offered no Tokenize.
      {
        name: "dc7-08-priya-asset-b-overview-terms-none-pinned",
        path: at("halford-demo", "B"),
        status: 200,
        says: [...PRIYA_AT_HALFORD(), B, B_LINE, ...TABS.priyaOnB, ...SEATS_B_PRIYA, ...ON_CHAIN(null, NOT_ON_CHAIN), ...ASSET_TERMS(NONE_PINNED)],
        never: [...ABC_ASSETS, "Legal entities", "Breadcrumb", 'name="tokenizeAssetId"', "Manage seats", "/tokenize"],
        learn: (html, where) => {
          const href = `${at("halford-demo", "B")()}/seats`;
          assert(anchorsOf(html).some(([h, t]) => h === href && t === "All seats"), `${where}: no link "All seats" to ${href}`);
        },
      },
      // Click 2 — Audit by its link. (Its two toggle pictures, the ghosts hidden
      // and shown again, went with the toggle — desk chore 5, addendum 3.)
      {
        name: "02-priya-asset-b-audit",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(),
          B,
          B_LINE,
          ...TABS.priyaOnB,
          CAP_TABLE,
          NOT_TOKENISED,
        ],
        never: [...ABC_ASSETS, ...RETIRED],
      },
      // Click 3 — A: mediator only; the issuer's and Audit ghosts. From C2 the
      // tab is A's queue, by its link — empty on the platform layer, which
      // holds no settlement: Priya mediates A (the fixture's seats since C1a).
      // Desk chore 8c: the one Settlements tab (was `03-priya-asset-a-mediate`).
      {
        name: "03-priya-asset-a-settlements",
        path: () => `${at("halford-demo", "A")()}?tab=settlements`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(),
          A,
          A_LINE,
          ...TABS.priyaOnA,
          ...SETTLEMENTS_EMPTY,
        ],
        // Her menu lists B by name, so "Riverside" alone is on every page of hers; B's card line is not on A's.
        never: [...ABC_ASSETS, "Riverside Developments"],
      },
    ],
  },
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      // DESK CHORE 4 — THE OWNER'S DESK WITH THE TREE IN THE MENU (the order
      // §8; was `dc3-01-martin-desk-queue-and-cards`): Legal entities, each
      // entity with its asset beneath it, Rulesets; Marketplaces and
      // Invitations. On the page what awaits him — nothing, on the platform
      // layer; a settlement raised by others would be a row of the one list
      // since desk chore 8c — no seat invitation pending at Halford, then his
      // cards.
      // DESK CHORE 5 (was `dc4-01-martin-desk-tree`): the brief's dc5-09, the Desk at the column's one width.
      {
        name: "dc5-09-martin-desk-width",
        path: () => "/o/halford-demo/desk",
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          ...DESK_HEAD,
          AWAITING,
          NOTHING_WAITING,
          INVITATIONS_PENDING,
          "none",
          SEATS_HEADING,
          A,
          A_LINE,
          "issuer · mediator",
          B,
          B_LINE,
          "mediator",
        ],
        never: ABC_ONLY,
        anchorsInclude: [
          ["/o/halford-demo/entities", "Legal entities"],
          ["/o/halford-demo/rulesets", "Rulesets"],
          ["/o/halford-demo/marketplaces", "Marketplaces"],
          ["/o/halford-demo/invitations", "Invitations"],
        ],
      },
      // The legal entities, the tree's first page (was the issuance page's
      // first section): each entity a row and a link, New legal entity in the
      // head, no form on the page — Legal entities the menu's current word.
      // DESK CHORE 5 (was `dc4-02-martin-entities`): the brief's dc5-08, each verification the one pill.
      {
        name: "dc5-08-martin-entities-pills",
        path: () => "/o/halford-demo/entities",
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          "Legal entities",
          "New legal entity",
          ...ENTITY_ROW(RIVERSIDE, "DESK0002"),
          ...ENTITY_ROW(WALKTHROUGH, "DESK0001"),
        ],
        // THE PAGE ITSELF IS THE MENU'S WORD IN TEXT (desk chore 4 §1): marked as the page, never a link to itself.
        htmlIncludes: ['<span aria-current="page"'],
        never: [...ABC_ONLY, "Breadcrumb", "Record legal entity"],
        anchorsInclude: [["/o/halford-demo/entities/new", "New legal entity"]],
        learn: (html, where) => {
          const row = anchorsOf(html).find(([href, text]) => text === WALKTHROUGH && /^\/o\/halford-demo\/entities\/[0-9a-f-]{36}$/.test(href));
          assert(row, `${where}: ${WALKTHROUGH} is not a link to its page`);
          ID.walkthrough = row[0].split("/").pop();
        },
      },
      // An entity with its cards (the order §8): Legal entities its crumb, its
      // facts beneath its name, New asset in its head; A as the Desk's card,
      // and its three children counted, each a link to the asset's tab.
      {
        name: "dc4-03-martin-entity-walkthrough-cards",
        path: () => {
          assert(ID.walkthrough !== null, `${WALKTHROUGH}'s id was not learned from the entities list before its page was opened`);
          return `/o/halford-demo/entities/${ID.walkthrough}`;
        },
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          "Legal entities",
          WALKTHROUGH,
          "New asset",
          "company · GB · DESK0001 · unverified",
          A,
          A_LINE,
          "Offerings · 1",
          "Orders · 0",
          "Settlements awaiting · 0",
        ],
        never: [...ABC_ONLY, B_LINE],
        htmlIncludes: ['href="/o/halford-demo/entities" aria-current="true"'],
        // THE CARD'S THREE COUNTS, each a link to the asset's tab — A's id learned from Priya's Desk, never typed.
        learn: (html, where) => {
          for (const [tab, text] of [["offerings", "Offerings · 1"], ["orders", "Orders · 0"], ["settlements", "Settlements awaiting · 0"]]) {
            const href = `${at("halford-demo", "A")()}?tab=${tab}`;
            assert(anchorsOf(html).some(([h, t]) => h === href && t === text), `${where}: no link "${text}" to ${href}`);
          }
        },
      },
      // A's Overview (the order §8; was `dc3-05-martin-asset-a-issuance-marked`):
      // its ancestors as its crumb, Legal entities and Walkthrough bold in the
      // menu; the six tabs by his standing; Tokenize, the whole supply shown —
      // A not tokenised on the platform layer, so no panel — and Rulesets in
      // use, a link to the version's entry.
      // DESK CHORE 6 (was `dc4-04-martin-asset-a-overview-rulesets-in-use`):
      // the brief's dc6-01 — the row of two, the SEATS CARD on the left (his
      // own row *· you*, *Manage seats* to the seats page) and Tokenize on the
      // right; no seat's form left on the page.
      // DESK CHORE 7 (was `dc6-01-martin-asset-a-overview-seats-card`): the
      // brief's dc7-04 — A not on chain: the On chain card's one row and, in
      // its head, *Tokenize*, a link to the act's own page; the Terms card
      // beneath the row, the fixture's one pin a link to its entry in the
      // library. No form on the Overview.
      {
        name: "dc7-04-martin-asset-a-overview-not-tokenised",
        path: at("halford-demo", "A"),
        status: 200,
        says: [...MARTIN_ON_A(), ...SEATS_A_MARTIN, ...ON_CHAIN("Tokenize", NOT_ON_CHAIN), ...ASSET_TERMS(RULE(TRANCHE))],
        htmlIncludes: ['href="/o/halford-demo/entities" aria-current="true"'],
        anchorsInclude: [[`/o/halford-demo/rulesets#${VERSION}`, LABEL]],
        never: [...ABC_ONLY, "/issuance", 'name="tokenizeAssetId"', /name="act" value="(?:invite|withdraw|revoke)"/],
        learn: (html, where) => {
          const asset = at("halford-demo", "A")();
          assert(anchorsOf(html).some(([h, t]) => h === `${asset}/seats` && t === "Manage seats"), `${where}: no link "Manage seats" to ${asset}/seats`);
          assert(anchorsOf(html).some(([h, t]) => h === `${asset}/tokenize` && t === "Tokenize"), `${where}: no link "Tokenize" to ${asset}/tokenize`);
        },
      },
      // A's Offerings tab, A TABLE (desk chore 5; was `dc4-05-martin-asset-a-offerings`,
      // the brief's dc5-01): the card, New offering in its head, the table's
      // head and Tranche 1's row — live, its name a link to its page beneath
      // the asset — and no form on the tab.
      {
        name: "dc5-01-martin-asset-a-offerings-table",
        path: () => `${at("halford-demo", "A")()}?tab=offerings`,
        status: 200,
        says: [...MARTIN_ON_A(), "Offerings", "New offering", OFFERINGS_HEAD, TRANCHE_ROW],
        never: [...ABC_ONLY, "/issuance"],
        // …and Tranche 1, live, a link to its orders beneath its asset: its id learned here, never typed.
        learn: (html, where) => {
          const link = anchorsOf(html).find(([, text]) => text === TRANCHE);
          assert(link, `${where}: Tranche 1's name is not a link to its orders`);
          ID.offeringA = link[0].match(/^\/o\/halford-demo\/assets\/[0-9a-f-]{36}\/offerings\/([0-9a-f-]{36})$/)?.[1] ?? null;
          assert(ID.offeringA !== null, `${where}: Tranche 1's link is ${link[0]}, not its orders beneath the asset`);
        },
      },
      // C2 click 2 — A's Settlements tab (was `11-martin-asset-a-mediate-queue`;
      // one tab since desk chore 8c): the order, and an empty queue on the
      // platform layer (the case files are the chain run's, and the 25-token
      // case under INVEST the founder's walkthrough's).
      {
        name: "11-martin-asset-a-settlements",
        path: () => `${at("halford-demo", "A")()}?tab=settlements`,
        status: 200,
        // HIS HEAD SINCE DESK CHORE 6: the asset's and its tabs — the seats and their acts are the seats page's.
        says: [...MARTIN_ON_A(), ...SETTLEMENTS_EMPTY],
        never: [...ABC_ONLY, "Settling"],
      },
      // Click 5 — the three refusals, in one session. AT HALFORD'S ADDRESS MARTIN
      // HAS STANDING (W3): the sentence under the shell's menu — an asset that is
      // nobody's here is still nothing of anyone's; his menu names his own tree,
      // so what must not leak is ABC's. At ABC's he has none: the sentence bare,
      // C1a's picture.
      {
        name: "05a-martin-halford-address-abc-asset",
        path: at("halford-demo", "C"),
        status: 404,
        says: [...MARTIN_AT_HALFORD(), ...REFUSAL],
        never: ABC_ONLY,
      },
      {
        name: "05b-martin-halford-not-an-id",
        path: () => "/o/halford-demo/assets/not-an-id",
        status: 404,
        says: [...MARTIN_AT_HALFORD(), ...REFUSAL],
        never: ABC_ONLY,
      },
      { name: "05c-martin-abc-address-halford-asset", path: at("abc-fintech", "A"), status: 404, says: REFUSAL, never: EVERY_NAME, refusal: true },
      // Click 6 — the marketplaces page (was `dc3-04-martin-marketplaces`): the
      // venue, and New marketplace in its head — its form a page of its own now.
      {
        name: "dc4-06-martin-marketplaces",
        path: () => "/o/halford-demo/marketplaces",
        status: 200,
        says: [...MARTIN_AT_HALFORD(), "Marketplaces", "New marketplace", "Halford Demo", "/m/halford-demo"],
        never: [...ABC_ONLY, "Breadcrumb", "Create marketplace"],
        anchorsInclude: [["/o/halford-demo/marketplaces/new", "New marketplace"]],
      },
      // Click 4's page on the platform layer, which plants no orders on A: an
      // admitted reader's empty list is a page that says so (addendum 1, item
      // 8). BENEATH ITS ASSET SINCE DESK CHORE 4 (was
      // `dc3-07-martin-offering-tranche-1-no-orders`): its ancestors as its
      // crumb, the asset among them, all three bold in the menu.
      {
        name: "dc4-07-martin-offering-tranche-1-beneath-asset",
        path: () => {
          assert(ID.offeringA !== null, "Tranche 1's id was not learned from A's Offerings tab before its orders were opened");
          return `${at("halford-demo", "A")()}/offerings/${ID.offeringA}`;
        },
        status: 200,
        // DESK CHORE 5: the offering first — its facts line and its Terms — then its orders, none here.
        says: [
          ...MARTIN_AT_HALFORD(),
          CRUMB(WALKTHROUGH, A),
          TRANCHE,
          `an offering of ${A} on Halford Demo`,
          ...TERMS("live", "£1.50", "1,000", VERSION, "not required (before W1)"),
          "Orders",
          "No orders yet.",
        ],
        htmlIncludes: ['href="/o/halford-demo/entities" aria-current="true"', '<nav aria-label="Breadcrumb"'],
        never: [...ABC_ONLY, "← Issuance"],
      },
      // The library with *pinned by* (the order §8): each version an anchor,
      // its entry naming the live offerings that pin it, each with its asset.
      // DESK CHORE 5 (was `dc4-09-martin-rulesets-pinned-by`): the brief's dc5-07, the status the one pill, lower-case as stored.
      {
        name: "dc5-07-martin-rulesets-pills",
        path: () => "/o/halford-demo/rulesets",
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          "Rulesets",
          "Compile a ruleset",
          "available",
          LABEL,
          VERSION,
          "Archive",
          "Jurisdictions",
          "GB",
          "Categories",
          "professional",
          "Investment",
          "£1.50 – £1,500.00",
          `pinned by ${TRANCHE} · ${A}`,
        ],
        // THE ENTRY IS AN ANCHOR, the Overview's Terms card its way in (desk chore 7; Rulesets in use before it).
        htmlIncludes: [`id="${VERSION}"`],
        never: [...ABC_ONLY, "Breadcrumb", "not yet pinned"],
        anchorsInclude: [["/o/halford-demo/rulesets/new", "Compile a ruleset"]],
        // PINNED BY, A LINK BENEATH THE ASSET: Tranche 1's orders page, both ids learned, never typed.
        learn: (html, where) => {
          assert(ID.offeringA !== null, `${where}: Tranche 1's id was not learned from A's Offerings tab before the library was read`);
          const href = `${at("halford-demo", "A")()}/offerings/${ID.offeringA}`;
          assert(anchorsOf(html).some(([h, t]) => h === href && t === `${TRANCHE} · ${A}`), `${where}: pinned by is no link to ${href}`);
        },
      },
      // A form page (the order §8): the legal entity's, beneath Legal entities,
      // the four fields and Cancel back to the list.
      {
        name: "dc4-10-martin-entity-form-page",
        path: () => "/o/halford-demo/entities/new",
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          "Legal entities",
          "New legal entity",
          "The company, fund or person that issues an asset. Verification is recorded by compliance, not here.",
          "Legal name",
          "Kind",
          "Jurisdiction",
          "Two-letter country code. A registration number is only unique within the register that issued it, so this is part of the entity’s identity.",
          "Registration number (leave blank for a person)",
          "Record legal entity",
          "Cancel",
        ],
        htmlIncludes: ['href="/o/halford-demo/entities" aria-current="true"', 'name="legalName"', 'name="entityKind"', 'name="jurisdiction"', 'name="registrationRef"'],
        never: ABC_ONLY,
        anchorsInclude: [["/o/halford-demo/entities", "Cancel"]],
      },
      // The Invitations page with the issued link's mask (the order §8): an
      // invitation minted THROUGH ITS FORM, as a person mints one — the address
      // typed, the one venue chosen, Create invitation — landing on the list
      // with the mask and the copy control, never the link.
      {
        name: "dc4-11-martin-invitations-mask",
        path: () => "/o/halford-demo/invitations/new",
        status: 200,
        submit: { fields: { email: MINTED }, button: "Create invitation", lands: "invite_created" },
        // NEWEST FIRST: this run's invitation heads the list, whatever an earlier run on this database minted.
        startsWith: [
          ...MARTIN_AT_HALFORD(),
          "Invitations",
          "New invitation",
          "Invitation created. Copy the link below — it is shown once.",
          "Copy this now — it disappears from this screen after a few minutes and cannot be retrieved afterwards.",
          // THE MASK, this desk's venue's: the token cut to the ellipsis and its tail (P43).
          new RegExp(`^${literal(`${ORIGIN}/m/halford-demo/join?invite=……`)}[A-Za-z0-9_-]{6}$`),
          "Copy link",
          new RegExp(`^Halford Demo · ${literal(MINTED)} · pending · invited by Martin H\\. · \\d+ [A-Z][a-z]{2} \\d{4}, \\d{2}:\\d{2} UTC · expires in 14 days$`),
        ],
        // …and the fixture's own, oldest: Tom's, redeemed.
        contains: ["Halford Demo · tom@halford.demo · redeemed by Tom R. · 29 Sep 2026, 09:42 UTC"],
        anchorsInclude: [["/o/invite-link", "Copy link"]],
        // THE LINK ITSELF NOWHERE IN THE SOURCE (R-26): `invite=` followed by anything but the mask's ellipsis is a token published.
        never: [...ABC_ONLY, /join\?invite=(?!……)/],
      },
      // DESK CHORE 6 — B'S SEATS PAGE WITH A REFUSAL'S SENTENCE (the brief's
      // dc6-08), the refusal POSTED AS A PERSON POSTS IT: Priya's address and
      // a role she holds on B, Invite — `seat_held`, its sentence in the status
      // line above the tables; nothing written. The drawing's frame (*Manage
      // seats*, Riverside Loan Notes): the owner's crumb, B's three live seats
      // each with its *revoke*, the invite form — B has no invitation and no
      // revoked seat on the fixture, so neither table is drawn.
      {
        name: "dc6-08-martin-asset-b-seats-refusal",
        path: () => `${at("halford-demo", "B")()}/seats`,
        status: 200,
        submit: { fields: { email: "priya@halford.demo" }, choose: { role: "auditor" }, button: "Invite", lands: "seat_held" },
        says: [
          ...MARTIN_AT_HALFORD(),
          CRUMB(RIVERSIDE, B),
          SEATS_ON(B),
          SEATS_SENTENCE,
          "Live seats",
          LIVE_HEAD,
          ...LIVE_B("revoke"),
          // DESK CHORE 8a (A2): THE INVITE'S REFUSAL BENEATH ITS FORM, no longer in the page's head.
          ...INVITE_CARD_ANSWERED("a seat of that role already exists for this address"),
        ],
        // AFTER A POST THE PAGE IS REMOUNTED IN THE BROWSER, and React writes a hidden input's `value` before its `name`:
        // the form is asked for by its address field, one attribute, whose order nothing decides.
        htmlIncludes: ['<nav aria-label="Breadcrumb"', '<p role="status"', 'name="email"'],
        never: ABC_ONLY,
        // PRIYA'S MEDIATOR SEAT'S REVOKE PAGE, learned from its row for the next picture — never typed.
        learn: (html, where) => {
          ID.revokePriyaB = rowAct(html, ["Priya S. · priya@halford.demo", "mediator"], "revoke", where);
        },
      },
      // DESK CHORE 6 — THE REVOKE PAGE (the brief's dc6-06; the drawing's
      // *Revoke a seat*): Priya's mediator seat on B, beneath Legal entities ›
      // its entity › B › Seats; the sentence naming what ends; the seat's
      // record above the field; the reason, four rows tall and required, its
      // helper, *Revoke the seat* and Cancel back to the seats page.
      // Photographed, not posted.
      {
        name: "dc6-06-martin-asset-b-revoke-page",
        path: () => {
          assert(ID.revokePriyaB !== null, "Priya's mediator seat's revoke page was not learned from B's seats page before it was opened");
          return ID.revokePriyaB;
        },
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          CRUMB(RIVERSIDE, B, "Seats"),
          "Revoke a seat",
          `The mediator seat Priya S. holds on ${B} ends when you revoke it. The record keeps who, when and why.`,
          "The seat",
          "person",
          "Priya S. · priya@halford.demo",
          "role",
          "mediator",
          "granted",
          "by Martin H. · 29 Sep 2026, 09:34 UTC",
          "Reason",
          "Required. Shown under Revoked seats with your name and the clock.",
          "Revoke the seat",
          "Cancel",
        ],
        htmlIncludes: ['<nav aria-label="Breadcrumb"', 'name="act" value="revoke"', "<textarea", 'name="reason"', 'rows="4"', 'maxlength="1000"'],
        never: ABC_ONLY,
        learn: (html, where) => {
          const cancel = anchorsOf(html).find(([, text]) => text === "Cancel");
          assert(cancel?.[0] === `${at("halford-demo", "B")()}/seats`, `${where}: Cancel leads to ${cancel?.[0]}, not B's seats page`);
        },
      },
      // DESK CHORE 7 — TOKENIZE, A PAGE OF ITS OWN (the brief's dc7-05; §3.4):
      // B not on chain on the demo's database. The crumb to the asset, the
      // heading naming it, the sentence that says what tokenizing does and that
      // it cannot be undone, the record in its card, the button with the
      // supply in it, Cancel. Read, never pressed: a post would queue a burst.
      {
        name: "dc7-05-martin-asset-b-tokenize-page",
        path: () => `${at("halford-demo", "B")()}/tokenize`,
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          CRUMB(RIVERSIDE, B),
          `Tokenize ${B}`,
          `Tokenizing creates ${B} on the chain with its whole supply of 1,000 tokens — four extrinsics in one burst, each recorded as evidence as it confirms. It cannot be undone.`,
          "The asset",
          "asset",
          B,
          "entity",
          RIVERSIDE,
          "supply",
          "1,000 tokens",
          "denominated in",
          "GBP (£)",
          "Tokenize 1,000 tokens",
          "Cancel",
        ],
        htmlIncludes: ['name="tokenizeAssetId"'],
        never: ABC_ONLY,
      },
      // DESK CHORE 6 — AN ASSET NOBODY HOLDS A SEAT ON (the brief's dc6-09):
      // its Overview's card says *No seats yet.*, its link still the owner's
      // *Manage seats*; Tokenize on the right, the whole supply shown. Planted
      // for the picture and gone after it (addendum 1, A7) — so the menu's tree
      // names it beneath Walkthrough here and on no other picture.
      {
        name: "dc6-09-martin-asset-no-seats",
        path: () => `/o/halford-demo/assets/${QUIET.id}`,
        before: plantQuiet,
        after: async () => {
          await unplantQuiet();
          log(`✓ ${QUIET.name} deleted after its picture, and asked for by its id and its name: gone`);
        },
        status: 200,
        says: [
          "Halford Demo Ltd",
          "Martin H.",
          ...OWNER_MENU(["Legal entities", RIVERSIDE, B, WALKTHROUGH, A, QUIET.name, "Rulesets"]),
          CRUMB(WALKTHROUGH),
          QUIET.name,
          QUIET_LINE,
          ...OWNER_TABS(0, 0),
          "Audit · no seat",
          ...SEATS_CARD("Manage seats", "No seats yet."),
          // DESK CHORE 7: the On chain card, not on chain, *Tokenize* in its head; the Terms card, nothing pinned.
          ...ON_CHAIN("Tokenize", NOT_ON_CHAIN),
          ...ASSET_TERMS(NONE_PINNED),
        ],
        htmlIncludes: [`href="/o/halford-demo/assets/${QUIET.id}/tokenize"`],
        never: [...ABC_ONLY, 'name="tokenizeAssetId"'],
      },
      // DESK CHORE 6 — A'S SEATS PAGE AFTER AN INVITE (the brief's dc6-05),
      // minted THROUGH ITS FORM as a person mints one — the address typed, a
      // role chosen, Invite — and back on the same page, the MASK beneath the
      // form: the address the link is for, and the way to the page that shows
      // it once. The token nowhere in the source (P43). The run's last seat
      // write, and its picture its last Martin takes: once photographed, the
      // invitation is withdrawn through its own page.
      {
        name: "dc6-05-martin-asset-a-seats-after-invite",
        path: () => `${at("halford-demo", "A")()}/seats`,
        status: 200,
        submit: { fields: { email: MINTED_SEAT }, choose: { role: "auditor" }, button: "Invite", shows: `the link, for ${MINTED_SEAT} — shown once` },
        startsWith: [
          ...MARTIN_AT_HALFORD(),
          CRUMB(WALKTHROUGH, A),
          SEATS_ON(A),
          SEATS_SENTENCE,
          "Live seats",
          LIVE_HEAD,
          ...LIVE_A("revoke"),
          ...INVITE_CARD,
          `the link, for ${MINTED_SEAT} — shown once show the link`,
          "Invitations",
          INVITATIONS_HEAD,
        ],
        // OLDEST FIRST: a database an earlier run photographed holds that run's withdrawn row above this one's.
        contains: [`${MINTED_SEAT}\tauditor\tpending · invited by Martin H. · expires in 7 days\t`],
        htmlIncludes: ['href="/o/seat-link"'],
        never: [...ABC_ONLY, /join\?invite=/],
        learn: (html, where) => {
          ID.withdrawMinted = rowAct(html, [MINTED_SEAT, "auditor"], "withdraw", where);
        },
        after: (page, where) => withdrawMinted(page, where),
      },
    ],
  },
  {
    who: "tom",
    email: "tom@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ["Riverside", ...ABC_ONLY] },
    shots: [
      // Click 6 — a seat at Halford, but not on B: refused; A opens by the auditor's seat.
      // TOM HAS STANDING AT HALFORD (W3): refused on B, under the shell's header and row.
      {
        name: "06-tom-asset-b-refused",
        path: at("halford-demo", "B"),
        status: 404,
        says: [...TOM_AT_HALFORD, ...REFUSAL],
        never: [...ABC_ONLY, "Riverside"],
      },
      // DESK CHORE 4 — TOM'S OVERVIEW (the order §8): every reader's first tab,
      // and the page opens on it. The tabs by his standing — the issuer's
      // ghosts saying why, Settlements and Audit his (desk chore 8c) — no
      // Tokenize (he is not the operator), and the Terms card's rules as words
      // alone (desk chore 7): the library is the operator's, and would refuse him.
      // DESK CHORE 5 (was `dc4-12-tom-asset-a-overview`): the brief's dc5-10, his ghosts without counts.
      {
        name: "dc5-10-tom-asset-a-ghosts",
        path: at("halford-demo", "A"),
        status: 200,
        says: [
          ...TOM_AT_HALFORD,
          A,
          A_LINE,
          ...TABS.tomOnA,
          ...SEATS_A_TOM,
          ...ON_CHAIN(null, NOT_ON_CHAIN),
          ...ASSET_TERMS(RULE(TRANCHE)),
        ],
        never: [...ABC_ONLY, "Riverside", 'name="tokenizeAssetId"', `/rulesets#${VERSION}`, "/tokenize", "Breadcrumb"],
      },
      // C3 — A's Audit, by its link (the page opens on Overview since desk chore
      // 4): not tokenised on the platform layer (A's real register is the
      // founder's walkthrough's, clicks 1 and 6).
      {
        name: "06b-tom-asset-a-audit",
        path: () => `${at("halford-demo", "A")()}?tab=audit`,
        status: 200,
        says: [
          ...TOM_AT_HALFORD,
          A,
          A_LINE,
          ...TABS.tomOnA,
          CAP_TABLE,
          NOT_TOKENISED,
        ],
        never: [...ABC_ONLY, "Riverside"],
      },
      // C2 click 4 — DESK CHORE 8c (was `13-tom-asset-a-mediate-ghost`): the
      // Settlements tab is the auditor's too, read-only — live for Tom on A,
      // and empty on the platform layer, which holds no settlement.
      {
        name: "13-tom-asset-a-settlements",
        path: () => `${at("halford-demo", "A")()}?tab=settlements`,
        status: 200,
        says: [...TOM_AT_HALFORD, A, A_LINE, ...TABS.tomOnA, ...SETTLEMENTS_EMPTY],
        never: [...ABC_ONLY, "Riverside", CAP_TABLE],
      },
      // C1d click 4 — where he invests: ABC Fintech · Halford Demo, oldest first.
      {
        name: "09-tom-o-where-you-invest",
        path: () => "/o",
        status: 200,
        says: ["Tom R.", "tom@halford.demo", SIGN_OUT, "Where you hold seats", "Halford Demo Ltd · auditor on 1", "Where you invest", "ABC Fintech", "Halford Demo"],
        // A venue is where he invests, never a desk he could open.
        never: [...ASSET_NAMES, "/o/abc-fintech/desk"],
      },
      // …the venue's own page: the brand and the door, and no offering (ADR-0013).
      {
        name: "10-tom-m-halford-demo",
        path: () => "/m/halford-demo",
        status: 200,
        contains: ["Halford Demo", "sign in to your investor account"],
        never: [TRANCHE, "£1.50"],
      },
      // …and behind the door: Tranche 1, and the invest form open to him.
      {
        name: "10b-tom-m-halford-demo-invest",
        path: () => "/m/halford-demo/invest",
        status: 200,
        contains: ["Halford Demo", TRANCHE, "Walkthrough Ordinaries", "£1.50 per token · 1000 offered", "Tokens", "Invest", "Your holdings"],
        htmlIncludes: ['name="offeringId"', 'name="tokens"'],
        never: ["Riverside", "Cinecity", "Start verification", "Verification is in progress"],
      },
      // DESK CHORE 1, click 7, AT THE TREE'S FIRST PAGE SINCE DESK CHORE 4 (was
      // `dc1-05-tom-issuance-refused`; `/issuance` redirects here now) — Tom, an
      // auditor's seat and no membership, at the legal entities: the one
      // sentence, status 404, and nothing else.
      {
        name: "dc4-13-tom-entities-refused",
        path: () => "/o/halford-demo/entities",
        status: 404,
        // UNDER THE SHELL SINCE W3 (the order §2): he has standing, so the menu is his — and no tree in it.
        says: [...TOM_AT_HALFORD, ...OWNER_OR_ADMIN_ONLY],
        // His menu lists his own asset, Walkthrough Ordinaries (desk chore 3): what must not leak is the list's — its entities and B.
        never: [...ABC_ONLY, "Walkthrough Holdings", "Riverside", "Legal entities"],
      },
      // W3's AUDITOR'S INBOX, ON THE DESK SINCE DESK CHORE 3 (was `w3-05-tom-inbox`):
      // nothing ever waits for an auditor (the brief), and no owner's lines.
      {
        name: "dc3-12-tom-desk-nothing-waiting",
        path: () => "/o/halford-demo/desk",
        status: 200,
        says: [...TOM_AT_HALFORD, ...DESK_HEAD, AWAITING, NOTHING_WAITING, SEATS_HEADING, A, A_LINE, "auditor"],
        never: [...ABC_ONLY, INVITATIONS_PENDING],
      },
    ],
  },
  {
    who: "ade",
    email: "ade@abc.demo",
    // NO CARD OF HIS (he holds no seat) — his Desk says so (`dc3-11` below). From desk chore 4 his menu's tree
    // names ABC's entity and its asset on every page, so what must not leak here is Halford's.
    landing: { path: "/o/abc-fintech/desk", never: HALFORD_ONLY },
    shots: [
      // Click 7 — the page opens by his membership, on Overview: no seats, and
      // from desk chore 4 the operator's four tabs his by owning ABC (§0.2) —
      // Audit a ghost by its seat — the On chain card, C not on
      // chain and *Tokenize* in its head, and the Terms card (desk chore 7).
      // The sentence that named his gap retired with it.
      {
        name: "07-ade-asset-c-member-no-seat",
        path: at("abc-fintech", "C"),
        status: 200,
        says: [
          ...ADE_AT_ABC,
          CRUMB(CINECITY),
          C,
          C_LINE,
          ...TABS.adeOnC,
          // DESK CHORE 6: the strip's three states are the seats page's (dc6-03); here the card, *Manage seats* his by owning ABC.
          ...SEATS_C_ADE,
          ...ON_CHAIN("Tokenize", NOT_ON_CHAIN),
          ...ASSET_TERMS(NONE_PINNED),
        ],
        htmlIncludes: ['/tokenize"'],
        never: [...HALFORD_ONLY, 'name="tokenizeAssetId"'],
      },
      // DESK CHORE 7 — THE ON CHAIN CARD IN FLIGHT (the brief's dc7-06;
      // addendum 1, A6): C planted in flight for its picture — a chain row,
      // creating, no id, as the gateway writes one — and gone after it. The
      // burst's own word in the card's head, and, since no worker has ever
      // reported on this database, that too, in amber: a stopped worker
      // mid-burst needs a person. No Tokenize, no link to the evidence.
      {
        name: "dc7-06-ade-asset-c-overview-in-flight",
        path: at("abc-fintech", "C"),
        before: plantInFlight,
        after: async () => {
          const removed = await unplantInFlight();
          assert(removed === 1, `the chain row planted on ${C} was not the one row removed after its picture: ${removed}`);
          log(`✓ the chain row planted on ${C} deleted after its picture, and asked for by its id, its code and its asset: gone`);
        },
        status: 200,
        says: [
          ...ADE_AT_ABC,
          CRUMB(CINECITY),
          C,
          C_LINE,
          ...TABS.adeOnC,
          ...SEATS_C_ADE,
          ...ON_CHAIN("tokenizing — creating · no worker has reported yet", NOT_ON_CHAIN),
          ...ASSET_TERMS(NONE_PINNED),
        ],
        never: [...HALFORD_ONLY, 'name="tokenizeAssetId"', "/tokenize", "/evidence"],
      },
      // W3's OWNER'S INBOX AT ABC, ON THE DESK SINCE DESK CHORE 3 (was
      // `w3-02-ade-inbox`): nothing waiting, the fixture's invitation under its
      // heading — the strangers' line gone into the one list (desk chore 8c) —
      // and no seat of his, so no card, and why.
      {
        name: "dc3-11-ade-desk-invitation-pending",
        path: () => "/o/abc-fintech/desk",
        status: 200,
        says: [
          ...ADE_AT_ABC,
          ...DESK_HEAD,
          AWAITING,
          NOTHING_WAITING,
          INVITATIONS_PENDING,
          PRIYA_INVITED,
          SEATS_HEADING,
          "You belong to this operator but hold no seat on any of its assets.",
        ],
        never: HALFORD_ONLY,
      },
      // DESK CHORE 6 — C'S SEATS PAGE AS ITS OWNER READS IT (the brief's
      // dc6-03): beneath Legal entities › Cinecity › C; Priya's live seat with
      // its *revoke*; the invite form; the fixture's invitation for Priya,
      // pending, with its *withdraw*; Tom's revoked seat with its reason in
      // quotes — the strip's three states, each in its own table.
      {
        name: "dc6-03-ade-asset-c-seats-owner",
        path: () => `${at("abc-fintech", "C")()}/seats`,
        status: 200,
        says: [
          ...ADE_AT_ABC,
          CRUMB(CINECITY, C),
          SEATS_ON(C),
          SEATS_SENTENCE,
          "Live seats",
          LIVE_HEAD,
          ...LIVE_C("revoke"),
          ...INVITE_CARD,
          "Invitations",
          INVITATIONS_HEAD,
          PENDING_C("withdraw"),
          "Revoked seats",
          REVOKED_HEAD,
          REVOKED_C,
        ],
        htmlIncludes: ['<nav aria-label="Breadcrumb"', 'name="act" value="invite"', 'name="email"', 'name="role"'],
        never: HALFORD_ONLY,
        // THE PENDING ROW'S WITHDRAW PAGE, learned for the next picture — and Priya's live seat's revoke, asked to be there.
        learn: (html, where) => {
          ID.withdrawC = rowAct(html, ["priya@halford.demo", "auditor"], "withdraw", where);
          rowAct(html, ["Priya S. · priya@halford.demo", "mediator"], "revoke", where);
        },
      },
      // DESK CHORE 6 — THE WITHDRAW PAGE (the brief's dc6-07): the fixture's
      // invitation for Priya on C, beneath … › C › Seats; the sentence naming
      // what ends, its link with it; the invitation's record above the field;
      // the reason, its helper, *Withdraw the invitation* and Cancel.
      // Photographed, not posted: the fixture's invitation stays pending.
      {
        name: "dc6-07-ade-asset-c-withdraw-page",
        path: () => {
          assert(ID.withdrawC !== null, "C's invitation's withdraw page was not learned from C's seats page before it was opened");
          return ID.withdrawC;
        },
        status: 200,
        says: [
          ...ADE_AT_ABC,
          CRUMB(CINECITY, C, "Seats"),
          "Withdraw an invitation",
          `The invitation to priya@halford.demo for the auditor seat on ${C} ends when you withdraw it, and its link stops working. The record keeps who, when and why.`,
          "The invitation",
          "address",
          "priya@halford.demo",
          "role",
          "auditor",
          "invited",
          "by Ade O. · 29 Sep 2026, 09:50 UTC",
          "state",
          /^pending · expires in [1-7] days?$/,
          "Reason",
          "Required. Shown under Invitations with your name and the clock.",
          "Withdraw the invitation",
          "Cancel",
        ],
        htmlIncludes: ['<nav aria-label="Breadcrumb"', 'name="act" value="withdraw"', "<textarea", 'name="reason"', 'rows="4"', 'maxlength="1000"'],
        never: HALFORD_ONLY,
        learn: (html, where) => {
          const cancel = anchorsOf(html).find(([, text]) => text === "Cancel");
          assert(cancel?.[0] === `${at("abc-fintech", "C")()}/seats`, `${where}: Cancel leads to ${cancel?.[0]}, not C's seats page`);
        },
      },
    ],
  },
  {
    who: "stranger",
    email: STRANGER,
    // Nothing at all: a tenant of their own, as before, and its desk (desk
    // chore 1) — whose slug is the address's local part and a random suffix,
    // decided at provisioning, so the landing is a pattern for this one person.
    landing: { path: new RegExp(`^/o/${STRANGER.split("@")[0]}-[0-9a-f]{6}/desk$`), contains: [STRANGER], never: EVERY_NAME },
    shots: [
      // A STRANGER AT HALFORD'S DESK (was `w3-06-stranger-halford-inbox-refused`;
      // the Inbox's address redirects here now): the one sentence, bare — no
      // menu for a person with no standing (W3's order §2) — C1a's picture.
      { name: "dc3-10-stranger-halford-desk-refused", path: () => "/o/halford-demo/desk", status: 404, says: REFUSAL, never: EVERY_NAME, refusal: true },
      // DESK CHORE 4 — THE STRANGER AT HALFORD'S LEGAL ENTITIES (the order §8):
      // the operator's own pages' one sentence, bare — no standing, no shell —
      // the words it says whatever the reason, so it says nothing of the slug.
      // Its own picture: the asset pages' refusal is C1a's, this is the tree's.
      { name: "dc4-14-stranger-halford-entities-refused", path: () => "/o/halford-demo/entities", status: 404, says: OWNER_OR_ADMIN_ONLY, never: EVERY_NAME },
    ],
  },
];

/**
 * THE CHAIN RUN'S PEOPLE: Martin first, whose desk is photographed and READ
 * for the ids, then Priya on B. B's card line is matched, not typed: the id is
 * whatever the fixture chose below the largest on that database.
 */
const B_CHAIN_LINE = /^Riverside Developments Ltd · loan notes · supply 1,000 · chain asset #\d+ · RIVERB$/;
/**
 * The fixture's eight settlements on B as the queue prints them — the case
 * whose hold expired at the top (W1), then oldest first: C1d's four, accepted
 * before W1, and W1's under the required offering. The ages are read, not
 * typed; the expired hold's clock is the fixture's own.
 */
const ISSUE = (state, tokens, money) => `^issuance · ${state} · from Riverside Developments Ltd to Tom R\\. · ${tokens} tokens · £${money}\\.00 · `;
const B_ROW = {
  holdExpired: new RegExp(`${ISSUE("pending", 30, 30)}${REFERRED} · ${AGE_ONLY} · hold expired 12:30 UTC — Priya S\\.$`),
  pending: new RegExp(`${ISSUE("pending", 100, 100)}before W1 · not yet judged at settlement time · ${AGE}$`),
  settled: new RegExp(`${ISSUE("settled", 200, 200)}before W1 · allowed at settlement time · ${AGE}$`),
  rejected: new RegExp(`^external · rejected · from Tom R\\. to someone not on your books · 50 tokens · refused · UNKNOWN_COUNTERPARTY · ${AGE}$`),
  reverted: new RegExp(`^external · reverted · from Tom R\\. to someone not on your books · 30 tokens · refused · UNKNOWN_COUNTERPARTY · ${AGE}$`),
  affirmed: new RegExp(`${ISSUE("settled", 100, 100)}${REFERRED} · ${AGE_ONLY} · decided: affirmed by Priya S\\. · reviewed — no concern$`),
  refused: new RegExp(`${ISSUE("reverted", 60, 60)}${REFERRED} · ${AGE_ONLY} · decided: refused by Priya S\\. · source of funds unclear$`),
  referred: new RegExp(`${ISSUE("pending", 20, 20)}${REFERRED} · ${AGE}$`),
  // …and once Priya has held it through its form: who has it, and until when.
  held: new RegExp(`${ISSUE("pending", 20, 20)}${REFERRED} · ${AGE_ONLY} · held by Priya S\\. until \\d{2}:\\d{2} UTC — awaiting documents$`),
};
/**
 * B'S TABLE ON THE SETTLEMENTS TAB (desk chore 8a, §3.1; addendum 1, A1; the
 * one tab since desk chore 8c): the same eight in the same order, each a row of
 * cells as the body reads a table row — raised, the settlement, its tokens, its
 * amount, the Verdict cell's sentence, the stored word, the age. The days and
 * the ages are read, never typed; the Verdict cell is `verdictCell`'s, amber on
 * the two that need a mediator — as a mediator reads it, Martin and Priya.
 */
const B_CELLS = (settlement, tokens, amount, verdict, state) =>
  new RegExp(`^\\d\\d? [A-Z][a-z]{2} \\d{4}\\t${literal(settlement)}\\t${tokens}\\t${literal(amount)}\\t${verdict}\\t${state}\\t${AGE_ONLY.replace("age ", "")}$`);
const ISSUED = "issuance → Tom R.";
const STRANGERS_LEG = "external · from Tom R. to someone not on your books";
const B_TABLE_ROW = {
  holdExpired: B_CELLS(ISSUED, 30, "£30.00", "hold expired 12:30 UTC — Priya S\\. · awaiting your decision", "pending"),
  pending: B_CELLS(ISSUED, 100, "£100.00", "not yet judged at settlement time — before W1", "pending"),
  settled: B_CELLS(ISSUED, 200, "£200.00", "allowed at settlement time — before W1", "settled"),
  rejected: B_CELLS(STRANGERS_LEG, 50, "—", "refused · UNKNOWN_COUNTERPARTY", "rejected"),
  reverted: B_CELLS(STRANGERS_LEG, 30, "—", "refused · UNKNOWN_COUNTERPARTY", "reverted"),
  affirmed: B_CELLS(ISSUED, 100, "£100.00", "referred — affirmed by Priya S\\. · reviewed — no concern", "settled"),
  refused: B_CELLS(ISSUED, 60, "£60.00", "referred — refused by Priya S\\. · source of funds unclear", "reverted"),
  referred: B_CELLS(ISSUED, 20, "£20.00", "referred — awaiting your decision", "pending"),
  // …and once Priya has held it through its page: who has it, and until when.
  held: B_CELLS(ISSUED, 20, "£20.00", "referred — held by Priya S\\. until \\d{2}:\\d{2} UTC — awaiting documents", "pending"),
};
/** The referred case's referral, as the case page and its act pages say it (W1; W2's pin). */
const REFERRAL = `referred: ${W1_OFFERING} requires a mediator — "${W1_REASON}" — pinned at publication by Martin H. (issuer), 29 Sep 2026, 10:39 UTC`;
/** R-21's reading on a referred case nobody has decided — the ruleset's version read, never typed. */
const PROVISIONAL = /^if decided now, the rules would say: SETTLE · allowed · reasons: none · ruleset \S+ — provisional: recorded nowhere; the run that binds is made at the decision$/;
/** *The case* on an act page (desk chore 8a, §3.2): the settlement, the order, raised, the referral, R-21's reading. */
const REFERRED_RECORD = [
  "The case",
  "settlement",
  "issuance → Tom R.",
  "order",
  "20 tokens · £20.00",
  "raised",
  "29 Sep 2026, 11:41 UTC (our clock — no block time on this row)",
  "referral",
  REFERRAL,
  "provisional",
  PROVISIONAL,
];
const B_TABLE = ["holdExpired", "pending", "settled", "rejected", "reverted", "affirmed", "refused", "referred"].map((key) => B_TABLE_ROW[key]);
const B_TABLE_HELD = [...B_TABLE.slice(0, -1), B_TABLE_ROW.held];
/**
 * B's open exceptions beside its queue (W2 commit 7): C3's seven — the
 * register short, five steps missing, the stranger's revert, which Priya has
 * explained and which still counts (explained is not closed) — and the one
 * event the fixture leaves out on purpose (W2 §7): the affirmed case's
 * `SettlementDecided`. Priya is a party to none of them.
 */
// W3's FLOOR (R-24) ADDS TWO: the settled 200's claim and counter, the chain has not shown them yet — ten, the Settlements card's aside's count.
const B_OPEN = 10;
/** Priya's explanation of the stranger's revert (W2 §7), as the fixture plants it. */
const REVERT_NOTE =
  'the revert job failed three times on "no recorded mediator seat"; the stranger\'s settlement carries no seat of ours — left open for the platform\'s answer';
/** A queue row as the Desk writes it (W3; desk chore 3 §6): B's own line with the asset in front. */
const ON_B = (row) => new RegExp(`^${literal(B)} · ${row.source.slice(1)}`);
/** An order's own words, as its page's title writes them — once, never in its crumb (desk chore 3 §5; addendum 1). */
const ORDER_TITLE = "[\\d,]+ tokens? · \\d+ [A-Z][a-z]{2} \\d{4}";
/** B's head as Priya reads it on the chain layer: the menu, the asset's name and card line, the tabs — the seats on a page of their own since desk chore 6. */
const PRIYA_ON_B = [...PRIYA_AT_HALFORD(2), B, B_CHAIN_LINE, ...TABS.priyaOnB];

/**
 * DESK CHORE 8b — B'S AUDIT TAB AS THE CHAIN SET DRAWS IT (§3.4; addendum 1):
 * the four cards, each its result in its head and its rows; their tables behind
 * disclosures, shut — or, with `settledOpen`, Verdict coverage's settled table
 * opened by its summary (dc8-09); the exceptions and the attestations as
 * tables, a stacked cell read a line a piece. The supply exception's clock is
 * the cursor's own, which the run holds at its start: matched, never typed —
 * the one cell of the tab that moves from run to run.
 */
const HELD_CLOCK = /^\d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC$/;
const REF_LINE = new RegExp(`^${REF}$`);
const GAP = (step, floor = false) => new RegExp(`^${REF} · missing ${step}${floor ? " — the chain has not shown it yet" : ""}$`);
const OPEN_ROW = (finding, tokens, when) => [finding, `${tokens} tokens`, REF_LINE, "open", when, "Explain", "Close"];
const B_AUDIT = ({ settledOpen = false } = {}) => [
  CAP_TABLE,
  "at block 2,000 — the cursor",
  "holders",
  "none yet",
  "unissued",
  "1,000 of 1,000 — with Riverside Developments Ltd",
  "since attested",
  // W2 §4.9: against what Priya attested at block 2000 — nobody came or went, and the unissued stood (A1: the block dropped).
  "unissued unchanged · no holder gone, none new",
  "Supply check",
  "the four do not agree",
  "declared",
  "1,000 — the platform",
  "chain-reported",
  "1,000 — read back from the chain",
  "settled",
  "300",
  "in positions",
  "0",
  "Verdict coverage",
  "2 of 2 carry their decision",
  "settled",
  "2 — every one carries the decision that signed it",
  "refusals",
  "3 — 2 reverts completed, 1 not",
  "Show the 2 settled",
  ...(settledOpen
    ? [
        ROW("Tokens", "Reference", "Decision"),
        // THE STACKED DECISION CELL (desk chore 8c, §3.5): who or when and the outcome, then the action and why — the
        // body's text reads the cell's two lines as two, the row's first cells before them.
        new RegExp(`^200\t${REF}$`),
        "at settlement time · allowed",
        "SETTLE — the operator's recovery",
        // W1 — A PERSON'S DECISION, NAMED FOR WHAT IT WAS.
        new RegExp(`^100\t${REF}$`),
        "Priya S. · allowed",
        `DECIDE_SETTLEMENT — ${W1_OFFERING} requires a mediator`,
      ]
    : []),
  "Show the refusals",
  "Evidence",
  "7 steps missing",
  "settlements",
  "8 · 31 steps expected · 24 present",
  "the six steps",
  "create · sender · receiver · mediator · claim · counter",
  "missing",
  GAP("sender_affirmation"),
  GAP("sender_affirmation"),
  GAP("receiver_affirmation"),
  // W3's FLOOR (R-24): the settled 200 — its legs still affirmed — expects its claim and its counter.
  GAP("receiver_claim", true),
  GAP("sender_update_counter", true),
  GAP("sender_affirmation"),
  GAP("sender_affirmation"),
  "Exceptions",
  "9 open · 1 explained",
  "Record an exception",
  ROW("Finding", "Settlement", "State", "When", ""),
  "supply · settled 300 · in positions 0 — the register is short of the settlements by 300",
  "the asset",
  "open",
  HELD_CLOCK,
  "Explain",
  "Close",
  // W2 §7 — THE ONE DECISION LEFT WITHOUT ITS EVENT, ON PURPOSE: the affirmed case's (R-22).
  ...OPEN_ROW(new RegExp(`^event · SettlementDecided not recorded for decision ${UUID}$`), 100, "29 Sep 2026, 10:45 UTC"),
  ...OPEN_ROW("evidence · evidence missing: sender_affirmation", 30, "29 Sep 2026, 10:30 UTC"),
  // THE STRANGER'S REVERT EXPLAINED BY PRIYA (§7): the pill, who beneath, why beneath that — close and reopen beside it.
  `revert · refusal without a completed revert — sender: the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"`,
  "50 tokens",
  REF_LINE,
  "explained",
  "by Priya S. (auditor)",
  `"${REVERT_NOTE}"`,
  "29 Sep 2026, 12:40 UTC",
  "Close",
  "Reopen",
  ...OPEN_ROW("evidence · evidence missing: sender_affirmation", 50, "29 Sep 2026, 10:20 UTC"),
  ...OPEN_ROW("evidence · evidence missing: sender_affirmation", 200, "29 Sep 2026, 10:11 UTC"),
  ...OPEN_ROW("evidence · evidence missing: receiver_affirmation", 200, "29 Sep 2026, 10:11 UTC"),
  ...OPEN_ROW("evidence · evidence missing: receiver_claim", 200, "29 Sep 2026, 10:11 UTC"),
  ...OPEN_ROW("evidence · evidence missing: sender_update_counter", 200, "29 Sep 2026, 10:11 UTC"),
  ...OPEN_ROW("evidence · evidence missing: sender_affirmation", 100, "29 Sep 2026, 10:04 UTC"),
  "Attestations",
  "1 · the last at block 2,000",
  "Attest",
  ROW("By", "Block", "Period", "Attested", "Supply", "File"),
  // PRIYA'S ONE ATTESTATION (§7): its period in A4's words, the file's short sum — the full one its title, checked below.
  new RegExp(`^${literal("Priya S.\t2,000\t1 – 29 Sep 2026\t29 Sep 2026, 13:00 UTC\tthe four do not agree\tfile · ")}[0-9a-f]{10}…[0-9a-f]{6}$`),
];

/** B's head as its owner reads it on the chain layer (desk chore 4): Desk · 2, B's ancestors as its crumb, its name, its card line, the tabs. */
const MARTIN_ON_B = [...MARTIN_AT_HALFORD(2), CRUMB(RIVERSIDE), B, B_CHAIN_LINE, ...TABS.martinOnB];
/**
 * B ON CHAIN, ITS ON CHAIN CARD AS THE FIXTURE'S DATA READS (desk chore 7;
 * addendum 1, A1 (ii)) — the operator's and a seat's alike. The fixture's
 * chain layer writes no service status, so no worker has reported; and its
 * rejected external's revert job failed three times — W2's open exception,
 * which the audit pictures stand on — so one job fails in the operator's
 * queue. The card speaks, in amber, as it should. The burst completed at the
 * fixture's clock; the chain agrees on the supply; the six settlements of
 * B's orders.
 */
const B_ON_CHAIN = ON_CHAIN(
  "no worker has reported yet · 1 job failing in the operator's queue",
  [
    ["chain asset", /^#\d+ · RIVERB$/],
    ["supply", "1,000 tokens · the chain agrees"],
    ["burst", "complete · 29 Sep 2026, 10:01 UTC"],
    ["settlements", "6 · 2 settled · 3 pending · 1 reverted"],
  ],
  true,
);

/**
 * B'S CARD WHEN SOMETHING NEEDS A PERSON, FOR ITS ONE PICTURE (desk chore 7,
 * dc7-07; addendum 1, A1 (iii)), planted as `dc6-09` plants QUIET: B's chain
 * row made to read back a supply the domain disagrees with, and a worker that
 * reported and then stopped — its heartbeat FIFTEEN MINUTES OLD, past the
 * card's 120 s and past the ten minutes under which the fixture's guard and
 * the harness refuse, so a leftover could never refuse either. Both are put
 * back as soon as the picture is taken — the supply by the row's id, the
 * worker's row by its instance — and asked for BROADER THAN THE PUT-BACK
 * (rule 10). A leftover of an interrupted run is put right at the start.
 *
 * ONLY ON THE FIXTURE'S OWN B: the watcher bounds its search by each chain
 * row's read-back supply, so a disagreement planted where a gateway reads the
 * table is a hazard, not a picture. The plant refuses unless B's chain row is
 * the fixture's, by its fixed id, and no other asset holds an on-chain id —
 * the fixture's fifth refusal's own question — besides the harness's refusal
 * of a live gateway that this run has already passed.
 */
const EXCEPTION = { chainRow: "de5cf1a7-0010-4000-8000-000000000001", code: "RIVERB", instance: "shots-dc7-07", block: "2000", reported: "900", minutes: 15 };
/** The aside, the block it is as of and each finding; the supply row its finding — amber, both. */
const B_EXCEPTION = ON_CHAIN(
  `as of block 2,000 · 1 job failing in the operator's queue · no pulse for ${EXCEPTION.minutes} min — is chain-gateway serve running?`,
  [
    ["chain asset", /^#\d+ · RIVERB$/],
    ["supply", "1,000 — the chain reports 900 · a finding: investigate before relying on either number"],
    ["burst", "complete · 29 Sep 2026, 10:01 UTC"],
    ["settlements", "6 · 2 settled · 3 pending · 1 reverted"],
  ],
  true,
);

/**
 * B'S EVIDENCE PAGE AS THE FIXTURE'S CHAIN LAYER READS (desk chore 7, dc7-03;
 * addendum 1, A1 (i)): a burst step is its name, its block, the block's hash
 * beneath it, its clock, then its extrinsic and the link to Subscan on one
 * line — `body`'s text reads the table's stacked cells so; the fixture's
 * hashes open with its prefix and end with the block. Its events, a line each
 * beneath the table.
 */
const BURST_STEP = (step, block, tail, observed) => [step, block, `block hash 0xde5cf1a7…${tail}`, observed, ROW(`0xde5cf1a7…${tail}`, "subscan")];
const BURST_EVENTS = (step, event) =>
  `${step} · Balances(Withdraw, ConfidentialAssets(${event}, Balances(Deposit, TransactionPayment(TransactionFeePaid, System(ExtrinsicSuccess`;
/** A key's fingerprint, its first four bytes and its last three — read from the fixture's rows, never typed. */
const KEY = /^0x[0-9a-f]{8}…[0-9a-f]{6}$/;
/**
 * B'S SIX SETTLEMENTS WITH AN ORDER, as the evidence page lists them — oldest
 * first: each its stored word, the chain's word — blank, since the fixture's
 * settlements carry no chain status (R-40 (c), a later fixture chore's), and
 * the column says nothing before one — its order and its reference, each as
 * the column shortens it. READ FROM THE FIXTURE, never retyped (desk chore 9,
 * R-40 (a); rule 15): since the re-cut, every short form is its own.
 */
const EVIDENCE_SETTLEMENTS = (() => {
  const { chain } = deskFixture();
  const short = (ref) => `0x${ref.toString("hex").slice(0, 8)}…${ref.toString("hex").slice(-6)}`;
  return [...chain.settlements, ...chain.w1.cases]
    .filter((s) => s.order)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((s) => ROW(s.state, "", s.order.id.slice(0, 8), short(s.ref)));
})();

async function plantException() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(
      `select (select count(*) from chain_assets where id = $1 and code = $2)::int as ours,
              (select count(*) from chain_assets where on_chain_asset_id is not null and id <> $1)::int as others`,
      [EXCEPTION.chainRow, EXCEPTION.code],
    );
    assert(rows[0].ours === 1, `the chain row of ${B} is not the fixture's ${EXCEPTION.chainRow} — is the fixture's chain layer planted?`);
    assert(rows[0].others === 0, `${rows[0].others} other asset(s) hold an on-chain id here, so a gateway uses this database — no disagreement is planted where one reads it`);
    await client.query(`update chain_assets set chain_total_supply = $2 where id = $1`, [EXCEPTION.chainRow, EXCEPTION.reported]);
    await client.query(
      `insert into chain_service_status (instance, last_synced_block, root_matches, heartbeat_at, updated_at)
       values ($1, $2, true, now() - make_interval(mins => $3), now() - make_interval(mins => $3))`,
      [EXCEPTION.instance, EXCEPTION.block, EXCEPTION.minutes],
    );
  });
  log(`planted the exception on ${B} — the chain reading back ${EXCEPTION.reported}, a worker's heartbeat ${EXCEPTION.minutes} min old — for its one picture`);
}

/**
 * Puts B's supply back by its row's id and deletes the worker's row by its
 * instance; then asks for a disagreeing row of B's by its id, its code or its
 * asset, and for a worker's row by its instance or its block — broader than
 * the put-back. Returns what was put right.
 */
async function unplantException() {
  return withDatabase(async (client) => {
    const supply =
      (await client.query(`update chain_assets set chain_total_supply = supply where id = $1 and chain_total_supply is distinct from supply`, [EXCEPTION.chainRow]))
        .rowCount ?? 0;
    const worker = (await client.query(`delete from chain_service_status where instance = $1`, [EXCEPTION.instance])).rowCount ?? 0;
    const { rows } = await client.query(
      `select (select count(*) from chain_assets ca join assets a on a.id = ca.asset_id
                where (ca.id = $1 or ca.code = $2 or a.name = $3) and ca.chain_total_supply is distinct from ca.supply)::int as supply,
              (select count(*) from chain_service_status where instance = $4 or last_synced_block = $5)::int as worker`,
      [EXCEPTION.chainRow, EXCEPTION.code, B, EXCEPTION.instance, EXCEPTION.block],
    );
    assert(rows[0].supply === 0 && rows[0].worker === 0, `the exception planted on ${B} outlived its picture: ${JSON.stringify(rows[0])}`);
    return { supply, worker };
  });
}
/**
 * A SETTLEMENT RAISED BY OTHERS, AWAITING OUR VERDICT, FOR EACH READER'S
 * PICTURES OF IT (desk chore 8a, §3.3; desk chore 8c, §5): Martin's dc8-06 (the
 * one tab, its row amber), dc8-07 (its case, *Refuse* in the head) and dc8-05
 * (the refuse page); Priya's dc8-01 (the tab, the row plain); Tom's dc8-13 and
 * dc8-14 (the tab and the case as the auditor). The fixture refuses both of its
 * strangers' settlements, so none awaits on its chain layer. One is planted on
 * the fixture's own B — its chain row by its fixed id, as the exception is —
 * at the fixture's clock, so the pictures stay the same from run to run; its
 * one leg the rejected stranger's parties (Tom to someone not on our books),
 * read from that row by its reference. The refuse page is read, never posted.
 * Planted before each reader's first picture of it and deleted after their
 * last by its id — so no other picture holds it, the Audit tab's among them —
 * and asked for BROADER THAN THE DELETE (rule 10): its id, its reference, or
 * any settlement raised by others on B with no verdict — and any verdict on
 * it. A leftover of an interrupted run is put right at the start.
 */
const PLANTED = {
  id: "de5cf1a7-0d08-4000-8000-000000000001",
  ref: "de5cf1a7dc080001".padEnd(64, "0"),
  // THE REJECTED STRANGER'S REFERENCE, READ FROM THE FIXTURE (desk chore 9, R-40 (a); rule 15) — never retyped.
  strangers: deskFixture().chain.settlements.find((s) => s.key === "rejected").ref.toString("hex"),
  tokens: 40,
  at: "2026-09-29T11:30:00Z",
};

async function plantAwaiting() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(
      `select ca.tenant_id, l.sender_account_key, l.receiver_account_key,
              (select count(*) from chain_assets where on_chain_asset_id is not null and id <> $1)::int as others
         from chain_assets ca
         join chain_settlements s on s.chain_asset_id = ca.id and s.settlement_ref = decode($3, 'hex')
         join chain_settlement_legs l on l.settlement_id = s.id and l.leg_id = 0
        where ca.id = $1 and ca.code = $2`,
      [EXCEPTION.chainRow, EXCEPTION.code, PLANTED.strangers],
    );
    assert(rows.length === 1, `B's chain row or its rejected stranger's settlement is not the fixture's — is the fixture's chain layer planted?`);
    assert(rows[0].others === 0, `${rows[0].others} other asset(s) hold an on-chain id here, so a gateway uses this database — nothing is planted where one reads it`);
    await client.query(
      `insert into chain_settlements (id, tenant_id, origin, order_id, chain_asset_id, settlement_ref, domain_state, ingest_disposition, created_at)
       values ($1, $2, 'external', null, $3, decode($4, 'hex'), 'pending', 'recorded', $5)`,
      [PLANTED.id, rows[0].tenant_id, EXCEPTION.chainRow, PLANTED.ref, PLANTED.at],
    );
    await client.query(
      `insert into chain_settlement_legs (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount, created_at)
       values ($1, $2, 0, $3, $4, $5, $6)`,
      [rows[0].tenant_id, PLANTED.id, rows[0].sender_account_key, rows[0].receiver_account_key, PLANTED.tokens, PLANTED.at],
    );
  });
  log(`planted a settlement raised by others on ${B}, awaiting our verdict — for this reader's pictures of it`);
}

/** Deletes the planted settlement and its leg by its id; then asks broader than the delete. Returns how many rows went. */
async function unplantAwaiting() {
  return withDatabase(async (client) => {
    const legs = (await client.query(`delete from chain_settlement_legs where settlement_id = $1`, [PLANTED.id])).rowCount ?? 0;
    const settlements = (await client.query(`delete from chain_settlements where id = $1`, [PLANTED.id])).rowCount ?? 0;
    const { rows } = await client.query(
      `select (select count(*) from chain_settlements
                where id = $1 or settlement_ref = decode($2, 'hex')
                   or (chain_asset_id = $3 and origin = 'external' and verdict_id is null))::int as awaiting,
              (select count(*) from verdicts where reference = $4)::int as verdicts`,
      [PLANTED.id, PLANTED.ref, EXCEPTION.chainRow, `settlement.refused:${PLANTED.id}`],
    );
    assert(rows[0].awaiting === 0 && rows[0].verdicts === 0, `the settlement planted on ${B} outlived its pictures: ${JSON.stringify(rows[0])}`);
    return legs + settlements;
  });
}
/** The planted settlement's two sentences in its Verdict cell (desk chore 8c, §3.3; A2): the operator's, amber; anyone else's, plain. */
const STRANGER_YOURS = "raised by others — awaiting your verdict";
const STRANGER_OPERATOR = "raised by others — awaiting the operator's verdict";
/** The planted settlement's row of B's table, by its reader — raised at 11:30, so between W1's refused case and its referred one, oldest first. */
const PLANTED_ROW = {
  yours: B_CELLS(STRANGERS_LEG, 40, "—", literal(STRANGER_YOURS), "pending"),
  operator: B_CELLS(STRANGERS_LEG, 40, "—", literal(STRANGER_OPERATOR), "pending"),
};
/** B's table with the planted row in its place. */
const B_TABLE_PLANTED = (planted, table = B_TABLE) => [...table.slice(0, -1), planted, table.at(-1)];
/** B's head as its owner reads it while the planted settlement stands: his menu counts it (A2), Desk · 3. */
const MARTIN_ON_B_PLANTED = [...MARTIN_AT_HALFORD(3), CRUMB(RIVERSIDE), B, B_CHAIN_LINE, ...TABS.martinOnB];
/** B's head as Tom reads it with the auditor's seat staged: B in his menu beside A. */
const TOM_ON_B = [...TOM_AT_HALFORD_B, B, B_CHAIN_LINE, ...TABS.tomOnB];
/**
 * B'S TABLE AS A PARTY READS IT (desk chore 8c, dc8-13): Tom R. is behind every
 * order on B and on every leg, so each row says what a party may know (W1, A1b)
 * — the case whose hold expired as a referred case awaiting a mediator, the
 * hold Priya took in her pictures above still in force, its reason not shown;
 * the planted row plain, the operator's verdict to give.
 */
const B_TABLE_AS_PARTY = [
  B_CELLS(ISSUED, 30, "£30.00", "referred — awaiting a mediator's decision", "pending"),
  B_TABLE_ROW.pending,
  B_TABLE_ROW.settled,
  B_CELLS(STRANGERS_LEG, 50, "—", "refused · reasons not shown to a party", "rejected"),
  B_CELLS(STRANGERS_LEG, 30, "—", "refused · reasons not shown to a party", "reverted"),
  B_CELLS(ISSUED, 100, "£100.00", "decision: recorded — the grounds are not shown to a party", "settled"),
  B_CELLS(ISSUED, 60, "£60.00", "decision: recorded — the grounds are not shown to a party", "reverted"),
  PLANTED_ROW.operator,
  B_CELLS(ISSUED, 20, "£20.00", "referred — held by Priya S\\. until \\d{2}:\\d{2} UTC — the reason is not shown to a party", "pending"),
];
/**
 * THE PLANTED SETTLEMENT'S CASE (desk chore 8c, §3.4), as `body`'s text reads
 * it — its head, *The case*, the legs, the evidence, *The decision* — by its
 * reader: `refuse`, the operator's link first in the decision card's head;
 * `party`, what a party is not shown (Tom R. is on its leg); and `act`, the act
 * row's sentence, the gate's own.
 */
const PLANTED_CASE = ({ refuse, party, act }) => [
  "Case · external · from Tom R. to someone not on your books",
  new RegExp(`^raised 29 Sep 2026, 11:30 UTC \\(our clock — no block time on this row\\) · 40 tokens · reference ${REF}$`),
  "The case",
  ...["chain status", "none published yet"],
  ...["order", "none — raised by others"],
  ...["order-time verdict", "none — raised by others"],
  ...["the operator's verdict", "none yet — awaiting a verdict"],
  ...["drift", party ? "not shown to a party" : "not applicable — raised by others, one verdict"],
  ...["referral", "none — raised by others"],
  "Legs",
  ROW("Leg", "Tokens", "From", "To", "Sender", "Receiver", "Mediator"),
  ROW("0", "40", "Tom R.", "someone not on your books", "pending", "pending", "pending"),
  "Evidence",
  "evidence: none yet",
  "The decision",
  ...(refuse ? ["Refuse"] : []),
  ...["decision", "none recorded yet"],
  ...["holds", "none"],
  ...["exceptions", party ? "not shown to a party" : "none"],
  ...["ours", "no verdict recorded yet"],
  ...["the chain", "no status published yet"],
  ...["act", act],
];

/**
 * AN AUDITOR'S SEAT FOR TOM ON B, FOR TWO PICTURES (desk chore 8c; addendum 1,
 * A4). In the chain set Tom audits A, which is not tokenised there, and B's
 * auditor mediates it too — so the one tab and a stranger's case as an
 * auditor WITHOUT the mediator seat want a seat the fixture does not grant.
 * The run stages one after Tom's `06`, in the fixture's seats' group (`0009`,
 * past its nine), granted by the owner; and removes it by its id after
 * `dc8-14`, and again in the run's `finally`, whatever happens — the planted
 * settlement's precedent. Asked for BROADER THAN THE DELETE (rule 10): no
 * seat by its id, and no live seat of Tom's on B. The fixture's seats are
 * read before the stage and after the removal, logged, and must agree.
 */
const TOM_SEAT_ON_B = { id: "de5cf1a7-0009-4000-8000-0000000000c8", note: "staged by the shots for dc8-13 and dc8-14, and removed after them" };
/** Every seat in the database, a line each — operator, person, asset, role, and whether revoked — in id order. */
async function everySeat(client) {
  const { rows } = await client.query(
    `select t.slug, u.email, a.name, s.role, s.revoked_at is not null as revoked
       from seats s
       join tenants t on t.id = s.tenant_id
       join users u on u.id = s.user_id
       join assets a on a.id = s.asset_id
      order by s.id`,
  );
  return rows.map((row) => `${row.slug} · ${row.email} · ${row.name} · ${row.role}${row.revoked ? " · revoked" : ""}`);
}
/** The seats as they stood before the stage, for the comparison after it. */
let seatsBeforeTomOnB = null;

async function stageTomOnB() {
  await withDatabase(async (client) => {
    seatsBeforeTomOnB = await everySeat(client);
    const { rows } = await client.query(
      `select a.tenant_id, a.id as asset_id, tom.id as tom, martin.id as martin
         from assets a
         join tenants t on t.id = a.tenant_id
         join users tom on tom.email = 'tom@halford.demo'
         join users martin on martin.email = 'martin@halford.demo'
        where t.slug = 'halford-demo' and a.name = $1`,
      [B],
    );
    assert(rows.length === 1, `no single ${B} at halford-demo, or no Tom or Martin, to stage Tom's seat on — is the fixture planted?`);
    await client.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, note) values ($1, $2, $3, $4, 'auditor', $5, $6)`,
      [TOM_SEAT_ON_B.id, rows[0].tenant_id, rows[0].asset_id, rows[0].tom, rows[0].martin, TOM_SEAT_ON_B.note],
    );
  });
  log(`the seats before Tom's is staged on ${B} (${seatsBeforeTomOnB.length}): ${seatsBeforeTomOnB.join(" | ")}`);
  log(`staged an auditor's seat for Tom on ${B} — for dc8-13 and dc8-14`);
}

/** Deletes Tom's staged seat by its id; then asks broader than the delete. Returns the rows the delete took, and the seats left. */
async function unstageTomOnB() {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(`delete from seats where id = $1`, [TOM_SEAT_ON_B.id]);
    const { rows } = await client.query(
      `select count(*)::int as left
         from seats s join users u on u.id = s.user_id join assets a on a.id = s.asset_id
        where s.id = $1 or (u.email = 'tom@halford.demo' and a.name = $2 and s.revoked_at is null)`,
      [TOM_SEAT_ON_B.id, B],
    );
    assert(rows[0].left === 0, `Tom's seat staged on ${B} outlived its pictures: ${rows[0].left} seat(s) by its id, or live and his on ${B}`);
    return { removed: rowCount ?? 0, seats: await everySeat(client) };
  });
}

/** After dc8-14: the seat removed, and the seats as they were before it was staged — said, both. */
async function endTomOnB() {
  const { removed, seats } = await unstageTomOnB();
  assert(removed === 1, `Tom's staged seat on ${B} was not the one row removed after its pictures: ${removed}`);
  assert(
    JSON.stringify(seats) === JSON.stringify(seatsBeforeTomOnB),
    `the seats after Tom's staged seat went are not the seats before it was staged: ${JSON.stringify(seats)} against ${JSON.stringify(seatsBeforeTomOnB)}`,
  );
  log(`✓ Tom's staged seat on ${B} deleted after its two pictures — asked for by its id and his live seats on ${B}: gone`);
  log(`the seats after (${seats.length}), equal to before: ${seats.join(" | ")}`);
}
/** An order's row on B's Orders tab, a table's (desk chore 5, §3.7): placed, the offering, the investor, the tokens, the amount as the page prints it — a literal, never built here — the stored word. */
const ORDER_ROW = (offering, tokens, amount, status) => ROW("29 Sep 2026", offering, "tom@halford.demo", `${tokens}`, amount, status);
/** The same order on its offering's own page, which has no Offering column. */
const OFFERING_ORDER_ROW = (tokens, amount, status) => ROW("29 Sep 2026", "tom@halford.demo", `${tokens}`, amount, status);
const B_TRANCHE = "Riverside Loan Notes — Tranche 1";
/**
 * The planted settlement's leg on the refuse page (dc8-05): Tom's key, which is
 * ours, to the stranger's. The refuse page names a party of ours by its
 * participation id, as 8a's list did — matched, never typed (a sighting for
 * the register: the table and the case page say *Tom R.* of the same key).
 * (8a's *Refused* table's row went with the table, desk chore 8c.)
 */
const PLANTED_LEG = /^leg 0 · 40 tokens · from [0-9a-f-]{36} to someone not on your books$/;
/** An address beneath B, as the tabs and the nested pages link it — B's id learned from the Desk's card, never typed. */
const beneathB = (rest) => new RegExp(`^/o/halford-demo/assets/${ID.B}/${rest}$`);
const CHAIN_PEOPLE = [
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      {
        name: "01-martin-halford-desk-b-tokenised",
        path: () => "/o/halford-demo/desk",
        status: 200,
        // DESK CHORE 3: what awaits him above his cards — he mediates B, where the
        // fixture's W1 cases leave two awaiting a person, the hold expired at the
        // top, then the referred one — and Desk · 2 in the menu on every page
        // (`w3c-01-martin-inbox-two-waiting`'s picture, now the Desk's).
        says: [
          ...MARTIN_AT_HALFORD(2),
          ...DESK_HEAD,
          `${AWAITING} · 2`,
          ON_B(B_ROW.holdExpired),
          ON_B(B_ROW.referred),
          INVITATIONS_PENDING,
          "none",
          SEATS_HEADING,
          A,
          A_LINE,
          "issuer · mediator",
          B,
          B_CHAIN_LINE,
          "mediator",
        ],
        never: ABC_ONLY,
        learn: (html, where) => {
          const ids = learnCards(html, "halford-demo", [A, B], where);
          ID.A = ids[A];
          ID.B = ids[B];
        },
      },
      // C3 click 7's ghost — Martin issues and mediates A, and audits nothing: Audit
      // asked for by address opens the first live tab — Overview, since desk
      // chore 4 — and no audit is on it. (His menu names B since desk chore 4.)
      {
        name: "07-martin-asset-a-audit-ghost",
        path: () => `${at("halford-demo", "A")()}?tab=audit`,
        status: 200,
        contains: [A_LINE, ...OWNER_TABS(1, 0), "Audit · no seat", ROW("Martin H. · you", "issuer · mediator"), "not tokenised", "whole tokens — no fractions"],
        never: [...ABC_ONLY, CAP_TABLE, "Supply check"],
      },
      // DESK CHORE 7 (was `dc4-15-martin-asset-b-overview-panel`): the brief's
      // dc7-01 — B on chain: the row of the Seats card and the On chain card,
      // its four rows and the link to the evidence, its aside speaking as the
      // fixture's data reads (A1 (ii)); the Terms card beneath, W1's live
      // offering's pin a link to its entry in the library. No Tokenize: B is on
      // chain.
      {
        name: "dc7-01-martin-asset-b-overview-on-chain",
        path: at("halford-demo", "B"),
        status: 200,
        startsWith: [...MARTIN_ON_B, ...SEATS_B_MARTIN, ...B_ON_CHAIN, ...ASSET_TERMS(RULE(W1_OFFERING))],
        anchorsInclude: [[`/o/halford-demo/rulesets#${VERSION}`, LABEL]],
        never: [...ABC_ONLY, 'name="tokenizeAssetId"', "/tokenize"],
        learn: (html, where) => {
          const href = `${at("halford-demo", "B")()}/evidence`;
          assert(anchorsOf(html).some(([h, t]) => h === href && t === "The evidence ›"), `${where}: no link "The evidence ›" to ${href}`);
        },
      },
      // DESK CHORE 7 — THE EVIDENCE, A PAGE OF ITS OWN (the brief's dc7-03;
      // §3.2; addendum 1, A1 (i), A3, §B): what the chain recorded for B, by
      // the card's link — the crumb to B, the heading naming it, the sentence;
      // the burst, the fixture's four steps as the drawn table, each line of
      // its events beneath; the keys, seats and service health; B's
      // settlements, a row each.
      {
        name: "dc7-03-martin-asset-b-evidence",
        path: () => `${at("halford-demo", "B")()}/evidence`,
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(2),
          CRUMB(RIVERSIDE, B),
          `The evidence for ${B}`,
          "What the chain recorded for this asset, with full precision, beside what this desk recorded — open any block on Subscan to compare the two.",
          "The burst",
          ROW("Step", "Block", "First observed", "Extrinsic"),
          ...BURST_STEP("register_accounts", "997", "0003e5", "2026-09-29T10:00:15Z"),
          ...BURST_STEP("create_asset", "998", "0003e6", "2026-09-29T10:00:30Z"),
          ...BURST_STEP("register_account_assets", "999", "0003e7", "2026-09-29T10:00:45Z"),
          ...BURST_STEP("mint_asset", "1,000", "0003e8", "2026-09-29T10:01:00Z"),
          BURST_EVENTS("register_accounts", "AccountRegistered"),
          BURST_EVENTS("create_asset", "AssetCreated"),
          BURST_EVENTS("register_account_assets", "AccountAssetRegistered"),
          BURST_EVENTS("mint_asset", "AssetMinted"),
          "Keys, seats and service health",
          "version pair",
          "not recorded — the service has not reported one yet",
          "issuer account",
          KEY,
          "issuer encryption",
          KEY,
          "seat 0",
          /^mediator \+ auditor · 0x[0-9a-f]{8}…[0-9a-f]{6}$/,
          "free seats",
          "1 of 2 free (bring-your-own auditor or regulator)",
          "worker heartbeat",
          "not recorded — no worker has ever reported — is `chain-gateway serve` running?",
          "replica root",
          "not recorded — the service has not reported on its replica yet",
          "jobs",
          "0 queued · 1 failing · nothing queued",
          "Settlements",
          ROW("Status", "Chain", "Order", "Reference"),
          ...EVIDENCE_SETTLEMENTS,
        ],
        // EACH STEP'S WITNESS, BY ITS BLOCK NUMBER (PR 10, 3(c)): the link Subscan resolves.
        anchorsInclude: [997, 998, 999, 1000].map((block) => [`https://polymesh-testnet.subscan.io/block/${block}`, "subscan"]),
        never: [...ABC_ONLY, 'name="tokenizeAssetId"', "/tokenize"],
      },
      // DESK CHORE 7 — THE CARD WHEN SOMETHING NEEDS A PERSON (the brief's
      // dc7-07; addendum 1, A1 (iii)): B's supply read back as 900 and a
      // worker whose last pulse was fifteen minutes ago, planted for this
      // picture and put back after it. The aside the block it is as of, then
      // each finding, in amber; the supply row its own finding, in amber.
      {
        name: "dc7-07-martin-asset-b-overview-exception",
        path: at("halford-demo", "B"),
        before: plantException,
        after: async () => {
          const put = await unplantException();
          assert(put.supply === 1 && put.worker === 1, `the exception on ${B} was not the one supply and the one worker put right after its picture: ${JSON.stringify(put)}`);
          log(`✓ the supply of ${B} put back and the stopped worker's row deleted after its picture — asked for by id, code, asset, instance and block: gone`);
        },
        status: 200,
        startsWith: [...MARTIN_ON_B, ...SEATS_B_MARTIN, ...B_EXCEPTION, ...ASSET_TERMS(RULE(W1_OFFERING))],
        never: [...ABC_ONLY, 'name="tokenizeAssetId"', "/tokenize"],
      },
      // DESK CHORE 1, clicks 4 and 5, BENEATH THE ASSET SINCE DESK CHORE 4 —
      // on the chain layer, where W1's live offering on B carries Tom's orders:
      // B's Offerings, B's Orders, its Settlements with the queue, the
      // offering's orders page and one order's evidence — each id learned from
      // the link before it, never typed.
      //
      // DESK CHORE 5 — B's OFFERINGS, A TABLE (was
      // `dc4-16-martin-asset-b-offerings-publish-form`, the brief's dc5-02): the
      // chain layer's draft tranche — its name no link, — for its pin and its
      // mediator, and PUBLISH, a link to its own page — then W1's live
      // offering, the requirement without its reason. No form on the tab.
      {
        name: "dc5-02-martin-asset-b-offerings-draft-publish",
        path: () => `${at("halford-demo", "B")()}?tab=offerings`,
        status: 200,
        says: [
          ...MARTIN_ON_B,
          "Offerings",
          "New offering",
          OFFERINGS_HEAD,
          ROW("draft", B_TRANCHE, "Halford Demo", "£1.00", "500", "—", "—", "Publish"),
          ROW("live", W1_OFFERING, "Halford Demo", "£1.00", "400", VERSION, "required — pinned at publication by Martin H., 29 Sep 2026, 10:39 UTC", ""),
        ],
        // NO FORM ON THE TAB. (Not a sweep for W1's reason: under `next dev` the payload carries the rows the page AWAITED,
        // reason and all — debug data, measured here — so its absence from the row is the `says` above, asked of what is drawn.)
        never: [...ABC_ONLY, 'name="rulesetVersion"'],
        learn: (html, where) => {
          const link = anchorsOf(html).find(([, text]) => text === W1_OFFERING);
          assert(link, `${where}: ${W1_OFFERING}'s name is not a link to its orders`);
          ID.offeringB = beneathB("offerings/([0-9a-f-]{36})").exec(link[0])?.[1] ?? null;
          assert(ID.offeringB !== null, `${where}: ${W1_OFFERING}'s link is ${link[0]}, not its orders beneath B`);
          // A DRAFT IS NO LINK to its orders page — its one link is its Publish, to its own page beneath it.
          assert(!anchorsOf(html).some(([, text]) => text === B_TRANCHE), `${where}: the draft tranche's name is a link`);
          const publish = anchorsOf(html).filter(([, text]) => text === "Publish");
          assert(publish.length === 1, `${where}: the Publish links are ${JSON.stringify(publish)}, expected the draft's one`);
          ID.draftB = beneathB("offerings/([0-9a-f-]{36})/publish").exec(publish[0][0])?.[1] ?? null;
          assert(ID.draftB !== null, `${where}: the draft's Publish is ${publish[0][0]}, not its publish page beneath B`);
        },
      },
      // DESK CHORE 5 — THE DRAFT'S PUBLISH PAGE (the brief's dc5-03; new): beneath
      // Legal entities › the entity › the asset, headed Publish ⟨the draft⟩; the
      // form the tab carried — the ruleset (a select, whose options are no part
      // of the page's text), the requirement's two choices and its reason,
      // Publish — and Cancel back to the tab. Photographed, not posted.
      {
        name: "dc5-03-martin-asset-b-draft-publish-page",
        path: () => {
          assert(ID.draftB !== null, "the draft's id was not learned from B's Offerings tab before its publish page was opened");
          return `${at("halford-demo", "B")()}/offerings/${ID.draftB}/publish`;
        },
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(2),
          CRUMB(RIVERSIDE, B),
          `Publish ${B_TRANCHE}`,
          "Mediator",
          "a mediator is required",
          "not required",
          "Publish",
          "Cancel",
        ],
        htmlIncludes: ['name="rulesetVersion"', 'name="mediatorRequired"', 'name="mediatorRequirementReason"', '<nav aria-label="Breadcrumb"'],
        never: ABC_ONLY,
        // CANCEL, BACK TO THE TAB IT CAME FROM — B's id learned, so asked once the page is read.
        learn: (html, where) => {
          const cancel = anchorsOf(html).find(([, text]) => text === "Cancel");
          assert(cancel?.[0] === `${at("halford-demo", "B")()}?tab=offerings`, `${where}: Cancel leads to ${cancel?.[0]}, not B's Offerings tab`);
        },
      },
      // DESK CHORE 5 — B's ORDERS, A TABLE (was `dc4-17-martin-asset-b-orders`, the brief's dc5-04).
      {
        name: "dc5-04-martin-asset-b-orders-table",
        path: () => `${at("halford-demo", "B")()}?tab=orders`,
        status: 200,
        // NEWEST FIRST, ACROSS B'S OFFERINGS: W1's four, then the chain layer's tranche's two (its orders carry the verdicts that name its ruleset).
        says: [
          ...MARTIN_ON_B,
          "Orders",
          "newest first · every order across the asset's offerings",
          ORDERS_HEAD,
          ORDER_ROW(W1_OFFERING, 20, "£20.00", "accepted"),
          ORDER_ROW(W1_OFFERING, 30, "£30.00", "accepted"),
          ORDER_ROW(W1_OFFERING, 60, "£60.00", "returned"),
          ORDER_ROW(W1_OFFERING, 100, "£100.00", "accepted"),
          ORDER_ROW(B_TRANCHE, 200, "£200.00", "accepted"),
          ORDER_ROW(B_TRANCHE, 100, "£100.00", "accepted"),
        ],
        never: ABC_ONLY,
        learn: (html, where) => {
          // EVERY ROW'S PLACED DAY A LINK TO ITS ORDER'S OWN PAGE BENEATH B (addendum 2 §1); the newest's id learned for the nested picture.
          const rows = anchorsOf(html).filter(([, text]) => text === "29 Sep 2026");
          const astray = rows.filter(([href]) => !beneathB("orders/[0-9a-f-]{36}").test(href));
          assert(rows.length === 6 && astray.length === 0, `${where}: the Placed links are ${JSON.stringify(rows)}, expected six beneath B`);
          ID.orderB = rows[0][0].split("/").pop();
        },
      },
      // DESK CHORE 8c — B'S ONE SETTLEMENTS TAB, AS ITS OWNER READS IT (was
      // `dc8-06-martin-asset-b-settlements-tab`, 8a's two tables; the brief's
      // dc8-06): a settlement raised by others planted awaiting our verdict for
      // this picture and his next two — the fixture refuses both of its own —
      // a row of the one table among B's eight, oldest first: its Verdict cell
      // amber, the operator's to give (§3.3; addendum 1, A2), its Settlement
      // cell a link to its case, where *Refuse* is. His menu counts it, Desk ·
      // 3 (A2). No form, and no Refuse on the tab.
      {
        name: "dc8-06-martin-asset-b-settlements",
        path: () => `${at("halford-demo", "B")()}?tab=settlements`,
        status: 200,
        before: plantAwaiting,
        says: [...MARTIN_ON_B_PLANTED, SETTLEMENTS_CARD, SETTLEMENTS_ASIDE(B_OPEN), LEAD, SETTLEMENTS_HEAD, ...B_TABLE_PLANTED(PLANTED_ROW.yours)],
        // AMBER IN THE MARKUP, which the body's text cannot show: `Toned`'s one class, on the planted row's sentence.
        htmlIncludes: [`<span class="text-amber-800">${STRANGER_YOURS}</span>`],
        never: [...ABC_ONLY, 'name="refuseSettlementId"', 'name="act"', `/settlements/${PLANTED.id}/refuse`, STRANGER_OPERATOR],
        learn: (html, where) => {
          const id = learnCase(html, PLANTED_ROW.yours, where);
          assert(id === PLANTED.id, `${where}: the planted row's Settlement cell opens the case ${id}, not the planted settlement's`);
        },
      },
      // DESK CHORE 8c — A STRANGER'S CASE WITH THE OPERATOR'S *REFUSE* IN ITS
      // HEAD (was Priya's `dc8-07-priya-asset-b-case-raised-by-others`, the
      // rejected external; the brief's dc8-07): the planted settlement, awaiting
      // our verdict, as its owner reads it — *Refuse* a link to its page, first
      // in the decision card's head (§3.4), and no form.
      {
        name: "dc8-07-martin-asset-b-case-raised-by-others",
        path: () => `${at("halford-demo", "B")()}/cases/${PLANTED.id}`,
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(3),
          CRUMB(RIVERSIDE, B),
          // HIS ACT ROW KEEPS THE GATE'S SENTENCE: the case's act is a mediator's, and this one is the operator's to refuse — the link above it.
          ...PLANTED_CASE({ refuse: true, party: false, act: "raised by others — the operator's to refuse" }),
        ],
        never: [...ABC_ONLY, 'name="refuseSettlementId"', 'name="act"', STRANGER_OPERATOR],
        learn: (html, where) => {
          const href = `${at("halford-demo", "B")()}/settlements/${PLANTED.id}/refuse`;
          assert(anchorsOf(html).some(([h, text]) => h === href && text === "Refuse"), `${where}: no link "Refuse" to ${href}`);
        },
      },
      // DESK CHORE 8a — THE REFUSE PAGE (the brief's dc8-05), read and never
      // posted: the crumb to B, the heading, ruling 31's two truths said at the
      // act, *The settlement* as a record, the one button and *Cancel* — back
      // to the case since desk chore 8c, where the link to it is. The plant is
      // deleted after it.
      {
        name: "dc8-05-martin-asset-b-refuse-page",
        path: () => `${at("halford-demo", "B")()}/settlements/${PLANTED.id}/refuse`,
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(3),
          CRUMB(RIVERSIDE, B),
          "Refuse a settlement raised by others",
          "Refusing records your verdict now; the chain's rejection lands when the runner signs it, and the row stays listed until the chain says so.",
          "The settlement",
          "reference",
          new RegExp(`^${REF}$`),
          "raised",
          "29 Sep 2026, 11:30 UTC (our clock — no block time on this row)",
          "legs",
          PLANTED_LEG,
          "chain status",
          "none published yet",
          "Refuse this settlement",
          "Cancel",
        ],
        htmlIncludes: ['<nav aria-label="Breadcrumb"', 'name="refuseSettlementId"'],
        never: ABC_ONLY,
        learn: (html, where) => {
          const href = `${at("halford-demo", "B")()}/cases/${PLANTED.id}`;
          assert(anchorsOf(html).some(([h, text]) => h === href && text === "Cancel"), `${where}: no link "Cancel" back to the case at ${href}`);
        },
        after: async () => {
          const gone = await unplantAwaiting();
          log(`✓ the settlement planted on ${B} deleted after Martin's three pictures (${gone} rows) — asked for by its id, its reference and any awaiting on B: gone`);
        },
      },
      // The offering's page (was `dc1-07-martin-tranche-b-orders`, then
      // `dc4-19-martin-offering-series-2-beneath-asset`; the brief's dc5-05):
      // titled by the offering, its ancestors as its crumb; its facts line and
      // its Terms — the requirement's reason in quotes — then its orders, a
      // table, each row's Placed day a link beneath the asset.
      {
        name: "dc5-05-martin-offering-series-2-terms",
        path: () => {
          assert(ID.offeringB !== null, `${W1_OFFERING}'s id was not learned from B's Offerings tab before its orders were opened`);
          return `${at("halford-demo", "B")()}/offerings/${ID.offeringB}`;
        },
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(2),
          CRUMB(RIVERSIDE, B),
          W1_OFFERING,
          `an offering of ${B} on Halford Demo`,
          ...TERMS("live", "£1.00", "400", VERSION, `required — "${W1_REASON}" · pinned at publication by Martin H., 29 Sep 2026, 10:39 UTC`),
          "Orders",
          "newest first · 4",
          OFFERING_ORDERS_HEAD,
          OFFERING_ORDER_ROW(20, "£20.00", "accepted"),
          OFFERING_ORDER_ROW(30, "£30.00", "accepted"),
          OFFERING_ORDER_ROW(60, "£60.00", "returned"),
          OFFERING_ORDER_ROW(100, "£100.00", "accepted"),
        ],
        htmlIncludes: ['<nav aria-label="Breadcrumb"'],
        never: [...ABC_ONLY, "← Issuance"],
        learn: (html, where) => {
          // EACH ROW'S PLACED DAY, A LINK TO ITS ORDER'S OWN PAGE BENEATH B (addendum 2 §1).
          const placed = anchorsOf(html).filter(([, text]) => text === "29 Sep 2026");
          assert(placed.length === 4, `${where}: the Placed links are ${JSON.stringify(placed)}, expected one per order`);
          const astray = placed.filter(([href]) => !beneathB("orders/[0-9a-f-]{36}").test(href));
          assert(astray.length === 0, `${where}: Placed links not beneath B: ${JSON.stringify(astray)}`);
        },
      },
      // A NESTED ORDER WITH ITS CRUMB (the order §8; was
      // `dc3-08-martin-order-status-beside-title`): its ancestors — the legal
      // entity, the asset, the offering, each a link — its own words once, as
      // its title, its status in a pill beside them; the evidence beneath.
      {
        name: "dc4-20-martin-nested-order-crumb",
        path: () => {
          assert(ID.orderB !== null, "no order's id was learned from B's Orders tab before its evidence was opened");
          return `${at("halford-demo", "B")()}/orders/${ID.orderB}`;
        },
        status: 200,
        startsWith: [
          ...MARTIN_AT_HALFORD(2),
          CRUMB(RIVERSIDE, B, W1_OFFERING),
          new RegExp(`^${ORDER_TITLE}$`),
          /^(submitted|accepted|refused|unfilled|returned)$/,
        ],
        contains: ["Verdict", "Ledger", "Events"],
        htmlIncludes: ['</h1><span class="rounded-full', `<nav aria-label="Breadcrumb"`],
        // THE PAGE'S NAME ONCE (addendum 1): the crumb is the ancestors — a title in it would read "… › n tokens · date".
        never: [...ABC_ONLY, "← Orders"],
      },
    ],
  },
  {
    who: "priya",
    email: "priya@halford.demo",
    landing: { path: "/o", never: ASSET_NAMES },
    shots: [
      // DESK CHORE 3 — PRIYA'S DESK ON THE CHAIN LAYER: Desk · 2 in the menu and
      // YOUR ASSETS beneath it; on the page what awaits her on B, the hold
      // expired at the top, then her cards. (The order's set asked for *Desk ·
      // 1*; the fixture's chain layer leaves her two.)
      {
        name: "dc3-09-priya-desk-awaiting-and-your-assets",
        path: () => "/o/halford-demo/desk",
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(2),
          ...DESK_HEAD,
          `${AWAITING} · 2`,
          ON_B(B_ROW.holdExpired),
          ON_B(B_ROW.referred),
          SEATS_HEADING,
          A,
          A_LINE,
          "mediator",
          B,
          B_CHAIN_LINE,
          "mediator · auditor",
        ],
        never: ABC_ASSETS,
      },
      // DESK CHORE 7 (was `dc4-21-priya-asset-b-overview-panel-no-tokenize`):
      // the brief's dc7-02 — the card is a seat's too: supply, the burst, the
      // service are professionals' facts. No Tokenize, and the rules as words
      // alone.
      {
        name: "dc7-02-priya-asset-b-overview-on-chain",
        path: at("halford-demo", "B"),
        status: 200,
        startsWith: [...PRIYA_ON_B, ...SEATS_B_PRIYA, ...B_ON_CHAIN, ...ASSET_TERMS(RULE(W1_OFFERING))],
        never: [...ABC_ASSETS, 'name="tokenizeAssetId"', "/rulesets#", "/tokenize", "Breadcrumb"],
      },
      // DESK CHORE 8c — B'S ONE SETTLEMENTS TAB, AS A MEDIATOR READS IT (was
      // `dc8-01-priya-asset-b-mediate-table`; the brief's dc8-01): one card,
      // its aside amber with B's open exceptions, the lead, and every
      // settlement of B a row — the expired hold at the top, then oldest first
      // — each Settlement cell a link to its case's own page, from which the
      // four cases below are learned. The settlement raised by others planted
      // again for this picture alone: a row of hers too, PLAIN — the
      // operator's verdict to give, not hers (§3.3; addendum 1, A2). No form.
      {
        name: "dc8-01-priya-asset-b-settlements",
        path: () => `${at("halford-demo", "B")()}?tab=settlements`,
        status: 200,
        before: plantAwaiting,
        after: async () => {
          const gone = await unplantAwaiting();
          log(`✓ the settlement planted on ${B} deleted after Priya's picture (${gone} rows) — asked for by its id, its reference and any awaiting on B: gone`);
        },
        says: [...PRIYA_ON_B, SETTLEMENTS_CARD, SETTLEMENTS_ASIDE(B_OPEN), LEAD, SETTLEMENTS_HEAD, ...B_TABLE_PLANTED(PLANTED_ROW.operator)],
        never: [...ABC_ASSETS, "Chain asset id", 'name="act"', STRANGER_YOURS],
        learn: (html, where) => {
          ID.caseReferred = learnCase(html, B_TABLE_ROW.referred, where);
          ID.caseAffirmed = learnCase(html, B_TABLE_ROW.affirmed, where);
          ID.caseRefused = learnCase(html, B_TABLE_ROW.refused, where);
          const planted = learnCase(html, PLANTED_ROW.operator, where);
          assert(planted === PLANTED.id, `${where}: the planted row's Settlement cell opens the case ${planted}, not the planted settlement's`);
        },
      },
      // DESK CHORE 8a — THE REFERRED CASE, AWAITING PRIYA (was
      // `08-priya-asset-b-case-referred-act-offered`; the brief's dc8-02): the
      // requirement and who pinned it, the second run not yet judged, R-21's
      // reading — and the acts as links in the decision card's head, each to a
      // page of its own. No form.
      {
        name: "dc8-02-priya-asset-b-case-referred",
        path: atCase("halford-demo", "B", "caseReferred"),
        status: 200,
        contains: [
          "Case · issuance → Tom R.",
          "raised 29 Sep 2026, 11:41 UTC (our clock — no block time on this row) · 20 tokens · £20.00 · reference ",
          "20 tokens · £20.00 · by Tom R. · placed 29 Sep 2026, 11:40 UTC",
          // THE SECOND RUN IS THE DECISION'S (W1 addendum 3, #4).
          "not yet judged — runs when a decision is made",
          REFERRAL,
          // W2 — R-21: the rules' answer now, recorded nowhere.
          "provisional: recorded nowhere; the run that binds is made at the decision",
          ROW("0", "20", "Riverside Developments Ltd", "Tom R.", "affirmed", "affirmed", "pending"),
          "none yet — yours to make",
        ],
        never: [...ABC_ASSETS, "Settling", "Returned", 'name="act"'],
        learn: (html, where) => {
          for (const [act, text] of [["affirm", "Affirm"], ["refuse", "Refuse"], ["hold", "Hold"]]) {
            const href = atAct("halford-demo", "B", "caseReferred", act)();
            assert(anchorsOf(html).some(([h, said]) => h === href && said === text), `${where}: no link "${text}" to ${href}`);
          }
        },
      },
      // DESK CHORE 8a — THE AFFIRM PAGE (the brief's dc8-03), read and not
      // sent: the crumb ending at the case, the heading, the sentence that says
      // it cannot be undone, the case's record, the reason and the note.
      {
        name: "dc8-03-priya-asset-b-case-affirm-page",
        path: atAct("halford-demo", "B", "caseReferred", "affirm"),
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(2),
          "Affirm the case",
          "Affirming records your decision with its reason and queues the mediator's affirmation on chain; it cannot be undone.",
          ...REFERRED_RECORD,
          "Affirm",
          "Cancel",
        ],
        htmlIncludes: ['name="reasonCode"', 'name="note"'],
        never: [...ABC_ASSETS, 'name="holdHours"'],
      },
      // DESK CHORE 8a — THE HOLD PAGE BEFORE THE PRESS (the brief's dc8-04):
      // the hours, their default and ceiling, and the hint that says them (A5).
      {
        name: "dc8-04-priya-asset-b-case-hold-page",
        path: atAct("halford-demo", "B", "caseReferred", "hold"),
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(2),
          "Hold the case",
          "Holding keeps the case for the hours you give; nothing moves on chain, and another mediator sees who has it and until when.",
          ...REFERRED_RECORD,
          // A5: THE HINT THAT SAYS THE HOURS' DEFAULT AND CEILING; the button says Hold.
          "hours — 24 unless you change it, at most 120",
          "Hold",
          "Cancel",
        ],
        htmlIncludes: ['name="reasonCode"', 'name="note"', 'name="holdHours"'],
        never: ABC_ASSETS,
      },
      // …HELD THROUGH ITS PAGE, as a person holds it: the reason, a note, one
      // hour — and the page comes back to the case saying so. A hold judges
      // nothing (addendum 3, #4): the second run waits for the decision.
      // Per run, by the hold's clocks.
      {
        name: "09-priya-asset-b-case-referred-held",
        path: atAct("halford-demo", "B", "caseReferred", "hold"),
        status: 200,
        act: { button: "Hold", reason: "HOLD_AWAITING_DOCUMENTS", note: "asked for the source of funds", hours: "1", lands: "held" },
        contains: [
          "held — a note for people: nothing moves on chain, and a second mediator sees who has it",
          "not yet judged — runs when a decision is made",
          "not assessable — no settlement-time verdict yet",
          'hold by Priya S. (mediator) · awaiting documents · "asked for the source of funds" · ',
          " UTC · in force",
          "none yet — yours to make",
        ],
        never: [...ABC_ASSETS, "Settling", "Returned"],
      },
      // …and the table says who has it, and until when. Per run, by the hold's
      // clock. (Was `10-priya-asset-b-queue-held`; the one tab since desk chore 8c.)
      {
        name: "10-priya-asset-b-settlements-held",
        path: () => `${at("halford-demo", "B")()}?tab=settlements`,
        status: 200,
        says: [...PRIYA_ON_B, SETTLEMENTS_CARD, SETTLEMENTS_ASIDE(B_OPEN), LEAD, SETTLEMENTS_HEAD, ...B_TABLE_HELD],
        never: [...ABC_ASSETS, "Chain asset id"],
      },
      // W1 — A DECISION RECORDED, on the case's own page since desk chore 8a:
      // Priya's affirmation, the verdict the key signed against, the block the
      // signature landed in, the lost event and the one control that completes
      // it (R-22). DESK CHORE 5 (was `11-priya-asset-b-case-affirmed-decision`,
      // the brief's dc5-06): the referral's pin and the decision in the body's clock.
      {
        name: "dc5-06-priya-asset-b-case-affirmed-clocks",
        path: atCase("halford-demo", "B", "caseAffirmed"),
        status: 200,
        contains: [
          "Case · issuance → Tom R.",
          REFERRAL,
          "SETTLE · allowed · reasons: none · ruleset ",
          ROW("0", "100", "Riverside Developments Ltd", "Tom R.", "finalized", "finalized", "affirmed"),
          'affirmed by Priya S. (mediator) · reviewed — no concern · "checked against the register" · 29 Sep 2026, 10:45 UTC · verdict ',
          "the mediator's affirmation: signed at block 1010",
          // W2 §7 — ITS `SettlementDecided` LEFT UNWRITTEN ON PURPOSE: the exception, and the one control that completes it (R-22).
          "event · open · SettlementDecided not recorded for decision ",
        ],
        never: [...ABC_ASSETS, "Settling", "Returned"],
        learn: (html, where) => {
          // THE ONE CONTROL, A LINK TO ITS PAGE in the decision card's head (desk chore 8a, §3.2).
          const href = atAct("halford-demo", "B", "caseAffirmed", "complete")();
          assert(anchorsOf(html).some(([h, text]) => h === href && text === "Complete the decision"), `${where}: no link "Complete the decision" to ${href}`);
        },
      },
      // W1 — A REFUSAL AND ITS MONEY, on the case's own page: the mediator's
      // refusal signed, both reverts, and the ledger's mirror of the order's
      // consideration posted (R-18).
      {
        name: "12-priya-asset-b-case-refused-reversal",
        path: atCase("halford-demo", "B", "caseRefused"),
        status: 200,
        contains: [
          "Case · issuance → Tom R.",
          'refused by Priya S. (mediator) · source of funds unclear · "the source of funds was not shown" · 29 Sep 2026, 11:04 UTC · verdict ',
          "the mediator's refusal: signed at block 1016",
          "the money's return: posted — order.refused:",
          ROW("0", "60", "Riverside Developments Ltd", "Tom R.", "affirmed", "affirmed", "rejected"),
          "sender_revert_affirmation",
          "receiver_revert_affirmation",
        ],
        never: [...ABC_ASSETS, "Settling"],
      },
      // C3 click 5's picture, on the scratch — B's Audit tab, as its auditor reads it:
      // the register short of the settlements by 300, the steps the fixture never
      // notarised, the sender's revert that never landed, W2's ten exceptions with
      // Priya's one attestation. DESK CHORE 8b (§3.4; addendum 1): FOUR CARDS THAT
      // STATE THEIR RESULT — amber where a check fails — their tables behind
      // disclosures, shut; the exceptions and the attestations as tables, each
      // act a link. No form: the picture stands still from run to run.
      {
        name: "04-priya-asset-b-audit-exceptions",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        says: [...PRIYA_ON_B, ...B_AUDIT()],
        attestationFiles: 1,
        // THE INVESTOR'S "Returned", AS A WORD: the auditor's code `OrderReturned` (R-22) is no investor's word.
        never: [...ABC_ASSETS, "Chain asset id", /\bReturned\b/, "Settling", ...RETIRED, 'name="act"'],
      },
      // …at a chosen block below the cursor: the cap table follows it, *the checks* says where they are, and they stay at the cursor.
      {
        name: "05-priya-asset-b-audit-at-a-block",
        path: () => `${at("halford-demo", "B")()}?tab=audit&block=1003`,
        status: 200,
        contains: [
          "at block 1,003 — chosen",
          // DESK CHORE 8c (§3.5): the card spells its block as the cap table does; the attestation's file keeps the bare number.
          "the checks below are at the cursor, block 2,000 — a settlement's state is current, not historical",
          // W2, RULING 14: a historical read is no comparison.
          "diff: shown at the cursor only",
          "the four do not agree",
        ],
        never: [...ABC_ASSETS, "Chain asset id", 'name="act"'],
      },
      // DESK CHORE 8b — the walk's pictures (§0.11; A6: Priya on B, the chain set's auditor). dc8-08: the tab as 04 has
      // it, read for the walk sheet — the four results in the cards' heads, the disclosures shut.
      {
        name: "dc8-08-priya-asset-b-audit-cards",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        says: [...PRIYA_ON_B, ...B_AUDIT()],
        never: [...ABC_ASSETS, "<details open", 'name="act"'],
      },
      // dc8-09: Verdict coverage's settled table, opened by its summary as a person opens it — the one picture that clicks.
      {
        name: "dc8-09-priya-asset-b-audit-settled-open",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        open: "Show the 2 settled",
        says: [...PRIYA_ON_B, ...B_AUDIT({ settledOpen: true })],
        never: [...ABC_ASSETS, 'name="act"'],
      },
      // dc8-10: an exception's act page — B's open supply exception, explain — read and never posted: the record, the
      // note, the button and Cancel. The key travels encoded once (§10.2).
      {
        name: "dc8-10-priya-asset-b-explain-page",
        path: () => `${at("halford-demo", "B")()}/exceptions/${encodeURIComponent("supply:positions-vs-settled")}/explain`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(2),
          "Explain an exception",
          "Explaining records why this exception stands, in your note; it stays on the list until it is closed, and every change keeps who, when and why.",
          "The exception",
          ...["kind", "supply", "subject", "the asset", "block", "2,000"],
          ...["detail", "settled 300 · in positions 0 — the register is short of the settlements by 300", "status", "open"],
          ...["last", "nobody yet — raised by the checks"],
          "Explain",
          "Cancel",
        ],
        htmlIncludes: ['name="key" value="supply:positions-vs-settled"', 'placeholder="a note — required"'],
        never: [...ABC_ASSETS],
      },
      // dc8-11: the record page — the subjects as the tab's form offered them, the detail, Record and Cancel.
      {
        name: "dc8-11-priya-asset-b-record-page",
        path: () => `${at("halford-demo", "B")()}/exceptions/new`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(2),
          "Record an exception",
          "A finding of yours, on a settlement, a holder or the asset; it stands until you close it, and every change keeps who, when and why.",
          "Record",
          "Cancel",
        ],
        // A SELECT'S OPTIONS ARE NO PART OF WEBKIT'S PAGE TEXT: the subjects read from the markup.
        htmlIncludes: ['name="act" value="record"', 'name="subject"', 'value="asset"', 'placeholder="a detail in your words"'],
        never: [...ABC_ASSETS],
      },
      // dc8-12: the attest page — the cursor and the four checks' results, the two dates with their defaults, the
      // finding, Attest and Cancel. THE ONE PICTURE THAT MOVES BY THE DAY: its default end date is today's.
      {
        name: "dc8-12-priya-asset-b-attest-page",
        path: () => `${at("halford-demo", "B")()}/attestations/new`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(2),
          "Attest",
          "Attesting freezes the cap table and the four checks at the cursor, with the exceptions in scope and your finding, as a document with its sum; it cannot be changed, only followed by another.",
          "The checks",
          "cursor",
          // THE HELD CURSOR'S AGE, the run's own: matched, never typed.
          /^at block 2,000 — the projection's cursor, (?:under a minute|\d+ min) ago$/,
          ...["cap table", "at block 2,000 — the cursor", "supply", "the four do not agree"],
          ...["coverage", "2 of 2 carry their decision", "evidence", "7 steps missing"],
          "from",
          "to",
          "Attest",
          "Cancel",
        ],
        htmlIncludes: ['name="act" value="attest"', 'name="periodFrom"', 'name="periodTo"', 'name="finding"'],
        never: [...ABC_ASSETS],
      },
    ],
  },
  {
    who: "tom",
    email: "tom@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ["Riverside", ...ABC_ONLY] },
    shots: [
      // Tom on A, the fixture's untokenised asset: the tab is his, and says there is nothing on chain.
      {
        name: "06-tom-asset-a-audit-not-tokenised",
        path: () => `${at("halford-demo", "A")()}?tab=audit`,
        status: 200,
        says: [
          ...TOM_AT_HALFORD,
          A,
          A_LINE,
          ...TABS.tomOnA,
          CAP_TABLE,
          NOT_TOKENISED,
        ],
        never: [...ABC_ONLY, "Riverside"],
      },
      // DESK CHORE 8c — THE ONE TAB AS ITS AUDITOR READS IT (the brief's
      // dc8-13; addendum 1, A4): an auditor's seat staged for Tom on B for this
      // picture and the next, and the settlement raised by others planted
      // again. Read-only: Tom R. is behind every order on B and on every leg,
      // so each row says what a party may know; the planted row plain, the
      // operator's verdict to give. No act anywhere.
      {
        name: "dc8-13-tom-asset-b-settlements",
        path: () => `${at("halford-demo", "B")()}?tab=settlements`,
        status: 200,
        before: async () => {
          await stageTomOnB();
          await plantAwaiting();
        },
        says: [...TOM_ON_B, SETTLEMENTS_CARD, SETTLEMENTS_ASIDE(1), LEAD, SETTLEMENTS_HEAD, ...B_TABLE_AS_PARTY],
        // NO ROW OF HIS IS AMBER: the operator's sentence and a mediator's are not his (A1, A2).
        never: [...ABC_ONLY, 'name="act"', STRANGER_YOURS, "awaiting your decision", /text-amber-800">(?:raised by others|referred|hold expired)/],
        learn: (html, where) => {
          const planted = learnCase(html, PLANTED_ROW.operator, where);
          assert(planted === PLANTED.id, `${where}: the planted row's Settlement cell opens the case ${planted}, not the planted settlement's`);
        },
      },
      // …and the planted stranger's case as Tom (the brief's dc8-14): read-only,
      // no act in the decision card's head, its last row the gate's sentence —
      // no mediator seat on this asset. Then the plant and the seat go, each by
      // its id, and the fixture's seats read as they were.
      {
        name: "dc8-14-tom-asset-b-case-raised-by-others",
        path: () => `${at("halford-demo", "B")()}/cases/${PLANTED.id}`,
        status: 200,
        says: [...TOM_AT_HALFORD_B, ...PLANTED_CASE({ refuse: false, party: true, act: "no mediator seat on this asset" })],
        never: [...ABC_ONLY, 'name="act"', 'name="refuseSettlementId"', `/settlements/${PLANTED.id}/refuse`],
        after: async () => {
          const gone = await unplantAwaiting();
          log(`✓ the settlement planted on ${B} deleted after Tom's two pictures (${gone} rows) — asked for by its id, its reference and any awaiting on B: gone`);
          await endTomOnB();
        },
      },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* CHAIN CHORE 3 — the halt on the desk (the order §0.11; addendum 1)  */
/* ------------------------------------------------------------------ */

/** 30 October's halt, as the watcher raised it — the text `serve` records. */
const HALT_TEXT =
  "HALTED: block 26495436 executed under runtime 8001030 — neither vendored 8001020 nor a proven-compatible prior spec; fix: vendor-metadata against 8001030, prove the roster's layouts, commit both";
/** The finding the halt makes, two hours old, wherever the findings are said. */
const HALT_FINDING = "the watcher halted 2 h ago at block 26,495,435 — chain-derived state is stale; the fix is the gateway's README (vendor-metadata)";
/** The Desk's line's head, and its amber as `Toned` draws it. */
const GATEWAY = "The chain gateway needs a person";
const GATEWAY_AMBER = `<span class="text-amber-800">${GATEWAY} — `;
const PULSE_FINDING = "no pulse for 3 min — is chain-gateway serve running?";
/** The three states a picture plants on the gateway's row: halted two hours (a fresh pulse), a pulse three minutes old, quiet. */
const HALTED = { heartbeatSecondsAgo: 0, halt: { secondsAgo: 2 * 3600 + 600, block: 26_495_435n, text: HALT_TEXT } };
const STALE = { heartbeatSecondsAgo: 180 };
const QUIET_GATEWAY = { heartbeatSecondsAgo: 0 };
/** The status row held for the picture in hand — put back by its `after`, and by the run's `finally` whatever failed. */
let heldStatus = null;
const plantStatus = (plant) => async () => {
  heldStatus = await holdStatus(plant);
  log(`planted the gateway's row for one picture — ${plant.halt ? "halted at block 26,495,435, two hours" : `a pulse ${plant.heartbeatSecondsAgo} s old, no halt`}`);
};
const releaseStatus = async () => {
  const held = heldStatus;
  heldStatus = null;
  if (!held) return;
  await held.release();
  log("✓ the gateway's row put back as found — and no row carries the planted halt or pulse");
};

/**
 * THE SEVEN PICTURES (the order §0.11), the chain run's: Martin's Desk with the line under a halt (cc3-01), B's
 * Overview with the card's head amber (cc3-02 — B, the fixture's one tokenised asset; A is not on chain), B's evidence
 * page's `watcher` row (cc3-03), Tom's Audit tab on B with the Cap table head (cc3-04, his auditor's seat staged on B as
 * desk chore 8c staged it), Martin's Desk under a stale pulse (cc3-05), Priya's Desk under the same halt — no line
 * (cc3-06) — and Martin's Desk with the gateway quiet (cc3-07). THE FIXTURE'S OWN FAILING JOB SPEAKS TOO: its chain
 * layer plants B's revert job failed three times (`fixture-desk.mjs`), so Martin's line carries `1 job failing in the
 * operator's queue` in every one of his pictures, and his Desk is never silent on this fixture — the line's silence is
 * proven by the suite's tests, not by a picture here.
 */
const CC3_PEOPLE = [
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      {
        name: "cc3-01-martin-desk-the-gateway-halted",
        path: () => "/o/halford-demo/desk",
        status: 200,
        before: plantStatus(HALTED),
        contains: [GATEWAY, HALT_FINDING],
        htmlIncludes: [GATEWAY_AMBER],
        never: ABC_ONLY,
        learn: (html, where) => {
          const ids = learnCards(html, "halford-demo", [A, B], where);
          ID.A = ids[A];
          ID.B = ids[B];
        },
        after: releaseStatus,
      },
      {
        name: "cc3-02-martin-asset-b-overview-on-chain-amber",
        path: () => at("halford-demo", "B")(),
        status: 200,
        before: plantStatus(HALTED),
        // THE ROW AS PLANTED: a pulse and a halt, no block synced — so the head leads with that; then the fixture's own
        // failing job, the findings' first; then the halt — all in amber (the markup escapes the apostrophe).
        // THE ROW AS PLANTED: a pulse and a halt, no block synced — so the head leads with that; then the fixture's own
        // failing job, the findings' first; then the halt — all in amber, one line.
        contains: [HALT_FINDING],
        htmlIncludes: [
          `<span class="text-amber-800">no block synced yet · 1 job failing in the operator's queue · ${HALT_FINDING}</span>`,
        ],
        never: [...ABC_ONLY, GATEWAY],
        after: releaseStatus,
      },
      {
        name: "cc3-03-martin-asset-b-evidence-watcher-halted",
        path: () => `${at("halford-demo", "B")()}/evidence`,
        status: 200,
        before: plantStatus(HALTED),
        contains: ["halted at block 26,495,435 since ", HALT_TEXT],
        htmlIncludes: ['<span class="text-amber-800">halted at block 26,495,435 since '],
        never: [...ABC_ONLY, GATEWAY],
        after: releaseStatus,
      },
      {
        name: "cc3-05-martin-desk-the-pulse-stale",
        path: () => "/o/halford-demo/desk",
        status: 200,
        before: plantStatus(STALE),
        contains: [GATEWAY, PULSE_FINDING],
        htmlIncludes: [GATEWAY_AMBER],
        never: [...ABC_ONLY, "the watcher halted"],
        after: releaseStatus,
      },
      {
        name: "cc3-07-martin-desk-the-gateway-quiet-one-job-failing",
        path: () => "/o/halford-demo/desk",
        status: 200,
        before: plantStatus(QUIET_GATEWAY),
        // THE FIXTURE'S FAILING JOB, AND NOTHING OF THE GATEWAY'S OWN: no halt, no stale pulse, no worker missing.
        contains: [`${GATEWAY} — 1 job failing in the operator's queue`],
        never: [...ABC_ONLY, "the watcher halted", "no pulse for", "no worker has reported yet"],
        after: releaseStatus,
      },
    ],
  },
  {
    who: "tom",
    email: "tom@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ["Riverside", ...ABC_ONLY] },
    shots: [
      {
        name: "cc3-04-tom-asset-b-audit-cap-table-halted",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        before: async () => {
          await stageTomOnB();
          await plantStatus(HALTED)();
        },
        contains: [CAP_TABLE, "— the cursor · the watcher halted 2 h ago"],
        htmlIncludes: ["the cursor · the watcher halted 2 h ago</span>"],
        never: [...ABC_ONLY, GATEWAY],
        after: async () => {
          await releaseStatus();
          await endTomOnB();
        },
      },
    ],
  },
  {
    who: "priya",
    email: "priya@halford.demo",
    // SHE SITS AT TWO OPERATORS, so she lands on the chooser — the chain run's own landing for her.
    landing: { path: "/o", never: ASSET_NAMES },
    shots: [
      {
        name: "cc3-06-priya-desk-under-the-halt-no-line",
        path: () => "/o/halford-demo/desk",
        status: 200,
        before: plantStatus(HALTED),
        // HER PROFILE BLOCK NAMES HER OTHER OPERATOR (ABC Fintech), so its words are not swept here; the line is.
        never: [GATEWAY, "the watcher halted"],
        after: releaseStatus,
      },
    ],
  },
];

/**
 * DESK CHORE 9 — THE HOLDERS TAB'S NINE (the order §0.10; addendum 1, F):
 * Martin's Holders tab on B — one holder, the totals (dc9-01), the CSV read
 * back against the table's row, the tab row measured; sorted by Holder, the
 * arrow moved (dc9-02); the search *tom* (dc9-03); a search with no match
 * (dc9-04); a chosen block before the first settlement — no holder at this
 * block (dc9-05); a block above the cursor — refused, the controls kept
 * (dc9-06); Tom's Audit card with the link (dc9-07) and his Holders tab live
 * (dc9-08), his auditor's seat staged on B as 8c's A4 staged it and the seats
 * counted before and after; Priya's page on A with the ghost (dc9-09) — she
 * holds B's auditor seat, so on B the tab is live for her. B's register is Tom
 * alone, 300 (the fixture, desk chore 9); the cursor is held at 2,000.
 */
const FIXTURE_DC9 = deskFixture();
const TOM_KEY = `0x${FIXTURE_DC9.chain.investorAccount.accountKey.toString("hex")}`;
const TOM_SHORT = `${TOM_KEY.slice(0, 10)}…${TOM_KEY.slice(-6)}`;
const B_TOTALS = "issued 300 of 1,000 · unissued 700 — with Riverside Developments Ltd";
/** The tab row as each reader draws it, measured (desk chore 9, the order §0.4) — said at the run's end. */
const TAB_WIDTHS = {};

/** THE TAB ROW AT THE DRAWN WIDTH (the order §0.4): the labels' extent, and that it is one line — asked of the page a person sees. */
const tabRow = (who) => async (page, where) => {
  const boxes = await page.locator('nav[aria-label="Tabs"] li').evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top };
    }),
  );
  const room = await page.locator('nav[aria-label="Tabs"] ul').evaluate((list) => list.getBoundingClientRect().width);
  const width = Math.max(...boxes.map((box) => box.right)) - Math.min(...boxes.map((box) => box.left));
  // ONE LINE IS ONE TOP: every label's top the same (a pixel's measure, never money — and spelled so `money-boundary` agrees).
  const lines = new Set(boxes.map((box) => Math.trunc(box.top))).size;
  assert(boxes.length === 6, `${where}: ${boxes.length} tabs in the row, expected six`);
  assert(lines === 1, `${where}: the tab row wraps onto ${lines} lines (${px(width)} px in ${px(room)})`);
  TAB_WIDTHS[who] = { width, room };
  log(`✓ ${who}'s tab row: ${px(width)} px of ${px(room)}, one line`);
};

/** A measure in pixels to a tenth, for the log. */
const px = (value) => value.toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** A day as the table prints it (`29 Sep 2026`), as the file writes it (`2026-09-29`). */
const isoOfDay = (said) => new Date(`${said} 00:00 UTC`).toISOString().slice(0, 10);

/**
 * THE FILE AGAINST THE TABLE (the order §0.10): the CSV the page links to, fetched in this session — its name, its
 * header and its one row — and that row against the table's first, as the markup draws it: the name, the full key
 * the Holder cell's title carries, the figures unformatted, the days as ISO days, the settlements.
 */
async function csvAgainstTable(page, where) {
  const href = await page.locator("a", { hasText: "Download CSV" }).getAttribute("href");
  assert(href !== null, `${where}: no Download CSV link`);
  const fetched = await page.request.get(`${ORIGIN}${href}`);
  assert(fetched.status() === 200, `${where}: the CSV at ${href} answered ${fetched.status()}`);
  const disposition = fetched.headers()["content-disposition"];
  assert(disposition === 'attachment; filename="riverside-loan-notes-holders-at-2000.csv"', `${where}: the CSV is named ${disposition}`);
  const lines = (await fetched.text()).split("\r\n");
  const row = page.locator("table tbody tr").first();
  const cells = await row.locator("td").allInnerTexts();
  const key = await row.locator("td span[title]").first().getAttribute("title");
  const name = (cells[0] ?? "").split("\n")[0]?.trim();
  const fromTable = [name, key, cells[1]?.replaceAll(",", ""), cells[2]?.replace(/%$/, ""), isoOfDay(cells[3] ?? ""), isoOfDay(cells[4] ?? ""), cells[5]].join(",");
  assert(lines[0] === "holder,account_key,held,of_issued,since,last_settled,settlements", `${where}: the CSV's header is ${lines[0]}`);
  assert(lines[1] === fromTable, `${where}: the CSV's first row is ${lines[1]}, and the table's reads ${fromTable}`);
  assert(lines.length === 3 && lines[2] === "", `${where}: the CSV carries ${lines.length - 2} rows past the header, the table one`);
  log(`✓ the CSV agrees with the table: ${lines[0]} / ${lines[1]}`);
}

const DC9_PEOPLE = [
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: {
      path: "/o/halford-demo/desk",
      never: ABC_ONLY,
      learn: (html, where) => {
        const ids = learnCards(html, "halford-demo", [A, B], where);
        ID.A = ids[A];
        ID.B = ids[B];
      },
    },
    shots: [
      {
        name: "dc9-01-martin-asset-b-holders-one-holder-the-totals",
        path: () => `${at("halford-demo", "B")()}?tab=holders`,
        status: 200,
        contains: ["Holders · 1", "at block 2,000 — the cursor", "Tom R.", TOM_SHORT, "100.0%", "29 Sep 2026", B_TOTALS, "Download CSV"],
        htmlIncludes: [`<span title="${TOM_KEY}" class="flex flex-col">`, 'aria-sort="descending"'],
        never: ABC_ONLY,
        inspect: async (page, where) => {
          await csvAgainstTable(page, where);
          await tabRow("Martin")(page, where);
        },
      },
      {
        name: "dc9-02-martin-asset-b-holders-sorted-by-holder",
        path: () => `${at("halford-demo", "B")()}?tab=holders&sort=holder&dir=asc`,
        status: 200,
        contains: ["Tom R.", B_TOTALS],
        htmlIncludes: ['aria-sort="ascending"', '<span aria-hidden="true"> ↑</span>'],
        never: ABC_ONLY,
      },
      {
        name: "dc9-03-martin-asset-b-holders-search-tom",
        path: () => `${at("halford-demo", "B")()}?tab=holders&q=tom`,
        status: 200,
        contains: ["Tom R.", TOM_SHORT],
        // THE SEARCH KEPT: the field's own value, and the block form's hidden copy of it.
        htmlIncludes: ['name="q" value="tom"', 'type="hidden" name="q" value="tom"'],
        never: ABC_ONLY,
      },
      {
        name: "dc9-04-martin-asset-b-holders-search-no-match",
        path: () => `${at("halford-demo", "B")()}?tab=holders&q=zzz`,
        status: 200,
        contains: ['no holder matches "zzz"'],
        never: [...ABC_ONLY, TOM_SHORT],
      },
      {
        name: "dc9-05-martin-asset-b-holders-before-the-first-settlement",
        path: () => `${at("halford-demo", "B")()}?tab=holders&block=1002`,
        status: 200,
        contains: ["at block 1,002 — chosen · the cursor is at 2,000", "no holder at this block — issued 0 of 1,000"],
        never: [...ABC_ONLY, TOM_SHORT],
      },
      {
        name: "dc9-06-martin-asset-b-holders-above-the-cursor-refused",
        path: () => `${at("halford-demo", "B")()}?tab=holders&block=2001`,
        status: 200,
        contains: ["block 2,001 is above the projection's cursor, block 2,000 — the projection cannot answer past what it has read", "as at block"],
        never: [...ABC_ONLY, "Download CSV", TOM_SHORT],
      },
    ],
  },
  {
    who: "tom",
    email: "tom@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ["Riverside", ...ABC_ONLY] },
    shots: [
      {
        name: "dc9-07-tom-asset-b-audit-cap-table-show-the-holders",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        before: stageTomOnB,
        contains: [CAP_TABLE, "one — Tom R. · 300", "Show the holders"],
        get anchorsInclude() {
          return [[`${at("halford-demo", "B")()}?tab=holders`, "Show the holders"]];
        },
        never: ABC_ONLY,
        // THE CAP TABLE CARD HOLDS NO DISCLOSURE NOW (addendum 1, G) — asked of that card alone: the coverage card's stays.
        inspect: async (page, where) => {
          const card = await page.locator('section[aria-label="Cap table"]').innerHTML();
          assert(!card.includes("<details"), `${where}: the Cap table card still holds a disclosure`);
          assert(card.includes(">Show the holders</a>"), `${where}: the Cap table card's foot carries no link`);
        },
      },
      {
        name: "dc9-08-tom-asset-b-holders-live",
        path: () => `${at("halford-demo", "B")()}?tab=holders`,
        status: 200,
        contains: ["Holders · 1", "Tom R.", B_TOTALS],
        never: ABC_ONLY,
        inspect: tabRow("Tom"),
        after: endTomOnB,
      },
    ],
  },
  {
    who: "priya",
    email: "priya@halford.demo",
    // SHE SITS AT TWO OPERATORS, so she lands on the chooser; her profile block names ABC Fintech, so its words are not swept.
    landing: { path: "/o", never: ASSET_NAMES },
    shots: [
      {
        name: "dc9-09-priya-asset-a-holders-a-ghost",
        path: () => `${at("halford-demo", "A")()}?tab=holders`,
        status: 200,
        contains: [HOLDERS_GHOST],
        htmlIncludes: [
          `<span class="block pb-2 text-neutral-400">${HOLDERS_GHOST}</span>`,
          'aria-current="page" class="block border-b-2 border-neutral-900 pb-2 font-semibold">Overview</a>',
        ],
        never: ['aria-label="Holders"'],
        inspect: tabRow("Priya"),
      },
    ],
  },
];

/**
 * CHAIN CHORE 4 — THE CLEARED CASE'S FIVE (the order §0.11; addendum 1, C): Priya's case page of the fixture's
 * `cleared` — its three acts and the sentence that says whose it is, B's tab row measured (cc4-01); the same case
 * held by her through the hold page's own form, the page saying so (cc4-02) — its one hand asked of the database,
 * its kind and its `until`, the hold's own instant; her Desk's *Awaiting you* with the held cleared case in it
 * (cc4-03); `cleared-engine`'s case page, the engine's affirmation in flight — no act, the refusal's sentence
 * (cc4-04); and Martin's refuse page of the settlement raised by others planted on B, read and never posted, as
 * desk chore 9 left it — and B's tab row measured beside it, *Offerings · 3*, *Orders · 8* (cc4-05). The hold and
 * its hand are removed by their ids in the run's `finally`, the counts on the case as before. The fixture's ids are
 * read from `deskFixture()`, never typed (rule 15).
 */
const FIXTURE_CC4 = deskFixture();
const CC4_CASE = Object.fromEntries(FIXTURE_CC4.chain.w1.cases.filter((c) => c.cleared).map((c) => [c.key, c.id]));
const CC4_B = `/o/halford-demo/assets/${FIXTURE_CC4.assets.B.id}`;
const cc4Case = (key) => () => `${CC4_B}/cases/${CC4_CASE[key]}`;
const CLEARED_YOURS = "cleared by the engine — yours to take; the engine affirms it when both parties have affirmed, unless you act first";
const ENGINE_MEDIATING = "the engine's affirmation is in flight — too late to take it";
/** The hold cc4-02 lays and its hand — their ids once laid — and the counts on the case before the act. */
const CC4_LAID = { holds: [], hands: [], before: null };

/** The holds and the hands on the cleared case. */
async function countsOnCleared(client) {
  const { rows } = await client.query(
    `select (select count(*) from holds where settlement_id = $1)::int as holds,
            (select count(*) from chain_mediation_hands where settlement_id = $1)::int as hands`,
    [CC4_CASE.cleared],
  );
  return rows[0];
}

/** A hold an interrupted run laid on the cleared case, and its hand: deleted at the start — the fixture lays none there. */
async function leftoverOnCleared() {
  return withDatabase(async (client) => {
    const hands = (await client.query(`delete from chain_mediation_hands where settlement_id = $1`, [CC4_CASE.cleared])).rowCount ?? 0;
    const holds = (await client.query(`delete from holds where settlement_id = $1`, [CC4_CASE.cleared])).rowCount ?? 0;
    return hands + holds;
  });
}

/** Before the act: the counts on the case, said — none of either. */
async function beforeTheHold() {
  CC4_LAID.before = await withDatabase(countsOnCleared);
  assert(CC4_LAID.before.holds === 0 && CC4_LAID.before.hands === 0, `the cleared case carries ${JSON.stringify(CC4_LAID.before)} before the hold — the fixture lays none`);
  log(`the cleared case before the hold: ${JSON.stringify(CC4_LAID.before)}`);
}

/** After the act (cc4-02): ONE hand, a hold, by Priya, its `until` the hold's own expiry — asked of the database. */
async function theHandLaid(_page, where) {
  await withDatabase(async (client) => {
    const { rows: hands } = await client.query(
      `select h.id, h.kind, h.until, h.verdict_id, u.email from chain_mediation_hands h join users u on u.id = h.user_id where h.settlement_id = $1`,
      [CC4_CASE.cleared],
    );
    const { rows: holds } = await client.query(`select id, expires_at from holds where settlement_id = $1`, [CC4_CASE.cleared]);
    CC4_LAID.hands.push(...hands.map((row) => row.id));
    CC4_LAID.holds.push(...holds.map((row) => row.id));
    assert(hands.length === 1 && holds.length === 1, `${where}: the act left ${hands.length} hand(s) and ${holds.length} hold(s) on the cleared case, expected one of each`);
    const [hand] = hands;
    const [hold] = holds;
    assert(hand.kind === "hold" && hand.verdict_id === null, `${where}: the hand is ${hand.kind} naming verdict ${hand.verdict_id}, expected a hold naming none`);
    assert(hand.email === "priya@halford.demo", `${where}: the hand is ${hand.email}'s, expected Priya's`);
    assert(hand.until.getTime() === hold.expires_at.getTime(), `${where}: the hand's until ${hand.until.toISOString()} is not the hold's expiry ${hold.expires_at.toISOString()}`);
    log(`✓ the act laid one hand on the cleared case — a hold until ${hand.until.toISOString()}, the hold's own instant, Priya's`);
  });
}

/** In the run's `finally`: the hold and its hand, by their ids; the counts on the case as before the act. */
async function unlayClearedHold() {
  if (CC4_LAID.before === null) return;
  const before = CC4_LAID.before;
  CC4_LAID.before = null;
  await withDatabase(async (client) => {
    const hands = CC4_LAID.hands.length ? (await client.query(`delete from chain_mediation_hands where id = any($1::uuid[])`, [CC4_LAID.hands])).rowCount : 0;
    const holds = CC4_LAID.holds.length ? (await client.query(`delete from holds where id = any($1::uuid[])`, [CC4_LAID.holds])).rowCount : 0;
    const after = await countsOnCleared(client);
    assert(after.holds === before.holds && after.hands === before.hands, `the cleared case after the removal holds ${JSON.stringify(after)}, before the act ${JSON.stringify(before)}`);
    log(`✓ the hold (${holds}) and its hand (${hands}) removed by their ids — the cleared case ${JSON.stringify(after)}, as before the act`);
  });
}

/** B's tab row as Martin reads it, in a page of its own beside the picture: *Offerings · 3*, *Orders · 8*, measured. */
async function martinsTabsOnB(page, where) {
  const own = await page.context().newPage();
  try {
    await own.goto(`${ORIGIN}${CC4_B}`, { waitUntil: "networkidle" });
    const said = words(await own.locator('nav[aria-label="Tabs"]').innerText());
    for (const label of ["Offerings · 3", "Orders · 8"]) assert(said.includes(label), `${where}: B's tab row reads ${JSON.stringify(said)}, without ${label}`);
    await tabRow("Martin")(own, `${where} (B's overview)`);
  } finally {
    await own.close();
  }
}

const CC4_PEOPLE = [
  {
    who: "priya",
    email: "priya@halford.demo",
    // SHE SITS AT TWO OPERATORS, so she lands on the chooser; her profile block names ABC Fintech, so its words are not swept.
    landing: { path: "/o", never: ASSET_NAMES },
    shots: [
      {
        name: "cc4-01-priya-asset-b-case-cleared-yours-to-take",
        path: cc4Case("cleared"),
        status: 200,
        contains: [
          "Case · issuance → Tom R.",
          // SERIES 3 WITH ITS REASON, as publication requires one — never "(before W1)".
          `cleared: ${FIXTURE_CC4.chain.w1.clearedOffering.name} does not require a mediator — "${FIXTURE_CC4.chain.w1.clearedOffering.reason}"`,
          CLEARED_YOURS,
        ],
        get anchorsInclude() {
          return [
            [`${cc4Case("cleared")()}/affirm`, "Affirm"],
            [`${cc4Case("cleared")()}/refuse`, "Refuse"],
            [`${cc4Case("cleared")()}/hold`, "Hold"],
          ];
        },
        // THE RETIRED REFUSAL, NOWHERE IN THE SOURCE (rule 19): only absence proves absence.
        never: [...ABC_ASSETS, "the engine's to affirm"],
        inspect: async (page, where) => {
          const own = await page.context().newPage();
          try {
            await own.goto(`${ORIGIN}${CC4_B}`, { waitUntil: "networkidle" });
            await tabRow("Priya")(own, `${where} (B's overview)`);
          } finally {
            await own.close();
          }
        },
      },
      {
        name: "cc4-02-priya-asset-b-case-cleared-held-through-the-act",
        path: () => `${cc4Case("cleared")()}/hold`,
        status: 200,
        before: beforeTheHold,
        act: { button: "Hold", reason: "HOLD_AWAITING_DOCUMENTS", note: "taken from the engine for its picture", hours: "1", lands: "held" },
        contains: [
          "held — a note for people: nothing moves on chain, and a second mediator sees who has it",
          'hold by Priya S. (mediator) · awaiting documents · "taken from the engine for its picture" · ',
          " UTC · in force",
          CLEARED_YOURS,
        ],
        never: ABC_ASSETS,
        inspect: theHandLaid,
      },
      {
        name: "cc4-03-priya-desk-awaiting-you-the-held-cleared-case",
        path: () => "/o/halford-demo/desk",
        status: 200,
        contains: ["held by Priya S. until"],
        never: ABC_ASSETS,
        inspect: async (page, where) => {
          // THE ROW ITSELF: B's, Tom's 40, held by her — the cleared case, and no other row held by her.
          const said = words(await page.locator("body").innerText());
          const held = said.filter((line) => line.includes("held by Priya S. until"));
          assert(held.length === 1, `${where}: ${held.length} rows held by Priya under Awaiting you, expected the cleared case's one — ${JSON.stringify(held)}`);
          assert(held[0].startsWith(`${B} · `) && held[0].includes("40 tokens"), `${where}: the held row is ${held[0]}, expected B's, Tom's 40`);
          log(`✓ Awaiting you holds the cleared case: ${held[0]}`);
        },
      },
      {
        name: "cc4-04-priya-asset-b-case-cleared-engine-in-flight",
        path: cc4Case("cleared-engine"),
        status: 200,
        contains: ["Case · issuance → Tom R.", ENGINE_MEDIATING],
        get never() {
          return [...ABC_ASSETS, CLEARED_YOURS, ...["affirm", "refuse", "hold"].map((act) => `${cc4Case("cleared-engine")()}/${act}`)];
        },
      },
    ],
  },
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      {
        name: "cc4-05-martin-asset-b-refuse-page-its-record",
        path: () => `${CC4_B}/settlements/${PLANTED.id}/refuse`,
        status: 200,
        before: plantAwaiting,
        contains: ["Refuse a settlement raised by others", "leg 0 · 40 tokens · from Tom R. to someone not on your books", "Refuse this settlement"],
        htmlIncludes: ['name="refuseSettlementId"'],
        never: ABC_ONLY,
        inspect: martinsTabsOnB,
        after: async () => {
          const removed = await unplantAwaiting();
          assert(removed === 2, `the settlement planted for cc4-05 went as ${removed} rows, expected its row and its leg`);
          log(`✓ the settlement planted for cc4-05 deleted after it, by its id`);
        },
      },
    ],
  },
];

/**
 * W4 — THE DUTIES POLICY'S TEN (the order §0.9; addendum 1, C, L; addendum 2, F), on the chain run, the fixture's A and B as it
 * plants them: Martin issuer and mediator on A, Nadia B's issuer and nothing else. Taken in the order the state
 * allows — A at v1: the Duties card (w4-01; the Policy card since R2a), the policy page (w4-02), the warning beneath the live seats (w4-03), the
 * Overview's Seats card with its aside and its line (w4-05); forbid recorded THROUGH THE POLICY PAGE'S FORM (v2): the
 * warning's forbid form, *revoke one* (w4-04), and Priya — A's mediator — invited to A's issuer seat under it, refused
 * by the policy's sentence beneath the form (w4-07); then permit recorded again (v3) through the same form. Martin on
 * B's W1 referred case with an issuer seat STAGED for him on B — named in the picture's file, so nobody reading
 * `docs/gates/w4/` thinks Riverside has two issuers (addendum 1, C) — the decision card's duties row (w4-06), the seat
 * removed by its id after it, the seat census equal. Then Nadia: her Desk (w4-08), and B's Offerings tab with *Publish*
 * on the layer's Tranche 1 draft and *New offering* drawn, neither pressed (w4-09; addendum 1, L), and that draft's
 * publish page: a mediator required alone, checked, and R-55's sentence beneath it (w4-10; addendum 2, F). A's two versions
 * stay on the scratch; the fixture's replay before the next run resets them. The fixture's ids are read from
 * `deskFixture()`, never typed (rule 15).
 */
const FIXTURE_W4 = deskFixture();
const W4_A = `/o/halford-demo/assets/${FIXTURE_W4.assets.A.id}`;
const W4_B = `/o/halford-demo/assets/${FIXTURE_W4.assets.B.id}`;
const W4_REFERRED = `${W4_B}/cases/${FIXTURE_W4.chain.w1.cases.find((c) => c.key === "referred").id}`;
const W4_TRANCHE = FIXTURE_W4.chain.tranche.id;
const W4_PERMIT_YOU = "you hold the issuer and mediator seats on this asset — this operator permits it; a real operator would not";
const W4_FORBID_YOU = "you hold the issuer and mediator seats on this asset — the policy forbids it since v2; revoke one";
const W4_CASE_ROW = "you hold the issuer seat on this asset — the operator's policy permits you to decide; a real operator would not";
const W4_REFUSAL = "The policy forbids one person holding the issuer and mediator seats on this asset.";
const W4_REQUIRES_MEDIATOR = "An issuer seat publishes with a mediator required — the operator may publish without.";
/** The issuer seat w4-06 stages for Martin on B — in the fixture's seats' group, past TOM_SEAT_ON_B's — and removes by its id. */
const MARTIN_ISSUER_ON_B = { id: "de5cf1a7-0009-4000-8000-0000000000c9", note: "staged by the shots for w4-06, and removed after it" };
let seatsBeforeMartinOnB = null;

async function stageMartinOnB() {
  await withDatabase(async (client) => {
    seatsBeforeMartinOnB = await everySeat(client);
    const { rows } = await client.query(
      `select a.tenant_id, a.id as asset_id, martin.id as martin
         from assets a join tenants t on t.id = a.tenant_id join users martin on martin.email = 'martin@halford.demo'
        where t.slug = 'halford-demo' and a.name = $1`,
      [B],
    );
    assert(rows.length === 1, `no single ${B} at halford-demo, or no Martin, to stage his issuer seat on — is the fixture planted?`);
    await client.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, note) values ($1, $2, $3, $4, 'issuer', $4, $5)`,
      [MARTIN_ISSUER_ON_B.id, rows[0].tenant_id, rows[0].asset_id, rows[0].martin, MARTIN_ISSUER_ON_B.note],
    );
  });
  log(`staged an issuer seat for Martin on ${B} — for w4-06 alone (the seats before: ${seatsBeforeMartinOnB.length})`);
}

/** Deletes Martin's staged seat by its id; then asks broader than the delete (rule 10): by its id, or a live issuer seat of his on B. */
async function unstageMartinOnB() {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(`delete from seats where id = $1`, [MARTIN_ISSUER_ON_B.id]);
    const { rows } = await client.query(
      `select count(*)::int as left
         from seats s join users u on u.id = s.user_id join assets a on a.id = s.asset_id
        where s.id = $1 or (u.email = 'martin@halford.demo' and a.name = $2 and s.role = 'issuer' and s.revoked_at is null)`,
      [MARTIN_ISSUER_ON_B.id, B],
    );
    assert(rows[0].left === 0, `Martin's issuer seat staged on ${B} outlived its picture: ${rows[0].left} seat(s)`);
    return { removed: rowCount ?? 0, seats: await everySeat(client) };
  });
}

/** After w4-06: the seat removed, and the seats as they were before it was staged — said, both. */
async function endMartinOnB() {
  const { removed, seats } = await unstageMartinOnB();
  assert(removed === 1, `Martin's staged seat on ${B} was not the one row removed after its picture: ${removed}`);
  assert(JSON.stringify(seats) === JSON.stringify(seatsBeforeMartinOnB), `the seats after Martin's staged seat went are not the seats before it`);
  seatsBeforeMartinOnB = null;
  log(`✓ Martin's staged issuer seat on ${B} deleted after w4-06 — the seats (${seats.length}) as before it`);
}

/** After w4-07: permit recorded again (v3) THROUGH THE POLICY PAGE'S FORM, in a page of its own, its banner read back. */
async function restorePermit(page, where) {
  const own = await page.context().newPage();
  try {
    await own.goto(`${ORIGIN}${W4_A}/seats/policy`, { waitUntil: "networkidle" });
    await submit(own, { fields: { reason: "the pictures' permit, again" }, check: { duties: "permit" }, button: "Record policy", lands: "policy_recorded" }, where);
    const said = words(await own.locator("body").innerText());
    assert(said.some((line) => line.includes("Policy recorded — v3: permit with warning · the offering decides.")), `${where}: permit again does not read v3 — ${JSON.stringify(said)}`);
  } finally {
    await own.close();
  }
  log("✓ permit recorded again through the policy page (v3) — A as the fixture planted it, its history three rows");
}

/** In the run's `finally`, whatever the run reached: a run that failed under forbid leaves A at permit (a fourth record, the platform's). */
async function permitIfForbidden() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(
      `select p.tenant_id, p.asset_id, p.version, p.duties from asset_policies p join assets a on a.id = p.asset_id join tenants t on t.id = a.tenant_id
        where t.slug = 'halford-demo' and a.name = $1 order by p.version desc limit 1`,
      [A],
    );
    if (rows[0]?.duties !== "forbid") return;
    await client.query(
      `insert into asset_policies (tenant_id, asset_id, version, duties, author_user_id, reason) values ($1, $2, $3, 'permit', null, 'the shots'' finally: back to permit')`,
      [rows[0].tenant_id, rows[0].asset_id, rows[0].version + 1],
    );
    log(`put ${A} back to permit — a run that stopped under forbid (v${rows[0].version + 1})`);
  });
}

const W4_PEOPLE = [
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      {
        name: "w4-01-martin-asset-a-seats-duties-card-v1",
        path: () => `${W4_A}/seats`,
        status: 200,
        contains: ["Policy", "in force", "Change the policy", '"the default, written by the fixture"'],
        anchorsInclude: [[`${W4_A}/seats/policy`, "Change the policy"]],
        never: ABC_ONLY,
      },
      {
        name: "w4-02-martin-asset-a-seats-policy-page",
        path: () => `${W4_A}/seats/policy`,
        status: 200,
        contains: [
          "Change the policy",
          "In force: duties: permit with warning · referral: the offering decides · v1 · the default",
          "permit with warning: one person may hold the issuer and mediator seats on this asset",
          "forbid: no person may hold both the issuer and mediator seats on this asset",
          "Record policy",
        ],
        htmlIncludes: ['name="duties"'],
        never: ABC_ONLY,
      },
      {
        // FRAMED ON THE LIVE SEATS CARD, the warning beneath its rows: w4-01 is this page in this state, whole.
        name: "w4-03-martin-asset-a-seats-warning-permit",
        path: () => `${W4_A}/seats`,
        status: 200,
        contains: [W4_PERMIT_YOU],
        never: ABC_ONLY,
        frame: 'section[aria-label="Live seats"]',
      },
      { name: "w4-05-martin-asset-a-overview-seats-card-duties", path: () => W4_A, status: 200, contains: ["duties: permit with warning", W4_PERMIT_YOU], never: ABC_ONLY },
      {
        name: "w4-04-martin-asset-a-seats-warning-forbid-revoke-one",
        path: () => `${W4_A}/seats/policy`,
        status: 200,
        submit: { fields: { reason: "the pictures' forbid" }, check: { duties: "forbid" }, button: "Record policy", lands: "policy_recorded" },
        contains: ["Policy recorded — v2: forbid · the offering decides.", W4_FORBID_YOU, "in force"],
        never: ABC_ONLY,
      },
      {
        name: "w4-07-martin-asset-a-seats-invite-refused-by-the-policy",
        path: () => `${W4_A}/seats`,
        status: 200,
        submit: { fields: { email: "priya@halford.demo" }, choose: { role: "issuer" }, button: "Invite", lands: "seat_duties" },
        contains: [W4_REFUSAL],
        never: ABC_ONLY,
        after: restorePermit,
      },
      {
        name: "w4-06-martin-asset-b-case-referred-duties-row-staged-issuer-seat",
        path: () => W4_REFERRED,
        status: 200,
        before: stageMartinOnB,
        contains: [W4_CASE_ROW],
        never: ABC_ONLY,
        after: endMartinOnB,
      },
    ],
  },
  {
    who: "nadia",
    email: "nadia@halford.demo",
    // THE ISSUER SEAT AND NOTHING ELSE: one operator, one asset — her Desk, never A's name nor ABC's.
    landing: { path: "/o/halford-demo/desk", never: ["Walkthrough", ...ABC_ONLY] },
    shots: [
      { name: "w4-08-nadia-desk", path: () => "/o/halford-demo/desk", status: 200, contains: [B, "issuer"], never: ["Walkthrough", ...ABC_ONLY] },
      {
        name: "w4-09-nadia-asset-b-offerings-tab-her-acts",
        path: () => `${W4_B}?tab=offerings`,
        status: 200,
        contains: ["Publish", "New offering"],
        anchorsInclude: [
          [`${W4_B}/offerings/${W4_TRANCHE}/publish`, "Publish"],
          [`${W4_B}/offerings/new`, "New offering"],
        ],
        never: ["Walkthrough", ...ABC_ONLY],
      },
      {
        // R-55, RULED (addendum 2, F): her publish page — the one choice, checked, and the ruling's sentence beneath it.
        name: "w4-10-nadia-asset-b-publish-page-mediator-required",
        path: () => `${W4_B}/offerings/${W4_TRANCHE}/publish`,
        status: 200,
        contains: ["a mediator is required", W4_REQUIRES_MEDIATOR, "Publish"],
        htmlIncludes: ['value="true"'],
        never: ["not required", "Walkthrough", ...ABC_ONLY],
      },
    ],
  },
];

/**
 * DESK CHORE 10 — PUBLISH ON CHAIN ONLY, AND THE REASON'S FLOOR (the order §0.9), on the plain fixture. dc10-01: a draft
 * the run makes on Walkthrough through its own New offering form (`makeDc10Draft`, in a page of its own), then that
 * draft's publish page — the sentence in place of the form, Cancel back to the tab; the draft and its `OfferingCreated`
 * removed by the owner's hand after the picture, its absence then asked by its name (rule 10). dc10-02 and dc10-03: the
 * policy page, and the revoke page of an auditor seat staged for Priya on Walkthrough for this picture alone, each
 * pressed with a nine-character reason. A browser honours the field's `minLength` and never sends nine characters, so
 * these two press PAST THE COURTESY — the form's validation turned off, as a forged post is — and what is photographed is
 * the platform's own refusal. Each `after` asks that nothing was recorded, and a regression is taken back before the run
 * fails (rule 10): no picture leaves the demo asset under a policy, or a seat of the fixture's revoked. The fixture's ids
 * are read from `deskFixture()`, never typed (rule 15).
 */
const FIXTURE_DC10 = deskFixture();
const DC10_A = `/o/halford-demo/assets/${FIXTURE_DC10.assets.A.id}`;
const DC10_DRAFT = "Walkthrough Ordinaries — the pictures' draft";
const DC10_NOT_ON_CHAIN = "Publish after the asset is tokenised — an order under this offering could not settle until it is.";
const DC10_POLICY_FLOOR = "a reason is required — at least ten characters; nothing was recorded";
const DC10_SEAT_FLOOR = "a reason is required — at least ten characters";

/** dc10-01's draft, through Walkthrough's own New offering form in a page of its own; its id learned from the database by its name. */
async function makeDc10Draft(context) {
  const own = await context.newPage();
  try {
    await own.goto(`${ORIGIN}${DC10_A}/offerings/new`, { waitUntil: "networkidle" });
    await submit(
      own,
      {
        fields: { name: DC10_DRAFT, pricePerToken: "1.00", tokensOffered: "10" },
        choose: { marketplaceId: FIXTURE_DC10.venue.id },
        button: "Draft offering",
        lands: "offering_created",
      },
      "dc10-01's draft",
    );
  } finally {
    await own.close();
  }
  ID.dc10Draft = await withDatabase(async (client) => (await client.query(`select id from offerings where name = $1`, [DC10_DRAFT])).rows[0]?.id ?? null);
  assert(ID.dc10Draft !== null, "the pictures' draft is not in the database after its form landed");
  log(`drafted ${DC10_DRAFT} on ${A} through its form, for its one picture`);
}

/** Deletes the pictures' draft and its events by the owner's hand, then asks for it by its name — broader than the delete. Returns the rows taken. */
async function removeDc10Draft() {
  return withDatabase(async (client) => {
    const { rows: drafts } = await client.query(`select id from offerings where name = $1`, [DC10_DRAFT]);
    for (const { id } of drafts) await client.query(`delete from events where stream = $1`, [`offering:${id}`]);
    const { rowCount } = await client.query(`delete from offerings where name = $1`, [DC10_DRAFT]);
    const { rows } = await client.query(`select id from offerings where lower(name) = lower($1)`, [DC10_DRAFT]);
    assert(rows.length === 0, `the pictures' draft outlived its picture: ${rows.length} offering(s) by its name`);
    return rowCount ?? 0;
  });
}

/**
 * dc10-02's PRESS WRITES IF THE FLOOR REGRESSES (rule 10; desk chore 10's review): Walkthrough's policy versions counted
 * before it, and after it compared — UNCHANGED, whatever the database's history (a walk may have recorded some). A
 * regression's versions, and their `AssetPolicyRecorded` events, are taken back before the run fails, so the demo asset
 * is never left under a policy a picture recorded.
 */
let dc10PolicyVersions = null;
async function countDc10Policy() {
  dc10PolicyVersions = await withDatabase(async (client) => (await client.query(`select max(version) as top from asset_policies where asset_id = $1`, [FIXTURE_DC10.assets.A.id])).rows[0].top);
  assert(dc10PolicyVersions !== null, `${A} has no policy version — is the fixture planted?`);
}
/**
 * Takes back any version above the count taken before dc10-02, with its `AssetPolicyRecorded` event — from its `after`
 * AND from the run's `finally`, because a regressed press lands elsewhere and fails the run before any `after` runs.
 */
async function takeBackDc10Policy() {
  if (dc10PolicyVersions === null) return 0;
  return withDatabase(async (client) => {
    const { rows } = await client.query(`select version from asset_policies where asset_id = $1 and version > $2`, [FIXTURE_DC10.assets.A.id, dc10PolicyVersions]);
    if (rows.length > 0) {
      await client.query(`delete from events where stream = $1 and type = 'AssetPolicyRecorded' and (payload ->> 'version')::int > $2`, [`asset:${FIXTURE_DC10.assets.A.id}`, dc10PolicyVersions]);
      await client.query(`delete from asset_policies where asset_id = $1 and version > $2`, [FIXTURE_DC10.assets.A.id, dc10PolicyVersions]);
    }
    return rows.length;
  });
}
async function noPolicyRecorded(_page, where) {
  const recorded = await takeBackDc10Policy();
  assert(recorded === 0, `${where}: a nine-character reason recorded ${recorded} policy version(s) on ${A} — taken back, and the run fails`);
  log(`✓ the nine-character policy reason recorded nothing — ${A} still at v${dc10PolicyVersions}`);
}

/**
 * dc10-03's SEAT OF ITS OWN (rule 10; desk chore 10's review): Priya's auditor seat on Walkthrough, staged in the
 * fixture's seats' group past the other stagings (`c8`, `c9`) and removed by its id after the picture, its absence then
 * asked broader than the delete — so a regression of the floor revokes nothing the fixture or the demo stands on.
 */
const DC10_SEAT = { id: "de5cf1a7-0009-4000-8000-0000000000d1", note: "staged by the shots for dc10-03, and removed after it" };
async function stageDc10Seat() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(
      `select a.tenant_id, a.id as asset_id, priya.id as priya, martin.id as martin
         from assets a join users priya on priya.email = 'priya@halford.demo' join users martin on martin.email = 'martin@halford.demo'
        where a.id = $1`,
      [FIXTURE_DC10.assets.A.id],
    );
    assert(rows.length === 1, `no ${A}, Priya or Martin to stage dc10-03's seat with — is the fixture planted?`);
    // ON THE FIXTURE'S CLOCK, a minute after its last grant: the revoke page draws the grant's time, so a run's own
    // clock would change the picture's bytes on every run.
    const grantedAt = new Date(Math.max(...FIXTURE_DC10.seats.map((seat) => Date.parse(seat.grantedAt))) + 60_000).toISOString();
    await client.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, note) values ($1, $2, $3, $4, 'auditor', $5, $6, $7)`,
      [DC10_SEAT.id, rows[0].tenant_id, rows[0].asset_id, rows[0].priya, rows[0].martin, grantedAt, DC10_SEAT.note],
    );
  });
  log(`staged an auditor seat for Priya on ${A} — for dc10-03 alone`);
}
/** Deletes dc10-03's seat by its id, then asks by its id OR a live auditor seat of Priya's on A — broader than the delete. Returns the rows taken. */
async function unstageDc10Seat() {
  return withDatabase(async (client) => {
    // A REGRESSED PRESS revoked it and appended `SeatRevoked`: that event goes with the seat a picture staged.
    await client.query(`delete from events where type = 'SeatRevoked' and payload ->> 'seatId' = $1`, [DC10_SEAT.id]);
    const { rowCount } = await client.query(`delete from seats where id = $1`, [DC10_SEAT.id]);
    const { rows } = await client.query(
      `select s.id from seats s join users u on u.id = s.user_id
        where s.id = $1 or (s.asset_id = $2 and u.email = 'priya@halford.demo' and s.role = 'auditor' and s.revoked_at is null)`,
      [DC10_SEAT.id, FIXTURE_DC10.assets.A.id],
    );
    assert(rows.length === 0, `dc10-03's staged seat outlived its picture: ${rows.length} seat(s)`);
    return rowCount ?? 0;
  });
}
/** After dc10-03: nothing revoked — the staged seat still live — and then it is removed. */
async function stagedSeatStillLive(_page, where) {
  const live = await withDatabase(async (client) => (await client.query(`select 1 from seats where id = $1 and revoked_at is null`, [DC10_SEAT.id])).rows.length);
  const removed = await unstageDc10Seat();
  assert(live === 1, `${where}: a nine-character reason ended the staged seat`);
  assert(removed === 1, `${where}: the staged seat was not the one row removed after its picture: ${removed}`);
  log(`✓ the nine-character revoke reason ended nothing — the staged seat live, then removed by its id`);
}

const DC10_PEOPLE = [
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      {
        name: "dc10-01-martin-asset-a-publish-page-not-on-chain",
        before: makeDc10Draft,
        path: () => {
          assert(ID.dc10Draft !== null, "the pictures' draft was not made before its publish page was opened");
          return `${DC10_A}/offerings/${ID.dc10Draft}/publish`;
        },
        status: 200,
        contains: [DC10_NOT_ON_CHAIN, "Cancel"],
        anchorsInclude: [[`${DC10_A}?tab=offerings`, "Cancel"]],
        never: ['name="rulesetVersion"', 'name="mediatorRequired"', ...ABC_ONLY],
        after: async () => {
          await removeDc10Draft();
          log(`✓ ${DC10_DRAFT} and its events removed after its picture, its name asked again — none`);
        },
      },
      {
        name: "dc10-02-martin-asset-a-policy-page-reason-under-ten",
        before: countDc10Policy,
        path: () => `${DC10_A}/seats/policy`,
        status: 200,
        submit: { fields: { reason: "ninechars" }, check: { duties: "forbid" }, button: "Record policy", lands: "policy_reason", pastTheCourtesy: true },
        contains: [DC10_POLICY_FLOOR],
        never: ABC_ONLY,
        after: noPolicyRecorded,
      },
      {
        name: "dc10-03-martin-asset-a-revoke-page-reason-under-ten",
        before: stageDc10Seat,
        path: () => `${DC10_A}/seats/${DC10_SEAT.id}/revoke`,
        status: 200,
        submit: { fields: { reason: "ninechars" }, button: "Revoke the seat", lands: "seat_reason", pastTheCourtesy: true },
        contains: [DC10_SEAT_FLOOR],
        never: ABC_ONLY,
        after: stagedSeatStillLive,
      },
    ],
  },
];

/**
 * R1a's FRESH GATEWAY (addendum 1, O): one continuous worker's row, its pulse twelve seconds old, the pair agreeing,
 * the roots matching — what a healthy `serve` writes. Planted only where NO status row exists at all (a row there is a
 * gateway using this database, and its pulse is not the pictures' to fake), and removed by its instance after.
 */
const R1A_GATEWAY = { instance: "gateway", spec: 8001020, dart: "bbfb31e3", block: 26_512_408 };
/** R1b's r1b-01 plants the same fresh gateway (addendum 1, P), so the plant is one function named by its picture (rule 9). */
const freshGateway = (picture) => async () => {
  await withDatabase(async (client) => {
    const { rows } = await client.query(`select count(*)::int as n from chain_service_status`);
    assert(rows[0].n === 0, `${rows[0].n} status row(s) here already — a gateway uses this database, and ${picture} plants no pulse beside a real one`);
    await client.query(
      `insert into chain_service_status
         (instance, runtime_spec_version, vendored_spec_version, dart_rev, version_pair_at, version_pair_by,
          last_synced_block, root_matches, account_root_age_seconds, asset_root_age_seconds, heartbeat_at, updated_at)
       values ($1, $2, $2, $3, now() - interval '1 hour', 'serve', $4, true, 190, 214, now() - interval '12 seconds', now())`,
      [R1A_GATEWAY.instance, R1A_GATEWAY.spec, R1A_GATEWAY.dart, R1A_GATEWAY.block],
    );
  });
  log(`planted a fresh gateway's row for ${picture} — its pulse 12 s old, the pair agreeing, the roots matching`);
};
const plantR1aGateway = freshGateway("r1a-01");
async function removeR1aGateway() {
  return withDatabase(async (client) => (await client.query(`delete from chain_service_status where instance = $1 and dart_rev = $2`, [R1A_GATEWAY.instance, R1A_GATEWAY.dart])).rowCount ?? 0);
}

/** MARTIN'S STAGED PLATFORM SEAT for r1a-04 — ruling 3.2's combined case — by its note, which nothing else writes. */
const R1A_SEAT_NOTE = "staged by the shots for r1a-04, and removed after it";
async function seatR1aMartin() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(
      `select u.id, (select count(*)::int from platform_seats p where p.user_id = u.id and p.revoked_at is null) as live
         from users u where u.email = 'martin@halford.demo'`,
    );
    assert(rows.length === 1, "Martin is not in this database — is the fixture planted?");
    assert(rows[0].live === 0, "Martin holds a live platform seat here already — r1a-04 stages its own and takes back only that");
    await client.query(`insert into platform_seats (user_id, note) values ($1, $2)`, [rows[0].id, R1A_SEAT_NOTE]);
  });
  log("seated Martin on this database for r1a-04 — the combined case");
}
async function unseatR1aMartin() {
  return withDatabase(async (client) => (await client.query(`delete from platform_seats where note = $1`, [R1A_SEAT_NOTE])).rowCount ?? 0);
}

const R1A_PEOPLE = [
  {
    who: "sam",
    email: "sam@fiamora.demo",
    // PLATFORM STAFF, A SEAT AND NOTHING ELSE: sign-in lands on the console.
    landing: { path: "/console", never: [] },
    shots: [
      {
        name: "r1a-01-sam-console-home",
        before: plantR1aGateway,
        path: () => "/console",
        status: 200,
        // The profile block's summary — The platform above Sam — and not its inside (*platform seat*), closed in the picture.
        contains: ["The platform", "Sam F.", "The gateway", "gateway", "alive — last seen", "The queue", "nothing queued", "Operators", "Platform seats"],
        anchorsInclude: [["/console/operators", "Operators"]],
        never: ["no worker has reported yet", "STALE", "MISMATCH"],
        after: async () => {
          const removed = await removeR1aGateway();
          assert(removed === 1, `r1a-01's gateway row was not the one row removed after its picture: ${removed}`);
          log("✓ r1a-01's gateway row removed after its picture");
        },
      },
      {
        name: "r1a-02-sam-console-operators",
        path: () => "/console/operators",
        status: 200,
        contains: ["Halford Demo Ltd", "ABC Fintech Ltd", "Martin H.", "Ade O.", "before the console", "New operator"],
        anchorsInclude: [["/console/operators/new", "New operator"]],
        // NO ROW OPENS A DESK (P-4): the console reads an operator, it never enters one.
        never: ['href="/o/halford-demo/desk"', 'href="/o/abc-fintech/desk"'],
      },
      {
        name: "r1a-03-sam-console-new-operator",
        path: () => "/console/operators/new",
        status: 200,
        contains: ["New operator", "Name", "Slug", "Owner's address", "Note", "Make the operator", "Cancel"],
        anchorsInclude: [["/console/operators", "Cancel"]],
        never: [],
      },
    ],
  },
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      {
        name: "r1a-04-martin-desk-profile-console-row",
        before: seatR1aMartin,
        path: () => "/o/halford-demo/desk",
        status: 200,
        openProfile: true,
        contains: ["Halford Demo Ltd", "Console", "Sign out"],
        anchorsInclude: [["/console", "Console"]],
        never: ABC_ONLY,
        after: async () => {
          const removed = await unseatR1aMartin();
          assert(removed === 1, `r1a-04's staged seat was not the one row removed after its picture: ${removed}`);
          log("✓ Martin's staged platform seat removed after r1a-04");
        },
      },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* R1b — the console's words and registers (the order's stop 8)        */
/* ------------------------------------------------------------------ */

/** R1b's plants take their ids from one group of the fixture's namespace, `00b1`, which nothing else uses (rule 27). */
const r1bId = (n) => `de5cf1a7-00b1-4000-8000-${n.padStart(12, "0")}`;

/**
 * r1b-02's TWO INSTANCES (addendum 1, P; the reading's Q21 (c)): `gateway`, its node at 8001030 against its vendored
 * 8001020 and its watcher halted on that boundary — the pair's MISMATCH — and `gateway-b`, its pair in step and its
 * registers not matching the chain — the registers' MISMATCH. Both continuous workers, so the card draws both, and
 * both sentences stand in one frame. Planted only where no status row exists at all, removed by instance after.
 */
const R1B_DART = "76f766f7";
const R1B_INSTANCES = [
  { instance: "gateway", runtime: 8001030, vendored: 8001020, halted: true, rootMatches: true },
  { instance: "gateway-b", runtime: 8001030, vendored: 8001030, halted: false, rootMatches: false },
];
async function plantR1bMismatch() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(`select count(*)::int as n from chain_service_status`);
    assert(rows[0].n === 0, `${rows[0].n} status row(s) here already — a gateway uses this database, and r1b-02 plants no instance beside a real one`);
    for (const row of R1B_INSTANCES) {
      await client.query(
        `insert into chain_service_status
           (instance, runtime_spec_version, vendored_spec_version, dart_rev, version_pair_at, version_pair_by,
            watch_halted_at, watch_halt_block, watch_halt_text,
            last_synced_block, root_matches, account_root_age_seconds, asset_root_age_seconds, heartbeat_at, updated_at)
         values ($1, $2, $3, $4, now() - interval '1 hour', 'serve',
                 case when $5::boolean then now() - interval '2 hours 10 minutes' end,
                 case when $5::boolean then 26495435 end,
                 case when $5::boolean then $6::text end,
                 26512408, $7, 446, 3790, now() - interval '12 seconds', now())`,
        [row.instance, row.runtime, row.vendored, R1B_DART, row.halted, HALT_TEXT, row.rootMatches],
      );
    }
  });
  log("planted r1b-02's two instances — gateway on 8001030 against its vendored 8001020, halted; gateway-b, its registers not matching");
}
async function removeR1bMismatch() {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(`delete from chain_service_status where instance = any($1) and dart_rev = $2`, [
      R1B_INSTANCES.map((row) => row.instance),
      R1B_DART,
    ]);
    return rowCount ?? 0;
  });
}

/**
 * r1b-03's OPERATOR WITH NO OWNER (the reading's Q21 (a)): on the plain fixture every operator has one, so the
 * picture plants a tenant and no membership — *before the console*, since no event made it — and takes it back by
 * its id, asking after by its id, its slug or its name: broader than the delete.
 */
const R1B_OWNERLESS = { id: r1bId("c1"), name: "Lapsed Holdings Ltd", slug: "lapsed-holdings" };
async function plantR1bOwnerless() {
  await withDatabase(async (client) => {
    await client.query(`insert into tenants (id, name, slug) values ($1, $2, $3)`, [R1B_OWNERLESS.id, R1B_OWNERLESS.name, R1B_OWNERLESS.slug]);
  });
  log(`planted ${R1B_OWNERLESS.name}, an operator with no owner, for r1b-03`);
}
async function removeR1bOwnerless() {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(`delete from tenants where id = $1`, [R1B_OWNERLESS.id]);
    const { rows } = await client.query(`select id from tenants where id = $1 or slug = $2 or name = $3`, [R1B_OWNERLESS.id, R1B_OWNERLESS.slug, R1B_OWNERLESS.name]);
    assert(rows.length === 0, `${R1B_OWNERLESS.name} outlived its picture: ${rows.length} tenant(s) by its id, its slug or its name`);
    return rowCount ?? 0;
  });
}

/**
 * r1b-05's THREE JOBS ON HALFORD DEMO (the reading's Q21 (d); addendum 1, F): a held case's yield — the engine's
 * `mediate` failed with no retry, a hold on the settlement — and a decided case's yield beside its decision's own
 * `mediate`, done. Under *awaiting a mediator* the first stands alone: the decided case and its decision are not on
 * the page at all. The yields' errors are the gateway's own line (`runner_yield_line`). Jobs alone, no settlement
 * rows: the standing is read from `chain_jobs` (Q8). Removed by id, asked after by the settlements' references.
 */
const R1B_CASES = {
  held: { settlement: r1bId("a1"), engine: r1bId("b1"), job: r1bId("1") },
  decided: { settlement: r1bId("a2"), engine: r1bId("b2"), job: r1bId("2"), person: r1bId("b3"), decision: r1bId("3") },
};
const yieldLine = (job, settlement, verdict, datum) =>
  `mediate job ${job} yields — a person's hand on settlement ${settlement} (${datum}); verdict ${verdict} not linked, nothing signed, never retried`;
async function plantR1bJobs() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(`select id from tenants where slug = 'halford-demo'`);
    assert(rows.length === 1, "no halford-demo to plant r1b-05's jobs on — is the fixture planted?");
    const tenant = rows[0].id;
    const { held, decided } = R1B_CASES;
    // The gateway writes the hold's clock to the second (`SecondsFormat::Secs`).
    const toTheSecond = (at) => `${at.toISOString().slice(0, 19)}Z`;
    const holdUntil = toTheSecond(new Date(Date.now() + 22 * 3600_000));
    const decidedHold = toTheSecond(new Date(Date.now() - 1 * 3600_000));
    await client.query(
      `insert into chain_jobs (id, tenant_id, kind, domain_ref, params, state, attempts, last_attempt_at, next_attempt_at, last_error, created_at)
       values ($1, $2, 'mediate', $3, $4, 'failed', 1, now() - interval '1 hour', null, $5, now() - interval '1 hour 5 minutes'),
              ($6, $2, 'mediate', $7, $8, 'failed', 1, now() - interval '3 hours', null, $9, now() - interval '3 hours 5 minutes'),
              ($10, $2, 'mediate', $11, $12, 'done', 1, now() - interval '50 minutes', null, null, now() - interval '55 minutes')`,
      [
        held.job, tenant, `${held.settlement}:${held.engine}`, { verdictId: held.engine, outcome: "approved" },
        yieldLine(held.job, held.settlement, held.engine, `hold until ${holdUntil}`),
        decided.job, `${decided.settlement}:${decided.engine}`, { verdictId: decided.engine, outcome: "approved" },
        yieldLine(decided.job, decided.settlement, decided.engine, `hold until ${decidedHold}`),
        decided.decision, `${decided.settlement}:${decided.person}`, { verdictId: decided.person, outcome: "rejected" },
      ],
    );
  });
  log("planted r1b-05's jobs on halford-demo — a held case's yield, a decided case's yield and its decision, done");
}
async function removeR1bJobs() {
  return withDatabase(async (client) => {
    const { held, decided } = R1B_CASES;
    const { rowCount } = await client.query(`delete from chain_jobs where id = any($1)`, [[held.job, decided.job, decided.decision]]);
    const { rows } = await client.query(`select id from chain_jobs where id = any($1) or split_part(domain_ref, ':', 1) = any($2)`, [
      [held.job, decided.job, decided.decision],
      [held.settlement, decided.settlement],
    ]);
    assert(rows.length === 0, `r1b-05's jobs outlived their picture: ${rows.length} job(s) by their ids or their settlements`);
    return rowCount ?? 0;
  });
}

const R1B_PEOPLE = [
  {
    who: "sam",
    email: "sam@fiamora.demo",
    // PLATFORM STAFF, A SEAT AND NOTHING ELSE: sign-in lands on the console.
    landing: { path: "/console", never: [] },
    shots: [
      {
        name: "r1b-01-sam-console-home",
        before: freshGateway("r1b-01"),
        path: () => "/console",
        status: 200,
        contains: [
          "The gateway",
          `chain: ${R1A_GATEWAY.spec} · gateway: ${R1A_GATEWAY.spec} · dart protocol ${R1A_GATEWAY.dart} · at `,
          "alive — last seen",
          "chain: matches · gateway's copy at block 26,512,408",
          "The queue",
          "nothing queued",
          "The platform",
          "last operator created",
        ],
        anchorsInclude: [["/console/operators", "Operators"]],
        never: ["MISMATCH", "no pulse for", "EXPIRED", "no worker has reported yet"],
        after: async () => {
          const removed = await removeR1aGateway();
          assert(removed === 1, `r1b-01's gateway row was not the one row removed after its picture: ${removed}`);
          log("✓ r1b-01's gateway row removed after its picture");
        },
      },
      {
        // THE CAPTION (addendum 1, P): the two instances are planted so both MISMATCH forms stand in one frame.
        name: "r1b-02-sam-console-gateway-mismatch",
        before: plantR1bMismatch,
        path: () => "/console",
        status: 200,
        contains: [
          "gateway-b",
          `chain: 8001030 · gateway: 8001020 — MISMATCH: gateway halted. Contact technical support.`,
          "chain: does not match · gateway's copy at block 26,512,408 — MISMATCH: settlements will fail. Contact technical support.",
          // The ages at the last heartbeat, as planted; the age now, before them, moves with the clock.
          "(7 min 26 s at the last heartbeat,",
          "(1 h 3 min 10 s at the last heartbeat,",
        ],
        // AMBER IN THE MARKUP, which the body's text cannot show: `Toned`'s one class, on each MISMATCH sentence alone.
        htmlIncludes: [
          '<span class="text-amber-800">MISMATCH: gateway halted. Contact technical support.</span>',
          '<span class="text-amber-800">MISMATCH: settlements will fail. Contact technical support.</span>',
        ],
        never: ["no worker has reported yet"],
        frame: 'section[aria-label="The gateway"]',
        after: async () => {
          const removed = await removeR1bMismatch();
          assert(removed === 2, `r1b-02's two instances were not the two rows removed after its picture: ${removed}`);
          log("✓ r1b-02's two instances removed after its picture");
        },
      },
      {
        name: "r1b-03-sam-console-operators-without-owner",
        before: plantR1bOwnerless,
        path: () => "/console/operators?show=without-owner",
        status: 200,
        contains: ["Operators", "without an owner 1", R1B_OWNERLESS.name, R1B_OWNERLESS.slug, "no owner", "before the console", "1 operator"],
        anchorsInclude: [[`/console/operators/${R1B_OWNERLESS.slug}`, R1B_OWNERLESS.name]],
        // THE FILTER HOLDS: the owned operators are nowhere in the page — and no row opens a desk (P-4).
        never: ["Halford Demo Ltd", "ABC Fintech Ltd", 'href="/o/', `/o/${R1B_OWNERLESS.slug}`],
        after: async () => {
          const removed = await removeR1bOwnerless();
          assert(removed === 1, `r1b-03's ownerless operator was not the one row removed after its picture: ${removed}`);
          log(`✓ ${R1B_OWNERLESS.name} removed after r1b-03`);
        },
      },
      {
        name: "r1b-04-sam-console-operator-halford-demo",
        path: () => "/console/operators/halford-demo",
        status: 200,
        // The chain half in three columns, each of the plain fixture's assets not started; the issuers' gap said (the founder at the walk).
        contains: ["Halford Demo Ltd", "halford-demo", A, B, "Chain id", "Code", "Tokenisation", "not started", "issuers not shown yet", "Martin H.", "No jobs."],
        // THE CONSOLE READS AN OPERATOR, IT NEVER ENTERS ONE (P-4) — the issuers wait for R1c's 0066 — and `not tokenised` retired.
        never: ['href="/o/', "/o/halford-demo", RIVERSIDE, WALKTHROUGH, "not tokenised"],
      },
      {
        name: "r1b-05-sam-console-jobs-awaiting",
        before: plantR1bJobs,
        path: () => "/console/jobs?state=awaiting",
        status: 200,
        contains: [
          "Jobs",
          "awaiting a mediator",
          // The reference short — each half's first eight — and whole in its hover title (the founder at the walk).
          `${R1B_CASES.held.settlement.slice(0, 8)}…:${R1B_CASES.held.engine.slice(0, 8)}…`,
          `mediate job ${R1B_CASES.held.job} yields — a person's hand on settlement ${R1B_CASES.held.settlement}`,
        ],
        htmlIncludes: [`title="${R1B_CASES.held.settlement}:${R1B_CASES.held.engine}"`, '<span class="whitespace-nowrap">'],
        anchorsInclude: [["/console/operators/halford-demo", "Halford Demo Ltd"]],
        // THE DECIDED CASE IS ABSENT — its yield and its decision both, anywhere in the page's source.
        never: [R1B_CASES.decided.settlement, R1B_CASES.decided.job, R1B_CASES.decided.decision, "stepped aside — decided"],
        after: async () => {
          const removed = await removeR1bJobs();
          assert(removed === 3, `r1b-05's three jobs were not the three rows removed after its picture: ${removed}`);
          log("✓ r1b-05's three jobs removed after its picture");
        },
      },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* R1c — the console's third part (the order's stop 10)                */
/* ------------------------------------------------------------------ */

/** R1c's plants take their ids from one group of the fixture's namespace, `00c1`, which nothing else uses (rule 27). */
const r1cId = (n) => `de5cf1a7-00c1-4000-8000-${n.padStart(12, "0")}`;
/** A public key's 32 bytes, made from its label — a picture's key, never a key anything signs with. */
const r1cKey = (label) => createHash("sha256").update(`r1c-shots ${label}`).digest();
/** Halford Demo's id and the named rows of it a plant hangs from — the fixture's, by name. */
async function r1cHalford(client, table, column, names) {
  const { rows } = await client.query(
    `select x.id, x.tenant_id, x.${column} as name from ${table} x join tenants t on t.id = x.tenant_id where t.slug = 'halford-demo' and x.${column} = any($1)`,
    [names],
  );
  assert(rows.length === names.length, `halford-demo holds ${rows.length} of ${names.join(", ")} in ${table} — is the fixture planted?`);
  return Object.fromEntries(rows.map((row) => [row.name, row]));
}

/**
 * r1c-01's WORLD ON HALFORD DEMO (stop 1; addendum 1, A — the planters on real settlements and hands): a tokenize on A,
 * done — its Subject the asset's name; a tokenize on B, failed with a retry scheduled — its State the retry's clock;
 * and two cases on B, each a pending settlement with its engine's `mediate` yielded to a person's hand: the HELD case a
 * hold (awaiting a mediator), the DECIDED case a decision, with its verdict and its own `mediate` queued (stepped aside
 * — decided). Every mediate job keyed on its settlement, as both writers key one; the hands Priya's, on her mediator
 * seat on B; B's chain row planted for the settlements to name, unconfirmed. Removed child first, and asked after.
 */
const R1C_JOBS = {
  done: r1cId("1"),
  retry: r1cId("2"),
  heldYield: r1cId("3"),
  decidedYield: r1cId("4"),
  decision: r1cId("5"),
  held: r1cId("a1"),
  decided: r1cId("a2"),
  engine: r1cId("b1"),
  verdict: r1cId("b2"),
  chainAsset: r1cId("f1"),
  code: "R1CSHOT2",
};
const R1C_SETTLEMENTS = [R1C_JOBS.held, R1C_JOBS.decided];
const r1cYieldLine = (job, settlement, datum) =>
  `mediate job ${job} yields — a person's hand on settlement ${settlement} (${datum}); verdict ${R1C_JOBS.engine} not linked, nothing signed, never retried`;
async function plantR1cJobs() {
  await withDatabase(async (client) => {
    const assets = await r1cHalford(client, "assets", "name", [A, B]);
    const tenant = assets[A].tenant_id;
    const { rows: held } = await client.query(`select count(*)::int as n from chain_assets where asset_id = $1`, [assets[B].id]);
    assert(held[0].n === 0, `${B} has a chain row here already — r1c-01 plants none beside a real one`);
    const { rows: seat } = await client.query(
      `select s.id, s.user_id from seats s join users u on u.id = s.user_id
        where s.tenant_id = $1 and s.asset_id = $2 and s.role = 'mediator' and s.revoked_at is null and u.email = 'priya@halford.demo'`,
      [tenant, assets[B].id],
    );
    assert(seat.length === 1, `no live mediator seat of Priya's on ${B} for r1c-01's hands — is the fixture planted?`);
    await client.query(`insert into chain_assets (id, tenant_id, asset_id, code, supply) values ($1, $2, $3, $4, 1000)`, [
      R1C_JOBS.chainAsset, tenant, assets[B].id, R1C_JOBS.code,
    ]);
    await client.query(
      `insert into chain_settlements (id, tenant_id, origin, chain_asset_id, domain_state) values ($1, $3, 'external', $4, 'pending'), ($2, $3, 'external', $4, 'pending')`,
      [R1C_JOBS.held, R1C_JOBS.decided, tenant, R1C_JOBS.chainAsset],
    );
    await client.query(
      `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
       values ($1, $2, $3, 'INVEST', true, '[]'::jsonb, 'r1c-shots.1', '{}'::jsonb, 'r1c-01:decision')`,
      [R1C_JOBS.verdict, tenant, seat[0].user_id],
    );
    // The gateway writes the hold's clock to the second (`SecondsFormat::Secs`).
    const holdUntil = `${new Date(Date.now() + 22 * 3600_000).toISOString().slice(0, 19)}Z`;
    await client.query(
      `insert into chain_mediation_hands (tenant_id, settlement_id, kind, verdict_id, until, seat_id, user_id)
       values ($1, $2, 'decision', $3, null, $4, $5), ($1, $6, 'hold', null, $7, $4, $5)`,
      [tenant, R1C_JOBS.decided, R1C_JOBS.verdict, seat[0].id, seat[0].user_id, R1C_JOBS.held, holdUntil],
    );
    await client.query(
      `insert into chain_jobs (id, tenant_id, kind, domain_ref, params, state, attempts, last_attempt_at, next_attempt_at, last_error, settlement_id, created_at)
       values ($1, $2, 'tokenize', $3, '{}', 'done', 1, now() - interval '2 hours', null, null, null, now() - interval '2 hours 5 minutes'),
              ($4, $2, 'tokenize', $5, '{}', 'failed', 2, now() - interval '4 minutes', now() + interval '11 minutes', 'rpc_unavailable', null, now() - interval '40 minutes'),
              ($6, $2, 'mediate', $7, $8, 'failed', 1, now() - interval '30 minutes', null, $9, $10, now() - interval '35 minutes'),
              ($11, $2, 'mediate', $12, $8, 'failed', 1, now() - interval '25 minutes', null, $13, $14, now() - interval '28 minutes'),
              ($15, $2, 'mediate', $16, $17, 'queued', 0, null, null, null, $14, now() - interval '2 minutes')`,
      [
        R1C_JOBS.done, tenant, assets[A].id,
        R1C_JOBS.retry, assets[B].id,
        R1C_JOBS.heldYield, `${R1C_JOBS.held}:${R1C_JOBS.engine}`, { verdictId: R1C_JOBS.engine, outcome: "approved" },
        r1cYieldLine(R1C_JOBS.heldYield, R1C_JOBS.held, `hold until ${holdUntil}`), R1C_JOBS.held,
        R1C_JOBS.decidedYield, `${R1C_JOBS.decided}:${R1C_JOBS.engine}`,
        r1cYieldLine(R1C_JOBS.decidedYield, R1C_JOBS.decided, `decision ${R1C_JOBS.verdict}`), R1C_JOBS.decided,
        R1C_JOBS.decision, `${R1C_JOBS.decided}:${R1C_JOBS.verdict}`, { verdictId: R1C_JOBS.verdict, outcome: "approved" },
      ],
    );
  });
  log("planted r1c-01's world on halford-demo — two tokenize jobs; a held case and a decided case on real settlements and hands");
}
async function removeR1cJobs() {
  return withDatabase(async (client) => {
    const ids = [R1C_JOBS.done, R1C_JOBS.retry, R1C_JOBS.heldYield, R1C_JOBS.decidedYield, R1C_JOBS.decision];
    let removed = 0;
    for (const [sql, params] of [
      [`delete from chain_mediation_hands where settlement_id = any($1)`, [R1C_SETTLEMENTS]],
      [`delete from chain_jobs where id = any($1) or settlement_id = any($2)`, [ids, R1C_SETTLEMENTS]],
      [`delete from chain_settlements where id = any($1)`, [R1C_SETTLEMENTS]],
      [`delete from verdicts where id = $1`, [R1C_JOBS.verdict]],
      [`delete from chain_assets where id = $1 or code = $2`, [R1C_JOBS.chainAsset, R1C_JOBS.code]],
    ]) {
      removed += (await client.query(sql, params)).rowCount ?? 0;
    }
    const { rows } = await client.query(
      `select (select count(*) from chain_jobs where id = any($1) or settlement_id = any($2) or split_part(domain_ref, ':', 1) = any($3))::int
            + (select count(*) from chain_settlements where id = any($2))::int
            + (select count(*) from chain_assets where id = $4 or code = $5)::int as n`,
      [ids, R1C_SETTLEMENTS, R1C_SETTLEMENTS, R1C_JOBS.chainAsset, R1C_JOBS.code],
    );
    assert(rows[0].n === 0, `r1c-01's world outlived its picture: ${rows[0].n} row(s) by their ids, its settlements or its code`);
    return removed;
  });
}

/**
 * r1c-03's CUSTODY (stop 2): on the plain fixture no account exists, so the picture plants Riverside's issuer account
 * registered and Walkthrough's not, and B under the platform's seat — its chain row and seat 0, mediator and auditor,
 * at a chain id nothing else here holds. Planted only where B has no chain row; removed by id, asked after by id, by
 * B and by the two entities.
 */
const R1C_CUSTODY = { riverside: r1cId("c1"), walkthrough: r1cId("c2"), chainAsset: r1cId("c3"), seat: r1cId("c4"), onChainAssetId: 41, code: "R1CSHOT1" };
async function plantR1cCustody() {
  await withDatabase(async (client) => {
    const entities = await r1cHalford(client, "legal_entities", "legal_name", [RIVERSIDE, WALKTHROUGH]);
    const asset = (await r1cHalford(client, "assets", "name", [B]))[B];
    const { rows } = await client.query(`select count(*)::int as n from chain_assets where asset_id = $1 or on_chain_asset_id = $2`, [asset.id, R1C_CUSTODY.onChainAssetId]);
    assert(rows[0].n === 0, `${B} has a chain row here already, or chain id ${R1C_CUSTODY.onChainAssetId} is held — r1c-03 plants none beside a real one`);
    for (const [id, name, registered] of [
      [R1C_CUSTODY.riverside, RIVERSIDE, true],
      [R1C_CUSTODY.walkthrough, WALKTHROUGH, false],
    ]) {
      const entity = entities[name];
      await client.query(
        `insert into chain_issuer_accounts (id, tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label, registered_at)
         values ($1, $2, $3, $4, $5, $6, case when $7::boolean then now() - interval '3 days' end)`,
        [id, entity.tenant_id, entity.id, r1cKey(`${name} account`), r1cKey(`${name} encryption`), `issuer/${entity.id}`, registered],
      );
    }
    await client.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, supply, burst_state, completed_at)
       values ($1, $2, $3, $4, $5, 100000, 'complete', now() - interval '3 days')`,
      [R1C_CUSTODY.chainAsset, asset.tenant_id, asset.id, R1C_CUSTODY.onChainAssetId, R1C_CUSTODY.code],
    );
    await client.query(
      `insert into chain_asset_seats (id, tenant_id, chain_asset_id, seat_index, encryption_key, is_mediator, is_auditor, observed_at)
       values ($1, $2, $3, 0, $4, true, true, now() - interval '3 days')`,
      [R1C_CUSTODY.seat, asset.tenant_id, R1C_CUSTODY.chainAsset, r1cKey("tier-0 encryption")],
    );
  });
  log(`planted r1c-03's custody — ${RIVERSIDE}'s issuer account registered, ${WALKTHROUGH}'s not, ${B} under the platform's seat at ${R1C_CUSTODY.onChainAssetId}`);
}
async function removeR1cCustody() {
  return withDatabase(async (client) => {
    let removed = 0;
    for (const [sql, ids] of [
      [`delete from chain_asset_seats where id = $1 or chain_asset_id = $2`, [R1C_CUSTODY.seat, R1C_CUSTODY.chainAsset]],
      [`delete from chain_assets where id = $1 or code = $2`, [R1C_CUSTODY.chainAsset, R1C_CUSTODY.code]],
      [`delete from chain_issuer_accounts where id = any($1)`, [[R1C_CUSTODY.riverside, R1C_CUSTODY.walkthrough]]],
    ]) {
      removed += (await client.query(sql, ids)).rowCount ?? 0;
    }
    const { rows } = await client.query(
      `select (select count(*) from chain_assets where id = $1 or code = $2 or on_chain_asset_id = $3)::int
            + (select count(*) from chain_issuer_accounts where id = any($4))::int as n`,
      [R1C_CUSTODY.chainAsset, R1C_CUSTODY.code, R1C_CUSTODY.onChainAssetId, [R1C_CUSTODY.riverside, R1C_CUSTODY.walkthrough]],
    );
    assert(rows[0].n === 0, `r1c-03's custody outlived its picture: ${rows[0].n} row(s) by their ids, its code or its chain id`);
    return removed;
  });
}

/**
 * r1c-04's COLLEAGUE (stop 3): beside Sam's own seat — the bootstrap's, *your seat* — a seat Sam granted and revoked,
 * each with its reason, so the register's history stands in the frame. Removed by id, asked after by id and address.
 */
const R1C_SEAT = { user: r1cId("d1"), email: "ola@fiamora.demo", seat: r1cId("d2") };
async function plantR1cSeat() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(`select id from users where email = 'sam@fiamora.demo'`);
    assert(rows.length === 1, "no sam@fiamora.demo to have granted r1c-04's seat — is the fixture planted?");
    await client.query(`insert into users (id, email) values ($1, $2)`, [R1C_SEAT.user, R1C_SEAT.email]);
    await client.query(
      `insert into platform_seats (id, user_id, granted_by, granted_at, note, revoked_at, revoked_by, revoke_note)
       values ($1, $2, $3, now() - interval '9 days', 'covering the console through the Riverside launch', now() - interval '2 days', $3, 'the launch closed; the cover ends')`,
      [R1C_SEAT.seat, R1C_SEAT.user, rows[0].id],
    );
  });
  log(`planted r1c-04's colleague — ${R1C_SEAT.email}, granted and revoked by Sam`);
}
async function removeR1cSeat() {
  return withDatabase(async (client) => {
    const seats = (await client.query(`delete from platform_seats where id = $1 or user_id = $2`, [R1C_SEAT.seat, R1C_SEAT.user])).rowCount ?? 0;
    const users = (await client.query(`delete from users where id = $1`, [R1C_SEAT.user])).rowCount ?? 0;
    const { rows } = await client.query(`select id from users where id = $1 or email = $2`, [R1C_SEAT.user, R1C_SEAT.email]);
    assert(rows.length === 0, `r1c-04's colleague outlived the picture: ${rows.length} user(s) by id or address`);
    return seats + users;
  });
}

/**
 * r1c-06's ONE PENDING INVITATION (stop 4): issued by Sam an hour ago, seven days less that to run. Its token is never
 * minted — the row holds a hash of nothing anyone holds — so the picture can show no link; the page shows none
 * anyway, the mask being for the issuer's own browser alone. Planted only where no invitation is pending; removed by id.
 */
const R1C_INVITATION = {
  id: r1cId("e1"),
  name: "Northgate Capital Ltd",
  slug: "northgate-capital",
  owner: "founder@northgate.example",
  hash: createHash("sha256").update("r1c-06's invitation, its token never minted").digest("hex"),
};
async function plantR1cInvitation() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(`select id from users where email = 'sam@fiamora.demo'`);
    assert(rows.length === 1, "no sam@fiamora.demo to have issued r1c-06's invitation — is the fixture planted?");
    const { rows: pending } = await client.query(`select count(*)::int as n from operator_invitations where state = 'pending'`);
    assert(pending[0].n === 0, `${pending[0].n} invitation(s) pending here already — r1c-06's picture is of one`);
    await client.query(
      `insert into operator_invitations (id, name, slug, owner_email, note, token_hash, expires_at, invited_by, invited_at)
       values ($1, $2, $3, $4, 'introduced by the Riverside team', $5, now() + interval '7 days' - interval '1 hour', $6, now() - interval '1 hour')`,
      [R1C_INVITATION.id, R1C_INVITATION.name, R1C_INVITATION.slug, R1C_INVITATION.owner, R1C_INVITATION.hash, rows[0].id],
    );
  });
  log(`planted r1c-06's invitation — ${R1C_INVITATION.name}, pending, issued by Sam`);
}
async function removeR1cInvitation() {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(`delete from operator_invitations where id = $1 or token_hash = $2`, [R1C_INVITATION.id, R1C_INVITATION.hash]);
    const { rows } = await client.query(`select id from operator_invitations where id = $1 or slug = $2`, [R1C_INVITATION.id, R1C_INVITATION.slug]);
    assert(rows.length === 0, `r1c-06's invitation outlived its picture: ${rows.length} row(s) by its id or its slug`);
    return rowCount ?? 0;
  });
}

/** Every plant of the set, by its picture — for its `after`, the run's start and its finally (rule 9). */
const R1C_PLANTS = [
  ["r1c-01's jobs", removeR1cJobs],
  ["r1c-03's custody", removeR1cCustody],
  ["r1c-04's colleague", removeR1cSeat],
  ["r1c-06's invitation", removeR1cInvitation],
];
const r1cAfter = (what, remove, expected) => async () => {
  const removed = await remove();
  assert(removed === expected, `${what} were not the ${expected} row(s) removed after its picture: ${removed}`);
  log(`✓ ${what} removed after its picture`);
};

const R1C_PEOPLE = [
  {
    who: "sam",
    email: "sam@fiamora.demo",
    // PLATFORM STAFF, A SEAT AND NOTHING ELSE: sign-in lands on the console.
    landing: { path: "/console", never: [] },
    shots: [
      {
        name: "r1c-01-sam-console-jobs",
        before: plantR1cJobs,
        path: () => "/console/jobs",
        status: 200,
        contains: [
          "Jobs",
          "Subject",
          "Last attempt",
          A,
          B,
          `${R1C_JOBS.held.slice(0, 8)}`,
          "failed — retry at",
          " UTC",
          // THE HANDS DECIDE (addendum 1, A): the held case awaits, the decided case stepped aside, its decision queued.
          "awaiting a mediator",
          "stepped aside — decided",
          "queued",
          "done",
          "rpc_unavailable",
        ],
        // THE SUBJECT IS A LINK TO THE JOBS ABOUT IT, the whole reference on hover — and never into the operator (P-4).
        htmlIncludes: [
          `href="/console/jobs?subject=${R1C_JOBS.held}"`,
          `title="${R1C_JOBS.held}:${R1C_JOBS.engine}"`,
          `href="/console/jobs?subject=${R1C_JOBS.decided}"`,
        ],
        // EIGHT FROM NINE: *Next attempt* folded into State, *Reference* replaced by Subject.
        never: ["Next attempt", 'href="/o/'],
        // THE TABLE FITS 1280 PX WITHOUT THE PAGE SCROLLING (stop 1 (b); r1b-05's fault), asked of the page AND of the
        // table's own wrapper: `overflow-x-auto` keeps the page still while a table too wide scrolls inside its box —
        // the page alone measured 1,280 px with the Created column cut at the column's edge (this set's first run).
        inspect: async (page, at) => {
          const { wide, boxes } = await page.evaluate(() => ({
            wide: document.documentElement.scrollWidth,
            boxes: [...document.querySelectorAll("table")].map((table) => ({ inner: table.parentElement.scrollWidth, room: table.parentElement.clientWidth })),
          }));
          assert(wide <= 1280, `${at}: the page is ${wide} px wide in a 1280 px window — it scrolls sideways`);
          assert(boxes.length === 1, `${at}: ${boxes.length} tables on the page, expected the jobs table alone`);
          const [box] = boxes;
          assert(box.inner <= box.room, `${at}: the jobs table is ${box.inner} px in its ${box.room} px column — it scrolls inside its box`);
          log(`✓ the jobs page fits 1280 px — the page ${wide} px; the table ${box.inner} px in its ${box.room} px column`);
        },
        // Five jobs, two hands, two settlements, a verdict and B's chain row.
        after: r1cAfter("r1c-01's world", removeR1cJobs, 11),
      },
      {
        name: "r1c-02-sam-console-operator-issuer",
        path: () => "/console/operators/halford-demo",
        status: 200,
        contains: ["Halford Demo Ltd", "Issuer", A, B, WALKTHROUGH, RIVERSIDE],
        // THE GAP RETIRED, and the console still reads an operator without entering it (P-4).
        never: ["issuers not shown yet", 'href="/o/', "/o/halford-demo"],
      },
      {
        name: "r1c-03-sam-console-custody",
        before: plantR1cCustody,
        path: () => "/console/custody",
        status: 200,
        contains: [
          "Custody",
          "platform/tier0-mediator-auditor",
          "The keys are derived from one seed the gateway holds and the app never sees",
          "Halford Demo Ltd",
          "Issuer accounts",
          RIVERSIDE,
          WALKTHROUGH,
          "1 registered · 1 not registered",
          "No investor accounts.",
          "Assets under the platform's seat",
          B,
          "mediator and auditor",
        ],
        htmlIncludes: [`title="0x${r1cKey(`${RIVERSIDE} account`).toString("hex")}"`],
        never: ['href="/o/'],
        after: r1cAfter("r1c-03's custody", removeR1cCustody, 4),
      },
      {
        name: "r1c-04-sam-console-seats",
        before: plantR1cSeat,
        path: () => "/console/seats",
        status: 200,
        contains: [
          "Platform seats",
          "Grant a seat",
          "the bootstrap, pnpm console:seat",
          "your seat",
          R1C_SEAT.email,
          "covering the console through the Riverside launch",
          "the launch closed; the cover ends",
        ],
        anchorsInclude: [["/console/seats/new", "Grant a seat"]],
        never: ['href="/o/'],
        after: r1cAfter("r1c-04's colleague", removeR1cSeat, 2),
      },
      {
        name: "r1c-05-sam-console-invite-form",
        path: () => "/console/operators/invite",
        status: 200,
        contains: ["Invite an operator", "the invitation lives seven days and is used once", "Create the invitation"],
        never: ['href="/o/'],
      },
      {
        name: "r1c-06-sam-console-invitations",
        before: plantR1cInvitation,
        path: () => "/console/invitations",
        status: 200,
        contains: [
          "Operator invitations",
          "Pending",
          R1C_INVITATION.name,
          R1C_INVITATION.slug,
          R1C_INVITATION.owner,
          "expires",
          "Withdraw",
          "Accepted",
          "Withdrawn",
          "Expired",
          "None.",
        ],
        htmlIncludes: [`href="/console/invitations/${R1C_INVITATION.id}/withdraw"`],
        // THE HASH IS THE ROW'S, NEVER THE PAGE'S — and no mask: this browser issued nothing.
        never: [R1C_INVITATION.hash, "The link, for", 'href="/o/'],
        after: r1cAfter("r1c-06's invitation", removeR1cInvitation, 1),
      },
    ],
  },
];

/**
 * A picture's page fits 1280 px, its one table inside its own column (r1c-01's measure; R1c, stop 1 (b)) — or, where
 * `rows` says so, the jobs page's three rows above it (console chore 1, addendum 3, B: the home's card rows, a list
 * drawn by the house's one table), each table inside its column; the measure logged is the register's, the last.
 */
const fitsOneTable = (what, { rows = false } = {}) => async (page, at) => {
  const { wide, boxes } = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth,
    boxes: [...document.querySelectorAll("table")].map((table) => ({ inner: table.parentElement.scrollWidth, room: table.parentElement.clientWidth })),
  }));
  assert(wide <= 1280, `${at}: the page is ${wide} px wide in a 1280 px window — it scrolls sideways`);
  assert(boxes.length === (rows ? 2 : 1), `${at}: ${boxes.length} tables on the page, expected ${rows ? `the three rows and ${what}` : `${what} alone`}`);
  for (const box of boxes) assert(box.inner <= box.room, `${at}: a table is ${box.inner} px in its ${box.room} px column — it scrolls inside its box`);
  const box = boxes.at(-1);
  log(`✓ ${what} fits 1280 px — the page ${wide} px; the table ${box.inner} px in its ${box.room} px column`);
};

const CC1_PEOPLE = [
  {
    who: "sam",
    email: "sam@fiamora.demo",
    landing: { path: "/console", never: [] },
    shots: [
      {
        name: "cc1-01-sam-console-jobs-attention",
        before: plantR1cJobs,
        path: () => "/console/jobs",
        status: 200,
        contains: [
          "Jobs",
          // THE THREE ROWS FIRST (addendum 3, B): the held case waits for a mediator; the failing tokenise and the queued job move.
          "needs a person",
          // ADDENDUM 3, D (0067): the held case named by the asset it names — B.
          `a mediate on a settlement of ${B} at Halford Demo Ltd, waiting since`,
          // ADDENDUM 4, B: whose act it is — the operator's mediator, on their Desk.
          "for Halford Demo Ltd's mediator to decide the case on their Desk",
          "moving",
          "1 queued, 0 running, 1 failing — the gateway is retrying, the next at",
          "if it keeps failing, open the subject for its error",
          "on 1 subject; the last on",
          "needs attention",
          "every subject",
          "every job",
          "stopped",
          // THE SUBJECTS THAT NEED ATTENTION, one row each, the chain on a line.
          "Chain",
          // THE FOUNDER'S DRAWING (addendum 3, C, D): B over *settlement ⟨first eight⟩*.
          `settlement ${R1C_JOBS.held.slice(0, 8)}…`,
          B,
          // ONE WORD (addendum 3, C): the held case waiting, amber; the failing subject failing.
          "failing",
        ],
        htmlIncludes: [
          `href="/console/jobs?subject=${R1C_JOBS.held}"`,
          `>${B}</a><span class="text-neutral-600">settlement ${R1C_JOBS.held.slice(0, 8)}…</span>`,
          '>awaiting a mediator</a> <span class="tabular-nums">1</span>',
          '<span class="text-amber-800">waiting</span>',
        ],
        never: ['href="/o/', ">all</a>", "failing — retry at", "subject needs a person", "days ago", "the next retry at"],
        inspect: fitsOneTable("the subjects table", { rows: true }),
      },
      {
        name: "cc1-02-sam-console-jobs-every-subject",
        path: () => "/console/jobs?view=subjects",
        status: 200,
        contains: ["every subject", "Chain", A, B, `settlement ${R1C_JOBS.decided.slice(0, 8)}…`, "tokenise ✓", "mediate — decided", "subjects 1–4 of 4", "a page of"],
        never: ['href="/o/'],
        inspect: fitsOneTable("the subjects table", { rows: true }),
      },
      {
        name: "cc1-03-sam-console-jobs-one-subject",
        path: () => `/console/jobs?subject=${R1C_JOBS.decided}`,
        status: 200,
        contains: [`Settlement ${R1C_JOBS.decided.slice(0, 8)}… of ${B} at Halford Demo Ltd — 2 jobs`, "← every subject", "Step", "decided", "queued"],
        never: ['href="/o/', "needs attention"],
        inspect: fitsOneTable("the subject's steps"),
      },
      {
        name: "cc1-04-sam-console-jobs-every-job",
        path: () => "/console/jobs?view=jobs",
        status: 200,
        contains: ["every job", "Kind:", "tokenise", "mediate", "failing", "after 2 attempts", "rpc_unavailable", "never attempted", B, "Last attempt", "Created", "jobs 1–5 of 5", "a page of"],
        never: ['href="/o/', "Attempts", "tokenize<", "failed — retry at"],
        inspect: fitsOneTable("the jobs table", { rows: true }),
        // Five jobs, two hands, two settlements, a verdict and B's chain row — r1c-01's world, after its fourth picture.
        after: r1cAfter("cc1's jobs world", removeR1cJobs, 11),
      },
      {
        name: "cc1-05-sam-console-custody",
        before: plantR1cCustody,
        path: () => "/console/custody",
        status: 200,
        contains: [
          "Custody",
          // ADDENDUM 4, C: the three lines in plain English, each led in bold.
          "The platform holds the keys to 2 accounts — 1 registered on the chain,",
          "1 not registered",
          "It also sits on 1 asset as its mediator and auditor.",
          "The platform's own key:",
          "All of these keys come from one seed that only the gateway holds",
          "platform/tier0-mediator-auditor",
          "issuer account",
          "the platform's seat",
          RIVERSIDE,
          WALKTHROUGH,
          `${B} · #${R1C_CUSTODY.onChainAssetId}`,
          "mediator and auditor",
          "rows 1–3 of 3",
        ],
        htmlIncludes: [
          `title="0x${r1cKey(`${RIVERSIDE} account`).toString("hex")}"`,
          '<span class="text-amber-800">not registered</span>',
          "<strong>The platform holds the keys to 2 accounts",
          "<strong>All of these keys come from one seed",
        ],
        never: ['href="/o/', "Issuer accounts", "No investor accounts.", "holds keys for"],
        inspect: fitsOneTable("the custody register"),
        after: r1cAfter("cc1-05's custody", removeR1cCustody, 4),
      },
      {
        name: "cc1-06-sam-console-seats",
        before: plantR1cSeat,
        path: () => "/console/seats",
        status: 200,
        contains: [
          "Platform seats",
          "1 live seat · 1 former",
          "Former seats",
          "the bootstrap, pnpm console:seat",
          "your seat",
          R1C_SEAT.email,
          "covering the console through the Riverside launch",
          "the launch closed; the cover ends",
        ],
        never: ['href="/o/', "Revocation's reason"],
        after: r1cAfter("cc1-06's colleague", removeR1cSeat, 2),
      },
      {
        name: "cc1-07-sam-console-invitations",
        before: plantR1cInvitation,
        path: () => "/console/invitations",
        status: 200,
        contains: [
          "Operator invitations",
          "1 pending · none accepted · none withdrawn · none expired",
          R1C_INVITATION.name,
          R1C_INVITATION.slug,
          R1C_INVITATION.owner,
          "pending · 6 days 22 h left",
          "expires",
          "Withdraw",
          "invitations 1–1 of 1",
        ],
        htmlIncludes: [`href="/console/invitations/${R1C_INVITATION.id}/withdraw"`, '<span class="text-amber-800">1 pending</span>'],
        never: [R1C_INVITATION.hash, "The link, for", 'href="/o/', "None."],
        inspect: fitsOneTable("the invitations register"),
        after: r1cAfter("cc1-07's invitation", removeR1cInvitation, 1),
      },
    ],
  },
];

/* ------------------------------------------------------------------ */

/** CHAIN CHORE 5's plants take their ids from one group of the fixture's namespace, `00c5`, which nothing else uses (rule 27). */
const cc5Id = (n) => `de5cf1a7-00c5-4000-8000-${n.padStart(12, "0")}`;
/**
 * THE CAP, READ FROM THE GATEWAY'S OWN SOURCE (rule 30): `MAX_ATTEMPTS` in `jobs.rs`, kept as its digits — the planted
 * jobs' count and their line's, never retyped here.
 */
const CC5_CAP = (() => {
  const jobs = readFileSync(path.resolve(import.meta.dirname, "..", "..", "..", "services", "chain", "gateway", "src", "jobs.rs"), "utf8");
  const found = /^pub const MAX_ATTEMPTS: i32 = (\d+);$/m.exec(jobs);
  assert(found, "jobs.rs declares no MAX_ATTEMPTS — the cap has moved, and these pictures' plants with it");
  return found[1];
})();
/**
 * THE SET'S WORLD ON HALFORD DEMO'S B (stop 5 (b)): B's chain row, unconfirmed, for a settlement to name; one pending
 * settlement on it; its investor's affirm done; its issuer's affirm STOPPED BY THE CAP — failed, no retry, the cap's
 * count, its line. cc5-04 plants the mediator's, stopped the same way, and retries it through its page.
 */
const CC5 = {
  chainAsset: cc5Id("f1"),
  code: "CC5SHOT",
  settlement: cc5Id("a1"),
  done: cc5Id("1"),
  issuer: cc5Id("2"),
  mediator: cc5Id("3"),
  line: `stopped after ${CC5_CAP} attempts: NodeUnreachable`,
  retireReason: "the settlement was abandoned; nobody will sign it",
  retryReason: "the node is back and the data is right",
};
async function plantCc5() {
  await withDatabase(async (client) => {
    const assets = await r1cHalford(client, "assets", "name", [B]);
    const tenant = assets[B].tenant_id;
    const { rows: held } = await client.query(`select count(*)::int as n from chain_assets where asset_id = $1`, [assets[B].id]);
    assert(held[0].n === 0, `${B} has a chain row here already — cc5-01 plants none beside a real one`);
    await client.query(`insert into chain_assets (id, tenant_id, asset_id, code, supply) values ($1, $2, $3, $4, 1000)`, [CC5.chainAsset, tenant, assets[B].id, CC5.code]);
    await client.query(`insert into chain_settlements (id, tenant_id, origin, chain_asset_id, domain_state) values ($1, $2, 'external', $3, 'pending')`, [
      CC5.settlement, tenant, CC5.chainAsset,
    ]);
    await client.query(
      `insert into chain_jobs (id, tenant_id, kind, domain_ref, params, state, attempts, last_attempt_at, next_attempt_at, last_error, settlement_id, created_at)
       values ($1, $2, 'affirm', $3, '{}', 'done', 1, now() - interval '5 hours', null, null, $4, now() - interval '5 hours 2 minutes'),
              ($5, $2, 'affirm', $6, '{}', 'failed', $7::int, now() - interval '1 hour', null, $8, $4, now() - interval '5 hours 1 minute')`,
      [CC5.done, tenant, `${CC5.settlement}:investor`, CC5.settlement, CC5.issuer, `${CC5.settlement}:issuer`, CC5_CAP, CC5.line],
    );
  });
  log(`planted cc5-01's world on halford-demo — a settlement on ${B}, its investor's affirm done, its issuer's stopped at the cap`);
}
/** cc5-04's SECOND STOPPED JOB: the mediator's affirm on the same settlement, stopped at the cap as the issuer's was. */
async function plantCc5Mediator() {
  await withDatabase(async (client) => {
    const { rows } = await client.query(
      `insert into chain_jobs (id, tenant_id, kind, domain_ref, params, state, attempts, last_attempt_at, next_attempt_at, last_error, settlement_id, created_at)
       select $1, tenant_id, 'affirm', $2, '{}', 'failed', $3::int, now() - interval '40 minutes', null, $4, id, now() - interval '5 hours'
         from chain_settlements where id = $5
       returning id`,
      [CC5.mediator, `${CC5.settlement}:mediator`, CC5_CAP, CC5.line, CC5.settlement],
    );
    assert(rows.length === 1, "cc5-04's mediator affirm was not planted — cc5-01's settlement is gone");
  });
}
/** Every row the set made — the acts first (they name the jobs), then the jobs (the copy among them), the settlement, B's chain row. */
async function removeCc5() {
  return withDatabase(async (client) => {
    let removed = 0;
    for (const [sql, params] of [
      [`delete from chain_job_acts where job_id in (select id from chain_jobs where settlement_id = $1) or retried_as in (select id from chain_jobs where settlement_id = $1)`, [CC5.settlement]],
      [`delete from chain_jobs where settlement_id = $1 or id = any($2)`, [CC5.settlement, [CC5.done, CC5.issuer, CC5.mediator]]],
      [`delete from chain_settlements where id = $1`, [CC5.settlement]],
      [`delete from chain_assets where id = $1 or code = $2`, [CC5.chainAsset, CC5.code]],
    ]) {
      removed += (await client.query(sql, params)).rowCount ?? 0;
    }
    const { rows } = await client.query(
      `select (select count(*) from chain_jobs where settlement_id = $1 or split_part(domain_ref, ':', 1) = $2)::int
            + (select count(*) from chain_settlements where id = $1)::int
            + (select count(*) from chain_assets where id = $3 or code = $4)::int as n`,
      [CC5.settlement, CC5.settlement, CC5.chainAsset, CC5.code],
    );
    assert(rows[0].n === 0, `chain chore 5's world outlived its pictures: ${rows[0].n} row(s) by its settlement or its code`);
    return removed;
  });
}
/**
 * A STOPPED JOB'S ACT, DRIVEN THROUGH ITS OWN PAGE (stop 4 (a), (b)) — in a page of its own of the person's context, as
 * `withdrawMinted` drives its withdraw: the reason typed, the button pressed, the landing the action's own redirect.
 */
async function actOnStopped(context, act, jobId, reason, where) {
  const own = await context.newPage();
  try {
    await own.goto(`${ORIGIN}/console/jobs/${jobId}/${act}`, { waitUntil: "networkidle" });
    const landing = act === "retire" ? (url) => url.pathname === "/console/jobs" && url.searchParams.get("retired") === jobId : (url) => url.pathname === "/console/jobs" && /^[0-9a-f-]{36}$/.test(url.searchParams.get("retried") ?? "");
    await submit(own, { fields: { reason }, button: act === "retire" ? "Retire" : "Retry", lands: landing }, where);
    log(`✓ ${act === "retire" ? "retired" : "retried"} through its own page — landed on ${new URL(own.url()).pathname}${new URL(own.url()).search}`);
  } finally {
    await own.close();
  }
}

const CC5_PEOPLE = [
  {
    who: "sam",
    email: "sam@fiamora.demo",
    landing: { path: "/console", never: [] },
    shots: [
      {
        name: "cc5-01-sam-console-jobs-stopped",
        before: plantCc5,
        path: () => "/console/jobs?operator=halford-demo",
        status: 200,
        contains: [
          "needs a person",
          // C-1: the stopped job's act inside the words — the two words links to its pages.
          `an affirm on a settlement of ${B} at Halford Demo Ltd, stopped on`,
          "Retry it, or Retire it",
          "stopped",
        ],
        anchorsInclude: [
          [`/console/jobs/${CC5.issuer}/retry`, "Retry"],
          [`/console/jobs/${CC5.issuer}/retire`, "Retire"],
        ],
        htmlIncludes: ['<span class="text-amber-800">stopped</span>'],
        never: ['href="/o/', "at the gateway"],
        inspect: fitsOneTable("the subjects table", { rows: true }),
      },
      {
        name: "cc5-02-sam-console-retire",
        path: () => `/console/jobs/${CC5.issuer}/retire`,
        status: 200,
        contains: [
          "Retire",
          `${B} at Halford Demo Ltd · affirm · stopped on`,
          `after ${CC5_CAP} attempts — "${CC5.line}"`,
          "This sets the job aside for good.",
          "Reason",
          "at least ten characters — why the job is set aside for good",
          "Cancel",
        ],
        htmlIncludes: [`name="jobId" value="${CC5.issuer}"`],
        anchorsInclude: [["/console/jobs", "Cancel"]],
        never: ['href="/o/'],
      },
      {
        name: "cc5-03-sam-console-jobs-retired",
        // RETIRED THROUGH THE PAGE ABOVE, its landing the action's own `?retired=`; the picture is every job on Halford
        // Demo with that banner — so the row reads *retired* beneath the banner, where the attention view lists nothing.
        before: (context) => actOnStopped(context, "retire", CC5.issuer, CC5.retireReason, "cc5-03's retire"),
        path: () => `/console/jobs?operator=halford-demo&view=jobs&retired=${CC5.issuer}`,
        status: 200,
        contains: [
          `Job retired — ${B} at Halford Demo Ltd.`,
          "nothing is waiting on anyone",
          "1 done, 1 retired; on 1 subject; the last on",
          "retired by sam@fiamora.demo on",
          CC5.retireReason,
        ],
        htmlIncludes: ['>retired</a> <span class="tabular-nums">1</span>'],
        never: ['href="/o/', '<span class="text-amber-800">retired</span>'],
        inspect: fitsOneTable("the jobs table", { rows: true }),
      },
      {
        name: "cc5-04-sam-console-jobs-retried-subject",
        before: async (context) => {
          await plantCc5Mediator();
          await actOnStopped(context, "retry", CC5.mediator, CC5.retryReason, "cc5-04's retry");
        },
        path: () => `/console/jobs?subject=${CC5.settlement}`,
        status: 200,
        contains: [
          `Settlement ${CC5.settlement.slice(0, 8)}… of ${B} at Halford Demo Ltd — 4 jobs`,
          "1 done, 1 retired, 1 retried",
          "retired by sam@fiamora.demo on",
          "retried by sam@fiamora.demo on",
          "the new attempt is below",
          "queued",
          "never attempted",
        ],
        never: ['href="/o/', "Retry · Retire"],
        inspect: fitsOneTable("the subject's steps"),
        // The two acts, four jobs (the copy among them), the settlement and B's chain row.
        after: async () => {
          const removed = await removeCc5();
          assert(removed === 8, `chain chore 5's world was not the eight rows removed after its last picture: ${removed}`);
          log("✓ chain chore 5's world removed after its last picture");
        },
      },
    ],
  },
];

/* ------------------------------------------------------------------ */

/** R2a's plants take their ids from one group of the fixture's namespace, `0a2a`, which nothing else uses (rule 27). */
const r2aId = (n) => `de5cf1a7-0a2a-4000-8000-${n.padStart(12, "0")}`;
/**
 * THE SET'S WORLD ON HALFORD DEMO'S B (stop 7 (b)): B's chain row, for a settlement to name; v2 of B's policy — the
 * policy's grounds, a first-time counterparty and above 250 units, recorded by Martin a day ago; a draft tranche for two
 * orders to stand on; Tom's two orders, each with its INVEST verdict — 300, referred above 250 units, and 50, cleared,
 * none of the conditions held — and their referral rows judged under v2; their settlements, the referred pending with no
 * verdict and the cleared carrying its order's; and the cleared case's `mediate`, done — the engine's affirmation landed.
 */
const R2A_SET = {
  chainAsset: r2aId("f1"),
  code: "R2ASHOT",
  offering: r2aId("e1"),
  referredOrder: r2aId("11"),
  clearedOrder: r2aId("12"),
  referredVerdict: r2aId("21"),
  clearedVerdict: r2aId("22"),
  referredReferral: r2aId("31"),
  clearedReferral: r2aId("32"),
  referredSettlement: r2aId("41"),
  clearedSettlement: r2aId("42"),
  mediate: r2aId("51"),
  reason: "First subscriptions and large ones to a person; the rest the rules can clear.",
};
async function plantR2a() {
  await withDatabase(async (client) => {
    const assets = await r1cHalford(client, "assets", "name", [B]);
    const tenant = assets[B].tenant_id;
    const asset = assets[B].id;
    const { rows: held } = await client.query(`select count(*)::int as n from chain_assets where asset_id = $1`, [asset]);
    assert(held[0].n === 0, `${B} has a chain row here already — r2a plants none beside a real one`);
    const { rows: versions } = await client.query(`select max(version)::int as v from asset_policies where asset_id = $1`, [asset]);
    assert(versions[0].v === 1, `${B} holds policy versions to v${versions[0].v} — r2a records its v2 on the fixture's v1 alone`);
    const { rows: people } = await client.query(
      `select (select id from users where email = 'martin@halford.demo') as martin,
              (select p.id from participations p join users u on u.id = p.user_id where p.tenant_id = $1 and u.email = 'tom@halford.demo' limit 1) as participation,
              (select u.id from users u where u.email = 'tom@halford.demo') as tom,
              (select id from marketplaces where tenant_id = $1 order by created_at limit 1) as venue`,
      [tenant],
    );
    const { martin, participation, tom, venue } = people[0];
    assert(martin && participation && tom && venue, `the plain fixture lacks Martin, Tom's participation or Halford's venue: ${JSON.stringify(people[0])}`);
    await client.query(`insert into chain_assets (id, tenant_id, asset_id, code, supply) values ($1, $2, $3, $4, 1000)`, [R2A_SET.chainAsset, tenant, asset, R2A_SET.code]);
    await client.query(
      `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, referral_threshold, author_user_id, reason, created_at)
       values ($1, $2, 2, 'permit', 'grounds', array['first-time', 'threshold']::text[], 250, $3, $4, now() - interval '1 day')`,
      [tenant, asset, martin, R2A_SET.reason],
    );
    await client.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, created_at)
       values ($1, $2, $3, $4, 'Riverside Loan Notes — the pictures'' tranche', 'draft', 100, 'GBP', 500, now() - interval '20 hours')`,
      [R2A_SET.offering, tenant, asset, venue],
    );
    for (const [order, verdict, referral, settlement, tokens, outcome, grounds, hours] of [
      [R2A_SET.referredOrder, R2A_SET.referredVerdict, R2A_SET.referredReferral, R2A_SET.referredSettlement, 300, "referred", ["threshold"], 3],
      [R2A_SET.clearedOrder, R2A_SET.clearedVerdict, R2A_SET.clearedReferral, R2A_SET.clearedSettlement, 50, "cleared", [], 2],
    ]) {
      await client.query(
        `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
         values ($1, $2, $3, 'INVEST', true, '[]'::jsonb, 'r2a-shots.1', '{}'::jsonb, $4, now() - make_interval(hours => $5::int))`,
        [verdict, tenant, tom, `order.evaluated:${order}`, hours],
      );
      await client.query(
        `insert into orders (id, tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, created_at, decided_at)
         values ($1, $2, $3, $4, $5, 'accepted', $6, 100, 'GBP', $7, now() - make_interval(hours => $8::int), now() - make_interval(hours => $8::int))`,
        [order, tenant, participation, R2A_SET.offering, verdict, tokens, `r2a-shots-${tokens}`, hours],
      );
      await client.query(
        `insert into referrals (id, tenant_id, order_id, offering_id, outcome, detail, grounds, policy_asset_id, policy_version, created_at)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7::text[], $8, 2, now() - make_interval(hours => $9::int))`,
        [referral, tenant, order, R2A_SET.offering, outcome, JSON.stringify({ mediatorRequired: false, mediatorRequirementReason: null, verdictId: verdict }), grounds, asset, hours],
      );
      await client.query(
        outcome === "cleared"
          ? `insert into chain_settlements (id, tenant_id, origin, order_id, domain_state, chain_asset_id, verdict_id, verdict_allowed) values ($1, $2, 'platform', $3, 'pending', $4, $5, true)`
          : `insert into chain_settlements (id, tenant_id, origin, order_id, domain_state, chain_asset_id) values ($1, $2, 'platform', $3, 'pending', $4)`,
        outcome === "cleared" ? [settlement, tenant, order, R2A_SET.chainAsset, verdict] : [settlement, tenant, order, R2A_SET.chainAsset],
      );
    }
    // THE ENGINE'S AFFIRMATION LANDED on the cleared case: its `mediate` under `<settlement>:<birth verdict>`, done.
    await client.query(
      `insert into chain_jobs (id, tenant_id, kind, domain_ref, params, state, attempts, last_attempt_at, settlement_id, created_at)
       values ($1, $2, 'mediate', $3, $4::jsonb, 'done', 1, now() - interval '90 minutes', $5, now() - interval '100 minutes')`,
      [R2A_SET.mediate, tenant, `${R2A_SET.clearedSettlement}:${R2A_SET.clearedVerdict}`, JSON.stringify({ verdictId: R2A_SET.clearedVerdict, outcome: "approved" }), R2A_SET.clearedSettlement],
    );
  });
  log(`planted r2a's world on halford-demo — ${B}'s v2 (conditions decide), two of Tom's orders judged under it, their settlements, the engine's landing`);
}
/** Every row the set made, the dependants first, then counted again by the group's own ids — a check broader than the deletes. */
async function removeR2a() {
  return withDatabase(async (client) => {
    let removed = 0;
    const settlements = [R2A_SET.referredSettlement, R2A_SET.clearedSettlement];
    const orders = [R2A_SET.referredOrder, R2A_SET.clearedOrder];
    for (const [sql, params] of [
      [`delete from chain_jobs where id = $1 or settlement_id = any($2::uuid[])`, [R2A_SET.mediate, settlements]],
      [`delete from chain_settlements where id = any($1::uuid[])`, [settlements]],
      [`delete from referrals where id = any($1::uuid[]) or order_id = any($2::uuid[])`, [[R2A_SET.referredReferral, R2A_SET.clearedReferral], orders]],
      [`delete from orders where id = any($1::uuid[])`, [orders]],
      [`delete from verdicts where id = any($1::uuid[])`, [[R2A_SET.referredVerdict, R2A_SET.clearedVerdict]]],
      [`delete from offerings where id = $1`, [R2A_SET.offering]],
      [`delete from asset_policies p using assets a, tenants t where a.id = p.asset_id and t.id = a.tenant_id and t.slug = 'halford-demo' and a.name = $1 and p.version = 2 and p.reason = $2`, [B, R2A_SET.reason]],
      [`delete from chain_assets where id = $1 or code = $2`, [R2A_SET.chainAsset, R2A_SET.code]],
    ]) {
      removed += (await client.query(sql, params)).rowCount ?? 0;
    }
    const { rows } = await client.query(
      `select (select count(*) from chain_jobs where id::text like 'de5cf1a7-0a2a-%' or settlement_id::text like 'de5cf1a7-0a2a-%')::int
            + (select count(*) from chain_settlements where id::text like 'de5cf1a7-0a2a-%')::int
            + (select count(*) from referrals where id::text like 'de5cf1a7-0a2a-%' or order_id::text like 'de5cf1a7-0a2a-%')::int
            + (select count(*) from orders where id::text like 'de5cf1a7-0a2a-%')::int
            + (select count(*) from verdicts where id::text like 'de5cf1a7-0a2a-%')::int
            + (select count(*) from offerings where id::text like 'de5cf1a7-0a2a-%')::int
            + (select count(*) from asset_policies where reason = $1)::int
            + (select count(*) from chain_assets where id::text like 'de5cf1a7-0a2a-%' or code = $2)::int as n`,
      [R2A_SET.reason, R2A_SET.code],
    );
    assert(rows[0].n === 0, `r2a's world outlived its pictures: ${rows[0].n} row(s) by its group or its marks`);
    return removed;
  });
}

const R2A_B = `/o/halford-demo/assets/${FIXTURE_W4.assets.B.id}`;
const R2A_PEOPLE = [
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      {
        name: "r2a-01-martin-asset-b-seats-policy-card",
        before: plantR2a,
        path: () => `${R2A_B}/seats`,
        status: 200,
        contains: [
          "Policy",
          "in force",
          "conditions decide",
          "Change the policy",
          "the report",
          "first-time counterparty · above 250 units",
          "the offering decides",
          "level 1",
        ],
        anchorsInclude: [
          [`${R2A_B}/seats/policy`, "Change the policy"],
          [`${R2A_B}/seats/policy/report`, "the report"],
        ],
        never: ABC_ONLY,
        frame: 'section[aria-label="Policy"]',
      },
      {
        name: "r2a-02-martin-asset-b-policy-page",
        path: () => `${R2A_B}/seats/policy`,
        status: 200,
        contains: [
          "Change the policy",
          "In force: duties: permit with warning · referral: conditions decide · v2 · Martin H.",
          "Referral — who decides a subscription",
          "Level 2 · Conditions decide — those, and any subscription where a ticked condition holds:",
          "a first-time counterparty — the investor's first subscription on this asset",
          "an open finding on this asset by an auditor",
          "Record policy",
        ],
        htmlIncludes: ['name="ground-threshold"', 'value="250"'],
        never: ABC_ONLY,
      },
      {
        name: "r2a-03-martin-asset-b-settlements-grounds",
        path: () => `${R2A_B}?tab=settlements`,
        status: 200,
        contains: ["referred: above 250 units · policy v2", "cleared: none of the conditions held · policy v2 — decided: affirmed by the rules"],
        never: ABC_ONLY,
      },
      {
        name: "r2a-04-martin-asset-b-case-cleared-by-the-rules",
        path: () => `${R2A_B}/cases/${R2A_SET.clearedSettlement}`,
        status: 200,
        contains: ["cleared by the rules — none of the conditions held (policy v2)", "cleared: none of the conditions held · policy v2"],
        never: ABC_ONLY,
      },
      {
        name: "r2a-05-martin-asset-b-policy-report",
        path: () => `${R2A_B}/seats/policy/report?version=2&period=all`,
        status: 200,
        contains: [
          "Policy report",
          // *over every month* since R2b (R2a's walk (ii)); no agent decided here, so *referred to a person* stands.
          "2 subscriptions under policy v2 over every month: 1 cleared by the rules, 1 referred to a person — 1 still open · no holds.",
          "Why cases were referred",
          "above 250 units",
          "How the referred cases closed",
          "Time in queue",
          "Holds",
          "The cases",
          "cleared by the rules",
          "CSV",
        ],
        never: ABC_ONLY,
        after: async () => {
          const removed = await removeR2a();
          log(`✓ r2a's world removed after its last picture (${removed} rows), its group asked again — none`);
        },
      },
    ],
  },
];

/* ------------------------------------------------------------------ */

/** R2b's plants take their ids from one group of the fixture's namespace, `0a2b`, which nothing else uses (rule 27). */
const r2bId = (n) => `de5cf1a7-0a2b-4000-8000-${n.padStart(12, "0")}`;
/**
 * THE SET'S WORLD ON HALFORD DEMO'S B (stop 6): B's chain row; v2 of B's policy — level 3, an agent decides what a
 * first-time counterparty and above 250 units refer, recorded by Martin a day ago; a draft tranche; Tom's order of 300
 * with its INVEST verdict, referred above 250 units under v2, and its settlement, pending with no verdict; then THE
 * AGENT'S DECISION, as `decideAsAgent` writes one — the rules' second run under `settlement.judged:<id>`, allowed; the
 * decision's verdict under its own reference, the agent its author; the row naming *rules-mirror v1* and no seat; the
 * agent's hand; `SettlementDecided` in no person's name; and the `mediate` job, queued. Planted rather than run: the
 * agent's own run is the smoke's and the tests'; the pictures show the rows it leaves.
 */
const R2B_SET = {
  chainAsset: r2bId("f1"),
  code: "R2BSHOT",
  offering: r2bId("e1"),
  order: r2bId("11"),
  orderVerdict: r2bId("21"),
  settleVerdict: r2bId("23"),
  decideVerdict: r2bId("24"),
  referral: r2bId("31"),
  settlement: r2bId("41"),
  mediate: r2bId("51"),
  decision: r2bId("61"),
  agent: "rules-mirror v1",
  reason: "An agent decides first what the conditions refer; what it leaves goes to a person.",
};
async function plantR2b() {
  await withDatabase(async (client) => {
    const assets = await r1cHalford(client, "assets", "name", [B]);
    const tenant = assets[B].tenant_id;
    const asset = assets[B].id;
    const { rows: held } = await client.query(`select count(*)::int as n from chain_assets where asset_id = $1`, [asset]);
    assert(held[0].n === 0, `${B} has a chain row here already — r2b plants none beside a real one`);
    const { rows: versions } = await client.query(`select max(version)::int as v from asset_policies where asset_id = $1`, [asset]);
    assert(versions[0].v === 1, `${B} holds policy versions to v${versions[0].v} — r2b records its v2 on the fixture's v1 alone`);
    const { rows: people } = await client.query(
      `select (select id from users where email = 'martin@halford.demo') as martin,
              (select p.id from participations p join users u on u.id = p.user_id where p.tenant_id = $1 and u.email = 'tom@halford.demo' limit 1) as participation,
              (select u.id from users u where u.email = 'tom@halford.demo') as tom,
              (select id from marketplaces where tenant_id = $1 order by created_at limit 1) as venue`,
      [tenant],
    );
    const { martin, participation, tom, venue } = people[0];
    assert(martin && participation && tom && venue, `the plain fixture lacks Martin, Tom's participation or Halford's venue: ${JSON.stringify(people[0])}`);
    const s = R2B_SET.settlement;
    await client.query(`insert into chain_assets (id, tenant_id, asset_id, code, supply) values ($1, $2, $3, $4, 1000)`, [R2B_SET.chainAsset, tenant, asset, R2B_SET.code]);
    await client.query(
      `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, referral_threshold, author_user_id, reason, created_at)
       values ($1, $2, 2, 'permit', 'agent', array['first-time', 'threshold']::text[], 250, $3, $4, now() - interval '1 day')`,
      [tenant, asset, martin, R2B_SET.reason],
    );
    await client.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, created_at)
       values ($1, $2, $3, $4, 'Riverside Loan Notes — the pictures'' tranche', 'draft', 100, 'GBP', 500, now() - interval '20 hours')`,
      [R2B_SET.offering, tenant, asset, venue],
    );
    await client.query(
      `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
       values ($1, $2, $3, 'INVEST', true, '[]'::jsonb, 'r2b-shots.1', '{}'::jsonb, $4, now() - interval '3 hours')`,
      [R2B_SET.orderVerdict, tenant, tom, `order.evaluated:${R2B_SET.order}`],
    );
    await client.query(
      `insert into orders (id, tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, created_at, decided_at)
       values ($1, $2, $3, $4, $5, 'accepted', 300, 100, 'GBP', 'r2b-shots-300', now() - interval '3 hours', now() - interval '3 hours')`,
      [R2B_SET.order, tenant, participation, R2B_SET.offering, R2B_SET.orderVerdict],
    );
    await client.query(
      `insert into referrals (id, tenant_id, order_id, offering_id, outcome, detail, grounds, policy_asset_id, policy_version, created_at)
       values ($1, $2, $3, $4, 'referred', $5::jsonb, array['threshold']::text[], $6, 2, now() - interval '3 hours')`,
      [R2B_SET.referral, tenant, R2B_SET.order, R2B_SET.offering, JSON.stringify({ mediatorRequired: false, mediatorRequirementReason: null, verdictId: R2B_SET.orderVerdict }), asset],
    );
    await client.query(`insert into chain_settlements (id, tenant_id, origin, order_id, domain_state, chain_asset_id) values ($1, $2, 'platform', $3, 'pending', $4)`, [
      s,
      tenant,
      R2B_SET.order,
      R2B_SET.chainAsset,
    ]);
    // THE AGENT'S DECISION, AS `decideAsAgent` WRITES ONE: the second run, the decision's verdict, the row, the hand, the event, the raise.
    await client.query(
      `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
       values ($1, $2, $3, 'SETTLE', true, '[]'::jsonb, 'r2b-shots.1', $4::jsonb, $5, now() - interval '150 minutes')`,
      [R2B_SET.settleVerdict, tenant, tom, JSON.stringify({ settlementId: s, orderId: R2B_SET.order, offeringId: R2B_SET.offering, tokens: "300" }), `settlement.judged:${s}`],
    );
    await client.query(
      `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
       values ($1, $2, $3, 'DECIDE_SETTLEMENT', true, '["DECISION_RULES_ALLOWED"]'::jsonb, 'r2b-shots.1', $4::jsonb, $5, now() - interval '150 minutes')`,
      [
        R2B_SET.decideVerdict,
        tenant,
        tom,
        JSON.stringify({ settlementId: s, orderId: R2B_SET.order, offeringId: R2B_SET.offering, referralId: R2B_SET.referral, decisionId: R2B_SET.decision, author: { kind: "agent", agent: R2B_SET.agent }, note: "" }),
        `settlement.decided:${s}:${R2B_SET.decision}`,
      ],
    );
    await client.query(
      `insert into decisions (id, tenant_id, settlement_id, verdict_id, verdict_allowed, author_kind, agent, act, reason_code, decided_at)
       values ($1, $2, $3, $4, true, 'agent', $5, 'affirm', 'DECISION_RULES_ALLOWED', now() - interval '150 minutes')`,
      [R2B_SET.decision, tenant, s, R2B_SET.decideVerdict, R2B_SET.agent],
    );
    await client.query(
      `insert into chain_mediation_hands (tenant_id, settlement_id, kind, verdict_id, agent, laid_at) values ($1, $2, 'decision', $3, $4, now() - interval '150 minutes')`,
      [tenant, s, R2B_SET.decideVerdict, R2B_SET.agent],
    );
    await client.query(
      `insert into events (tenant_id, stream, type, payload, actor_user_id, reference, created_at)
       values ($1, $2, 'SettlementDecided', $3::jsonb, null, $4, now() - interval '150 minutes')`,
      [
        tenant,
        `settlement:${s}`,
        JSON.stringify({
          settlementId: s, decisionId: R2B_SET.decision, verdictId: R2B_SET.decideVerdict, act: "affirm", reasonCode: "DECISION_RULES_ALLOWED", seatId: null, note: null,
          author: { kind: "agent", agent: R2B_SET.agent },
        }),
        `settlement.decided:${s}`,
      ],
    );
    await client.query(
      `insert into chain_jobs (id, tenant_id, kind, domain_ref, params, state, attempts, settlement_id, created_at)
       values ($1, $2, 'mediate', $3, $4::jsonb, 'queued', 0, $5, now() - interval '150 minutes')`,
      [R2B_SET.mediate, tenant, `${s}:${R2B_SET.decideVerdict}`, JSON.stringify({ verdictId: R2B_SET.decideVerdict, outcome: "approved" }), s],
    );
  });
  log(`planted r2b's world on halford-demo — ${B} at level 3 (v2), Tom's 300 referred under it, and the agent's decision as decideAsAgent writes one`);
}
/** Every row the set made, the dependants first, then counted again by the group's own ids and marks — a check broader than the deletes. */
async function removeR2b() {
  return withDatabase(async (client) => {
    let removed = 0;
    const s = R2B_SET.settlement;
    for (const [sql, params] of [
      [`delete from chain_jobs where id = $1 or settlement_id = $2`, [R2B_SET.mediate, s]],
      [`delete from chain_mediation_hands where settlement_id = $1`, [s]],
      [`delete from decisions where id = $1 or settlement_id = $2`, [R2B_SET.decision, s]],
      [`delete from events where stream = $1`, [`settlement:${s}`]],
      [`delete from chain_settlements where id = $1`, [s]],
      [`delete from referrals where id = $1 or order_id = $2`, [R2B_SET.referral, R2B_SET.order]],
      [`delete from orders where id = $1`, [R2B_SET.order]],
      [`delete from verdicts where id = any($1::uuid[])`, [[R2B_SET.orderVerdict, R2B_SET.settleVerdict, R2B_SET.decideVerdict]]],
      [`delete from offerings where id = $1`, [R2B_SET.offering]],
      [`delete from asset_policies p using assets a, tenants t where a.id = p.asset_id and t.id = a.tenant_id and t.slug = 'halford-demo' and a.name = $1 and p.version = 2 and p.reason = $2`, [B, R2B_SET.reason]],
      [`delete from chain_assets where id = $1 or code = $2`, [R2B_SET.chainAsset, R2B_SET.code]],
    ]) {
      removed += (await client.query(sql, params)).rowCount ?? 0;
    }
    const { rows } = await client.query(
      `select (select count(*) from chain_jobs where id::text like 'de5cf1a7-0a2b-%' or settlement_id::text like 'de5cf1a7-0a2b-%')::int
            + (select count(*) from chain_mediation_hands where settlement_id::text like 'de5cf1a7-0a2b-%')::int
            + (select count(*) from decisions where id::text like 'de5cf1a7-0a2b-%' or settlement_id::text like 'de5cf1a7-0a2b-%')::int
            + (select count(*) from events where stream like 'settlement:de5cf1a7-0a2b-%')::int
            + (select count(*) from chain_settlements where id::text like 'de5cf1a7-0a2b-%')::int
            + (select count(*) from referrals where id::text like 'de5cf1a7-0a2b-%' or order_id::text like 'de5cf1a7-0a2b-%')::int
            + (select count(*) from orders where id::text like 'de5cf1a7-0a2b-%')::int
            + (select count(*) from verdicts where id::text like 'de5cf1a7-0a2b-%' or reference like 'settlement.%:de5cf1a7-0a2b-%')::int
            + (select count(*) from offerings where id::text like 'de5cf1a7-0a2b-%')::int
            + (select count(*) from asset_policies where reason = $1)::int
            + (select count(*) from chain_assets where id::text like 'de5cf1a7-0a2b-%' or code = $2)::int as n`,
      [R2B_SET.reason, R2B_SET.code],
    );
    assert(rows[0].n === 0, `r2b's world outlived its pictures: ${rows[0].n} row(s) by its group or its marks`);
    return removed;
  });
}

const R2B_PEOPLE = [
  {
    who: "martin",
    email: "martin@halford.demo",
    landing: { path: "/o/halford-demo/desk", never: ABC_ONLY },
    shots: [
      {
        name: "r2b-01-martin-asset-b-policy-page-level-3",
        before: plantR2b,
        path: () => `${R2A_B}/seats/policy`,
        status: 200,
        contains: [
          "Change the policy",
          "In force: duties: permit with warning · referral: an agent decides · v2 · Martin H.",
          "Referral — who decides a subscription",
          "Level 3 · An agent decides — a subscription where a ticked condition holds is decided first by an agent; what it will not decide goes to a mediator, and so does every subscription on an offering that requires one",
          "a first-time counterparty — the investor's first subscription on this asset",
          "Record policy",
        ],
        htmlIncludes: ['name="ground-threshold"', 'value="250"', 'checked="" value="agent"'],
        never: ABC_ONLY,
      },
      {
        name: "r2b-02-martin-asset-b-case-affirmed-by-the-agent",
        path: () => `${R2A_B}/cases/${R2B_SET.settlement}`,
        status: 200,
        contains: ["affirmed by the agent rules-mirror v1 · the rules allowed at settlement time", "referred: above 250 units · policy v2"],
        never: ABC_ONLY,
      },
      {
        name: "r2b-03-martin-asset-b-policy-report",
        path: () => `${R2A_B}/seats/policy/report?version=2&period=all`,
        status: 200,
        contains: [
          "Policy report",
          "1 subscription under policy v2 over every month: 0 cleared by the rules, 1 referred — 1 decided by an agent",
          "How the referred cases closed",
          "decided by an agent",
          "affirmed by the agent rules-mirror v1",
          "CSV",
        ],
        never: ABC_ONLY,
        after: async () => {
          const removed = await removeR2b();
          log(`✓ r2b's world removed after its last picture (${removed} rows), its group asked again — none`);
        },
      },
    ],
  },
];

const log = (message) => console.log(`  ${message}`);

let output = "";
const server = spawn("pnpm", ["exec", "next", "dev", "-p", String(PORT)], {
  env: { ...process.env, AUTH_URL: ORIGIN, AUTH_PROVIDER: "stub" },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", (chunk) => (output += chunk));
server.stderr.on("data", (chunk) => (output += chunk));

const { waitForBoot, waitForCode } = createHarness({
  origin: ORIGIN,
  readOutput: () => output,
  isAlive: () => (server.exitCode === null ? true : server.exitCode),
});

let browser;
const shutdown = () => {
  if (!server.killed) server.kill("SIGTERM");
};
process.on("exit", shutdown);
process.on("SIGINT", () => process.exit(130));

/**
 * Signs in through the page, as a person does, and returns the page AS IT
 * LANDED — wherever sign-in sent it.
 *
 * A server action's redirect is a CLIENT navigation: the address changes
 * before the page behind it has arrived, so this waits for the address to
 * leave `/sign-in` and for the landing to settle. Every later shot is taken in
 * a page of its own, in the same context, where the session cookie already is.
 */
async function signIn(context, email) {
  const page = await context.newPage();
  await page.goto(`${ORIGIN}/sign-in`);
  const from = output.length;
  await page.fill('input[name="email"]', email);
  await page.click('button:has-text("Email me a sign-in code")');
  await page.waitForURL("**/sign-in?sent=1**");
  const code = await waitForCode(from);
  await page.fill('input[name="code"]', code);
  await page.click('button:has-text("Sign in")');
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: 15_000 });
  await page.waitForLoadState("networkidle");
  return page;
}

const words = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/**
 * ONE ACT, DRIVEN THROUGH ITS FORM ON THE OPEN CASE FILE, as a person drives
 * it (W1): the form whose button reads the act, its reason chosen, its note
 * typed, a hold's hours; then the button — and the page comes back to the case
 * with the act's own `?msg=`.
 */
async function act(page, { button, reason, note, hours, lands }, where) {
  const form = page.locator("form", { has: page.locator(`button[type="submit"]:text-is("${button}")`) });
  assert((await form.count()) === 1, `${where}: no single form whose button reads ${button}`);
  await form.locator('select[name="reasonCode"]').selectOption(reason);
  await form.locator('input[name="note"]').fill(note);
  if (hours !== undefined) await form.locator('input[name="holdHours"]').fill(hours);
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get("msg") === lands, { timeout: 15_000 }),
    form.locator('button[type="submit"]').click(),
  ]);
  await page.waitForLoadState("networkidle");
  // THE PAGE'S OWN `<main>`, NOT THE URL, IS WHERE THE ACT LANDS (W3 commit 7):
  // the redirect's URL arrives first and the page's segment is drawn after it —
  // measured 326 ms and 1,117 ms in dev, past networkidle. Reading `<main>`
  // waited for it without saying so; the body is there from the start, and read
  // at once it holds only the shell's header and row.
  await page.locator("main").waitFor({ timeout: 15_000 });
}

/**
 * ONE FORM, FILLED AND SENT AS A PERSON SENDS IT (desk chore 4): the form
 * whose button reads its name, each field typed, each choice named chosen —
 * one not named left as the page made it — and the page comes back where the
 * action sends it. Where it lands is said one of three ways: its `?msg=`
 * key; a test of the address, where it lands with no key (a withdraw comes
 * back to the seats page); or `shows`, a status line's words, where the
 * address does not change at all (an invite comes back to the page it was
 * sent from — desk chore 6). The Invitations page's mask exists only after a
 * link is minted, so the picture of it mints one; the seats page's likewise.
 */
async function submit(page, { fields, choose = {}, check = {}, button, lands, shows, pastTheCourtesy = false }, where) {
  const form = page.locator("form", { has: page.locator(`button[type="submit"]:text-is("${button}")`) });
  assert((await form.count()) === 1, `${where}: no single form whose button reads ${button}`);
  // PAST THE FIELD'S COURTESY (desk chore 10): a browser honours `minLength` and never sends what it refuses, so a
  // picture of the PLATFORM'S refusal turns the form's validation off — as a forged post does — and presses.
  if (pastTheCourtesy) await form.evaluate((element) => { element.noValidate = true; });
  for (const [name, value] of Object.entries(fields)) await form.locator(`[name="${name}"]`).fill(value);
  for (const [name, value] of Object.entries(choose)) await form.locator(`select[name="${name}"]`).selectOption(value);
  // A CHOICE OF A FEW, PRESSED AS A PERSON PRESSES IT (W4): the radio of that name and value.
  for (const [name, value] of Object.entries(check)) await form.locator(`input[type="radio"][name="${name}"][value="${value}"]`).check();
  const landed =
    shows === undefined
      ? page.waitForURL(typeof lands === "function" ? lands : (url) => url.searchParams.get("msg") === lands, { timeout: 15_000 })
      : page.getByRole("status").filter({ hasText: shows }).waitFor({ timeout: 15_000 });
  await Promise.all([landed, form.locator('button[type="submit"]').click()]);
  await page.waitForLoadState("networkidle");
  // The landing's own `<main>`, as `act` waits for it.
  await page.locator("main").waitFor({ timeout: 15_000 });
}

/**
 * THE RUN'S SEAT INVITATION, ENDED THROUGH ITS OWN PAGE (desk chore 6). An
 * invite writes `SeatInvited`, and `events` is append-only, so the run cannot
 * take back what it made — it withdraws it, as an owner does: the row's
 * *withdraw*, its page, a reason, the button; back on the seats page, the row
 * reads withdrawn. Nothing pending is left for the owner's Desk to count.
 */
async function withdrawMinted(page, where) {
  assert(ID.withdrawMinted !== null, `${where}: the run's invitation's withdraw page was not learned from its row`);
  // IN A PAGE OF ITS OWN, as every picture is taken: the first run sent the seats page on to its withdraw page and
  // the seats page navigated to itself once more on the way out — the withdraw's navigation was reported interrupted.
  const own = await page.context().newPage();
  try {
    await own.goto(`${ORIGIN}${ID.withdrawMinted}`, { waitUntil: "networkidle" });
    await submit(own, { fields: { reason: ENDED }, button: "Withdraw the invitation", lands: (url) => url.pathname.endsWith("/seats") }, where);
    const said = words(await own.locator("body").innerText());
    const row = `${MINTED_SEAT}\tauditor\twithdrawn by Martin H. — "${ENDED}"`;
    assert(said.some((line) => line.startsWith(row)), `${where}: the run's invitation does not read withdrawn — the page says ${JSON.stringify(said)}`);
  } finally {
    await own.close();
  }
  log(`✓ the run's seat invitation withdrawn through its own page — ${MINTED_SEAT}`);
}

/** The checks every picture passes before it is taken, and the picture. */
async function check(page, shot, where, status) {
  // THE BODY'S TEXT, not `<main>`'s (W3 §4.1): the shell's menu sits beside
  // the page's own `<main>` (desk chore 3), and a picture's lines keep it. Next's
  // dev indicator renders in a shadow root, which `innerText` does not read.
  const said = words(await page.locator("body").innerText());
  const html = await page.content();
  const source = pageSource(html, "dev");
  if (status !== undefined) {
    assert(
      status === shot.status,
      `${where}: status ${status}, expected ${shot.status}` +
        (status === 404 && shot.status === 200
          ? " — is the fixture planted in the database the dev server reads? (FIXTURE_DATABASE=<name> pnpm fixture:desk)"
          : ""),
    );
  }
  if (shot.says) {
    // A line is a string to equal, or a RegExp to match — the latter only where
    // the page prints something read, not typed (B's on-chain id).
    const agrees =
      said.length === shot.says.length &&
      shot.says.every((expected, i) => (expected instanceof RegExp ? expected.test(said[i]) : expected === said[i]));
    assert(agrees, `${where}: the page says ${JSON.stringify(said)}, expected ${JSON.stringify(shot.says.map(String))}`);
  }
  if (shot.startsWith) {
    // THE PAGE'S FIRST LINES (desk chore 3): the menu, then the page's own head — where the rest is a form too long to type.
    const agrees = shot.startsWith.every((expected, i) =>
      expected instanceof RegExp ? expected.test(said[i] ?? "") : expected === said[i],
    );
    assert(
      agrees,
      `${where}: the page begins ${JSON.stringify(said.slice(0, shot.startsWith.length))}, expected ${JSON.stringify(shot.startsWith.map(String))}`,
    );
  }
  for (const fragment of shot.htmlIncludes ?? []) {
    assert(html.includes(fragment), `${where}: the markup carries no ${fragment}`);
  }
  for (const phrase of shot.contains ?? []) {
    assert(said.some((line) => line.includes(phrase)), `${where}: "${phrase}" is not on the page, which says ${JSON.stringify(said)}`);
  }
  for (const phrase of shot.never) {
    // A phrase is a string to find, or a RegExp where a word must be caught AS A
    // WORD and not inside a code (W2: the auditor's `OrderReturned`, R-22,
    // carries the investor's "Returned" as a substring) — no `g` flag, so
    // `test` keeps no state between pictures.
    const found = phrase instanceof RegExp ? phrase.test(source) : source.includes(phrase);
    // WHERE IT WAS FOUND, said beside the failure: a sweep that names the word and not its place leaves a hunt.
    const at = found ? (phrase instanceof RegExp ? source.search(phrase) : source.indexOf(phrase)) : -1;
    assert(!found, `${where}: "${phrase}" is in the page's source, and must not be — …${source.slice(Math.max(0, at - 240), at + 120)}…`);
  }
  for (const [href, text] of shot.anchorsInclude ?? []) {
    assert(
      anchorsOf(html).some(([h, t]) => h === href && t === text),
      `${where}: no link "${text}" to ${href} on the page`,
    );
  }
  shot.learn?.(html, where);
  return said;
}

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

let heldCursor = null;
try {
  mkdirSync(OUT, { recursive: true });
  // AN ASSET A PICTURE PLANTS, left by a run interrupted before its `finally`, would stand in every owner's menu: removed first, and said.
  if ((await unplantQuiet()) > 0) log(`removed ${QUIET.name}, left planted by an interrupted run`);
  if ((await unplantInFlight()) > 0) log(`removed the chain row planted on ${C}, left by an interrupted run`);
  // THE PICTURES' DRAFT ON WALKTHROUGH (desk chore 10, dc10-01), left by a run interrupted before its `after`: removed first.
  if (DC10_RUN && (await removeDc10Draft()) > 0) log(`removed ${DC10_DRAFT}, left by an interrupted run`);
  if (DC10_RUN && (await unstageDc10Seat()) > 0) log(`removed dc10-03's staged seat on ${A}, left by an interrupted run`);
  // R1a: Martin's staged seat and r1a-01's gateway row, left by a run interrupted before their `after`: removed first.
  if (R1A_RUN && (await unseatR1aMartin()) > 0) log("removed r1a-04's staged platform seat, left by an interrupted run");
  if (R1A_RUN && (await removeR1aGateway()) > 0) log("removed r1a-01's gateway row, left by an interrupted run");
  // R1b: every plant of the set, left by a run interrupted before its `after`: removed first, and said.
  if (R1B_RUN) {
    if ((await removeR1aGateway()) > 0) log("removed r1b-01's gateway row, left by an interrupted run");
    if ((await removeR1bMismatch()) > 0) log("removed r1b-02's instances, left by an interrupted run");
    if ((await removeR1bOwnerless()) > 0) log(`removed ${R1B_OWNERLESS.name}, left by an interrupted run`);
    if ((await removeR1bJobs()) > 0) log("removed r1b-05's jobs, left by an interrupted run");
  }
  // R1c — and console chore 1, which reuses its plants: likewise, every plant of the set.
  if (R1C_RUN || CC1_RUN) {
    for (const [what, remove] of R1C_PLANTS) if ((await remove()) > 0) log(`removed ${what}, left by an interrupted run`);
  }
  // CHAIN CHORE 5: the set's world on B, left by a run interrupted before its last picture's `after`: removed first.
  if (CC5_RUN && (await removeCc5()) > 0) log("removed chain chore 5's world, left by an interrupted run");
  // R2a: the set's world on B, left by a run interrupted before its last picture's `after`: removed first.
  if (R2A_RUN && (await removeR2a()) > 0) log("removed r2a's world, left by an interrupted run");
  // R2b: likewise.
  if (R2B_RUN && (await removeR2b()) > 0) log("removed r2b's world, left by an interrupted run");
  if (CHAIN_RUN) {
    // THE EXCEPTION ON B, left by a run interrupted before its picture's `after` (desk chore 7, dc7-07): put right first, and said.
    const put = await unplantException();
    if (put.supply + put.worker > 0) log(`put right the exception on ${B}, left by an interrupted run: ${JSON.stringify(put)}`);
    // THE SETTLEMENT PLANTED ON B FOR ITS READERS' PICTURES (desk chore 8a; 8c), left by an interrupted run: deleted first, and said.
    const left = await unplantAwaiting();
    if (left > 0) log(`deleted the settlement planted on ${B}, left by an interrupted run (${left} rows)`);
    // …AND TOM'S AUDITOR'S SEAT STAGED ON B FOR dc8-13 AND dc8-14 (desk chore 8c, A4): likewise.
    const seat = await unstageTomOnB();
    if (seat.removed > 0) log(`deleted Tom's seat staged on ${B}, left by an interrupted run`);
    // …AND A HOLD LAID ON THE CLEARED CASE BY AN INTERRUPTED cc4 RUN (chain chore 4): the fixture lays none there.
    if (CC4_RUN) {
      const leftover = await leftoverOnCleared();
      if (leftover > 0) log(`deleted ${leftover} row(s) of a hold laid on the cleared case, left by an interrupted run`);
    }
    // …AND MARTIN'S ISSUER SEAT STAGED ON B FOR w4-06, and A left under forbid, by an interrupted W4 run: put right first.
    if (W4_RUN) {
      if ((await unstageMartinOnB()).removed > 0) log(`deleted Martin's issuer seat staged on ${B}, left by an interrupted run`);
      await permitIfForbidden();
    }
    // THE CURSOR THE AUDIT'S DEFAULT BLOCK READS, planted through the harness — with its refusal of a live gateway.
    heldCursor = await holdCursor({ interpreter: { block: BigInt(CURSOR), at: new Date() } });
    log(`holding the interpreter's cursor at block ${CURSOR} for the run, through the harness`);
  }
  log(`booting \`next dev\` on ${ORIGIN}`);
  await waitForBoot();
  browser = await webkit.launch();

  const refusals = [];
  let taken = 0;
  /** The pictures showing a box at the card's one measure (R-35). */
  let measured = 0;
  /** The pictures showing a record list at its default key column (desk chore 8a, A3). */
  let recorded = 0;

  for (const person of CC3_RUN ? CC3_PEOPLE : DC9_RUN ? DC9_PEOPLE : CC4_RUN ? CC4_PEOPLE : W4_RUN ? W4_PEOPLE : DC10_RUN ? DC10_PEOPLE : R1A_RUN ? R1A_PEOPLE : R1B_RUN ? R1B_PEOPLE : R1C_RUN ? R1C_PEOPLE : CC1_RUN ? CC1_PEOPLE : CC5_RUN ? CC5_PEOPLE : R2A_RUN ? R2A_PEOPLE : R2B_RUN ? R2B_PEOPLE : CHAIN_RUN ? CHAIN_PEOPLE : PEOPLE) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

    // THE LANDING — checked, not photographed: C1b's pictures stand; this is
    // how each persona gets the session the pictures below are taken under.
    const landed = await signIn(context, person.email);
    const landedPath = new URL(landed.url()).pathname;
    // A path, or — for the stranger, whose operator's slug is decided at
    // provisioning (desk chore 1) — a pattern.
    const expected = person.landing.path;
    assert(
      expected instanceof RegExp ? expected.test(landedPath) : landedPath === expected,
      `${person.who}: sign-in landed on ${landedPath}, expected ${expected}`,
    );
    await check(landed, person.landing, `${person.who} landing on ${landedPath}`);
    await landed.close();
    log(`✓ ${person.who} signed in, landed on ${landedPath}`);

    for (const shot of person.shots) {
      // WHAT A PICTURE NEEDS PLANTED FIRST (desk chore 6: an asset nobody holds a seat on), and below, what follows it —
      // given the person's context, so a picture can make its subject through a form of the app's (desk chore 10).
      await shot.before?.(context);
      const route = shot.path();
      const page = await context.newPage();
      const response = await page.goto(`${ORIGIN}${route}`, { waitUntil: "networkidle" });
      const status = response?.status();
      const at = `${person.who} at ${route}`;
      if (shot.openProfile) {
        // THE PROFILE BLOCK, OPENED AS A PERSON OPENS IT (desk chore 3 §4): one click on its summary, no script.
        await page.click('nav[aria-label="Menu"] summary[aria-label="Profile"]');
        assert(
          await page.locator('nav[aria-label="Menu"] details').evaluate((element) => element.open),
          `${at}: the profile block did not open by its summary`,
        );
      }
      if (shot.open) {
        // A DISCLOSURE, OPENED AS A PERSON OPENS IT (desk chore 8b, A2): one click on its summary, no script.
        const details = page.locator("details", { has: page.locator(`summary:text-is("${shot.open}")`) });
        assert((await details.count()) === 1, `${at}: no single disclosure whose summary reads ${shot.open}`);
        await details.locator("summary").click();
        assert(await details.evaluate((element) => element.open), `${at}: the disclosure "${shot.open}" did not open by its summary`);
      }
      if (shot.act) {
        assert(status === shot.status, `${at}: status ${status} before the act, expected ${shot.status}`);
        await act(page, shot.act, at);
      }
      if (shot.submit) {
        assert(status === shot.status, `${at}: status ${status} before the form was sent, expected ${shot.status}`);
        await submit(page, shot.submit, at);
      }
      const lines = await check(page, shot, at, shot.act || shot.submit ? undefined : status);
      // WHAT A PICTURE ASKS OF THE PAGE ITSELF, beyond its words (desk chore 9): the file it links to, the row it draws.
      await shot.inspect?.(page, at);
      const carded = (await page.content()).includes(`class="${CARD_CLASS}"`);
      const listed = (await page.content()).includes(`class="${RECORD_CLASS}"`);
      // THE FILE IS ITS SUM (W2, the brief's click 6): every attestation's file
      // on the page, fetched in this session, its bytes' SHA-256 the one the
      // page carries for it — since desk chore 8b the File cell's `title`, the
      // full sum behind its short form (addendum 1, A4).
      if (shot.attestationFiles !== undefined) {
        const files = [
          ...(await page.content()).matchAll(/<span title="([0-9a-f]{64})"><a href="([^"]*\/attestations\/[0-9a-f-]{36})"[^>]*>file<\/a>/g),
        ].map(([, printed, href]) => [href, printed]);
        assert(files.length === shot.attestationFiles, `${at}: ${files.length} attestation files on the page, expected ${shot.attestationFiles}`);
        for (const [href, printed] of files) {
          const fetched = await page.request.get(`${ORIGIN}${href}`);
          assert(fetched.status() === 200, `${at}: the file at ${href} answered ${fetched.status()}`);
          const sum = createHash("sha256").update(await fetched.body()).digest("hex");
          assert(sum === printed, `${at}: the file at ${href} sums to ${sum}, and the page prints ${printed}`);
          log(`✓ the attestation's file is the sum the page prints — sha256 ${sum}`);
        }
      }
      const file = `${PREFIX}${shot.name}.png`;
      if (shot.frame) {
        // A PICTURE OF ONE CARD (W4): the page is still checked whole above, but the picture is of the card it is
        // about. Two subjects on one page in one state are one full-page picture under two names, with one sum.
        const framed = page.locator(shot.frame);
        assert((await framed.count()) === 1, `${at}: no single ${shot.frame} to frame the picture on`);
        await framed.screenshot({ path: path.join(OUT, file) });
      } else {
        await page.screenshot({ path: path.join(OUT, file), fullPage: true });
      }
      await shot.after?.(page, at);
      await page.close();
      taken += 1;
      if (carded) measured += 1;
      if (listed) recorded += 1;
      if (shot.refusal) refusals.push({ where: at, status, said: JSON.stringify(lines), file: path.join(OUT, file) });
      log(`✓ ${at} — ${status} — ${lines.slice(0, 4).join(" | ")}${carded ? " [card]" : ""}${listed ? " [record]" : ""} → ${SHOWN}/${file}`);
    }
    await context.close();
  }

  if (CHAIN_RUN) {
    // THE TAB ROWS, MEASURED (desk chore 9, the order §0.4): every reader's measured, and the widest said.
    if (DC9_RUN) {
      assert(Object.keys(TAB_WIDTHS).length === 3, `the tab rows measured: ${Object.keys(TAB_WIDTHS).join(", ")}, expected Martin's, Tom's and Priya's`);
      const [widest, at] = Object.entries(TAB_WIDTHS).sort(([, a], [, b]) => b.width - a.width)[0];
      log(`✓ the widest tab row is ${widest}'s, ${px(at.width)} px of ${px(at.room)} — every row on one line`);
    }
    // …AND CHAIN CHORE 4's (addendum 1, F): B's rows with Offerings · 3 and Orders · 8, Martin's and Priya's, the widest said.
    if (CC4_RUN) {
      assert(Object.keys(TAB_WIDTHS).length === 2, `the tab rows measured: ${Object.keys(TAB_WIDTHS).join(", ")}, expected Martin's and Priya's`);
      const [widest, at] = Object.entries(TAB_WIDTHS).sort(([, a], [, b]) => b.width - a.width)[0];
      log(`✓ the widest tab row on ${B} is ${widest}'s, ${px(at.width)} px of ${px(at.room)} — every row on one line`);
    }
    console.log(
      `\n✓ shots taken: ${taken}, under ${SHOWN}/ — the chain run photographs no refusal; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`,
    );
  } else if (DC10_RUN) {
    // DESK CHORE 10's SET IS ITS OWN: three pictures on the plain fixture, none of them the one 404 the demo run takes.
    assert(taken === 3, `desk chore 10's set took ${taken} pictures, expected three`);
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — desk chore 10's set; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  } else if (R1A_RUN) {
    // R1a's SET IS ITS OWN: four pictures on the plain fixture — the console's three as Sam, and the combined case.
    assert(taken === 4, `R1a's set took ${taken} pictures, expected four`);
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — R1a's set; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  } else if (R1B_RUN) {
    // R1b's SET IS ITS OWN: five pictures on the plain fixture, all Sam's — the home, the mismatch forms, the register, an operator, the jobs.
    assert(taken === 5, `R1b's set took ${taken} pictures, expected five`);
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — R1b's set; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  } else if (R1C_RUN) {
    // R1c's SET IS ITS OWN: six pictures on the plain fixture, all Sam's — the jobs, an operator, custody, the seats, the invite form, the invitations.
    assert(taken === 6, `R1c's set took ${taken} pictures, expected six`);
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — R1c's set; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  } else if (CC1_RUN) {
    // CONSOLE CHORE 1's SET IS ITS OWN: seven pictures on the plain fixture, all Sam's — the jobs page at its levels, custody, the seats, the invitations.
    assert(taken === 7, `console chore 1's set took ${taken} pictures, expected seven`);
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — console chore 1's set; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  } else if (CC5_RUN) {
    // CHAIN CHORE 5's SET IS ITS OWN: four pictures on the plain fixture, all Sam's — a stopped job offered, its retire page, retired, retried.
    assert(taken === 4, `chain chore 5's set took ${taken} pictures, expected four`);
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — chain chore 5's set; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  } else if (R2A_RUN) {
    // R2a's SET IS ITS OWN: five pictures on the plain fixture, all Martin's — the Policy card, the policy page, the Settlements tab, the case, the report.
    assert(taken === 5, `R2a's set took ${taken} pictures, expected five`);
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — R2a's set; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  } else if (R2B_RUN) {
    // R2b's SET IS ITS OWN: three pictures on the plain fixture, all Martin's — the policy page at level 3, the case the agent affirmed, the report.
    assert(taken === 3, `R2b's set took ${taken} pictures, expected three`);
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — R2b's set; ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  } else {
    // ONE REFUSAL. Every one taken above — ABC's asset under Halford's address,
    // an id that is nobody's, Halford's asset under ABC's address, an asset the
    // person holds no seat on — is the same status, the same words and the
    // same bytes, and the bytes are C1a's.
    const [first, ...rest] = refusals;
    assert(first, "no refusal was photographed — the demo run must take them");
    const sum = sha256(first.file);
    for (const other of rest) {
      assert(
        other.status === first.status && other.said === first.said,
        `the refusal at ${other.where} (${other.status} ${other.said}) is not the refusal at ${first.where} (${first.status} ${first.said})`,
      );
      const otherSum = sha256(other.file);
      assert(
        otherSum === sum,
        `the refusal picture at ${other.where} (${otherSum.slice(0, 16)}…) is not the picture at ${first.where} (${sum.slice(0, 16)}…)`,
      );
    }
    log(`✓ ${refusals.length} refusals, one answer: ${first.status} ${first.said} — one picture, sha256 ${sum}`);
    log(
      sum === REFUSAL_SUM_C1A
        ? `✓ the refusal picture is C1a's, byte for byte (${REFUSAL_SUM_C1A.slice(0, 8)}…)`
        : `✗ the refusal picture is NOT C1a's (${REFUSAL_SUM_C1A.slice(0, 8)}…) — the one sentence has drifted, or its page has`,
    );
    assert(sum === REFUSAL_SUM_C1A, "the refusal picture differs from C1a's");
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — ${measured} of them show a card at the one measure, ${recorded} a record list at its default key column\n`);
  }
} catch (cause) {
  console.error(`\n✗ SHOTS FAILED: ${cause instanceof Error ? cause.message : cause}\n`);
  console.error(output.trimEnd().split("\n").slice(-15).join("\n"));
  process.exitCode = 1;
} finally {
  await browser?.close();
  shutdown();
  await heldCursor?.release();
  // …and the asset planted for dc6-09, whatever happened: deleted, and asked for by its id and its name.
  await unplantQuiet().catch((cause) => {
    console.error(`✗ ${QUIET.name} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
    process.exitCode = 1;
  });
  // …and, as QUIET is (desk chore 7), the chain row planted on C for dc7-06 and B's exception for dc7-07 — a
  // check that failed between a plant and its picture's `after` leaves nothing for the next run's start to find.
  await unplantInFlight().catch((cause) => {
    console.error(`✗ the chain row planted on ${C} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
    process.exitCode = 1;
  });
  // DESK CHORE 10: the pictures' draft on Walkthrough, whatever happened — removed, and asked for by its name.
  if (DC10_RUN) {
    await removeDc10Draft().catch((cause) => {
      console.error(`✗ ${DC10_DRAFT} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
      process.exitCode = 1;
    });
    await unstageDc10Seat().catch((cause) => {
      console.error(`✗ dc10-03's staged seat on ${A} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
      process.exitCode = 1;
    });
    // A REGRESSED dc10-02 FAILS BEFORE ITS `after`: whatever it recorded on the demo asset is taken back here, and said.
    await takeBackDc10Policy()
      .then((taken) => {
        if (taken > 0) {
          console.error(`✗ dc10-02's press recorded ${taken} policy version(s) on ${A} — taken back by the run's finally`);
          process.exitCode = 1;
        }
      })
      .catch((cause) => {
        console.error(`✗ ${A}'s policy may be left as a picture recorded it: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
  }
  // R1a: Martin's staged platform seat and r1a-01's gateway row, whatever happened — removed, and said.
  if (R1A_RUN) {
    await unseatR1aMartin()
      .then((left) => {
        if (left > 0) {
          console.error(`✗ r1a-04's staged platform seat outlived its picture — taken back by the run's finally`);
          process.exitCode = 1;
        }
      })
      .catch((cause) => {
        console.error(`✗ Martin's staged platform seat may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
    await removeR1aGateway()
      .then((left) => {
        if (left > 0) {
          console.error(`✗ r1a-01's gateway row outlived its picture — taken back by the run's finally`);
          process.exitCode = 1;
        }
      })
      .catch((cause) => {
        console.error(`✗ r1a-01's gateway row may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
  }
  // R1b: every plant of the set, whatever happened — removed, and said.
  if (R1B_RUN) {
    for (const [what, remove] of [
      ["r1b-01's gateway row", removeR1aGateway],
      ["r1b-02's instances", removeR1bMismatch],
      [`r1b-03's ${R1B_OWNERLESS.name}`, removeR1bOwnerless],
      ["r1b-05's jobs", removeR1bJobs],
    ]) {
      await remove()
        .then((left) => {
          if (left > 0) {
            console.error(`✗ ${what} outlived its picture — taken back by the run's finally`);
            process.exitCode = 1;
          }
        })
        .catch((cause) => {
          console.error(`✗ ${what} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
          process.exitCode = 1;
        });
    }
  }
  // R1c — and console chore 1, which reuses its plants: every plant of the set, whatever happened — removed, and said.
  if (R1C_RUN || CC1_RUN) {
    for (const [what, remove] of R1C_PLANTS) {
      await remove()
        .then((left) => {
          if (left > 0) {
            console.error(`✗ ${what} outlived its picture — taken back by the run's finally`);
            process.exitCode = 1;
          }
        })
        .catch((cause) => {
          console.error(`✗ ${what} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
          process.exitCode = 1;
        });
    }
  }
  // R2a: the set's world on B, whatever happened — removed, and said.
  if (R2A_RUN) {
    await removeR2a()
      .then((left) => {
        if (left > 0) {
          console.error("✗ r2a's world outlived its last picture — taken back by the run's finally");
          process.exitCode = 1;
        }
      })
      .catch((cause) => {
        console.error(`✗ r2a's world may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
  }
  // R2b: the set's world on B, whatever happened — removed, and said.
  if (R2B_RUN) {
    await removeR2b()
      .then((left) => {
        if (left > 0) {
          console.error("✗ r2b's world outlived its last picture — taken back by the run's finally");
          process.exitCode = 1;
        }
      })
      .catch((cause) => {
        console.error(`✗ r2b's world may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
  }
  // CHAIN CHORE 5: the set's world on B, whatever happened — removed, and said.
  if (CC5_RUN) {
    await removeCc5()
      .then((left) => {
        if (left > 0) {
          console.error("✗ chain chore 5's world outlived its last picture — taken back by the run's finally");
          process.exitCode = 1;
        }
      })
      .catch((cause) => {
        console.error(`✗ chain chore 5's world may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
  }
  if (CHAIN_RUN) {
    // THE GATEWAY'S ROW HELD FOR A PICTURE THAT FAILED BEFORE ITS `after` (chain chore 3): put back, whatever happened.
    await releaseStatus().catch((cause) => {
      console.error(`✗ the gateway's row may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
      process.exitCode = 1;
    });
    await unplantException().catch((cause) => {
      console.error(`✗ the exception planted on ${B} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
      process.exitCode = 1;
    });
    await unplantAwaiting().catch((cause) => {
      console.error(`✗ the settlement planted on ${B} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
      process.exitCode = 1;
    });
    await unstageTomOnB().catch((cause) => {
      console.error(`✗ Tom's seat staged on ${B} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
      process.exitCode = 1;
    });
    // CHAIN CHORE 4: the hold cc4-02 laid through the act, and its hand — removed by their ids, the counts as before.
    if (CC4_RUN) {
      await unlayClearedHold().catch((cause) => {
        console.error(`✗ the hold laid on the cleared case may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
    }
    // W4: Martin's issuer seat staged on B for w4-06, by its id; and A back to permit if the run stopped under forbid.
    if (W4_RUN) {
      await unstageMartinOnB().catch((cause) => {
        console.error(`✗ Martin's issuer seat staged on ${B} may outlive the run: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
      await permitIfForbidden().catch((cause) => {
        console.error(`✗ ${A} may be left under forbid: ${cause instanceof Error ? cause.message : cause}`);
        process.exitCode = 1;
      });
    }
  }
  // The stranger — and the tenant sign-in gave them — leave with the run.
  await sweepFixtures({
    url: process.env.MIGRATION_DATABASE_URL,
    deleteEmailLike: "stranger-%@halford.demo",
    checkEmailLike: "stranger-%",
    checkLabelLike: "stranger-%",
    log,
  });
}
