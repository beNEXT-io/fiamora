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
 * line of the brief's checklist that has a screen, under `docs/gates/desk-chore-3/`.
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
import { holdCursor } from "./_gateway-live.mjs";

import { databaseName } from "./_gate-target.mjs";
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
const OUT = process.env.SHOTS_OUT
  ? path.resolve(process.env.SHOTS_OUT)
  : path.resolve(import.meta.dirname, "..", "..", "..", "docs", "gates", "desk-chore-3", ...(CHAIN_RUN ? ["chain"] : []));
/** The chain run's pictures carry the database they were taken on, first. */
const PREFIX = CHAIN_RUN ? `${databaseName(process.env.MIGRATION_DATABASE_URL ?? "postgres://unset/unset")}-` : "";
const SHOWN = path.relative(path.resolve(import.meta.dirname, "..", "..", ".."), OUT);

/** C1a's refusal picture, which C1b re-took byte for byte. A drift is printed, not hidden. */
const REFUSAL_SUM_C1A = "c1e48592b2736cc65c9b403defa3361f547053bb3bc737abcef35cb024ffb1bc";

const REFUSAL = ["You hold no seat here."];
/** The operator's own pages' one refusal (desk chore 1, §4.3), as the order has it. */
const OWNER_OR_ADMIN_ONLY = ["This page belongs to the operator's owner or an admin."];
/** The Desk's two headings (desk chore 3 §6): what awaits the person, then their cards. */
const AWAITING = "Awaiting you";
const SEATS_HEADING = "Your seats, by asset";
/** The Desk's queue lines (W3 §4.9, moved onto the Desk), as the brief has them. */
const NOTHING_WAITING = "nothing is waiting for you";
const INVITATIONS_PENDING = "seat invitations pending";
const STRANGERS_NONE = "settlements raised by others awaiting your verdict: 0";
/** The fixture's W3 rows on ABC's C (the order §4.14): Ade's invitation for Priya as auditor, and Tom's revoked seat. */
const PRIYA_INVITED = /^Cinecity Fund units · priya@halford\.demo · auditor · invited by Ade O\. · age \d+ (d|h|min)$/;
const C_PENDING = /^priya@halford\.demo · auditor · pending · invited by Ade O\. · 2026-09-29 09:50 UTC · expires in [1-7] days?$/;
const C_REVOKED = 'Tom R. · auditor · revoked by Ade O. · 2026-09-29 09:49 UTC — "engagement ended"';
/**
 * The invite form's lines, as `body`'s text reads them (W3 §4.6): its title,
 * the address's label, the role's label, the button. A `<select>` standing on
 * its own gives `innerText` no line — the chosen role shows in its box — so
 * the three choices are the page test's to pin, read from the markup.
 */
const INVITE_FORM = ["invite to a seat on this asset", "address", "role", "invite"];
/** A live seat on the strip, with its revoke form's two words — the owner's or an admin's reading. */
const REVOCABLE = (line) => [line, "reason", "revoke"];
/** A's strip as its owner reads it: the fixture's four live seats on A, oldest grant first, each with its revoke, then the invite form. */
const STRIP_A_OWNER = [
  ...REVOCABLE("Martin H. · issuer · granted by Martin H. · 2026-09-29 09:30 UTC"),
  ...REVOCABLE("Martin H. · mediator · granted by Martin H. · 2026-09-29 09:31 UTC"),
  ...REVOCABLE("Priya S. · mediator · granted by Martin H. · 2026-09-29 09:33 UTC"),
  ...REVOCABLE("Tom R. · auditor · granted by Martin H. · 2026-09-29 09:37 UTC"),
  ...INVITE_FORM,
];
/** C's strip as its owner reads it (W3 §4.6): Priya's live seat with its revoke, the invite form, then the records with the pending one's withdraw. */
const STRIP_C_OWNER = [
  ...REVOCABLE("Priya S. · mediator · granted by Ade O. · 2026-09-29 09:36 UTC"),
  ...INVITE_FORM,
  "invitations",
  C_PENDING,
  "reason",
  "withdraw",
  "revoked seats",
  C_REVOKED,
];
const NO_SEAT_ON_ASSET = "You belong to this operator but hold no seat on this asset.";
const SENTENCE = "What you can do here is decided by the seats you hold, asset by asset — not by your login.";
/** The Mediate tab (C2, as W1 words it): the lead, the order, and an empty queue's line. */
const LEAD =
  "A case the offering's requirement referred to a person is yours to affirm, refuse or hold, from its case file; the rest are the engine's, or the operator's.";
const QUEUE = "Every settlement in this asset, oldest first — a case whose hold expired comes back to the top; nothing is hidden.";
const EMPTY_QUEUE = "No settlements in this asset yet.";
/** W2 (commit 7): the asset's open exceptions beside the queue — none on an asset with nothing on chain. */
const OPEN_NONE = "open exceptions on this asset: none";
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
/** An exception's acts while it is open (W2 §4.13) — its two buttons, in their order. */
const OPEN_ACTS = ["explain", "close"];
/** A row's id as an exception's detail names it — the fixture's, matched, never typed. */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** A settlement's reference as the panels truncate it — the fixture's, matched, never typed. */
const REF = "0x[0-9a-f]{8}…[0-9a-f]{6}";
const ISSUANCE_LINK = "Tokenize and manage offerings on the issuance page →";
const TRANCHE = "Walkthrough Ordinaries — Tranche 1";
// LIVE SINCE BEFORE W1: the offering line's third form.
const TRANCHE_LINE = `${TRANCHE} · Halford Demo · live · mediator: not required (before W1)`;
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
const OWNER_MENU = (n = 0) => [desk(n), "ISSUANCE", "Issuance", "MARKETPLACES", "Marketplaces"];
const SEAT_MENU = (n, ...assets) => [desk(n), "YOUR ASSETS", ...assets];
const MARTIN_AT_HALFORD = (n = 0) => ["Halford Demo Ltd", "Martin H.", ...OWNER_MENU(n)];
const PRIYA_AT_HALFORD = (n = 0) => ["Halford Demo Ltd", "Priya S.", ...SEAT_MENU(n, A, B)];
const TOM_AT_HALFORD = ["Halford Demo Ltd", "Tom R.", ...SEAT_MENU(0, A)];
const PRIYA_AT_ABC = ["ABC Fintech Ltd", "Priya S.", ...SEAT_MENU(0, C)];
const ADE_AT_ABC = ["ABC Fintech Ltd", "Ade O.", ...OWNER_MENU()];
/** The Desk's head, every reader's (desk chore 3 §5): its title and the charter's sentence. */
const DESK_HEAD = ["Desk", SENTENCE];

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

// One address nobody has used: the stranger of C1b's click 7.
const STRANGER = `stranger-${randomUUID().slice(0, 6)}@halford.demo`;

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
  caseRejected: null,
  caseReferred: null,
  caseAffirmed: null,
  caseRefused: null,
  // Desk chore 1: an offering's orders page and one order's, learned from their links.
  offeringA: null,
  offeringB: null,
  orderB: null,
};
const at = (slug, which) => () => {
  assert(ID[which] !== null, `the id of ${which} was not learned from a desk's card before its page was opened`);
  return `/o/${slug}/assets/${ID[which]}`;
};

/** A case's id, learned from the queue's row whose line matches — never typed. */
function learnCase(html, line, where) {
  const rows = anchorsOf(html).filter(([href]) => href.includes("?tab=mediate&case="));
  const row = rows.find(([, text]) => line.test(text));
  assert(row, `${where}: no queue row reads ${line} — the rows are ${JSON.stringify(rows.map(([, text]) => text))}`);
  return row[0].split("case=")[1];
}
const atCase = (slug, which, key) => () => {
  assert(ID[key] !== null, `the case ${key} was not learned from a queue row before its file was opened`);
  return `${at(slug, which)()}?tab=mediate&case=${ID[key]}`;
};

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
      // W3 — C'S RECORDS AS A SEAT HOLDER READS THEM: the invitation pending and
      // the revoked seat — nothing is hidden — and none of the owner's acts.
      {
        name: "w3-04-priya-asset-c-records",
        path: at("abc-fintech", "C"),
        status: 200,
        contains: ["invitations", "priya@halford.demo · auditor · pending · invited by Ade O. · 2026-09-29 09:50 UTC", "revoked seats", C_REVOKED],
        never: [...HALFORD_ASSETS, "invite to a seat on this asset"],
      },
      // Click 1 — B opens on Mediate, the first live tab; Issue a ghost. From
      // C2 the tab is the queue: B holds no settlement on the demo's database.
      {
        name: "01-priya-asset-b-mediate",
        path: at("halford-demo", "B"),
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(),
          B,
          B_LINE,
          "Your seats: mediator · auditor",
          "Seats on this asset: Martin H. · mediator · Priya S. · mediator, auditor",
          "Issue · no seat",
          "Mediate",
          "Audit",
          "hide ghosts",
          LEAD,
          OPEN_NONE,
          QUEUE,
          EMPTY_QUEUE,
        ],
        never: [...ABC_ASSETS, ...RETIRED],
      },
      // Click 2 — Audit by its link; the ghosts hidden; shown again.
      {
        name: "02-priya-asset-b-audit",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(),
          B,
          B_LINE,
          "Your seats: mediator · auditor",
          "Seats on this asset: Martin H. · mediator · Priya S. · mediator, auditor",
          "Issue · no seat",
          "Mediate",
          "Audit",
          "hide ghosts",
          CAP_TABLE,
          NOT_TOKENISED,
        ],
        never: [...ABC_ASSETS, ...RETIRED],
      },
      {
        name: "02b-priya-asset-b-audit-ghosts-hidden",
        path: () => `${at("halford-demo", "B")()}?tab=audit&ghosts=hidden`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(),
          B,
          B_LINE,
          "Your seats: mediator · auditor",
          "Seats on this asset: Martin H. · mediator · Priya S. · mediator, auditor",
          "Mediate",
          "Audit",
          "show ghosts",
          CAP_TABLE,
          NOT_TOKENISED,
        ],
        // THE GHOST LABELS, not the bare words: the payload carries the
        // segment's not-found boundary pre-rendered — "You hold no seat
        // here." — on every page under /o, by Next's design, so "no seat"
        // alone is in every source. What must be gone is the ghost.
        never: [...ABC_ASSETS, "Issue · no seat", "Mediate · no seat", "Audit · no seat"],
      },
      {
        name: "02c-priya-asset-b-audit-ghosts-shown",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        contains: ["Issue · no seat", "hide ghosts", CAP_TABLE],
        never: ABC_ASSETS,
      },
      // Click 3 — A: mediator only; Issue and Audit ghosts. From C2 the tab is
      // A's queue — empty on the platform layer, which holds no settlement:
      // Priya mediates A (the fixture's seats since C1a).
      {
        name: "03-priya-asset-a-mediate",
        path: at("halford-demo", "A"),
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(),
          A,
          A_LINE,
          "Your seats: mediator",
          "Seats on this asset: Martin H. · issuer, mediator · Priya S. · mediator · Tom R. · auditor",
          "Issue · no seat",
          "Mediate",
          "Audit · no seat",
          "hide ghosts",
          LEAD,
          OPEN_NONE,
          QUEUE,
          EMPTY_QUEUE,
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
      // C1c's click 4: the facts, Tranche 1 live on Halford Demo's venue, and
      // the one link — A not tokenised on the platform layer, so no chain panel.
      // DESK CHORE 3 (was `04-martin-asset-a-issue`): the asset under its own
      // heading — its name, the card's line beneath — and Issuance marked in
      // the menu as the way back, a link (`aria-current="true"`).
      {
        name: "dc3-05-martin-asset-a-issuance-marked",
        path: at("halford-demo", "A"),
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          A,
          A_LINE,
          "Your seats: issuer · mediator",
          "Seats on this asset: Martin H. · issuer, mediator · Priya S. · mediator · Tom R. · auditor",
          ...STRIP_A_OWNER,
          "Issue",
          "Mediate",
          "Audit · no seat",
          "hide ghosts",
          A_LINE,
          "Offerings",
          TRANCHE_LINE,
          ISSUANCE_LINK,
        ],
        htmlIncludes: ['href="/o/halford-demo/issuance" aria-current="true"'],
        never: [...ABC_ONLY, "Riverside", "Chain asset id"],
        // Inside the desk, and Martin's as the owner (desk chore 1, addendum 1 item 9).
        anchorsInclude: [["/o/halford-demo/issuance", ISSUANCE_LINK]],
        // …and Tranche 1, live, a link to its orders (item 9): its id learned here, never typed.
        learn: (html, where) => {
          const link = anchorsOf(html).find(([, text]) => text === TRANCHE_LINE);
          assert(link, `${where}: Tranche 1's line is not a link to its orders`);
          ID.offeringA = link[0].match(/^\/o\/halford-demo\/offerings\/([0-9a-f-]{36})$/)?.[1] ?? null;
          assert(ID.offeringA !== null, `${where}: Tranche 1's link is ${link[0]}, not its orders page`);
        },
      },
      // C2 click 2 — A's Mediate tab: the read-only line, the order, and an
      // empty queue on the platform layer (the case files are the chain run's,
      // and the 25-token case under INVEST the founder's walkthrough's).
      {
        name: "11-martin-asset-a-mediate-queue",
        path: () => `${at("halford-demo", "A")()}?tab=mediate`,
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          A,
          A_LINE,
          "Your seats: issuer · mediator",
          "Seats on this asset: Martin H. · issuer, mediator · Priya S. · mediator · Tom R. · auditor",
          // W3 — MARTIN OWNS HALFORD: each live seat with its revoke, and the invite form.
          ...STRIP_A_OWNER,
          "Issue",
          "Mediate",
          "Audit · no seat",
          "hide ghosts",
          LEAD,
          OPEN_NONE,
          QUEUE,
          EMPTY_QUEUE,
        ],
        never: [...ABC_ONLY, "Riverside", "Settling"],
      },
      // Click 5 — the three refusals, in one session. AT HALFORD'S ADDRESS MARTIN
      // HAS STANDING (W3): the sentence under the shell's header and row — an
      // asset that is nobody's here is still nothing of anyone's. At ABC's he
      // has none: the sentence bare, C1a's picture.
      {
        name: "05a-martin-halford-address-abc-asset",
        path: at("halford-demo", "C"),
        status: 404,
        says: [...MARTIN_AT_HALFORD(), ...REFUSAL],
        never: [...ABC_ONLY, "Walkthrough", "Riverside"],
      },
      {
        name: "05b-martin-halford-not-an-id",
        path: () => "/o/halford-demo/assets/not-an-id",
        status: 404,
        says: [...MARTIN_AT_HALFORD(), ...REFUSAL],
        never: [...ABC_ONLY, "Walkthrough", "Riverside"],
      },
      { name: "05c-martin-abc-address-halford-asset", path: at("abc-fintech", "A"), status: 404, says: REFUSAL, never: EVERY_NAME, refusal: true },
      // DESK CHORE 3 — THE OWNER'S DESK (was `dc1-01-martin-desk-two-links` and
      // `w3-01-martin-inbox`): the operator's two pages in the menu; on the
      // page its heading, what awaits him — nothing, on the platform layer,
      // which plants no settlement — no seat invitation pending at Halford, the
      // strangers' line a link to the issuance page, then his cards.
      {
        name: "dc3-01-martin-desk-queue-and-cards",
        path: () => "/o/halford-demo/desk",
        status: 200,
        says: [
          ...MARTIN_AT_HALFORD(),
          ...DESK_HEAD,
          AWAITING,
          NOTHING_WAITING,
          INVITATIONS_PENDING,
          "none",
          STRANGERS_NONE,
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
          ["/o/halford-demo/issuance", "Issuance"],
          ["/o/halford-demo/marketplaces", "Marketplaces"],
          ["/o/halford-demo/issuance", STRANGERS_NONE],
        ],
      },
      // Click 2 — the issuance page (was `dc1-02-martin-issuance`): its own
      // heading and no crumb (desk chore 3 §5), Issuance the menu's current word.
      {
        name: "dc3-03-martin-issuance",
        path: () => "/o/halford-demo/issuance",
        status: 200,
        contains: ["Legal entities", "Walkthrough Holdings Ltd", TRANCHE],
        startsWith: [...MARTIN_AT_HALFORD(), "Issuance"],
        never: [...ABC_ONLY, "Breadcrumb"],
        anchorsInclude: [
          ["/o/halford-demo/desk", "Desk"],
          ["/o/halford-demo/marketplaces", "Marketplaces"],
        ],
      },
      // Click 6 — the marketplaces page (was `dc1-03-martin-marketplaces`): the
      // venue, and the form that creates one, under its own heading, no crumb.
      {
        name: "dc3-04-martin-marketplaces",
        path: () => "/o/halford-demo/marketplaces",
        status: 200,
        contains: ["Halford Demo", "New marketplace"],
        startsWith: [...MARTIN_AT_HALFORD(), "Marketplaces"],
        never: [...ABC_ONLY, "Breadcrumb"],
        anchorsInclude: [
          ["/o/halford-demo/desk", "Desk"],
          ["/o/halford-demo/issuance", "Issuance"],
        ],
      },
      // Click 4's page on the platform layer, which plants no orders on A: an
      // admitted reader's empty list is a page that says so (addendum 1, item 8).
      // DESK CHORE 3 (was `dc1-04-martin-tranche-1-no-orders`): an offering
      // titled by its name; for the owner no crumb — it sits one level below
      // Issuance, which the menu marks as the way back.
      {
        name: "dc3-07-martin-offering-tranche-1-no-orders",
        path: () => {
          assert(ID.offeringA !== null, "Tranche 1's id was not learned from A's Issue tab before its orders were opened");
          return `/o/halford-demo/offerings/${ID.offeringA}`;
        },
        status: 200,
        says: [...MARTIN_AT_HALFORD(), TRANCHE, "Orders", "No orders yet."],
        htmlIncludes: ['href="/o/halford-demo/issuance" aria-current="true"'],
        never: [...ABC_ONLY, "Breadcrumb", "← Issuance"],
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
      // C3 — A's Audit, by the auditor's seat: not tokenised on the platform layer
      // (A's real register is the founder's walkthrough's, clicks 1 and 6).
      {
        name: "06b-tom-asset-a-audit",
        path: at("halford-demo", "A"),
        status: 200,
        says: [
          ...TOM_AT_HALFORD,
          A,
          A_LINE,
          "Your seats: auditor",
          "Seats on this asset: Martin H. · issuer, mediator · Priya S. · mediator · Tom R. · auditor",
          "Issue · no seat",
          "Mediate · no seat",
          "Audit",
          "hide ghosts",
          CAP_TABLE,
          NOT_TOKENISED,
        ],
        never: [...ABC_ONLY, "Riverside"],
      },
      // C2 click 4 — Mediate asked for by address: a ghost for Tom, who holds
      // no mediator seat on A; the page opens on Audit, and no row is in it.
      {
        name: "13-tom-asset-a-mediate-ghost",
        path: () => `${at("halford-demo", "A")()}?tab=mediate`,
        status: 200,
        contains: [A_LINE, "Mediate · no seat", CAP_TABLE, NOT_TOKENISED],
        never: [...ABC_ONLY, "Riverside", LEAD, QUEUE, "not held", "Case file"],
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
      // DESK CHORE 1, click 7 — Tom, an auditor's seat and no membership, at the
      // issuance page: the one sentence, status 404, and nothing else.
      {
        name: "dc1-05-tom-issuance-refused",
        path: () => "/o/halford-demo/issuance",
        status: 404,
        // UNDER THE SHELL SINCE W3 (the order §2): he has standing, so the menu is his — and no Issuance in it.
        says: [...TOM_AT_HALFORD, ...OWNER_OR_ADMIN_ONLY],
        // His menu lists his own asset, Walkthrough Ordinaries (desk chore 3): what must not leak is the issuance page's — its entities and B.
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
    // NO CARD OF HIS (he holds no seat): his Desk names C only in the pending invitation's line, the queue the Desk absorbed (desk chore 3).
    landing: { path: "/o/abc-fintech/desk", never: ["Cinecity Fund LP", ...HALFORD_ONLY] },
    shots: [
      // Click 7 — the page opens by his membership: no seats, three ghosts, the sentence.
      {
        name: "07-ade-asset-c-member-no-seat",
        path: at("abc-fintech", "C"),
        status: 200,
        says: [
          ...ADE_AT_ABC,
          C,
          C_LINE,
          "Your seats: none",
          "Seats on this asset: Priya S. · mediator",
          // W3 — THE STRIP IN ITS THREE STATES: Ade owns ABC, so each live seat
          // carries its revoke and the invite form follows; the fixture's
          // invitation for Priya, pending, with its withdraw; Tom's revoked seat.
          ...STRIP_C_OWNER,
          "Issue · no seat",
          "Mediate · no seat",
          "Audit · no seat",
          "hide ghosts",
          NO_SEAT_ON_ASSET,
        ],
        never: HALFORD_ONLY,
      },
      // W3's OWNER'S INBOX AT ABC, ON THE DESK SINCE DESK CHORE 3 (was
      // `w3-02-ade-inbox`): nothing waiting, the fixture's invitation under its
      // heading, the strangers' line — and no seat of his, so no card, and why.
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
          STRANGERS_NONE,
          SEATS_HEADING,
          "You belong to this operator but hold no seat on any of its assets.",
        ],
        never: HALFORD_ONLY,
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
const B_ROWS = [B_ROW.holdExpired, B_ROW.pending, B_ROW.settled, B_ROW.rejected, B_ROW.reverted, B_ROW.affirmed, B_ROW.refused, B_ROW.referred];
const B_ROWS_HELD = [B_ROW.holdExpired, B_ROW.pending, B_ROW.settled, B_ROW.rejected, B_ROW.reverted, B_ROW.affirmed, B_ROW.refused, B_ROW.held];
/**
 * B's open exceptions beside its queue (W2 commit 7): C3's seven — the
 * register short, five steps missing, the stranger's revert, which Priya has
 * explained and which still counts (explained is not closed) — and the one
 * event the fixture leaves out on purpose (W2 §7): the affirmed case's
 * `SettlementDecided`. Priya is a party to none of them.
 */
// W3's FLOOR (R-24) ADDS TWO: the settled 200's claim and counter, the chain has not shown them yet.
const B_OPEN = "open exceptions on this asset: 10";
/** An exception's acts once explained (W2 §4.13). */
const EXPLAINED_ACTS = ["close", "reopen"];
/** Priya's explanation of the stranger's revert (W2 §7), as the fixture plants it. */
const REVERT_NOTE =
  'the revert job failed three times on "no recorded mediator seat"; the stranger\'s settlement carries no seat of ours — left open for the platform\'s answer';
/** A text to match exactly inside a RegExp beside the fixture's matched values. */
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A queue row as the Desk writes it (W3; desk chore 3 §6): B's own line with the asset in front. */
const ON_B = (row) => new RegExp(`^${literal(B)} · ${row.source.slice(1)}`);
/** The strangers' line on the chain layer: its count is the fixture's, read, not typed. */
const STRANGERS_ANY = /^settlements raised by others awaiting your verdict: \d+$/;
/** An order's own words, as its page's title writes them — once, never in its crumb (desk chore 3 §5; addendum 1). */
const ORDER_TITLE = "\\d+ tokens · \\d{4}-\\d{2}-\\d{2}";
/** B's Mediate tab, as Priya opens it: the menu, the asset's head, the strip, the tabs. */
const PRIYA_ON_B = [
  ...PRIYA_AT_HALFORD(2),
  B,
  B_CHAIN_LINE,
  "Your seats: mediator · auditor",
  "Seats on this asset: Martin H. · mediator · Priya S. · mediator, auditor",
  "Issue · no seat",
  "Mediate",
  "Audit",
  "hide ghosts",
];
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
          STRANGERS_ANY,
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
      // asked for by address opens the first live tab, and no audit is on it.
      {
        name: "07-martin-asset-a-audit-ghost",
        path: () => `${at("halford-demo", "A")()}?tab=audit`,
        status: 200,
        contains: [A_LINE, "Your seats: issuer · mediator", "Issue", "Mediate", "Audit · no seat"],
        never: [...ABC_ONLY, "Riverside", CAP_TABLE, "Supply check"],
      },
      // DESK CHORE 1, clicks 4 and 5 on the chain layer, where W1's live
      // offering on B carries Tom's orders (B's tranche is a draft, and a draft
      // has no orders link): the issuance page's row for it, its orders page
      // under the crumb, and one order's evidence — each id learned from the
      // link before it, never typed.
      {
        name: "dc1-06-martin-issuance-chain",
        path: () => "/o/halford-demo/issuance",
        status: 200,
        contains: ["Legal entities", W1_OFFERING],
        startsWith: [...MARTIN_AT_HALFORD(2), "Issuance"],
        never: [...ABC_ONLY, "Breadcrumb"],
        learn: (html, where) => {
          // The orders link inside the offering's own row: the nearest row start
          // (`<li ` — never `<link`) before the link must carry the offering's name.
          const link = [...html.matchAll(/href="\/o\/halford-demo\/offerings\/([0-9a-f-]{36})"/g)].find((m) =>
            html.slice(html.lastIndexOf("<li ", m.index), m.index).includes(`>${W1_OFFERING}<`),
          );
          assert(link, `${where}: ${W1_OFFERING}'s row carries no link to its orders`);
          ID.offeringB = link[1];
        },
      },
      {
        name: "dc1-07-martin-tranche-b-orders",
        path: () => {
          assert(ID.offeringB !== null, `${W1_OFFERING}'s id was not learned from the issuance page before its orders were opened`);
          return `/o/halford-demo/offerings/${ID.offeringB}`;
        },
        status: 200,
        // DESK CHORE 3: titled by the offering, no crumb for the owner, *← Issuance* gone.
        contains: ["tom@halford.demo"],
        startsWith: [...MARTIN_AT_HALFORD(2), W1_OFFERING, "Orders"],
        never: [...ABC_ONLY, "Breadcrumb", "← Issuance"],
        learn: (html, where) => {
          const evidence = anchorsOf(html).find(([href, text]) => text === "Evidence" && href.startsWith("/o/halford-demo/orders/"));
          assert(evidence, `${where}: no order's Evidence link on the orders page`);
          ID.orderB = evidence[0].split("/").pop();
        },
      },
      // DESK CHORE 3 (was `dc1-08-martin-order-evidence`): the order's crumb —
      // its ancestor, the offering, a link, for the owner (addendum 1) — its own
      // words once, as its title, and its status in a pill beside them; the
      // evidence beneath as it was.
      {
        name: "dc3-08-martin-order-status-beside-title",
        path: () => {
          assert(ID.orderB !== null, "no order's id was learned from the orders page before its evidence was opened");
          return `/o/halford-demo/orders/${ID.orderB}`;
        },
        status: 200,
        startsWith: [
          ...MARTIN_AT_HALFORD(2),
          W1_OFFERING,
          new RegExp(`^${ORDER_TITLE}$`),
          /^(submitted|accepted|refused|unfilled|returned)$/,
        ],
        contains: [W1_OFFERING, "Verdict", "Ledger", "Events"],
        htmlIncludes: ['</h1><span class="rounded-full', `<nav aria-label="Breadcrumb"`],
        // THE PAGE'S NAME ONCE (addendum 1): the crumb's one line is the offering alone — a title in it would read "… › n tokens · date".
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
      {
        name: "02-priya-asset-b-no-panel",
        path: at("halford-demo", "B"),
        status: 200,
        says: [...PRIYA_ON_B, LEAD, B_OPEN, QUEUE, ...B_ROWS],
        // No Issue tab of hers, so no chain panel.
        never: [...ABC_ASSETS, "Chain asset id"],
        learn: (html, where) => {
          ID.caseRejected = learnCase(html, B_ROW.rejected, where);
          ID.caseReferred = learnCase(html, B_ROW.referred, where);
          ID.caseAffirmed = learnCase(html, B_ROW.affirmed, where);
          ID.caseRefused = learnCase(html, B_ROW.refused, where);
        },
      },
      // C2 click 5 — the stranger's case (`03-priya-asset-b-case-file-rejected`
      // until desk chore 3, whose set names it): the operator's refusal, one verdict,
      // and the chain's answer beside ours. The refused one still reads
      // "unauthorized settlement attempted — refused".
      {
        name: "dc3-06-priya-case-file-rejected",
        path: atCase("halford-demo", "B", "caseRejected"),
        status: 200,
        contains: [
          "Case file · external · rejected",
          "order: none — raised by others",
          "the operator's verdict: REFUSE_SETTLEMENT · refused · reasons: UNKNOWN_COUNTERPARTY · no ruleset",
          "drift: not applicable — raised by others, one verdict",
          "leg 0 · 50 tokens · from Tom R. to someone not on your books · sender affirmed · receiver pending · mediator rejected",
          "mediator_affirmation · block ",
          "the chain's answer beside ours",
          "ours: unauthorized settlement attempted — refused",
          "rejected on chain",
          "decision recorded: REFUSE_SETTLEMENT · refused — the operator's refusal",
          "referral: none — raised by others",
          "holds: none",
          // W1: the stranger's stays the operator's queue, refuse-only — the gate's sentence where the act is not.
          "raised by others — the operator's to refuse",
          // W2 §4.10: the exceptions on this settlement — the revert Priya explained (§7), and the step never notarised.
          "exceptions on this settlement",
          `revert · explained · refusal without a completed revert — sender · explained by Priya S. (auditor), 2026-09-29 12:40 UTC — "${REVERT_NOTE}"`,
          "evidence · open · evidence missing: sender_affirmation",
        ],
        never: [...ABC_ASSETS, "Chain asset id", "Returned"],
      },
      // W1 — THE REFERRED CASE, its act offered: the requirement and its
      // reason — and from W2 who pinned it and when, the fixture writing the
      // pin's event (§7) — the second run not yet judged, no hold, no decision
      // yet, and Affirm · Refuse · Hold beneath.
      {
        name: "08-priya-asset-b-case-referred-act-offered",
        path: atCase("halford-demo", "B", "caseReferred"),
        status: 200,
        contains: [
          "Case file · issuance · pending",
          `referred: ${W1_OFFERING} requires a mediator — "${W1_REASON}" — pinned at publication by Martin H. (issuer), 2026-09-29 10:39 UTC`,
          // THE SECOND RUN IS THE DECISION'S (addendum 3, #4).
          "settlement-time verdict: not yet judged — runs when a decision is made",
          "holds: none",
          "decision: none yet — yours to make",
          "Affirm",
          "Refuse",
          "Hold",
          // W2 — R-21: the rules' answer now, recorded nowhere; and nothing raised on it.
          "provisional: recorded nowhere; the run that binds is made at the decision",
          "exceptions on this settlement: none",
        ],
        htmlIncludes: ['name="reasonCode"', 'name="note"', 'name="holdHours"'],
        never: [...ABC_ASSETS, "Settling", "Returned"],
      },
      // …HELD THROUGH ITS FORM, as a person holds it: the reason, a note, one
      // hour — and the page comes back to the case saying so. A hold judges
      // nothing (addendum 3, #4): the rules' second run waits for the decision,
      // so the line still says so; nothing is raised, nothing signs.
      {
        name: "09-priya-asset-b-case-referred-held",
        path: atCase("halford-demo", "B", "caseReferred"),
        status: 200,
        act: { button: "Hold", reason: "HOLD_AWAITING_DOCUMENTS", note: "asked for the source of funds", hours: "1", lands: "held" },
        contains: [
          "held — a note for people: nothing moves on chain, and a second mediator sees who has it",
          "settlement-time verdict: not yet judged — runs when a decision is made",
          "drift: not assessable — no settlement-time verdict yet",
          'hold by Priya S. (mediator) · awaiting documents · "asked for the source of funds" · ',
          " UTC · in force",
          "decision: none yet — yours to make",
        ],
        never: [...ABC_ASSETS, "Settling", "Returned"],
      },
      // …and the queue says who has it, and until when.
      {
        name: "10-priya-asset-b-queue-held",
        path: () => `${at("halford-demo", "B")()}?tab=mediate`,
        status: 200,
        says: [...PRIYA_ON_B, LEAD, B_OPEN, QUEUE, ...B_ROWS_HELD],
        never: [...ABC_ASSETS, "Chain asset id"],
      },
      // W1 — A DECISION RECORDED: Priya's affirmation, the verdict the key signed
      // against, and the block the signature landed in.
      {
        name: "11-priya-asset-b-case-affirmed-decision",
        path: atCase("halford-demo", "B", "caseAffirmed"),
        status: 200,
        contains: [
          "Case file · issuance · settled",
          `referred: ${W1_OFFERING} requires a mediator — "${W1_REASON}" — pinned at publication by Martin H. (issuer), 2026-09-29 10:39 UTC`,
          "settlement-time verdict: SETTLE · allowed · reasons: none · ruleset ",
          'decision recorded: affirmed by Priya S. (mediator) · reviewed — no concern · "checked against the register" · 2026-09-29 10:45 UTC · verdict ',
          "the mediator's affirmation: signed at block 1010",
          "holds: none",
          // W2 §7 — ITS `SettlementDecided` LEFT UNWRITTEN ON PURPOSE: the exception, and the one control that completes it (R-22).
          "exceptions on this settlement",
          "event · open · SettlementDecided not recorded for decision ",
          "complete the decision",
        ],
        never: [...ABC_ASSETS, "Settling", "Returned", "decision: none yet"],
      },
      // W1 — A REFUSAL AND ITS MONEY: the mediator's refusal signed, both reverts,
      // and the ledger's mirror of the order's consideration posted (R-18).
      {
        name: "12-priya-asset-b-case-refused-reversal",
        path: atCase("halford-demo", "B", "caseRefused"),
        status: 200,
        contains: [
          "Case file · issuance · reverted",
          'decision recorded: refused by Priya S. (mediator) · source of funds unclear · "the source of funds was not shown" · 2026-09-29 11:04 UTC · verdict ',
          "the mediator's refusal: signed at block 1016",
          "the money's return: posted — order.refused:",
          "sender_revert_affirmation · block 1017",
          "receiver_revert_affirmation · block 1018",
          // W2 §7: its events written — nothing raised on it.
          "exceptions on this settlement: none",
        ],
        never: [...ABC_ASSETS, "Settling", "decision: none yet"],
      },
      // C3 click 5's picture, on the scratch — B's Audit tab, as its auditor reads it:
      // the register short of the settlements by 200, the five steps the fixture
      // never notarised (a reverted side was an affirmed one, addendum 2), the
      // sender's revert that never landed. W2 (commit 8): with HANDS — ten
      // exceptions, C3's seven and the three events the fixture never wrote
      // (R-22), each with the acts its status admits; the form that records a
      // finding; the attestations, none yet, above the form that attests.
      {
        name: "04-priya-asset-b-audit-exceptions",
        path: () => `${at("halford-demo", "B")()}?tab=audit`,
        status: 200,
        says: [
          ...PRIYA_AT_HALFORD(2),
          B,
          B_CHAIN_LINE,
          "Your seats: mediator · auditor",
          "Seats on this asset: Martin H. · mediator · Priya S. · mediator, auditor",
          "Issue · no seat",
          "Mediate",
          "Audit",
          "hide ghosts",
          CAP_TABLE,
          new RegExp(`^as at block ${CURSOR} — the projection's cursor, .+ ago$`),
          `the checks below are at the cursor, block ${CURSOR} — a settlement's state is current, not historical`,
          "no holders yet — 1,000 unissued",
          // W2 §4.9: against what Priya attested at block 2000 — nobody came or went, and the unissued stood.
          "since the attestation at block 2000 (2026-09-29 13:00 UTC): unissued unchanged · no holder gone, none new",
          "Supply check",
          "declared 1,000 (the platform) · chain-reported 1,000 (read back from the chain) · settled 300 (the asset's settled platform settlements) · in positions 0 · the four do not agree",
          "Verdict coverage",
          "2 settled · 2 carry the decision that signed them",
          new RegExp(`^200 tokens · ${REF} · judged at settlement time \\(SETTLE · allowed, the operator's recovery\\)$`),
          // W1 — A PERSON'S DECISION, NAMED FOR WHAT IT WAS.
          new RegExp(`^100 tokens · ${REF} · decided by Priya S\\. \\(DECIDE_SETTLEMENT · allowed\\) — ${W1_OFFERING} requires a mediator$`),
          "refusals: 3 — 2 reverts completed, 1 not",
          new RegExp(`^50 tokens · ${REF} · sender: revert not completed — the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"$`),
          new RegExp(`^30 tokens · ${REF} · sender: revert completed$`),
          // …and their refusal, held to its reverts as any refusal is.
          new RegExp(`^60 tokens · ${REF} · sender: revert completed · receiver: revert completed$`),
          "Evidence completeness",
          // W3's FLOOR (R-24): the settled 200 — its legs still affirmed — expects its claim and its counter.
          "8 settlements · 31 steps expected · 24 present with block hashes",
          "the six steps: create · sender · receiver · mediator · claim · counter",
          new RegExp(`^${REF} · missing sender_affirmation$`),
          new RegExp(`^${REF} · missing sender_affirmation$`),
          new RegExp(`^${REF} · missing receiver_affirmation$`),
          new RegExp(`^${REF} · missing receiver_claim — the chain has not shown it yet$`),
          new RegExp(`^${REF} · missing sender_update_counter — the chain has not shown it yet$`),
          new RegExp(`^${REF} · missing sender_affirmation$`),
          new RegExp(`^${REF} · missing sender_affirmation$`),
          "Exceptions",
          "9 open · 1 explained",
          `supply · the asset · block ${CURSOR} · settled 300 · in positions 0 — the register is short of the settlements by 300 · open`,
          ...OPEN_ACTS,
          // W2 §7 — THE ONE DECISION LEFT WITHOUT ITS EVENT, ON PURPOSE: the affirmed case's (R-22).
          new RegExp(`^event · 100 tokens · ${REF} · block ${CURSOR} · SettlementDecided not recorded for decision ${UUID} · open$`),
          ...OPEN_ACTS,
          // C3'S SEVEN, EACH SETTLEMENT BY ITS TOKENS AND ITS REFERENCE (§4.14)…
          new RegExp(`^evidence · 30 tokens · ${REF} · block ${CURSOR} · evidence missing: sender_affirmation · open$`),
          ...OPEN_ACTS,
          // …THE STRANGER'S REVERT EXPLAINED BY PRIYA (§7): who, when and why, and close and reopen beside it.
          new RegExp(
            `^revert · 50 tokens · ${REF} · ${literal(
              `block ${CURSOR} · refusal without a completed revert — sender: the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat" · explained · explained by Priya S. (auditor) · 2026-09-29 12:40 UTC — "${REVERT_NOTE}"`,
            )}$`,
          ),
          ...EXPLAINED_ACTS,
          new RegExp(`^evidence · 50 tokens · ${REF} · block ${CURSOR} · evidence missing: sender_affirmation · open$`),
          ...OPEN_ACTS,
          new RegExp(`^evidence · 200 tokens · ${REF} · block ${CURSOR} · evidence missing: sender_affirmation · open$`),
          ...OPEN_ACTS,
          new RegExp(`^evidence · 200 tokens · ${REF} · block ${CURSOR} · evidence missing: receiver_affirmation · open$`),
          ...OPEN_ACTS,
          // W3's FLOOR: the two the chain has not shown yet, each an exception until the harvest lands it.
          new RegExp(`^evidence · 200 tokens · ${REF} · block ${CURSOR} · evidence missing: receiver_claim · open$`),
          ...OPEN_ACTS,
          new RegExp(`^evidence · 200 tokens · ${REF} · block ${CURSOR} · evidence missing: sender_update_counter · open$`),
          ...OPEN_ACTS,
          new RegExp(`^evidence · 100 tokens · ${REF} · block ${CURSOR} · evidence missing: sender_affirmation · open$`),
          ...OPEN_ACTS,
          // THE RECORD FORM: its button — a select's options are no part of WebKit's page text, so its fields are read from the markup.
          "record an exception",
          "Attestations",
          // PRIYA'S ONE ATTESTATION (§7), in click 5's line, with its file and its sum — the sum checked against the file below.
          new RegExp(
            `^${literal(
              'attested by Priya S. (auditor) · block 2000 · period 2026-09-01 – 2026-09-29 · 2026-09-29 13:00 UTC · supply: the four do not agree · coverage: 2 settled · 2 carry the decision that signed them · refusals: 3 — 2 reverts completed, 1 not · evidence: 8 settlements · 31 steps expected · 24 present · exceptions in scope: 10 (9 open, 1 explained) · "first attestation of Riverside Loan Notes: one exception, explained" · file · sha256 ',
            )}[0-9a-f]{64}$`,
          ),
          "from",
          "to",
          new RegExp(`^at block ${CURSOR} — the projection's cursor, .+ ago$`),
          "attest",
        ],
        htmlIncludes: ['name="act" value="record"', 'name="subject"', 'value="asset"', 'name="act" value="attest"', 'name="periodFrom"', 'name="periodTo"', 'name="finding"'],
        // CLICK 6: the one attestation's file, fetched in this session — its bytes' sum the one the page prints.
        attestationFiles: 1,
        // THE INVESTOR'S "Returned", AS A WORD: the auditor's code `OrderReturned` (R-22) is no investor's word.
        never: [...ABC_ASSETS, "Chain asset id", /\bReturned\b/, "Settling", ...RETIRED],
      },
      // …at a chosen block below the cursor: the cap table follows it, the checks stay at the cursor.
      {
        name: "05-priya-asset-b-audit-at-a-block",
        path: () => `${at("halford-demo", "B")()}?tab=audit&block=1003`,
        status: 200,
        contains: [
          "as at block 1003 — chosen",
          `the checks below are at the cursor, block ${CURSOR} — a settlement's state is current, not historical`,
          "no holders yet — 1,000 unissued",
          // W2, RULING 14: a historical read is no comparison.
          "diff: shown at the cursor only",
          "settled 300 (the asset's settled platform settlements) · in positions 0 · the four do not agree",
        ],
        never: [...ABC_ASSETS, "Chain asset id"],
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
          "Your seats: auditor",
          "Seats on this asset: Martin H. · issuer, mediator · Priya S. · mediator · Tom R. · auditor",
          "Issue · no seat",
          "Mediate · no seat",
          "Audit",
          "hide ghosts",
          CAP_TABLE,
          NOT_TOKENISED,
        ],
        never: [...ABC_ONLY, "Riverside"],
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
    assert(!found, `${where}: "${phrase}" is in the page's source, and must not be`);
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
  if (CHAIN_RUN) {
    // THE CURSOR THE AUDIT'S DEFAULT BLOCK READS, planted through the harness — with its refusal of a live gateway.
    heldCursor = await holdCursor({ interpreter: { block: BigInt(CURSOR), at: new Date() } });
    log(`holding the interpreter's cursor at block ${CURSOR} for the run, through the harness`);
  }
  log(`booting \`next dev\` on ${ORIGIN}`);
  await waitForBoot();
  browser = await webkit.launch();

  const refusals = [];
  let taken = 0;

  for (const person of CHAIN_RUN ? CHAIN_PEOPLE : PEOPLE) {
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
      if (shot.act) {
        assert(status === shot.status, `${at}: status ${status} before the act, expected ${shot.status}`);
        await act(page, shot.act, at);
      }
      const lines = await check(page, shot, at, shot.act ? undefined : status);
      // THE FILE IS ITS SUM (W2, the brief's click 6): every attestation's file
      // on the page, fetched in this session, its bytes' SHA-256 the one the
      // page prints beside it.
      if (shot.attestationFiles !== undefined) {
        const files = [
          ...(await page.content()).matchAll(
            /<a href="([^"]*\/attestations\/[0-9a-f-]{36})"[^>]*>file<\/a>(?:<!-- -->)? · sha256 (?:<!-- -->)?<span[^>]*>([0-9a-f]{64})<\/span>/g,
          ),
        ];
        assert(files.length === shot.attestationFiles, `${at}: ${files.length} attestation files on the page, expected ${shot.attestationFiles}`);
        for (const [, href, printed] of files) {
          const fetched = await page.request.get(`${ORIGIN}${href}`);
          assert(fetched.status() === 200, `${at}: the file at ${href} answered ${fetched.status()}`);
          const sum = createHash("sha256").update(await fetched.body()).digest("hex");
          assert(sum === printed, `${at}: the file at ${href} sums to ${sum}, and the page prints ${printed}`);
          log(`✓ the attestation's file is the sum the page prints — sha256 ${sum}`);
        }
      }
      const file = `${PREFIX}${shot.name}.png`;
      await page.screenshot({ path: path.join(OUT, file), fullPage: true });
      await page.close();
      taken += 1;
      if (shot.refusal) refusals.push({ where: at, status, said: JSON.stringify(lines), file: path.join(OUT, file) });
      log(`✓ ${at} — ${status} — ${lines.slice(0, 4).join(" | ")} → ${SHOWN}/${file}`);
    }
    await context.close();
  }

  if (CHAIN_RUN) {
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/ — the chain run photographs no refusal\n`);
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
    console.log(`\n✓ shots taken: ${taken}, under ${SHOWN}/\n`);
  }
} catch (cause) {
  console.error(`\n✗ SHOTS FAILED: ${cause instanceof Error ? cause.message : cause}\n`);
  console.error(output.trimEnd().split("\n").slice(-15).join("\n"));
  process.exitCode = 1;
} finally {
  await browser?.close();
  shutdown();
  await heldCursor?.release();
  // The stranger — and the tenant sign-in gave them — leave with the run.
  await sweepFixtures({
    url: process.env.MIGRATION_DATABASE_URL,
    deleteEmailLike: "stranger-%@halford.demo",
    checkEmailLike: "stranger-%",
    checkLabelLike: "stranger-%",
    log,
  });
}
