/**
 * THE DESK'S, THE CHOOSER'S AND THE ASSET PAGE'S WORDS (SPEC-0005 C1b, C1c),
 * in one home so the tests read them from here rather than retyping them
 * (rule 15), and so the translation from the module's facts to the reader's
 * line happens on the server before any component (rule 19): a server
 * component's props are published in the RSC payload whether or not they
 * render. The asset page's sentences are the brief's, verbatim, and its page
 * test asserts them as the brief has them.
 */
import { CHAIN_STATUS_WORDS, truncate } from "./shared";
import type { ChainAssetView, ChainPanelView, EvidenceRow, SeatView, ServiceHealth, ServiceObservation, SettlementState } from "@/modules/chain";
import type { DecisionReasonCode } from "@/modules/compliance";
import { assertCurrency, currencyLabel, formatMoney } from "@/modules/ledger";
import { ACT_REASONS, ADMITTED_STATUS_CHANGES, AUDIT_REFUSALS, DECIDE_REFUSALS, HOLD_HOURS, agentAsDecider, exceptionActOf, formatTokenAmount, judgeExpiry, latestOf } from "@/modules/platform";
import type { Shown } from "./pill";
import type { Cell } from "./table";
import { type CaseActName, type ExceptionActName, actSetting } from "./operator-form";
import { HOLDER_SORTS, HOLDERS_PAGE_SIZE, type HoldersState, csvHref, headerHref, holdersHref, holdersPage, ofIssued } from "./holders";
import type {
  CaseException,
  CompleteResult,
  AssetOffering,
  AssetPolicy,
  AssetReferral,
  Duties,
  DutiesWarning,
  PolicyReportCase,
  PolicyReportFigures,
  ReferralCause,
  ReferralRecord,
  ReferralSetting,
  ReportPeriod,
  AttestationLine,
  AssetSeat,
  AssetTab,
  AssetTabId,
  AuditCoverageRow,
  AuditEvidenceRow,
  AuditException,
  AuditHolder,
  AuditRefusalRow,
  AuditRevertSide,
  AuditView,
  CapTableDiff,
  CaseDecision,
  CaseFile,
  CaseHold,
  CaseHolder,
  CaseLeg,
  CaseParty,
  CaseReferral,
  CaseVerdict,
  DecideInput,
  DeskCard,
  ExceptionRow,
  ExceptionStatus,
  GhostReason,
  HoldersView,
  OfferingRequirement,
  OperatorOrder,
  RequirementPin,
  HoldReasonCode,
  InboxInvitation,
  InboxRow,
  InboxStranger,
  IngestedForRefusal,
  InvitationRow,
  JudgedExternal,
  LegalEntitySummary,
  MediationRow,
  MembershipRole,
  NamedLeg,
  OperatorStanding,
  RevertSide,
  SeatRole,
  StripInvitation,
  StripRevoked,
  StripSeat,
  SupplyDisagreement,
  TokenisedAudit,
  VerificationStatus,
} from "@/modules/platform";

/** The charter's sentence (SPEC-0005 §1, the brief's click 3): what decides a desk. */
export const DESK_SENTENCE =
  "What you can do here is decided by the seats you hold, asset by asset — not by your login.";

/**
 * THE DESK'S TWO HEADINGS (desk chore 3, §6): what awaits the person — the
 * Inbox's queue, moved onto the Desk — and then their seats, the cards.
 */
export const DESK_WORDS = {
  awaiting: "Awaiting you",
  seats: "Your seats, by asset",
  /**
   * THE DESK'S ONE LINE WHEN THE GATEWAY NEEDS A PERSON (chain chore 3,
   * ruling 9.1; addendum 1, D) — the head of `gatewayLine`, for the operator's
   * owner or an admin where the operator has something on chain; §2a rule 7's
   * one exception on the Desk: silent in the normal state.
   */
  gateway: "The chain gateway needs a person",
} as const;

export const CARD_WORDS = {
  supply: "supply",
  notYetTokenised: "not yet tokenised",
  chainAsset: "chain asset",
} as const;

export const CHOOSER_WORDS = {
  seats: "Where you hold seats",
  invest: "Where you invest",
  none: "None.",
  noSeat: "no seat",
  /** A person with nothing in either list (desk chore 1, §2): one sentence, never a redirect. */
  nothing: "Nothing to open: you hold no seat and no membership anywhere.",
  /** …and, for an invitee holding the hop cookie, the way back to the venue (addendum 1, item 3). */
  continueTo: "Continue to",
  /** R1a (stop 5): the third list's heading, for a session holding a live platform seat, and its one row — a plain anchor to `/console`. */
  console: "The console",
  consoleRow: "Console",
} as const;

/**
 * THE OPERATOR'S OWN PAGES' WORDS (desk chore 1): the desk's two links, the
 * crumbs of the issuance, marketplaces, offering and order pages, and an
 * admitted reader's empty list of orders.
 */
export const ISSUER_WORDS = {
  issuance: "Issuance",
  marketplaces: "Marketplaces",
  noOrders: "No orders yet.",
  tokens: "tokens",
  // DESK CHORE 4 — the tree under ISSUANCE and MARKETPLACES: its pages' titles, which are the menu's words too.
  legalEntities: "Legal entities",
  rulesets: "Rulesets",
  invitations: "Invitations",
  // …each form a page of its own, opened from its owner's head, with its one way back.
  newEntity: "New legal entity",
  newAsset: "New asset",
  newOffering: "New offering",
  compileRuleset: "Compile a ruleset",
  newMarketplace: "New marketplace",
  newInvitation: "New invitation",
  cancel: "Cancel",
  /** The asset form's issuer, fixed by where you are: "Issued by <the entity>". */
  issuedBy: "Issued by",
  noAssets: "No assets yet.",
  /** The entities list's count: "Assets · n", as the cards count their children. */
  assets: "Assets",
  // An investor invitation's line on the Invitations page: the seat invitations' words, and the one state they lack.
  redeemedBy: "redeemed by",
  /** The Marketplaces list after its form page created one (`?created=1`). */
  marketplaceCreated: "Marketplace created.",
  /** An entity's card: the third of its three counts, a link to the asset's Settlements tab. */
  settlementsAwaiting: "Settlements awaiting",
  // The library's column (the founder's ruling of 24 October); the Overview's *Rulesets in use* retired into the Terms card (desk chore 7).
  pinnedBy: "pinned by",
  notYetPinned: "not yet pinned",
  /** A ruleset version compiled without a label (the library said this before the split). */
  unlabelled: "Unlabelled",
  // WHERE A WRITE CANNOT HAPPEN YET, what comes first — each sentence spelled once, said on two pages (desk chore 5).
  /** A draft waits and nothing is on the shelf to pin: the Offerings tab and the publish page, beside the way to the compiler. */
  compileFirst:
    "Compile a ruleset first — publishing needs rules to pin. A live offering records the version it was judged against, and that record is permanent.",
  /** No marketplace yet: the Offerings tab and the offering's form page, beside the way to the marketplace's form. */
  marketplaceFirst: "Create a marketplace first — an offering is made somewhere.",
} as const;

/**
 * THE TABLES' WORDS (SPEC-0005 desk chore 5, §3.5–§3.7): each table's column
 * labels in their order — the Offerings tab's last column unlabelled, holding
 * the draft's *Publish* — the cards' titles, the Orders cards' asides, the
 * Terms card's rows, and the empty list's sentence. Read by the pages and
 * the tests alike, never retyped.
 */
export const TABLE_WORDS = {
  /** The Offerings tab. */
  offerings: ["Status", "Offering", "Marketplace", "Price", "Tokens", "Ruleset", "Mediator", ""],
  /** The Orders tab: every order across the asset's offerings. */
  orders: ["Placed", "Offering", "Investor", "Tokens", "Amount", "Status"],
  /** The offering's own page: its orders. */
  offeringOrders: ["Placed", "Investor", "Tokens", "Amount", "Status"],
  /** The offering's Terms card, row by row. */
  terms: ["marketplace", "price", "tokens offered", "ruleset", "mediator"],
  termsTitle: "Terms",
  /** A draft's act in its row, and the act's page's verb. */
  publish: "Publish",
  /** The Orders tab's aside. */
  ordersAside: "newest first · every order across the asset's offerings",
  /** An empty list of offerings. */
  noneYet: "None yet.",
} as const;

/**
 * A LEGAL ENTITY'S FACTS (desk chore 4, §2), as the issuance page showed
 * them: its kind in words; its register — the jurisdiction, then the
 * registration number where it has one (a person has none); and its
 * verification, compliance's label, shown and never edited (B15). Each one
 * string, so the phrase a reader sees is one string in the markup.
 */
export const entityKind = (entity: LegalEntitySummary): string => entity.entityKind.replace("_", " ");
export const entityRegister = (entity: LegalEntitySummary): string =>
  entity.registrationRef ? `${entity.jurisdiction} · ${entity.registrationRef}` : entity.jurisdiction;
/** Each verification word as shown — `in_progress` as `in progress` — checked word for word against the schema's by its type (desk chore 5, the pill's vocabulary). */
const VERIFICATION_SHOWN: { [K in VerificationStatus]: Shown<K> } = {
  unverified: "unverified",
  in_progress: "in progress",
  verified: "verified",
  rejected: "rejected",
};
export const entityStatus = (entity: LegalEntitySummary): Shown<VerificationStatus> => VERIFICATION_SHOWN[entity.verificationStatus];
/** The entity page's facts line: kind · jurisdiction · registration · status. */
export const entityFacts = (entity: LegalEntitySummary): string =>
  `${entityKind(entity)} · ${entityRegister(entity)} · ${entityStatus(entity)}`;

/**
 * THE MARKETPLACE FORM'S ANSWERS (desk chore 4): its `?error=` codes and
 * their sentences, which the form page says and the list no longer does. A
 * map of its own, keyed as the banner guard reads a map, so the form page
 * derives its enum from it (`banner-codes.test.ts`); a page file may export
 * nothing but the page, so the words live here. Their text is the
 * Marketplaces page's, unchanged.
 */
export const MARKETPLACE_ERRORS = {
  slug_taken: "That address is already in use. Choose a different one.",
  slug_exists: "You already have a marketplace at that address.",
  invalid:
    "Check the form: the address must be 1–63 lowercase letters, digits or hyphens; the logo must be an https:// URL; the colour must be a hex value such as #1a2b3c.",
  // What the form's action answers when the operator it names is refused
  // (desk chore 1): the form page's own gate answers that address first, so
  // this is seldom seen — but a refusal is emitted, so it has its words.
  no_tenant: "No tenant found for this user — provisioning did not complete.",
  // Says "the same address" deliberately: resubmitting the same slug is what
  // repairs a MarketplaceCreated event lost to a crash. See createMarketplace.
  failed: "Something went wrong. Try again with the same address.",
} as const;

/** The asset page's words (SPEC-0005 C1c): the crumbs, the strip, the tabs, their bodies. */
export const ASSET_WORDS = {
  desk: "Desk",
  crumb: "›",
  none: "none",
  noSeat: "no seat",
  // DESK CHORE 4 — WHY A TAB IS A GHOST, beside "no seat": the issuer's tabs and the operator's.
  // DESK CHORE 9 (ruling 9.3): shortened from *issuer seat or admin*, so six tabs fit the content width.
  issuerOrAdmin: "issuer or admin",
  // DESK CHORE 9 (ruling 9.3) — THE HOLDERS' THREE READERS: the owner or an admin, the issuer seat, the auditor seat.
  issuerAuditorOrAdmin: "issuer, auditor or admin",
  // DESK CHORE 8c — THE SETTLEMENTS' THREE READERS (the brief §3.9): the owner or an admin, the mediator seat, the auditor
  // seat. `owner or admin` retired with its last reader, the operator-only Settlements tab.
  ownerMediatorOrAuditor: "owner, mediator or auditor",
  // DESK CHORE 4 — SIX TABS BY STANDING; Issue retired, its panel the Overview's and its list the Offerings tab's.
  // DESK CHORE 8c — FIVE: Mediate folded into Settlements. DESK CHORE 9 — SIX: Holders between Orders and Settlements.
  tabs: {
    overview: "Overview",
    offerings: "Offerings",
    orders: "Orders",
    holders: "Holders",
    settlements: "Settlements",
    audit: "Audit",
  } satisfies Record<AssetTabId, string>,
  /** Why the denomination matters, after its code and symbol — `denominationLine`'s tail (desk chore 4, addendum 3). */
  denominated: "the currency every offering of this asset must be priced in",
} as const;

/**
 * THE SHELL'S WORDS (W3's row; desk chore 3's side menu, §2 and §4): *Desk*
 * for everyone with standing — the crumb's own word, read rather than typed
 * again — and the section labels: *Issuance* and *Marketplaces* for the owner
 * or an admin, read from `ISSUER_WORDS` as the tree's words beneath them are
 * (desk chore 4), *Your assets* for everyone else. The profile block's words:
 * its summary's label, the operators' heading and *Sign out*, written here
 * once (moved from `desk-header.tsx`). W3's *Inbox* went with the Inbox,
 * which the Desk absorbed.
 */
export const SHELL_WORDS = {
  desk: ASSET_WORDS.desk,
  issuanceSection: ISSUER_WORDS.issuance,
  marketplacesSection: ISSUER_WORDS.marketplaces,
  yourAssets: "Your assets",
  operator: "Operator",
  signOut: "Sign out",
  profile: "Profile",
  /** R1a (stop 5): the profile block's row to the console, for a session holding a live platform seat — a plain anchor to `/console`. */
  console: "Console",
} as const;

/** The tick beside the operator the person is in, in the profile block's list (desk chore 3, §4). */
export const PROFILE_TICK = "✓";

/**
 * THE INBOX'S WORDS (W3 §4.8–4.9). A row is the Mediate tab's own line with
 * the asset in front (`queueRowLine`, `holderWords`) — one builder, one set of
 * words — so the brief's *held by … · ends in …* and *hold expired* are the
 * tab's, not these (the order §4.9, said in the PR).
 */
export const INBOX_WORDS = {
  nothing: "nothing is waiting for you",
  invitations: "seat invitations pending",
  // DESK CHORE 8c (§0.6; §3.9): A STRANGER'S SETTLEMENT AWAITING THE OPERATOR'S VERDICT, a row under *Awaiting you* —
  // the count line it replaces (`settlements raised by others awaiting your verdict: n`) retired with its link.
  stranger: "raised by others · awaiting your verdict",
} as const;

/**
 * THE SEAT STRIP'S WORDS, AND THE SEAT LINK'S (W3 §4.6–4.8): the owner's or an
 * admin's three acts, the invitations' states, the history, the link's mask
 * (addendum 1, ruling 15) — and every `?msg=` sentence an act or the redeem
 * answers with, keyed as the banner guard reads a map: the strip's refusals on
 * the asset page, the redeem's five on the chooser (ruling 19).
 */
export const SEAT_WORDS = {
  inviteTitle: "Invite to a seat",
  address: "address",
  role: "role",
  /** The act pages' field's card, and the Revoked seats table's head. */
  reason: "Reason",
  invite: "Invite",
  withdraw: "withdraw",
  revoke: "revoke",
  invitations: "Invitations",
  revoked: "Revoked seats",
  pending: "pending",
  expired: "expired",
  invitedBy: "invited by",
  expiresIn: "expires in",
  acceptedBy: "accepted by",
  withdrawnBy: "withdrawn by",
  onAcceptance: "on acceptance",
  /** The link's mask on the strip, for the address it names: `the link, for ⟨address⟩ — shown once`. */
  linkFor: "the link, for",
  shownOnce: "shown once",
  showLink: "show the link",
  /** `/o/seat-link`, asked a second time. */
  linkGone: "the link was shown once; it is not shown again",
  // DESK CHORE 6 — THE SEATS CARD, THE SEATS PAGE AND ITS TWO ACT PAGES (the brief §3.1–§3.6, §3.9).
  /** The Granted, Revoked and invited cells' join: `by Martin H. · ⟨clock⟩` — the column's head says what happened. */
  by: "by",
  /** The Overview's card's title, and an act page's last crumb: the seats page. */
  seats: "Seats",
  /** The reader's own row on the card: `Martin H. · you`. */
  you: "you",
  /** The card's link, by standing (§6.3): the same page, the acts the operator's alone. */
  manageSeats: "Manage seats",
  allSeats: "All seats",
  /** An asset nobody holds a seat on: the card's sentence, and Live seats'. */
  noSeats: "No seats yet.",
  /** The seats page's heading, before the asset's name (`seatsTitle`). */
  seatsOn: "Seats on",
  /** The seats page's sentence beneath its heading, for everyone (rule 3, explain at the act). */
  pageSentence: "Granted and revoked by the operator's owner or an admin; every change keeps who, when and why.",
  liveSeats: "Live seats",
  /** Beneath the invite form. */
  inviteHelper: "The link is shown once to you, here, and sent by hand — no e-mail in M3. A pending invitation runs seven days.",
  /** The act pages' record cards and their labels — `role` and `address` above serve both. */
  theSeat: "The seat",
  theInvitation: "The invitation",
  person: "person",
  granted: "granted",
  invited: "invited",
  state: "state",
  /** Both act pages' sentences end so (§3.5, §3.6). */
  recordKeeps: "The record keeps who, when and why.",
  revokeTitle: "Revoke a seat",
  revokePlaceholder: "Why the seat ends — one sentence is enough.",
  revokeHelper: "Required. Shown under Revoked seats with your name and the clock.",
  revokeButton: "Revoke the seat",
  withdrawTitle: "Withdraw an invitation",
  withdrawPlaceholder: "Why the invitation ends — one sentence is enough.",
  withdrawHelper: "Required. Shown under Invitations with your name and the clock.",
  withdrawButton: "Withdraw the invitation",
  // THE STRIP'S REFUSALS (§4.6), on the asset page.
  seat_pending: "an invitation for that address and role is already pending",
  seat_held: "a seat of that role already exists for this address",
  // THE REASON'S FLOOR (desk chore 10, ruling 3.4): ten characters after trimming — the platform's `REASON_FLOOR`.
  seat_reason: "a reason is required — at least ten characters",
  seat_not_live: "that seat is not live",
  seat_not_pending: "that invitation is not pending",
  seat_owner_only: "Seats on this asset are granted and revoked by the operator's owner or an admin.",
  seat_invalid: "the form was not understood — an address and a role are required; nothing was written",
  // NEVER "NOTHING WAS WRITTEN" (desk chore 10, R-54; ruling 3.3): the three acts write their event after the row
  // commits, so a fault there leaves the act done — the seats above say what stands, whichever way it went.
  seat_failed: "the act did not finish — the seats above are as they stand; if yours is not there, try again",
  // W4 (ruling 6.3): THE POLICY'S SENTENCE, beneath the invite form, where an invitation would make one person issuer and mediator.
  seat_duties: "The policy forbids one person holding the issuer and mediator seats on this asset.",
  // THE REDEEM'S FIVE (§2; addendum 1, ruling 4), on the chooser.
  seat_address: "this invitation is for another address",
  seat_accepted: "this invitation has already been accepted",
  seat_withdrawn: "this invitation was withdrawn",
  seat_expired: "this invitation has expired",
  seat_none: "no invitation is being redeemed",
  // W4 (ruling 6.3; addendum 1, F): THE REDEEM'S SIXTH, on the chooser — which names no asset.
  seat_forbidden: "this invitation cannot be accepted — the asset's policy forbids one person holding its issuer and mediator seats",
  // SPEC-0005 R1c (stop 4): AN OPERATOR INVITATION'S REDEEM, on the chooser — the seat's six one level up, nothing made.
  operator_link_address: "this operator invitation is for another address — sign in with the address it was sent to",
  operator_link_accepted: "this operator invitation has already been used — its operator exists",
  operator_link_withdrawn: "this operator invitation was withdrawn",
  operator_link_expired: "this operator invitation has expired — ask the platform for a new one",
  operator_link_none: "no operator invitation is being redeemed",
  operator_link_taken: "the operator's address was taken before this invitation was used — ask the platform for a new one",
  operator_link_issuer_revoked: "the person who sent this operator invitation no longer acts for the platform — ask the platform for a new one",
} as const;

/**
 * THE SEATS PAGE'S THREE TABLES' COLUMNS (desk chore 6, §3.3), each table's
 * heads in its order — the act column unlabelled, holding *revoke* or
 * *withdraw* for a holder of the operator and nothing for a seat.
 */
export const SEAT_COLUMNS = {
  live: ["Person", "Role", "Granted", ""],
  invitations: ["Address", "Role", "State", "When", ""],
  revoked: ["Person", "Role", "Revoked", SEAT_WORDS.reason],
} as const;

/** The strip's refusals, each the key of its `?msg=` sentence on the asset page (W3 §4.6). */
const SEAT_MESSAGES = [
  "seat_pending",
  "seat_held",
  "seat_reason",
  "seat_not_live",
  "seat_not_pending",
  "seat_owner_only",
  "seat_invalid",
  "seat_failed",
  "seat_duties",
] as const satisfies readonly (keyof typeof SEAT_WORDS)[];
export type SeatMessage = (typeof SEAT_MESSAGES)[number];

/** A `?msg=` the asset page answers with a seat sentence — or null for anything else, looked up as an own key, never through the prototype. */
export function seatMessageOf(value: string | undefined): SeatMessage | null {
  return value !== undefined && (SEAT_MESSAGES as readonly string[]).includes(value) ? (value as SeatMessage) : null;
}

/**
 * THE INVITE FORM'S OWN ANSWERS (desk chore 8a, brief §3.6; addendum 1, A2):
 * an invitation already pending, a seat already held, the form not
 * understood, a fault — said beneath the form that was filled. The other four
 * stay in the page's head: a revoke's and a withdraw's, which land on the
 * seats page when their own page is gone; the owner-only refusal, whose reader
 * may hold no invite card; and the reason's, reached only by a typed address.
 */
export const SEAT_INVITE_ANSWERS = ["seat_pending", "seat_held", "seat_invalid", "seat_failed", "seat_duties"] as const satisfies readonly SeatMessage[];

/**
 * The redeems' keys, each its `?msg=` sentence on the chooser — the seat's six (W3 §2; addendum 1, ruling 4; W4's
 * `seat_forbidden`) and, since R1c, an operator invitation's seven (`operator_link_…`, stop 4; `issuer_revoked`, addendum 1, C).
 */
const REDEEM_MESSAGES = [
  "seat_address",
  "seat_accepted",
  "seat_withdrawn",
  "seat_expired",
  "seat_none",
  "seat_forbidden",
  "operator_link_address",
  "operator_link_accepted",
  "operator_link_withdrawn",
  "operator_link_expired",
  "operator_link_none",
  "operator_link_taken",
  "operator_link_issuer_revoked",
] as const satisfies readonly (keyof typeof SEAT_WORDS)[];
export type RedeemMessage = (typeof REDEEM_MESSAGES)[number];

/** A `?msg=` the chooser answers with the redeem's sentence — or null for anything else, the strip's own keys included. */
export function redeemMessageOf(value: string | undefined): RedeemMessage | null {
  return value !== undefined && (REDEEM_MESSAGES as readonly string[]).includes(value) ? (value as RedeemMessage) : null;
}

// ─── SPEC-0005 W4 — THE ASSET'S DUTIES POLICY: the Duties card, the policy page, the warning on three surfaces ───

/** The one key's two words, as a reader reads them (ruling 6.2). */
export const DUTIES_WORDS: Record<Duties, string> = { permit: "permit with warning", forbid: "forbid" };

/**
 * THE POLICY CARD'S AND THE POLICY PAGE'S WORDS (W4, the brief §3.2; ruling 6.4 — R2a, stop 2 (b), (c); drawings 1
 * and 2): the card's title and its two links, the top row's *in force* (addendum 3: the card has no head of facts),
 * the facts line's two phrases for who recorded a version, the page's heading, its facts line's lead, the duties'
 * column and its two radios' sentences, its reason, its button — and every `?msg=` sentence the policy page answers
 * with, keyed as the banner guard reads a map. The referral's own words are `REFERRAL_WORDS`.
 */
export const POLICY_WORDS = {
  /** The seats page's fifth card's title (R2a: *Duties* became *Policy* — two keys, one history). */
  card: "Policy",
  /** The card's link to the policy page. */
  change: "Change the policy",
  /** R2a (stop 5 (d)): the card's link to the policy report, beside *Change the policy* — drawn for the report's readers. */
  report: "the report",
  /** v1's By on the policy page's facts line, whoever wrote it: the migration, a fixture or `createAsset` — it is the default. */
  theDefault: "the default",
  /** The By cell of a version nobody signed: the migration's v1, a fixture's. */
  thePlatform: "the platform",
  heading: "Change the policy",
  /** The facts line's lead (R2a, drawing 2): what follows it is the policy in force. */
  inForce: "In force",
  /** The left column's heading (drawing 2). */
  dutiesLegend: "Duties",
  /**
   * The two radios' sentences (the brief §3.2; R2a addendum 2, B — the founder's words), each the word and a colon
   * drawn bold, then what it means — as the console's act pages lead (commit 5).
   */
  permitSentence: { strong: "permit with warning:", rest: " one person may hold the issuer and mediator seats on this asset" },
  forbidSentence: { strong: "forbid:", rest: " no person may hold both the issuer and mediator seats on this asset" },
  /** The Policy card's top row, beneath its version (R2a addendum 3): the policy in force — the card's head says it no longer. */
  inForceRow: "in force",
  reason: "Reason",
  reasonPlaceholder: "Why the policy changes — one sentence is enough.",
  reasonHelper: "Required. Shown in the Policy card's history with your name and the clock.",
  button: "Record policy",
  cancel: "Cancel",
  // THE ACT'S REFUSALS (stop 3; addendum 1, I), on the policy page — beside the seats' own map, never `ACT_MESSAGES`.
  // THE REASON'S FLOOR (desk chore 10, ruling 3.4) — a refusal before the act, so nothing was recorded is true here.
  policy_reason: "a reason is required — at least ten characters; nothing was recorded",
  policy_version: "someone recorded a policy since this page was drawn — the one in force is above; choose again",
  policy_invalid: "the form was not understood — choose permit with warning or forbid; nothing was recorded",
  // R2a (stop 2 (b)): THE SECOND KEY'S REFUSAL — conditions the act could not read, refused before anything is written,
  // so nothing was recorded is true here too. (R2a's other, the agent's setting refused until R2b, is gone: R2b records
  // level 3.)
  policy_referral:
    "the conditions were not understood — tick at least one condition, give the threshold a whole number of units above zero and the sample a whole number of two or more; nothing was recorded",
  // NEVER "NOTHING WAS RECORDED" (W4's review): the event is written after the version commits, so a fault there
  // leaves the version standing — the facts line above says what is in force, whichever way it went.
  policy_failed: "the act did not finish — the policy in force is the one above; if it is not your choice, try again",
  // THE ACT'S SUCCESS, on the seats page — its lead words; the version and its words follow, from the history (`policyRecordedBanner`).
  policy_recorded: "Policy recorded",
} as const;

/**
 * THE REFERRAL'S WORDS (R2a, stop 2 (b), (c); drawings 1 and 2; addendum 1, B; addendum 2, B — the founder's words at
 * the walk) — every setting's and condition's word once, for the card's cell, the facts line, the banner and the page:
 * the right column's heading; each setting's word, its level — numbered 0 to 3, the charter's count — and its radio on
 * the page, *Level ⟨n⟩ · ⟨name⟩* bold, then a dash and what it means; each condition's word, and the page's checkboxes
 * around their numbers. *exception* is an open finding on the asset — one an auditor recorded and has not explained or
 * closed (the reading's F2 (a)) — and its word says so. *Conditions* is the page's word for the four boxes and the
 * rows' word for what held; *grounds* stays the desk's word for a decision's reasons (addendum 2, B's boundary).
 */
export const REFERRAL_WORDS = {
  legend: "Referral — who decides a subscription",
  setting: {
    every: "a person decides",
    offering: "the offering decides",
    grounds: "conditions decide",
    agent: "an agent decides",
  } satisfies Record<ReferralSetting, string>,
  /** Each setting's level, the charter's count; the history's Referral cell says it beneath a setting without conditions (drawing 1). */
  level: { every: "level 0", offering: "level 1", grounds: "level 2", agent: "level 3" } satisfies Record<ReferralSetting, string>,
  /** The page's four radios (drawing 2; addendum 2, B): *Level ⟨n⟩ · ⟨name⟩* bold, then a dash and what it means. */
  sentence: {
    every: { strong: "Level 0 · A person decides", rest: " — every subscription is decided by a mediator" },
    offering: { strong: "Level 1 · The offering decides", rest: " — a subscription goes to a mediator only where its offering requires one · the default" },
    grounds: { strong: "Level 2 · Conditions decide", rest: " — those, and any subscription where a ticked condition holds:" },
    // R2b's ADDENDUM 3, B — THE FOUNDER'S WORDS: the agent decides what a condition refers; the issuer's floor is a person's.
    agent: {
      strong: "Level 3 · An agent decides",
      rest: " — a subscription where a ticked condition holds is decided first by an agent; what it will not decide goes to a mediator, and so does every subscription on an offering that requires one",
    },
  } satisfies Record<ReferralSetting, { strong: string; rest: string }>,
  /** The conditions that carry no number, as the head, the cell and the queue name them. */
  firstTime: "first-time counterparty",
  exception: "an open finding on this asset by an auditor",
  /** *above ⟨N⟩ units* — the threshold's condition, its number between. */
  above: "above",
  units: "units",
  /** *a sample of one in ⟨N⟩* — the sample's condition, its number after. */
  sampleOf: "a sample of one in",
  /** The page's checkboxes: the first-time condition in full; the sample's around its field. The threshold's and the finding's read as their words. */
  firstTimeBox: "a first-time counterparty — the investor's first subscription on this asset",
  sampleBox: "a sample — one in every",
  sampleBoxTail: " subscriptions",
  /** The two number fields' names for a reader that cannot see the box they sit in. */
  thresholdField: "the threshold, in whole units of the asset",
  sampleField: "the sample's size — one subscription in this many",
  // STOP 4 — THE ROW'S OWN WORDS ON THE QUEUE AND THE CASE: the offering's requirement either way, nothing that held,
  // and the rules named as the author of a cleared case nobody took.
  offeringRequires: "the offering requires a mediator",
  offeringClears: "the offering does not require a mediator",
  noneHeld: "none of the conditions held",
  byTheRules: "affirmed by the rules",
  clearedByTheRules: "cleared by the rules",
} as const;

/** The Policy card's history: its six columns, in their order (rule 8) — R2a's Referral beside the duties. */
export const POLICY_COLUMNS: readonly string[] = ["Version", "Duties", "Referral", "By", "Reason", "Recorded"];

/** The policy page's refusals, each the key of its `?msg=` sentence there. */
const POLICY_MESSAGES = ["policy_reason", "policy_version", "policy_invalid", "policy_referral", "policy_failed"] as const satisfies readonly (keyof typeof POLICY_WORDS)[];
export type PolicyMessage = (typeof POLICY_MESSAGES)[number];

/**
 * THE REFUSALS THAT KEEP WHAT WAS TYPED (R2a; R1c's draft): the reason's floor, the grounds, a fault — the page reads
 * its draft back after one of these. Not `policy_version`: the policy in force moved, and the page draws it, so a
 * reader chooses again from what is now true. Not `policy_invalid`: no form of this page posts one.
 */
export const POLICY_KEEPS_DRAFT: readonly PolicyMessage[] = ["policy_reason", "policy_referral", "policy_failed"];

/** A `?msg=` the policy page answers with its sentence — or null for anything else, looked up as an own key. */
export function policyMessageOf(value: string | undefined): PolicyMessage | null {
  return value !== undefined && (POLICY_MESSAGES as readonly string[]).includes(value) ? (value as PolicyMessage) : null;
}

/**
 * A REFERRAL'S GROUNDS IN WORDS (R2a, stop 2 (c)), in `REFERRAL_GROUNDS`' order — *first-time counterparty · above
 * 25,000 units*: the threshold through the house's one formatter at the asset's exponent (I-13), the sample grouped.
 * None for a setting without grounds.
 */
export function referralGroundWords(referral: AssetReferral, exponent: number): string[] {
  return referral.grounds.map((ground) => {
    if (ground === "first-time") return REFERRAL_WORDS.firstTime;
    if (ground === "exception") return REFERRAL_WORDS.exception;
    if (ground === "threshold") {
      // THE CHECK HOLDS THEM TOGETHER (`asset_policies_referral_threshold_with_ground`): a ground without its number is a broken row.
      if (referral.threshold === null) throw new Error("a threshold ground with no threshold — 0070's CHECK forbids the row");
      return `${REFERRAL_WORDS.above} ${formatTokenAmount(referral.threshold, exponent)} ${REFERRAL_WORDS.units}`;
    }
    if (referral.sample === null) throw new Error("a sample ground with no sample — 0070's CHECK forbids the row");
    return `${REFERRAL_WORDS.sampleOf} ${num(referral.sample)}`;
  });
}

/** One cause in words (R2a, stop 4 (a)): *every*, the offering's requirement, or one of the conditions with its number as the version held it. */
function causeWords(cause: ReferralCause, record: ReferralRecord): string {
  if (cause === "every") return REFERRAL_WORDS.setting.every;
  if (cause === "offering") return REFERRAL_WORDS.offeringRequires;
  const [words] = referralGroundWords({ setting: record.setting, grounds: [cause], threshold: record.threshold, sample: record.sample }, record.exponent);
  if (words === undefined) throw new Error(`a ground with no words: ${cause}`);
  return words;
}

/**
 * WHAT HELD AND THE VERSION, AS THE ROW RECORDS THEM (R2a, stop 4 (a), (b)) — the Inbox's grounds, the Settlements
 * tab's lead and the case file's line: *referred: first-time counterparty · above 25,000 units · policy v3*;
 * *cleared: none of the conditions held · policy v3*; under conditions on an offering that requires a mediator — the
 * issuer's floor (addendum 2, A) — *referred: the offering requires a mediator · above 50 units · policy v2*; under the
 * offering *referred: the offering requires a mediator · policy v1* or *cleared: the offering does not require a
 * mediator · policy v1*; under level 0 *referred: a person decides · policy v2*. Never recomputed: a later version
 * cannot rewrite why.
 */
export function referralRecordWords(outcome: "referred" | "cleared", record: ReferralRecord): string {
  const policy = `policy v${record.version}`;
  if (outcome === "referred") return `referred: ${[...record.grounds.map((cause) => causeWords(cause, record)), policy].join(" · ")}`;
  return `cleared: ${record.setting === "offering" ? REFERRAL_WORDS.offeringClears : REFERRAL_WORDS.noneHeld} · ${policy}`;
}

/**
 * THE DECISION CARD'S FIRST LINE FOR A CASE THE RULES DECIDED (R2a, stop 4 (c); addendum 1, F): who, then why —
 * *cleared by the rules — none of the conditions held (policy v3)*; under the offering *cleared by the rules — the
 * offering does not require a mediator (policy v1)*.
 */
export function clearedByTheRulesLine(record: ReferralRecord): string {
  return `${REFERRAL_WORDS.clearedByTheRules} — ${record.setting === "offering" ? REFERRAL_WORDS.offeringClears : REFERRAL_WORDS.noneHeld} (policy v${record.version})`;
}

/**
 * THE POLICY REPORT'S WORDS (SPEC-0005 R2a, stop 5; drawing 5; addendum 1, D) — the page's title, its filters, its
 * four cards, its cases' columns and cells, the Audit tab's line to it. Every number a count or a span over the rows
 * (`policyReportFigures`), read when the page is.
 */
export const POLICY_REPORT_WORDS = {
  title: "Policy report",
  policy: "Policy",
  period: "Period",
  allVersions: "every version",
  allTime: "all",
  /** The report's sentence under the all-time period (R2b, R2a's walk (ii)) — in place of *in all*. */
  overEveryMonth: "over every month",
  csv: "CSV",
  cards: { byGround: "Why cases were referred", closed: "How the referred cases closed", queue: "Time in queue", holds: "Holds", cases: "The cases" },
  byGroundNote: "(a case can have more than one)",
  noGround: "no case referred",
  // ADDENDUM 1, D: THE CARD COUNTS EVERY CASE A PERSON HAD — a cleared one taken among them — and says so.
  closedNote: "and every cleared case a person took",
  affirmedByPerson: "affirmed by a person",
  refusedByPerson: "refused by a person",
  decidedByAgent: "decided by an agent",
  // R2a's REVIEW, 3: A SETTLEMENT THE CHAIN ENDED with no decision of ours — any party may reject an instruction.
  endedOnChain: "ended on the chain, no decision",
  noDecision: "no decision —",
  onTheChain: "on the chain",
  stillOpen: "still open",
  // R2a's REVIEW, 1 (rule 19): THE VIEWER'S OWN CASES left out — a party reads no grounds of their own.
  ownLeftOut: "Your own cases are not on this report: a party reads no grounds of their own.",
  median: "median",
  longest: "longest",
  withinADay: "within a day",
  noneClosed: "no case closed yet",
  holds: "holds",
  onCases: "on",
  heldInAll: "held in all",
  /** No hold, no span: the card says so rather than *under a minute*. */
  nothingHeld: "none",
  expiredUnrenewed: "expired unrenewed",
  columns: ["Settlement", "Referred", "Grounds", "Closed", "In queue"] as readonly string[],
  /**
   * THE FILE'S COLUMNS (R2b, R2a's walk (iii)): the page's five, the last a number of whole minutes under its own header —
   * a spreadsheet sums a number, never *1 h 42 m*. Empty where the case is in no queue.
   */
  csvColumns: ["Settlement", "Referred", "Grounds", "Closed", "In queue (min)"] as readonly string[],
  notRaised: "not yet raised",
  openNobody: "open — nobody has it",
  openHeld: "open — held by",
  noCases: "No subscription in this view.",
  // A CLEARED CASE NOBODY TOOK: the engine's until its affirmation lands, then the rules' — and in no queue.
  clearedEngine: "cleared — the engine affirms it",
  notInQueue: "—",
  // STOP 5 (d): THE AUDIT TAB'S LINE above its cards, and its link's words.
  auditLine: "The policy report: how the referral policy is working out —",
  link: "the report",
} as const;

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

/** A period in words: *November 2026*, or *all*. */
export function periodWords(period: ReportPeriod): string {
  return period.kind === "all" ? POLICY_REPORT_WORDS.allTime : `${MONTH_NAMES[period.month - 1]} ${period.year}`;
}

/** A span in two units, the report's (drawing 5): *35 m* · *1 h 42 m* · *2 d 4 h* — the second unit dropped where it is nought; *under a minute* for less. */
export function spanWords(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} m`;
  const days = Math.floor(hours / 24);
  return hours % 24 === 0 ? `${days} d` : `${days} d ${hours % 24} h`;
}

/**
 * THE REPORT'S SENTENCE, FIRST (stop 5 (b); addendum 1, D): *38 subscriptions under policy v3 in November 2026: 29
 * cleared by the rules, 9 referred to a person — 7 affirmed, 1 refused, 1 still open · median time in queue 1 h 42 m,
 * the longest 2 d 4 h · 3 holds, 2 d 11 h held in all.* — the cleared a person took counted apart (*29 cleared — 28 by
 * the rules, 1 taken by a person*); the forms for none and one as `count` writes them. WHERE AN AGENT DECIDED A CASE,
 * *referred* stands alone — *2 referred — 1 decided by an agent, 1 still open* — since not every case went to a
 * person; *referred to a person* stays wherever no agent decided (R2b's addendum 3, B; the review's N4).
 */
export function reportSentence(figures: PolicyReportFigures, version: number | null, period: ReportPeriod): string {
  const under = version === null ? POLICY_REPORT_WORDS.allVersions : `policy v${version}`;
  // THE ALL-TIME PERIOD (R2b, R2a's walk (ii)): *under policy v2 over every month*, never *in all*.
  const head = `${count(figures.subscriptions, "subscription")} under ${under} ${period.kind === "all" ? POLICY_REPORT_WORDS.overEveryMonth : `in ${periodWords(period)}`}`;
  const lead = `${head.charAt(0).toUpperCase()}${head.slice(1)}`;
  if (figures.subscriptions === 0) return `${lead}.`;
  const c = figures.cleared;
  const cleared = c.taken === 0 ? `${num(c.all)} cleared by the rules` : `${num(c.all)} cleared — ${num(c.byRules)} by the rules, ${num(c.taken)} taken by a person`;
  const r = figures.referred;
  const how = [
    r.affirmed > 0 ? `${num(r.affirmed)} affirmed` : null,
    r.refused > 0 ? `${num(r.refused)} refused` : null,
    r.byAgent > 0 ? `${num(r.byAgent)} decided by an agent` : null,
    r.ended > 0 ? `${num(r.ended)} ${POLICY_REPORT_WORDS.endedOnChain}` : null,
    r.open > 0 ? `${num(r.open)} still open` : null,
  ].filter((part): part is string => part !== null);
  const referred = r.all === 0 ? "none referred to a person" : `${num(r.all)} ${r.byAgent > 0 ? "referred" : "referred to a person"} — ${how.join(", ")}`;
  const queue = figures.queue ? ` · median time in queue ${spanWords(figures.queue.medianMs)}, the longest ${spanWords(figures.queue.longest.ms)}` : "";
  const h = figures.holds;
  const holdsPart = h.count === 0 ? count(0, "hold") : `${count(h.count, "hold")}, ${spanWords(h.heldMs)} held in all`;
  return `${lead}: ${cleared}, ${referred}${queue} · ${holdsPart}.`;
}

/**
 * A GROUND ON THE REPORT'S CARD (stop 5 (b)): its word, and where one version is read, that version's number — *above
 * 25,000 units*, *a sample of one in 20*; under every version, the ground by name alone, its number varying.
 */
export function reportGroundWords(cause: ReferralCause, version: { referral: AssetReferral; exponent: number } | null): string {
  if (cause === "every") return REFERRAL_WORDS.setting.every;
  if (cause === "offering") return REFERRAL_WORDS.offeringRequires;
  if (cause === "first-time") return REFERRAL_WORDS.firstTime;
  if (cause === "exception") return REFERRAL_WORDS.exception;
  if (version !== null && version.referral.grounds.includes(cause)) {
    const [words] = referralGroundWords({ ...version.referral, grounds: [cause] }, version.exponent);
    if (words !== undefined) return words;
  }
  return cause === "threshold" ? "above the threshold" : "the sample";
}

/**
 * One case's five cells (stop 5 (b)): Settlement · Referred · Grounds · Closed · In queue — the clock to the decision,
 * or to now while open. A cleared case nobody took is in no queue: the engine's, or the rules' once it landed.
 */
export function reportCaseCells(c: PolicyReportCase, caseHref: string | null, now: Date): { settlement: string | { text: string; href: string }; referred: string; grounds: string; closed: string; inQueue: string } {
  const settlement = c.settlementId === null ? POLICY_REPORT_WORDS.notRaised : { text: `${c.settlementId.slice(0, 8)}…`, href: caseHref ?? "" };
  const grounds = c.record.grounds.length === 0 ? REFERRAL_WORDS.noneHeld : c.record.grounds.map((cause) => causeWords(cause, c.record)).join(" · ");
  const inForce = c.holds.find((hold) => hold.inForce);
  const engines = c.outcome === "cleared" && !c.taken;
  const closed =
    c.closed === null
      ? engines
        ? POLICY_REPORT_WORDS.clearedEngine
        : inForce
          ? `${POLICY_REPORT_WORDS.openHeld} ${inForce.by}`
          : POLICY_REPORT_WORDS.openNobody
      : c.closed.by === "rules"
        ? REFERRAL_WORDS.clearedByTheRules
        : c.closed.by === "chain"
          ? `${POLICY_REPORT_WORDS.noDecision} ${c.closed.state} ${POLICY_REPORT_WORDS.onTheChain}`
          : `${c.closed.act === "affirm" ? "affirmed" : "refused"} by ${c.closed.by === "person" ? c.closed.name : agentAsDecider(c.closed.agent)} · ${clock(c.closed.at)}`;
  const queued = reportQueueMs(c, now);
  const inQueue = queued === null ? POLICY_REPORT_WORDS.notInQueue : spanWords(queued);
  return { settlement, referred: clock(c.referredAt), grounds, closed, inQueue };
}

/**
 * A CASE'S TIME IN QUEUE, in milliseconds — the clock to the decision, or to now while open — or null where it is in no
 * queue: a cleared case nobody took (the engine's, or the rules' once it landed), or one the chain ended, which has no
 * decision's clock to stop at. One definition for the page's cell and the file's minutes (R2b, R2a's walk (iii)).
 */
export function reportQueueMs(c: PolicyReportCase, now: Date): number | null {
  if (c.outcome === "cleared" && !c.taken) return null;
  const until = c.closed === null ? now : c.closed.by === "person" || c.closed.by === "agent" ? c.closed.at : null;
  return until === null ? null : until.getTime() - c.referredAt.getTime();
}

/** Who a version is by: *the default* for v1 — whoever wrote it — the recorder by name after it, *the platform* for a later version nobody signed (none does). */
function policyBy(policy: AssetPolicy): string {
  return policy.version === 1 ? POLICY_WORDS.theDefault : (policy.author ?? POLICY_WORDS.thePlatform);
}

/**
 * THE POLICY PAGE'S FACTS LINE (R2a, stop 2 (b); drawing 2): *In force: duties: ⟨word⟩ · referral: ⟨setting⟩ ·
 * v⟨n⟩ · ⟨by⟩ · ⟨clock⟩* — the setting in words, its grounds ticked on the form beneath.
 */
export function policyFacts(policy: AssetPolicy): string {
  return `${POLICY_WORDS.inForce}: duties: ${DUTIES_WORDS[policy.duties]} · referral: ${REFERRAL_WORDS.setting[policy.referral.setting]} · v${policy.version} · ${policyBy(policy)} · ${clock(policy.recordedAt)}`;
}

/**
 * THE HISTORY'S REFERRAL CELL (drawing 1): the setting, and beneath it its grounds — or its level, for the two settings
 * that have none.
 */
export function referralCell(referral: AssetReferral, exponent: number): StackedCell {
  const grounds = referralGroundWords(referral, exponent);
  const setting = referral.setting;
  const beneath = grounds.length > 0 ? [grounds.join(" · ")] : setting === "every" || setting === "offering" ? [REFERRAL_WORDS.level[setting]] : [];
  return { lines: [REFERRAL_WORDS.setting[setting]], beneath };
}

/**
 * One row of the Policy card's history (§3.2; R2a): Version · Duties · Referral, stacked · By · Reason in quotes ·
 * Recorded, the seats' tables' clock. THE ROW IN FORCE (R2a addendum 3) — the top one, the history newest first —
 * says so beneath its version, in the muted second line the Referral cell uses: *v2* / *in force*; no other row does.
 */
export function policyCells(policy: AssetPolicy, exponent: number, inForce: boolean): readonly [string | StackedCell, string, StackedCell, string, string, string] {
  return [
    inForce ? { lines: [`v${policy.version}`], beneath: [POLICY_WORDS.inForceRow] } : `v${policy.version}`,
    DUTIES_WORDS[policy.duties],
    referralCell(policy.referral, exponent),
    policy.author ?? POLICY_WORDS.thePlatform,
    reasonCell(policy.reason),
    clock(policy.recordedAt),
  ];
}

/** The seats page's banner after a recorded policy (R2a, stop 2 (c)): *Policy recorded — v3: permit with warning · conditions decide.* — as the history holds it. */
export function policyRecordedBanner(policy: AssetPolicy): string {
  return `${POLICY_WORDS.policy_recorded} — v${policy.version}: ${DUTIES_WORDS[policy.duties]} · ${REFERRAL_WORDS.setting[policy.referral.setting]}.`;
}

/**
 * THE WARNING'S LINES (§3.3; ruling 6.2): one per person in the overlap —
 * *you hold …* to that person, their name to everyone else — under *permit*
 * the charter's own sentence, under *forbid* with the overlap in place the
 * version it has forbidden it since and *revoke one*; none where there is none.
 */
export function dutiesWarningLines(warning: DutiesWarning | null): string[] {
  if (!warning) return [];
  const tail = warning.duties === "permit" ? "this operator permits it; a real operator would not" : `the policy forbids it since v${warning.since}; revoke one`;
  return warning.people.map((person) => `${person.you ? "you hold" : `${person.name} holds`} the issuer and mediator seats on this asset — ${tail}`);
}

/** The Overview's Seats card's aside, before its link: *duties: permit with warning* (§3.2; addendum 1, G) — for everyone the card is read by. */
export function seatsCardDuties(duties: Duties): string {
  return `duties: ${DUTIES_WORDS[duties]}`;
}

/** What the case page's decision card knows of the duties (stop 5): whether the reader holds the issuer seat, and the policy. */
export interface CaseDuties {
  issues: boolean;
  duties: Duties;
  since: number;
}

/**
 * THE DECISION CARD'S *DUTIES* ROW (§3.3; ruling 6.6; addendum 1, E), amber —
 * A1's tone for the reader whose act it is. Under *permit* the brief's
 * sentence; under *forbid* with the overlap in place, what is true without
 * pretending the reader can mend it: the decision stays theirs until the
 * operator revokes one of the two (ruling 6.3; I-6 untouched).
 */
export function caseDutiesLine(duties: CaseDuties): ToneLine {
  const text =
    duties.duties === "permit"
      ? "you hold the issuer seat on this asset — the operator's policy permits you to decide; a real operator would not"
      : `you hold the issuer seat on this asset — the policy forbids it since v${duties.since}, and the decision is still yours until the operator revokes one of the two`;
  return { text, tone: "amber" };
}

/** `7 days`, `1 day`: how long a pending invitation has left, in whole days, the part of a day counted as one. */
function daysLeft(expiresAt: Date, now: Date): string {
  const days = Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 86_400_000));
  return `${days} day${days === 1 ? "" : "s"}`;
}

// ─── DESK CHORE 6 — the seats' sentences (the brief §3.9) ───

/** The Seats card's row (§3.1), the Overview's: the person — `· you` on the reader's own — and their roles in the roles' order. */
export function seatsCardRow(seat: AssetSeat, readerUserId: string): { person: string; roles: string } {
  return {
    person: seat.userId === readerUserId ? `${seat.name} · ${SEAT_WORDS.you}` : seat.name,
    roles: ROLE_ORDER.filter((role) => seat.roles.includes(role)).join(" · "),
  };
}

/** The Seats card's link (§3.1, §6.3), to the seats page: *Manage seats* for a holder of the operator, *All seats* for a seat. */
export function seatsCardLink(holdsOperator: boolean): string {
  return holdsOperator ? SEAT_WORDS.manageSeats : SEAT_WORDS.allSeats;
}

/** The seats page's heading (§3.3): *Seats on ⟨the asset⟩*. */
export function seatsTitle(assetName: string): string {
  return `${SEAT_WORDS.seatsOn} ${assetName}`;
}

/** A person on the seats page's tables and the revoke page's record (§3.3): the name and the address — the address alone where the house has no name. */
export function personCell(name: string, email: string): string {
  return name === email ? email : `${name} · ${email}`;
}

/** A live seat's Granted cell (§3.3): by whom and when — *on acceptance* where an invitation became it. */
export function grantedCell(seat: StripSeat): string {
  return `${seat.onAcceptance ? SEAT_WORDS.onAcceptance : `${SEAT_WORDS.by} ${seat.grantedBy}`} · ${clock(seat.grantedAt)}`;
}

/** An invitation's State cell (§3.3): its state with its actor — a pending one's days left. */
export function invitationStateCell(invitation: StripInvitation, now: Date): string {
  switch (invitation.state) {
    case "pending":
      return `${SEAT_WORDS.pending} · ${SEAT_WORDS.invitedBy} ${invitation.invitedBy} · ${SEAT_WORDS.expiresIn} ${daysLeft(invitation.expiresAt, now)}`;
    case "expired":
      return `${SEAT_WORDS.expired} · ${SEAT_WORDS.invitedBy} ${invitation.invitedBy}`;
    case "accepted":
      return `${SEAT_WORDS.acceptedBy} ${invitation.acceptedBy ?? "—"}`;
    case "withdrawn":
      return `${SEAT_WORDS.withdrawnBy} ${invitation.withdrawnBy ?? "—"}${invitation.withdrawnReason ? ` — "${invitation.withdrawnReason}"` : ""}`;
  }
}

/** An invitation's When cell (§3.3, §6.5): the clock of its state's own event — *—* where none is recorded. */
export function invitationWhen(invitation: StripInvitation): string {
  const when = invitation.state === "accepted" ? invitation.acceptedAt : invitation.state === "withdrawn" ? invitation.withdrawnAt : invitation.invitedAt;
  return when ? clock(when) : "—";
}

/** A revoked seat's Revoked cell (§3.3): by whom and when — *by —* for a seat revoked before W3. */
export function revokedCell(seat: StripRevoked): string {
  return `${SEAT_WORDS.by} ${seat.revokedBy} · ${clock(seat.revokedAt)}`;
}

/** A revoked seat's Reason cell (§3.3): the reason in quotes, or *—* where none was recorded. */
export function reasonCell(reason: string | null): string {
  return reason ? `"${reason}"` : "—";
}

/** The revoke page's sentence beneath its heading (§3.5). */
export function revokeSentence(seat: StripSeat, assetName: string): string {
  return `The ${seat.role} seat ${seat.name} holds on ${assetName} ends when you revoke it. ${SEAT_WORDS.recordKeeps}`;
}

/** The withdraw page's sentence beneath its heading (§3.6). */
export function withdrawSentence(invitation: StripInvitation, assetName: string): string {
  return `The invitation to ${invitation.email} for the ${invitation.role} seat on ${assetName} ends when you withdraw it, and its link stops working. ${SEAT_WORDS.recordKeeps}`;
}

/** The withdraw page's record, *invited* (§3.6): by whom and when — a row §3.9 implies, first in the words table. */
export function invitedCell(invitation: StripInvitation): string {
  return `${SEAT_WORDS.by} ${invitation.invitedBy} · ${clock(invitation.invitedAt)}`;
}

/** The withdraw page's record, *state* (§3.6): *pending · expires in n days*, or *expired* — a row §3.9 implies, first in the words table. */
export function invitationRecordState(invitation: StripInvitation, now: Date): string {
  return invitation.state === "expired" ? SEAT_WORDS.expired : `${SEAT_WORDS.pending} · ${SEAT_WORDS.expiresIn} ${daysLeft(invitation.expiresAt, now)}`;
}

/**
 * ONE ROW OF THE INBOX (W3 §4.9): the asset's name, then the Mediate tab's own line, word for word — one builder, one set of words.
 * DESK CHORE 8c (§0.6): a stranger's row awaiting the operator's verdict, `⟨asset⟩ · raised by others · awaiting your verdict · age ⟨age⟩`.
 */
export function inboxRowLine(row: InboxRow | InboxStranger, now: Date): string {
  if (row.kind === "stranger") return `${row.assetName} · ${INBOX_WORDS.stranger} · age ${ageWords(row.raisedAt, now)}`;
  return `${row.assetName} · ${queueRowLine(row, now)}`;
}

/** One pending seat invitation under the owner's heading in the Inbox: the asset, the address, the role, who invited, and how long it has waited. */
export function inboxInvitationLine(invitation: InboxInvitation, now: Date): string {
  return `${invitation.assetName} · ${invitation.email} · ${invitation.role} · ${SEAT_WORDS.invitedBy} ${invitation.invitedBy} · age ${ageWords(invitation.invitedAt, now)}`;
}

/**
 * AN INVESTOR INVITATION ON THE INVITATIONS PAGE (desk chore 4): its venue,
 * its address, and what became of it — in the seat invitations' words
 * (`SEAT_WORDS`): *pending*, invited by whom and when, and how long
 * it has left; *expired*, judged against the clock by the rule the redeem
 * refuses by (`judgeExpiry`), never stored; and *redeemed by*, the one state
 * the seats' words lack.
 */
export function investorInvitationLine(invitation: InvitationRow, now: Date): string {
  const lead = `${invitation.marketplace} · ${invitation.email}`;
  if (invitation.status === "redeemed") {
    return `${lead} · ${ISSUER_WORDS.redeemedBy} ${invitation.redeemedBy ?? "—"} · ${invitation.redeemedAt ? clock(invitation.redeemedAt) : "—"}`;
  }
  const invited = `${SEAT_WORDS.invitedBy} ${invitation.invitedBy} · ${clock(invitation.createdAt)}`;
  return judgeExpiry(invitation.expiresAt, now) === "expired"
    ? `${lead} · ${SEAT_WORDS.expired} · ${invited}`
    : `${lead} · ${SEAT_WORDS.pending} · ${invited} · ${SEAT_WORDS.expiresIn} ${daysLeft(invitation.expiresAt, now)}`;
}

/** The link's mask on the strip (addendum 1, ruling 15): the address it is for, and that it is shown once — never the link. */
export function seatLinkMask(email: string): string {
  return `${SEAT_WORDS.linkFor} ${email} — ${SEAT_WORDS.shownOnce}`;
}

/**
 * THE MEDIATE TAB'S WORDS (SPEC-0005 C2): the queue's lines (M-1) — the case
 * file's are below them. Codes and grounds, never the investor's words: this
 * is the mediator's surface, and a state reads as its code (`pending`,
 * `settled`, `rejected`, `reverted`), a verdict as its action and reasons.
 */
export const MEDIATE_WORDS = {
  empty: "No settlements in this asset yet.",
  notHeld: "not held",
  unknownParty: "someone not on your books",
  partiesNotRead: "parties not yet read back",
  amountNotRead: "amount not yet read back",
  awaiting: "awaiting a verdict",
  // THE GROUNDS AS THE REQUIREMENT SPOKE (W1), and the mark on a case it never evaluated.
  referred: "referred: the offering requires a mediator",
  cleared: "cleared — the offering does not require a mediator · allowed at order time (level 1)",
  beforeW1: "before W1",
} as const;

/**
 * A REASON CODE IN THE READER'S WORDS — a decision's (`compliance`'s
 * vocabulary) and a hold's (the desk's), SPEC-0005 W1. Typed over both, so a
 * code without its words does not compile. Codes for professionals; the
 * investor's words are elsewhere and untouched (I-8).
 */
export const REASON_WORDS: Record<DecisionReasonCode | HoldReasonCode, string> = {
  DECISION_REVIEWED_NO_CONCERN: "reviewed — no concern",
  DECISION_COUNTERPARTY_KNOWN: "counterparty known",
  DECISION_AMOUNT_JUSTIFIED: "amount justified",
  DECISION_SOURCE_OF_FUNDS_UNCLEAR: "source of funds unclear",
  DECISION_SANCTIONS_CONCERN: "sanctions concern",
  DECISION_DOCUMENTS_MISSING: "documents missing",
  DECISION_OTHER: "other",
  // R2b: THE AGENT'S TWO — it decides by the letter of the rules' second run, and says so (the brief's drawing 4).
  DECISION_RULES_ALLOWED: "the rules allowed at settlement time",
  DECISION_RULES_REFUSED: "the rules refused at settlement time",
  HOLD_AWAITING_DOCUMENTS: "awaiting documents",
  HOLD_AWAITING_COUNTERPARTY: "awaiting counterparty",
  HOLD_ESCALATED: "escalated",
  HOLD_OTHER: "other",
};

/**
 * WHAT A PARTY IS TOLD IN PLACE OF THE GROUNDS (addendum 3, #8) — the ruling's
 * sentences. A viewer who is the investor behind the order sees the case and
 * its state; the codes, the notes and a hold's reason were withheld before
 * they left `platform`, and these say so rather than leaving a gap.
 */
export const PARTY_WORDS = {
  decision: "decision: recorded — the grounds are not shown to a party",
  // W2 ADDENDUM 2, NIT (a): a dead attempt's run, to a party — that it is recorded, and nothing of it.
  settlementVerdict: "settlement-time verdict: recorded — the grounds are not shown to a party",
  grounds: "the grounds are not shown to a party",
  reason: "the reason is not shown to a party",
  reasons: "not shown to a party",
  // THAT THE REASONS CHANGED IS A FACT ABOUT THE GROUNDS (addendum 4, #17).
  drift: "drift: not shown to a party",
} as const;

/** A stored code in words — looked up as an own key, never through the prototype; an unknown code reads as itself. */
export function reasonWords(code: string): string {
  return Object.hasOwn(REASON_WORDS, code) ? REASON_WORDS[code as keyof typeof REASON_WORDS] : code;
}

/**
 * `2026-09-08 21:04`, to the minute, in UTC — THE ISO STAMP, which the
 * evidence rows and the attestation file keep (the charter's §2a rule 6); a
 * clock a person reads in a page's body is `clock`'s. Moved here from
 * `ingested-section.tsx` with `raisedLine` and `judgedPhrase` (desk chore 5),
 * so the two files stop importing each other; the attestation document reads
 * it from here since desk chore 8a deleted that file.
 */
export function stamp(d: Date): string {
  return d.toISOString().slice(0, 16).replace("T", " ");
}

/** `14:05`, the hour and minute of a stamp — UTC, as every clock on the desk — where the sentence has already named the day. */
export const hhmm = (d: Date): string => stamp(d).slice(11);

/** The body's months, by UTC month: a fixed English table, no `Intl` — so the sentence is the same on every machine (desk chore 5, §3.1). */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/**
 * THE BODY'S DAY (desk chore 5, §3.1; the charter's §2a rule 6): `13 Oct 2026`
 * — the UTC day without a leading zero, the month from the fixed table. The
 * orders' tables, the order's page, the attestation's period. An invalid date
 * refuses, as `stamp`'s does — never "NaN undefined NaN" on a page.
 */
export function day(d: Date): string {
  if (Number.isNaN(d.getTime())) throw new RangeError("day: not a date");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * THE BODY'S CLOCK (desk chore 5, §3.1; the charter's §2a rule 6): `13 Oct
 * 2026, 17:57 UTC` — the day, then the hour and minute in two digits each, and
 * the word UTC inside its own string so no caller appends it. Every clock a
 * person reads in a page's body. The evidence page's rows and the console's
 * cards take `clockSeconds`; CSVs, the attestation document, the logs and
 * `serve`'s terminal keep the ISO stamp (§2a rule 6 as amended at 0.2.32,
 * R1b; addendum 1, E).
 */
export function clock(d: Date): string {
  return `${day(d)}, ${hhmm(d)} UTC`;
}

/**
 * THE CLOCK WITH SECONDS (SPEC-0005 R1b, stop 1; the charter's §2a rule 6 as
 * amended at 0.2.32): `1 Nov 2026, 16:13:00 UTC` — `clock`'s form with the
 * second, for the console's cards and the evidence page's rows.
 */
export function clockSeconds(d: Date): string {
  if (Number.isNaN(d.getTime())) throw new RangeError("clockSeconds: not a date");
  return `${day(d)}, ${d.toISOString().slice(11, 19)} UTC`;
}

/**
 * A NUMBER, ITS THOUSANDS GROUPED (desk chore 5, §3.2): `0` · `999` · `1,000`
 * · `1,234,567` — a bigint or a whole number, grouped by a regex rather than a
 * locale so it reads the same on every machine. A fraction refuses: no number
 * the desk counts has one, and money is the ledger's to format.
 */
export function num(n: bigint | number): string {
  if (typeof n === "number" && !Number.isSafeInteger(n)) throw new RangeError(`num: ${n} is not a whole number`);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** A COUNT IN WORDS (desk chore 5, §3.2): `no orders` · `1 order` · `9 orders` · `1,250 orders` — the plural given where English needs it (`entities`). */
export function count(n: bigint | number, noun: string, plural = `${noun}s`): string {
  const whole = typeof n === "bigint" ? n : BigInt(n);
  if (whole === 0n) return `no ${plural}`;
  if (whole === 1n) return `1 ${noun}`;
  return `${num(n)} ${plural}`;
}

/** A LIST IN WORDS (desk chore 5, §3.2; §6.5, no serial comma — the house's English is British): `` · `A` · `A and B` · `A, B and C`. */
export function listOf(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * THE "RAISED" LINE NAMES ITS CLOCK (P33). The chain's block time when the
 * harvest carries it, zone-marked; our own record's time otherwise, and it says
 * so rather than passing one clock off as the other. The body's clock since
 * desk chore 5, and its home here since then (moved from `ingested-section.tsx`).
 */
export function raisedLine(raisedAt: Date | null, createdAt: Date): string {
  return raisedAt ? `raised ${clock(raisedAt)}` : `raised ${clock(createdAt)} (our clock — no block time on this row)`;
}

/**
 * THE SPEC'S PHRASE, verbatim — SPEC-0004 §PR 9a: "the panel showing
 * 'unauthorized settlement attempted — refused'". The spec's spelling.
 */
const REFUSED_PHRASE = "unauthorized settlement attempted — refused";

/**
 * 9a ruling 1.3: the panel KNOWS `allowed`, so it says it — C48a cuts both ways.
 * Exported for the case page (SPEC-0005 C2; desk chore 8a): the refused one
 * reads there exactly as it reads on the Settlements tab's *Refused* card. Its
 * home here since desk chore 5 (moved from `ingested-section.tsx`, deleted by
 * desk chore 8a).
 */
export function judgedPhrase(allowed: boolean | null): string {
  if (allowed === true) return "verdict recorded — allowed, not a refusal";
  if (allowed === false) return REFUSED_PHRASE;
  // Unrepresentable — `(verdict_id is null) = (verdict_allowed is null)` is a
  // CHECK — but a surface that cannot show a thing says so (C48a).
  return "verdict recorded — outcome not recorded";
}

/** How long a case has waited, in the largest whole unit: `12 min`, `9 h`, `3 d`. Never rounded up — `durationWords`' table, one for every age (desk chore 7). */
export function ageWords(raisedAt: Date, now: Date): string {
  return durationWords(now.getTime() - raisedAt.getTime());
}

/** A party by name, or the words for one the platform does not know. */
export function partyWords(party: CaseParty): string {
  return party.kind === "unknown" ? MEDIATE_WORDS.unknownParty : party.name;
}

/** `40 tokens`, `1 token`, `1,000 tokens` — a count of tokens, `count`'s words (desk chore 5, §3.2). */
export function tokensWords(tokens: bigint): string {
  return count(tokens, "token");
}

/** A verdict's reasons as its codes — the operator's citation — or that it gave none. */
export function codesWords(reasons: readonly string[]): string {
  return reasons.length > 0 ? reasons.join(", ") : "no codes";
}

/** A verdict's codes, or — for a party's own case — that they are withheld (addendum 3, #8). */
function verdictCodes(verdict: CaseVerdict): string {
  return verdict.withheld ? `reasons ${PARTY_WORDS.reasons}` : codesWords(verdict.reasons);
}

/**
 * THE GROUNDS (M-1). An issuance reads what the offering's requirement said
 * at acceptance (W1) — referred to a person, or cleared and affirmed against
 * the order-time verdict (level 1) — and one accepted before W1, which was
 * never evaluated, reads "before W1" and what decided it as today: the order's
 * own verdict, for one born carrying it (R-11), else what the settlement-time
 * verdict said, if anything has. A settlement raised by others reads the
 * operator's refusal, or that it awaits one. A refusal carries its codes.
 */
export function groundsWords(row: Pick<MediationRow, "kind" | "verdict" | "referral" | "record">): string {
  const verdict = row.verdict;
  if (row.kind === "issuance") {
    // R2a (stop 4 (a)): WHAT HELD AND THE VERSION, from the row — a row from before R2a reads as it did.
    if (row.referral !== null && row.record !== null) return referralRecordWords(row.referral, row.record);
    if (row.referral === "referred") return MEDIATE_WORDS.referred;
    if (row.referral === "cleared") return MEDIATE_WORDS.cleared;
    if (!verdict) return `${MEDIATE_WORDS.beforeW1} · not yet judged at settlement time`;
    if (verdict.action === "INVEST" && verdict.allowed) return `${MEDIATE_WORDS.beforeW1} · allowed at order time (level 1)`;
    return verdict.allowed
      ? `${MEDIATE_WORDS.beforeW1} · allowed at settlement time`
      : `${MEDIATE_WORDS.beforeW1} · refused at settlement time · ${verdictCodes(verdict)}`;
  }
  if (!verdict) return MEDIATE_WORDS.awaiting;
  return `${verdict.allowed ? "allowed" : "refused"} · ${verdictCodes(verdict)}`;
}

/**
 * WHO HAS THE CASE, in the queue's last column (W1): the decision, the hold in
 * force, the hold that expired — a marker, never an act — or nobody.
 */
export function holderWords(holder: CaseHolder): string {
  switch (holder.kind) {
    case "decided": {
      const decided = `decided: ${holder.act === "affirm" ? "affirmed" : "refused"} by ${holder.by}`;
      return holder.reasonCode === null ? `${decided} — ${PARTY_WORDS.grounds}` : `${decided} · ${reasonWords(holder.reasonCode)}`;
    }
    case "held":
      return `held by ${holder.by} until ${hhmm(holder.until)} UTC — ${holder.reasonCode === null ? PARTY_WORDS.reason : reasonWords(holder.reasonCode)}`;
    case "hold-expired":
      return `hold expired ${hhmm(holder.expiredAt)} UTC — ${holder.by}`;
    // R2a (stop 4 (c)): A CLEARED CASE NOBODY TOOK, the engine's affirmation landed — the rules decided it.
    case "rules":
      return `decided: ${REFERRAL_WORDS.byTheRules}`;
    case "not-held":
      return MEDIATE_WORDS.notHeld;
  }
}

/**
 * ONE ROW OF THE QUEUE (M-1), in one line: kind · state · parties · amount ·
 * grounds · age · who has it. An issuance's amount carries what the order
 * agreed, through the currency registry like every amount (iron rule 1).
 */
export function queueRowLine(row: MediationRow, now: Date): string {
  const parties = row.parties
    ? `from ${partyWords(row.parties.from)} to ${partyWords(row.parties.to)}` +
      (row.moreLegs > 0 ? ` and ${row.moreLegs} more leg${row.moreLegs === 1 ? "" : "s"}` : "")
    : MEDIATE_WORDS.partiesNotRead;
  const amount =
    row.tokens === null
      ? MEDIATE_WORDS.amountNotRead
      : row.consideration
        ? `${tokensWords(row.tokens)} · ${formatMoney({ amount: row.consideration.amountMinor, currency: assertCurrency(row.consideration.currency) })}`
        : tokensWords(row.tokens);
  return [row.kind, row.state, parties, amount, groundsWords(row), `age ${ageWords(row.raisedAt, now)}`, holderWords(row.holder)].join(" · ");
}

/** The case file's fixed words (SPEC-0005 C2, the charter's M-2; W1's sections). */
export const CASE_WORDS = {
  referralBeforeW1: "referral: none — the order was accepted before W1",
  referralExternal: "referral: none — raised by others",
  // THE SECOND RUN IS THE DECISION'S (addendum 3, #4): a hold judges nothing.
  notJudgedReferred: "settlement-time verdict: not yet judged — runs when a decision is made",
  noneYetYours: "decision: none yet — yours to make",
  // A CLEARED CASE, ITS ACT OPEN (chain chore 4, ruling 9.4): whose it is, and until when — the decision card's
  // last row, where the retired refusal `cleared` stood.
  clearedYours: "cleared by the engine — yours to take; the engine affirms it when both parties have affirmed, unless you act first",
  noneYet: "decision: none yet",
  noHolds: "holds: none",
  // WHAT COMPLETES IT, BY NAME (addendum 3, #3): the one control a decided case that owes offers.
  raiseOwed: `not yet raised — "complete the decision" raises it`,
  // NOTHING TO RAISE (addendum 4, #7): the settlement left pending first, so the control does not offer it.
  raiseNotOwed: "not raised — the settlement left pending without it",
  moneyOwed: `the money's return: owed — "complete the decision" returns it`,
  legsNotRead: "legs: not yet read back",
  noEvidence: "evidence: none yet",
  subscan: "open on subscan",
  // THE MEDIATOR'S VIEW OF THE ASSET'S EXCEPTIONS (A-6, W2 §4.10): this settlement's, every status — never a
  // party's (addendum 3 #8's rule: an exception's words carry job errors and the auditor's own).
  exceptions: "exceptions on this settlement",
  noExceptions: "exceptions on this settlement: none",
  exceptionsWithheld: "exceptions: not shown to a party",
  // R-21 (W2 §4.11): where the rules could not be read for the provisional line; the act is still offered.
  provisionalUnavailable: "provisional reading unavailable — the rules could not be read; the decision is unaffected",
  // THE ACTS' BUTTONS (W1), the act pages' since desk chore 8a (`actButton`).
  acts: { affirm: "Affirm", refuse: "Refuse", hold: "Hold" } satisfies Record<DecideInput["act"], string>,
} as const;

/**
 * WHAT THE ACT'S FORM COMES BACK TO (W1): every gate's refusal, in the
 * sentence `platform` refuses with — one definition — and the act's own
 * outcomes. The page reads `?msg=` against these keys and nothing else:
 * parsed, never indexed.
 */
export const ACT_MESSAGES = {
  ...DECIDE_REFUSALS,
  held: "held — a note for people: nothing moves on chain, and a second mediator sees who has it",
  affirmed: "decision recorded: affirmed — the mediator's affirmation is queued",
  refused: "decision recorded: refused — the mediator's refusal is queued, and the money's return posted",
  "money-owed": `decision recorded: refused — the money's return is owed; "complete the decision" returns it`,
  "raise-owed": `decision recorded — the mediator's act is not yet raised; "complete the decision" raises it`,
  // "COMPLETE THE DECISION" ANSWERS IN ITS OWN SENTENCE (addendum 3, #3).
  "completed-affirmation": "completed: the mediator's affirmation raised",
  "completed-refusal": "completed: the mediator's refusal raised",
  "completed-money": "completed: the money posted",
  "completed-refusal-money": "completed: the mediator's refusal raised · the money posted",
  // QUOTING NOTHING (addendum 4, #5): the decision's lines say what is owed and
  // why, under the latest attempt's own clock — so a reloaded stale link, or an
  // attempt whose event failed, misleads no one.
  "still-owed": "still owed — the decision's lines below say what and why",
  // R-42 (chain chore 3; addendum 1, G): a completion that wrote a decision's lost event says which, in the reader's
  // words — `?msg=` carries a key, never the event's type, which stays on the server (rule 19).
  "completed-decided": "completed: the decision's record written — nothing else was owed",
  "completed-returned": "completed: the order's return recorded — nothing else was owed",
  "completed-decided-returned": "completed: the decision's record written · the order's return recorded — nothing else was owed",
  "nothing-owed": "nothing is owed — the decision is complete",
  invalid: "the act was not understood — choose a reason and try again",
  failed: "the act could not be recorded — nothing was decided; try again",
  // A FAULT INSIDE "COMPLETE THE DECISION" (addendum 4, #6): the case IS decided,
  // so `failed`'s "nothing was decided" would be false of it.
  "complete-failed": "the completion could not be attempted — the decision stands; try again",
  // DESK CHORE 8c (§0.5; addendum 1, §B): THE OPERATOR'S REFUSAL LANDS ON THE CASE PAGE — its success, and a stale
  // form's answer, in the case page's one map. The brief's §3.9 sentence, new words (8a's banner read otherwise).
  settlement_refused: "settlement refused — the chain's rejection lands when the runner signs it",
  settlement_already_refused: "refusal already recorded — nothing was recorded twice; the chain's rejection lands when the runner signs it",
} as const;
export type ActMessage = keyof typeof ACT_MESSAGES;

/**
 * WHAT "COMPLETE THE DECISION" ANSWERS (W1 addendum 3, #3; R-42, chain chore
 * 3, addendum 1, G), in precedence: still owed; then what it completed — the
 * raise, the money, both; then the decision's lost events it wrote; then
 * nothing owed. Moved here from `actions.ts` so its table is a test (rule 4).
 */
export function completionMessage(done: Pick<CompleteResult, "act" | "completed" | "owed" | "wrote">): ActMessage {
  if (done.owed.raise || done.owed.money) return "still-owed";
  if (done.completed.raise && done.completed.money) return "completed-refusal-money";
  if (done.completed.raise) return done.act === "affirm" ? "completed-affirmation" : "completed-refusal";
  if (done.completed.money) return "completed-money";
  // R-42: THE LOST EVENTS IT WROTE, by name in the reader's words — after what it completed, before nothing.
  const decided = done.wrote.includes("SettlementDecided");
  const returned = done.wrote.includes("OrderReturned");
  if (decided && returned) return "completed-decided-returned";
  if (decided) return "completed-decided";
  if (returned) return "completed-returned";
  return "nothing-owed";
}

/** `?msg=` as one of the act's messages, or nothing — an own key, never one the prototype lends. */
export function actMessageOf(value: string | undefined): string | null {
  return value !== undefined && Object.hasOwn(ACT_MESSAGES, value) ? ACT_MESSAGES[value as ActMessage] : null;
}

/**
 * WHAT GOES BACK TO THE FORM THAT WAS FILLED (desk chore 8a, the order §3;
 * §0.3; desk chore 6's rule): the form's own terms — not understood, a reason
 * off the act's list, a note owed, the hours out of range — and a fault, the
 * act's or the completion's. Every success and every other gate's refusal is
 * the case page's. ONE LIST, read by `actOnCase` to decide where it answers
 * and by the act page to decide what it says.
 */
export const ACT_FORM_ANSWERS = ["invalid", "reason", "note", "hours", "failed", "complete-failed"] as const satisfies readonly ActMessage[];

/** `?msg=` as one of the act page's own answers, in its sentence — or nothing: the rest are the case page's. */
export function actFormAnswerOf(value: string | undefined): string | null {
  return value !== undefined && (ACT_FORM_ANSWERS as readonly string[]).includes(value) ? ACT_MESSAGES[value as ActMessage] : null;
}

/** A verdict as the case cites it: action · letter · reasons · ruleset. */
function verdictWords(verdict: CaseVerdict): string {
  const reasons = verdict.withheld ? PARTY_WORDS.reasons : verdict.reasons.length > 0 ? verdict.reasons.join(", ") : "none";
  const ruleset = verdict.rulesetVersion ? `ruleset ${verdict.rulesetVersion}` : "no ruleset";
  return `${verdict.action} · ${verdict.allowed ? "allowed" : "refused"} · reasons: ${reasons} · ${ruleset}`;
}

/** The chain's status byte in the operator's words (one home, `CHAIN_STATUS_WORDS`), without its "chain:" label. */
function chainStatusWords(status: number | null): string {
  if (status === null) return "none published yet";
  return (CHAIN_STATUS_WORDS[status] ?? `chain: ${status}`).replace(/^chain: /, "");
}

/** Whether the two verdicts drifted (charter §2): the reasons, the ruleset version, or both. */
function driftWords(file: CaseFile): string {
  // WITHHELD FROM A PARTY (addendum 4, #17): that the reasons changed is a fact about the grounds.
  if (file.party) return PARTY_WORDS.drift;
  if (file.kind === "external") return "drift: not applicable — raised by others, one verdict";
  if (!file.orderVerdict) return "drift: not assessable — no order-time verdict";
  // BORN UNDER THE ORDER'S OWN VERDICT (R-11): nothing will judge it at settlement time.
  if (!file.settlementVerdict && file.decision?.action === "INVEST") return "drift: not assessable — no settlement-time verdict";
  if (!file.settlementVerdict || !file.drift) return "drift: not assessable — no settlement-time verdict yet";
  const versions = `${file.orderVerdict.rulesetVersion ?? "none"} to ${file.settlementVerdict.rulesetVersion ?? "none"}`;
  if (file.drift.reasons && file.drift.ruleset) return `drift: the reasons and the ruleset changed, ${versions}`;
  if (file.drift.ruleset) return `drift: the ruleset changed, ${versions}`;
  if (file.drift.reasons) return "drift: the reasons changed";
  return "drift: none";
}

/** The case file as the panel prints it, top to bottom. */
/** The requirement as it spoke for the case, in one line (W1). */
function referralWords(referral: CaseReferral): string {
  if (referral.kind === "before-w1") return CASE_WORDS.referralBeforeW1;
  if (referral.kind === "external") return CASE_WORDS.referralExternal;
  const requirement = referral.requirement;
  if (referral.record) {
    // R2a (stop 4 (b)): THE ROW'S OWN WORDS — and the issuer's pin kept WHEREVER THE OFFERING'S REQUIREMENT IS AMONG THE
    // ROW'S CAUSES (R2b, R2a's walk (i)): at level 1, and the floor at levels 0, 2 and 3 alike — never only under level 1.
    const line = referralRecordWords(referral.kind, referral.record);
    const pin = referral.record.grounds.includes("offering") && requirement.kind !== "before-w1" ? requirement.pin : null;
    return pin ? `${line} — pinned at publication by ${pin.by} (issuer), ${clock(pin.at)}` : line;
  }
  if (requirement.kind === "before-w1") return `cleared: ${referral.offering} does not require a mediator (before W1)`;
  const pinned = requirement.pin ? ` — pinned at publication by ${requirement.pin.by} (issuer), ${clock(requirement.pin.at)}` : "";
  return referral.kind === "referred"
    ? `referred: ${referral.offering} requires a mediator — "${requirement.reason}"${pinned}`
    : `cleared: ${referral.offering} does not require a mediator — "${requirement.reason}"${pinned}`;
}

/** One hold, as it stands — for a party, without its reason or its note (addendum 3, #8). */
function holdWords(hold: CaseHold): string {
  if (hold.reasonCode === null) {
    return `hold by ${hold.by} (mediator) · ${clock(hold.from)} – ${clock(hold.until)} · ${hold.status} — ${PARTY_WORDS.reason}`;
  }
  const note = hold.note ? ` · "${hold.note}"` : "";
  return `hold by ${hold.by} (mediator) · ${reasonWords(hold.reasonCode)}${note} · ${clock(hold.from)} – ${clock(hold.until)} · ${holdStatusWords(hold)}`;
}

/** A hold's status in words — the fourth, W2's, with the decision's clock (§4.12). */
function holdStatusWords(hold: CaseHold): string {
  return hold.status === "ended" && hold.endedAt ? `ended by the decision, ${hhmm(hold.endedAt)} UTC` : hold.status;
}

/** What an exception on a case says, as facts: the derived kinds' detail, a lost event's; a finding's is its note. */
function caseExceptionDetail(x: CaseException): string | null {
  switch (x.detail.kind) {
    case "coverage":
      return "settled without a recorded decision";
    case "revert":
      return `refusal without a completed revert — ${x.detail.side}`;
    case "evidence":
      return `evidence missing: ${x.detail.step}`;
    case "event":
      return `${x.detail.eventType} not recorded for ${x.detail.of} ${x.detail.id}`;
    case "supply":
    case "finding":
      return null;
  }
}

/**
 * ONE EXCEPTION ON A CASE (W2 §4.10; the brief's click 3): kind · status ·
 * its detail · and, where the auditor has acted, the latest act by whom and
 * when — "recorded" for a finding's own first row, else the status it set,
 * an open after another being a reopening — and why.
 */
function caseExceptionLine(x: CaseException): string {
  const detail = caseExceptionDetail(x);
  const acted = x.act && x.by && x.at ? ` · ${x.act} by ${x.by} (auditor), ${clock(x.at)} — "${x.note ?? ""}"` : "";
  return `${x.kind} · ${x.status}${detail ? ` · ${detail}` : ""}${acted}`;
}

/** The case file's exceptions section, as lines: the party's sentence, none, or the heading and one line each. */
function caseExceptionLines(file: CaseFile): string[] {
  if (file.exceptions === "withheld") return [CASE_WORDS.exceptionsWithheld];
  if (file.exceptions.length === 0) return [CASE_WORDS.noExceptions];
  return [CASE_WORDS.exceptions, ...file.exceptions.map(caseExceptionLine)];
}

/** R-21's provisional line (W2 §4.11) — the rules' answer now, said as recorded nowhere; or why there is none. */
function provisionalLine(provisional: NonNullable<CaseFile["provisional"]>): string {
  if ("unavailable" in provisional) return CASE_WORDS.provisionalUnavailable;
  const reasons = provisional.reasons.length > 0 ? provisional.reasons.join(", ") : "none";
  return `if decided now, the rules would say: SETTLE · ${provisional.allowed ? "allowed" : "refused"} · reasons: ${reasons} · ruleset ${provisional.rulesetVersion} — provisional: recorded nowhere; the run that binds is made at the decision`;
}

/**
 * THE MEDIATE JOB, BY ITS REFERENCE (addendum 2): the live row read as the job
 * — queued · running · signed at block N — with an earlier failure beside it;
 * no live row, the newest failure; no row at all, the raise owed — or, where
 * the settlement left pending without it, not raised (addendum 4, #7: these
 * words follow `owedBy`, so the control is never named where it raises nothing).
 */
function jobWords(decision: CaseDecision): string {
  const { job, history } = decision.job;
  const earlier = (row: { lastError: string | null } | undefined) =>
    row ? ` (an earlier attempt failed: ${quoteOf(row.lastError ?? "")})` : "";
  if (job) {
    const state = job.state === "done" ? (decision.signedAtBlock !== null ? `signed at block ${decision.signedAtBlock.toString()}` : "signed") : job.state;
    return `${state}${earlier(history[0])}`;
  }
  const [last, ...rest] = history;
  if (last) return `failed after ${last.attempts} attempt${plural(last.attempts)}: ${quoteOf(last.lastError ?? "")}${earlier(rest[0])}`;
  return decision.owes.raise ? CASE_WORDS.raiseOwed : CASE_WORDS.raiseNotOwed;
}

/**
 * THE LATEST "COMPLETE THE DECISION", UNDER ITS OWN CLOCK (addendum 4, #5):
 * while it owed something, when and why; once one owed nothing, when that
 * first was — a later press finding nothing owed does not move it.
 */
function completionLine(completion: NonNullable<CaseFile["completion"]>): string {
  if (completion.owed.raise || completion.owed.money) {
    return `last attempt ${clock(completion.at)} — ${boundedLine(completion.why ?? "still owed")}`;
  }
  return `completed ${clock(completion.completedAt ?? completion.at)}`;
}

/**
 * A decision, what it still owes, and the latest attempt to complete it — the decision section's lines (W1). A
 * person's names them and their seat's role, *(mediator)*, and quotes their note; THE AGENT'S (R2b; the brief's drawing
 * 4) names *the agent ⟨name⟩* — no seat stands behind it — and its note is the rules' codes, in brackets after the
 * rules' words: *refused by the agent rules-mirror v1 · the rules refused at settlement time (⟨codes⟩)*.
 */
function decisionLines(decision: CaseDecision, completion: CaseFile["completion"]): string[] {
  const verb = decision.act === "affirm" ? "affirmed" : "refused";
  const note = decision.note ? (decision.byAgent ? ` (${decision.note})` : ` · "${decision.note}"`) : "";
  const by = decision.byAgent ? decision.by : `${decision.by} (mediator)`;
  const lines = [
    decision.reasonCode === null
      ? PARTY_WORDS.decision
      : `decision recorded: ${verb} by ${by} · ${reasonWords(decision.reasonCode)}${note} · ${clock(decision.decidedAt)} · verdict ${decision.verdictId}`,
    `the mediator's ${decision.act === "affirm" ? "affirmation" : "refusal"}: ${jobWords(decision)}`,
  ];
  if (decision.money) {
    lines.push(decision.money.state === "posted" ? `the money's return: posted — ${decision.money.reference}` : CASE_WORDS.moneyOwed);
  }
  if (completion) lines.push(completionLine(completion));
  return lines;
}

/** The roles in the order the pills and the lines read: issuer · mediator · auditor. */
const ROLE_ORDER: readonly SeatRole[] = ["issuer", "mediator", "auditor"];

/** A card's second line: issuer of record · instrument · supply N · tokenised or not. */
export function cardLine(card: DeskCard): string {
  const chain = card.chain
    ? `${CARD_WORDS.chainAsset} #${card.chain.onChainAssetId} · ${card.chain.code}`
    : CARD_WORDS.notYetTokenised;
  return `${card.issuerOfRecord} · ${card.instrument} · ${CARD_WORDS.supply} ${card.supply} · ${chain}`;
}


/** Why a ghost is one, in the reader's words — the issuer's tabs, the operator's, a seat's (desk chore 4). */
const GHOST_WORDS: Record<GhostReason, string> = {
  "issuer-or-admin": ASSET_WORDS.issuerOrAdmin,
  "issuer-auditor-or-admin": ASSET_WORDS.issuerAuditorOrAdmin,
  "owner-mediator-or-auditor": ASSET_WORDS.ownerMediatorOrAuditor,
  "no-seat": ASSET_WORDS.noSeat,
};

/** A ghost tab's label: the tab, then why it is not live. */
export function ghostLabel(tab: AssetTab): string {
  return tab.reason === null ? ASSET_WORDS.tabs[tab.id] : `${ASSET_WORDS.tabs[tab.id]} · ${GHOST_WORDS[tab.reason]}`;
}

/**
 * THE ASSET'S DENOMINATION (desk chore 4, addendum 3) — a term of the
 * instrument, since every offering of the asset prices in it (ADR-0012
 * invariant 4): its code, its symbol as `currencyLabel` gives it, as the
 * issuance page's asset row printed them, and why it matters. The asset
 * form's sentence, which states the default before an asset exists; the
 * Overview states the asset's own in the Terms card (`denominatedCell`, desk
 * chore 7), whose key says why it matters.
 */
export function denominationLine(currency: string): string {
  return `Denominated in ${currency} (${currencyLabel(currency)}) — ${ASSET_WORDS.denominated}`;
}

/** Beneath the Orders tab when an offering had more orders than one page holds: the list is not all there is. */
export function ordersCutLine(pageSize: number): string {
  return `Showing each offering's ${pageSize} most recent orders; more exist.`;
}

// ─── DESK CHORE 5 — the tables' sentences: the tabs, the requirement, the offering's page, the rows ───

/** AN ORDER'S OWN WORDS, ITS TITLE (a row the brief did not give, §11): `100 tokens · 9 Oct 2026` — the order's page. */
export function orderTitle(order: { tokens: bigint; createdAt: Date }): string {
  return `${tokensWords(order.tokens)} · ${day(order.createdAt)}`;
}

/** A stored day — a `date` column's `YYYY-MM-DD` — as the instant it names, UTC midnight; anything else refuses. */
function storedDay(value: string): Date {
  const at = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(at.getTime())) throw new RangeError(`not a stored day: ${value}`);
  return at;
}

/** AN ATTESTATION'S PERIOD (a row the brief did not give, §11): its two stored days in the body's day, `1 Oct 2026 – 25 Oct 2026` — the Audit tab's attestation line. */
export function attestationPeriod(from: string, to: string): string {
  return `${day(storedDay(from))} – ${day(storedDay(to))}`;
}

/** BENEATH AN OFFERING'S ORDERS WHEN ITS PAGE WAS CUT (§11): the offering page's own sentence, moved here — the offering's page. */
export function offeringOrdersCutLine(pageSize: number): string {
  return `Showing the ${num(pageSize)} most recent orders for this offering.`;
}

/**
 * A LIVE TAB'S LABEL (desk chore 5, §3.7; §6.3): its name, and — where it
 * opens a list — the count of what it opens, a zero told too: `Offerings · 2`,
 * `Orders · 0`, `Overview`. A ghost's label is `ghostLabel`'s, with no count.
 * The asset page.
 */
export function tabLabel(id: AssetTabId, count: number | null): string {
  return count === null ? ASSET_WORDS.tabs[id] : `${ASSET_WORDS.tabs[id]} · ${num(count)}`;
}

/** Who pinned a requirement and when — `pinned at publication by Martin H., 6 Oct 2026, 08:52 UTC` — or that it was pinned, where no event names who. */
function pinnedWords(pin: RequirementPin | null): string {
  return pin ? `pinned at publication by ${pin.by}, ${clock(pin.at)}` : "pinned at publication";
}

/**
 * THE OFFERINGS TAB'S MEDIATOR CELL (desk chore 5, §3.5): an offering's
 * mediator requirement as published (SPEC-0005 W1) WITHOUT ITS REASON —
 * summary first, the reason on the offering's page (`requirementLine`).
 * Required, pinned by whom and when; not required; not required (before W1),
 * for an offering that stated none; *—* for a draft, whose requirement is
 * chosen when it publishes. The Offerings tab.
 */
export function mediatorCell(requirement: OfferingRequirement | null): string {
  if (requirement === null) return "—";
  if (requirement.kind === "before-w1") return "not required (before W1)";
  if (requirement.kind === "not-required") return "not required";
  return `required — ${pinnedWords(requirement.pin)}`;
}

/**
 * THE REQUIREMENT WITH ITS REASON (desk chore 5, §3.6): the Terms card's
 * mediator row — the issuer's words in quotes, and for a required one who
 * pinned it and when; not required (before W1) for an offering that stated
 * none; *—* for a draft (a row the brief did not give, §11). The offering's
 * page, where the reason lives once the Offerings row has let it go.
 */
export function requirementLine(requirement: OfferingRequirement | null): string {
  if (requirement === null) return "—";
  if (requirement.kind === "before-w1") return "not required (before W1)";
  if (requirement.kind === "not-required") return `not required — "${requirement.reason}"`;
  return `required — "${requirement.reason}" · ${pinnedWords(requirement.pin)}`;
}

/** THE PRICE PER TOKEN (desk chore 5, §3.6): `£1.50 per token`, through the ledger's formatter — the offering's page. */
export function pricePerToken(offering: { pricePerTokenMinor: bigint; currency: string }): string {
  return `${formatMoney({ amount: offering.pricePerTokenMinor, currency: assertCurrency(offering.currency) })} per token`;
}

/** THE OFFERING'S FACTS LINE (desk chore 5, §3.6): `an offering of ⟨the asset⟩ on ⟨the marketplace⟩` — beneath its name, the offering's page. */
export function offeringMeta(offering: { marketplace: string }, assetName: string): string {
  return `an offering of ${assetName} on ${offering.marketplace}`;
}

/** THE PUBLISH PAGE'S HEADING (desk chore 5, §3.5): `Publish ⟨the offering's name⟩` — the publish page. */
export function publishTitle(offeringName: string): string {
  return `${TABLE_WORDS.publish} ${offeringName}`;
}

/** THE OFFERING PAGE'S ORDERS ASIDE (desk chore 5, §3.6): `newest first · 4`, the orders the table shows — the offering's page. */
export function ordersAside(shown: number): string {
  return `newest first · ${num(shown)}`;
}

/**
 * AN OFFERING'S ROW ON THE OFFERINGS TAB (§3.5): status · offering · marketplace
 * · price · tokens · ruleset · mediator · the draft's *Publish* — the Offerings tab.
 */
export function offeringCells(offering: AssetOffering, links: { href: string; publishHref: string | null }): Cell[] {
  const draft = offering.status === "draft";
  return [
    { pill: offering.status },
    // A DRAFT'S NAME IS NO LINK: it has no orders, so its page would be empty.
    draft ? offering.name : { text: offering.name, href: links.href },
    offering.marketplace,
    // THE PRICE THROUGH THE LEDGER'S FORMATTER (ADR-0011): the currency the column's, the scale the registry's.
    formatMoney({ amount: offering.pricePerTokenMinor, currency: assertCurrency(offering.currency) }),
    num(offering.tokensOffered),
    // A DRAFT PINS NOTHING YET — its pin is the publication's, whatever the column holds before it.
    draft ? "—" : (offering.rulesetVersion ?? "—"),
    mediatorCell(offering.requirement),
    // THE ACT IS A PAGE OF ITS OWN (the charter's §2a rule 2) — a holder of the operator's, on a draft; empty otherwise.
    draft && links.publishHref ? { text: TABLE_WORDS.publish, href: links.publishHref } : "",
  ];
}

/** AN ORDER'S ROW ON THE ORDERS TAB (§3.7): placed · offering · investor · tokens · amount · status — the Orders tab. */
export function orderCells(
  order: OperatorOrder & { offeringName: string },
  links: { offeringHref: string; evidenceHref: string },
): Cell[] {
  return [
    // THE ORDER'S OWN PAGE IS ONE STEP AWAY (addendum 2 §1; the charter's §2a rule 1): the Placed day is its link.
    { text: day(order.createdAt), href: links.evidenceHref },
    { text: order.offeringName, href: links.offeringHref },
    order.investorEmail,
    num(order.tokens),
    // WHAT THE ORDER CAME TO, through the ledger's formatter (iron rule 1).
    formatMoney({ amount: order.amountMinor, currency: assertCurrency(order.currency) }),
    { pill: order.status },
  ];
}

/** AN ORDER'S ROW ON ITS OFFERING'S PAGE (§3.6): placed · investor · tokens · amount · status — the offering's page. */
export function offeringOrderCells(order: OperatorOrder, links: { evidenceHref: string }): Cell[] {
  return [
    // THE ORDER'S OWN PAGE, ONE STEP AWAY (addendum 2 §1): the Placed day is its link.
    { text: day(order.createdAt), href: links.evidenceHref },
    order.investorEmail,
    num(order.tokens),
    formatMoney({ amount: order.amountMinor, currency: assertCurrency(order.currency) }),
    { pill: order.status },
  ];
}

/**
 * THE PROFILE BLOCK'S ROLE HERE (desk chore 3, §4): *owner* or *admin* from
 * the membership; otherwise the seat roles the cards carry, once each, in the
 * pills' order; and for a member who holds no seat, the membership's own word.
 */
export function profileRole(membership: MembershipRole | null, cards: readonly Pick<DeskCard, "roles">[]): string {
  if (membership === "owner" || membership === "admin") return membership;
  const held = ROLE_ORDER.filter((role) => cards.some((card) => card.roles.includes(role)));
  return held.length > 0 ? held.join(" · ") : (membership ?? "");
}

/** A chooser row's line: the membership, then the seats by role — or "no seat". */
export function standingLine(operator: OperatorStanding): string {
  const parts: string[] = [];
  if (operator.membership) parts.push(operator.membership);
  const held = ROLE_ORDER.filter((role) => operator.seats[role] > 0).map(
    (role) => `${role} on ${operator.seats[role]}`,
  );
  parts.push(...(held.length > 0 ? held : [CHOOSER_WORDS.noSeat]));
  return parts.join(" · ");
}

/* ------------------------------------------------------------------ */
/* The Audit tab (SPEC-0005 C3)                                         */
/* ------------------------------------------------------------------ */

/** The six steps a settlement's evidence names (C3) — the card's row, and the file's line after its key. */
const SIX_STEPS = "create · sender · receiver · mediator · claim · counter";

/**
 * THE AUDIT TAB'S WORDS (SPEC-0005 C3, with W2's hands) — the brief's where
 * it gives them ("as at block N — the projection's cursor, T ago", "the
 * three agree" made four, "not yet read back", "settled without a recorded
 * decision", "refusal without a completed revert", "evidence missing:
 * ⟨step⟩", and W2's: "none raised by the checks · none recorded", "no
 * attestation yet — the diff begins with the first", "attestations: none
 * yet", the exception's line, the attestation's line, the diff's), the
 * order's §4.14 where the brief left them, and the Builder's where neither
 * did — said in the PR. Codes and figures, never the investor's words: this
 * is the auditor's surface.
 */
export const AUDIT_WORDS = {
  notTokenised: "Not tokenised — nothing on chain to audit.",
  capTable: "Cap table",
  supply: "Supply check",
  coverage: "Verdict coverage",
  evidence: "Evidence completeness",
  // THE DIFF'S TWO WORDS WHERE IT COMPARES NOTHING (W2 §4.9; addendum 1, ruling 14).
  noAttestation: "no attestation yet — the diff begins with the first",
  diffAtCursorOnly: "diff: shown at the cursor only",
  noCursor: "the projection's cursor is not recorded yet — there is no block to read the register at",
  checksWhole: "the checks below read the register whole — no cursor is recorded",
  noSettled: "none settled yet",
  noRefusals: "refusals: none, no revert owed",
  sixSteps: `the six steps: ${SIX_STEPS}`,
  nothingMissing: "Nothing missing.",
  // THE FLOOR (W3 §4.10; R-24): a step the domain state expects and the legs do not yet imply.
  notShownYet: "the chain has not shown it yet",
  // THE AUDITOR'S HANDS (W2 §4.13): the list, the keys no longer raised — and the act pages' fields (desk chore 8b).
  noExceptions: "none raised by the checks · none recorded",
  noLongerRaised: "no longer raised by the checks",
  subject: "subject",
  theAsset: "the asset",
  detail: "a detail in your words",
  note: "a note — required",
  from: "from",
  to: "to",
  finding: "a finding — \"no findings\" is one",
  file: "file",
} as const;

/** One section of the tab: a heading and its lines, top to bottom. */
export interface AuditSection {
  heading: string;
  lines: string[];
}

/**
 * The cap table and the four checks as lines, made on the server (rule 19) —
 * the attestation file's sections (`auditFileSections`). Since desk chore 8b
 * the tab draws cards from the same facts, and its exceptions and attestations
 * are tables: the lines' exceptions block went with the tab's forms.
 */
export interface AuditLines {
  /** The cap table and the four checks, top to bottom. */
  sections: AuditSection[];
}

/** `1` → "", else "s". */
const plural = (n: number | bigint) => (n === 1 || n === 1n ? "" : "s");

/**
 * The acts each status admits (W2 §4.13): open → explain, close; explained → close, reopen; closed → reopen.
 * THE ONE LIST (desk chore 8b, §0.3): the Exceptions table draws its links from it and the act pages' gate reads it.
 */
export const ACTS_BY_STATUS: { readonly [S in ExceptionStatus]: readonly ExceptionActName[] } = {
  // DERIVED, NOT KEPT (R-45, chain chore 3): the platform's admitted changes, each as the act that sets it.
  open: ADMITTED_STATUS_CHANGES.open.map(actSetting),
  explained: ADMITTED_STATUS_CHANGES.explained.map(actSetting),
  closed: ADMITTED_STATUS_CHANGES.closed.map(actSetting),
};

/** A count of tokens at the asset's exponent, signed where it can fall below zero (I-13). */
const tokenFigure = (decimals: number) => (amount: bigint) =>
  amount < 0n ? `−${formatTokenAmount(-amount, decimals)}` : formatTokenAmount(amount, decimals);

/** The refusals in a phrase, by what became of their reverts — the tab's and the attestation's, one definition. */
function refusalsPhrase(reverts: readonly AuditRefusalRow["revert"][]): string {
  const count = (state: AuditRefusalRow["revert"]) => reverts.filter((revert) => revert === state).length;
  return [
    count("completed") > 0 ? `${count("completed")} revert${plural(count("completed"))} completed` : null,
    count("in-progress") > 0 ? `${count("in-progress")} in progress` : null,
    count("not-owed") > 0 ? `${count("not-owed")} owed none` : null,
    count("not-completed") > 0 ? `${count("not-completed")} not` : null,
  ]
    .filter((part) => part !== null)
    .join(", ");
}

/** Verdict coverage's count — "6 settled · 6 carry the decision that signed them" — the tab's and the attestation's. */
const coveragePhrase = (settled: number, covered: number) =>
  `${settled} settled · ${covered} ${covered === 1 ? "carries" : "carry"} the decision that signed ${covered === 1 ? "it" : "them"}`;

/**
 * THE AUDIT'S FACTS, MADE ONCE (desk chore 8b; rule 9): what the file's lines
 * and the tab's cards both say — lifted out of `auditLinesFor` so the two read
 * one maker. Each is the line's own words, unchanged; the file does not move.
 */

/** A settlement by its reference's short form, or that none is recorded yet. */
const auditRef = (settlementRef: string | null) => (settlementRef ? truncate(settlementRef) : "reference not yet recorded");

/** A stored `YYYY-MM-DD` of an instant, UTC — a date input's value. */
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** A holder as the audit names it: by name, or by key where the platform cannot name it — the Holders tab's too (desk chore 9). */
const holderName = (h: Pick<AuditHolder, "accountKey" | "party">) => (h.party.kind === "unknown" ? `a holder known only by key ${truncate(h.accountKey)}` : h.party.name);

/**
 * A BLOCK AS EACH READER SPELLS IT (desk chore 8c, §3.5; ruling 6.6): the card
 * through `num`'s separators, as every aside has them; the attestation file
 * in its own spelling, a record whose format is its own (`String`). The
 * sentences below take it, so one function has two callers (rule 9) —
 * `sinceWords`' formatter the precedent.
 */
type BlockSpelling = (block: bigint) => string;

/** WHERE THE CHECKS ARE (C3; addendum 1, A1): at the cursor's block, or the register whole where none is recorded — the tree's two spellings. */
function checksAtWords(cursor: { block: bigint } | null, block: BlockSpelling): string {
  return cursor
    ? `the checks below are at the cursor, block ${block(cursor.block)} — a settlement's state is current, not historical`
    : AUDIT_WORDS.checksWhole;
}

/** A block asked above the cursor, refused in the projection's words (C3). */
function capRefusalWords(requested: bigint, cursor: { block: bigint }, block: BlockSpelling): string {
  return `block ${block(requested)} is above the projection's cursor, block ${block(cursor.block)} — the projection cannot answer past what it has read`;
}

/** THE DECISION A SETTLED SETTLEMENT CARRIES, NAMED FOR WHAT IT WAS (C3; W1) — or which conjunct of coverage it lacks. */
function coverageDecision(row: AuditCoverageRow): string {
  const decision = row.decision;
  if (row.covered && decision) {
    if (row.kind === "settlement-time") return `judged at settlement time (${decision.action} · allowed, the operator's recovery)`;
    if (row.kind === "level-1") return `level 1 — affirmed against the order-time verdict (${decision.action} · allowed)`;
    // A PERSON'S DECISION, NAMED FOR WHAT IT WAS (W1).
    if (row.kind === "person") return `decided by ${row.decidedBy} (${decision.action} · allowed) — ${row.offering} requires a mediator`;
    // THE AGENT'S (R2b), named for what it was: *decided by the agent rules-mirror v1 (⟨action⟩ · allowed)*.
    if (row.kind === "agent") return `decided by ${row.decidedBy} (${decision.action} · allowed)`;
    return `decided under ${decision.action} · allowed`;
  }
  if (!decision) return "settled without a recorded decision";
  return decision.allowed ? "settled without the mediator's affirmation recorded" : `settled against a refusal (${decision.action} · refused)`;
}

/**
 * THE DECISION CELL, STACKED (desk chore 8c, §3.5; ruling 6.6; addendum 1, A3):
 * `coverageDecision`'s one sentence cut at its own joints — who and the verdict
 * first, the action and the reason beneath, muted; nothing new said. An
 * uncovered row keeps its sentence on one line, amber. The file keeps
 * `coverageDecision`.
 */
export function coverageDecisionCell(row: AuditCoverageRow): StackedCell | ToneLine {
  const decision = row.decision;
  if (row.covered && decision) {
    if (row.kind === "settlement-time") return { lines: ["at settlement time · allowed"], beneath: [`${decision.action} — the operator's recovery`] };
    if (row.kind === "level-1") return { lines: ["level 1 · allowed"], beneath: [`${decision.action} — affirmed against the order-time verdict`] };
    if (row.kind === "person") return { lines: [`${row.decidedBy} · allowed`], beneath: [`${decision.action} — ${row.offering} requires a mediator`] };
    if (row.kind === "agent") return { lines: [`${row.decidedBy} · allowed`], beneath: [decision.action] };
    return { lines: ["allowed"], beneath: [decision.action] };
  }
  // UNCOVERED (A3): the file's own sentence, one line, amber — the rows that make the card's aside amber.
  return { text: coverageDecision(row), tone: "amber" };
}

/** An absent side of a refusal — no party of ours on it (desk chore 8c, §3.5): muted, never an empty cell. */
export const NOTHING_OF_OURS = "nothing of ours";

/** A refusal that owed no revert: nothing of ours was affirmed (ruling 36). */
const NO_REVERT_OWED = "no revert owed — nothing of ours was affirmed";

/** ONE SIDE'S REVERT (addendum 2, ruling 3), without its side's name — the refusals table's cell (A5); the file's line names the side first. */
function revertSideWords(x: AuditRevertSide): string {
  return x.revert === "completed"
    ? "revert completed"
    : x.revert === "in-progress"
      ? `revert in progress — ${failedJob(x.job)}`
      : `revert not completed — ${failedJob(x.job)}`;
}

/** An evidence gap's line: the settlement and the step — and the floor's sentence where the chain has not shown it yet (W3; R-24). */
function evidenceGapWords(row: AuditEvidenceRow, step: string): string {
  return `${auditRef(row.settlementRef)} · missing ${step}${row.ahead?.includes(step) ? ` — ${AUDIT_WORDS.notShownYet}` : ""}`;
}

/** The exceptions by status (W2 §4.13): none raised and none recorded, or each status's count, open first. */
function exceptionsSummary(exceptions: readonly AuditException[]): string {
  if (exceptions.length === 0) return AUDIT_WORDS.noExceptions;
  const counted = (status: ExceptionStatus) => exceptions.filter((x) => x.status === status).length;
  return [
    counted("open") === 0 ? "none open" : `${counted("open")} open`,
    ...(counted("explained") > 0 ? [`${counted("explained")} explained`] : []),
    ...(counted("closed") > 0 ? [`${counted("closed")} closed`] : []),
  ].join(" · ");
}

/** WHO ACTED LAST, AND WHY (W2 §4.14) — a finding's recording carries no note of its own: its note is its detail. Null where nobody has. */
function latestWords(x: AuditException): string | null {
  const last = latestOf(x.history);
  if (!x.latest || !last) return null;
  const act = exceptionActOf(last);
  return `${act} by ${x.latest.by} (auditor) · ${clock(x.latest.at)}${act === "recorded" ? "" : ` — "${x.latest.note}"`}`;
}

/** A row on a key the checks no longer raise (W2 §4.4), in its line. */
const historyLine = (row: ExceptionRow) => `${row.key} · ${row.status} by ${row.by} · ${clock(row.at)} — "${row.note}" · ${AUDIT_WORDS.noLongerRaised}`;

/**
 * AN EXCEPTION'S FACTS (W2 §4.14): its detail, its subject in a line, and its
 * subject stacked — the tokens over the reference, a holder over its key —
 * for the table, the act page's record and the file's line, one maker.
 */
function auditFacts(view: TokenisedAudit) {
  const fmt = tokenFigure(view.decimals);
  const tokens = (amount: bigint) => `${fmt(amount)} token${plural(amount)}`;
  const coverageOf = new Map(view.coverage.rows.map((row) => [row.settlementId, row]));
  const tokensOf = new Map(view.subjects.settlements.map((s) => [s.id, s.tokens]));
  const detail = (x: AuditException): string => {
    const d = x.detail;
    switch (d.kind) {
      case "supply": {
        const f = d.figures;
        if (d.disagreement === "readback-missing") return "chain-reported not yet read back";
        if (d.disagreement === "declared-vs-chain") {
          const gap = f.declared - (f.chainReported ?? 0n);
          return `declared ${fmt(f.declared)} · chain-reported ${fmt(f.chainReported ?? 0n)} — they differ by ${fmt(gap < 0n ? -gap : gap)}`;
        }
        if (d.disagreement === "positions-vs-settled") {
          return f.inPositions < f.settled
            ? `settled ${fmt(f.settled)} · in positions ${fmt(f.inPositions)} — the register is short of the settlements by ${fmt(f.settled - f.inPositions)}`
            : `settled ${fmt(f.settled)} · in positions ${fmt(f.inPositions)} — the register exceeds the settlements by ${fmt(f.inPositions - f.settled)}`;
        }
        return `in positions ${fmt(f.inPositions)} · declared ${fmt(f.declared)} — positions exceed the declared supply by ${fmt(f.inPositions - f.declared)}`;
      }
      case "coverage": {
        const row = x.settlementId ? coverageOf.get(x.settlementId) : undefined;
        return row ? coverageDecision(row) : "settled without a recorded decision";
      }
      case "revert":
        return `refusal without a completed revert — ${d.side}: ${failedJob(d.job)}`;
      case "evidence":
        return `evidence missing: ${d.step}`;
      // W2 §4.14: a lost event says what was not recorded, for what; a finding's words are its recording row's.
      case "event":
        return `${d.eventType} not recorded for ${d.of} ${d.id}`;
      case "finding":
        return `"${x.history[0]?.note ?? ""}"`;
    }
  };
  // THE SUBJECT (§4.14): a settlement by its tokens and reference, a holder by key, or the asset.
  const subject = (x: Pick<AuditException, "settlementId" | "settlementRef" | "accountKey">): string => {
    if (x.settlementId) {
      const of = tokensOf.get(x.settlementId);
      return of === undefined ? auditRef(x.settlementRef) : `${tokens(of)} · ${auditRef(x.settlementRef)}`;
    }
    return x.accountKey ? `holder ${truncate(x.accountKey)}` : AUDIT_WORDS.theAsset;
  };
  // STACKED (desk chore 8b, A3): what the subject is, and beneath it what names it.
  const subjectStacked = (x: AuditException): StackedCell => {
    if (x.settlementId) {
      const of = tokensOf.get(x.settlementId);
      return of === undefined ? { lines: [auditRef(x.settlementRef)], beneath: [] } : { lines: [tokens(of)], beneath: [auditRef(x.settlementRef)] };
    }
    return x.accountKey ? { lines: ["holder"], beneath: [truncate(x.accountKey)] } : { lines: [AUDIT_WORDS.theAsset], beneath: [] };
  };
  return { detail, subject, subjectStacked };
}

/**
 * THE AUDIT TAB, IN LINES — in the brief's order: the cap table at its block
 * with the diff's line, then the four checks at the cursor (the supply check,
 * verdict coverage with the refusals, evidence completeness), then the
 * exceptions, newest first, with the acts each one's status admits. Every
 * count through the one formatter at the asset's exponent (I-13), a figure
 * that can fall below zero signed rather than refused.
 */
export function auditLines(view: AuditView, now: Date): AuditLines {
  return auditLinesFor(view, now, true);
}

/**
 * THE ATTESTATION FILE'S SECTIONS (SPEC-0005 W2 §4.8): the cap table and the
 * four checks, as the tab prints them — WITHOUT the diff's line, which is a
 * comparison and no part of the statement. The tab's exception list is no
 * section: the file prints the exceptions in scope. The same function the
 * tab's words come from, so the file says what the tab said.
 */
export function auditFileSections(view: AuditView, now: Date): AuditSection[] {
  return auditLinesFor(view, now, false).sections;
}

function auditLinesFor(view: AuditView, now: Date, withDiff: boolean): AuditLines {
  if (!view.tokenised) return { sections: [{ heading: AUDIT_WORDS.capTable, lines: [AUDIT_WORDS.notTokenised] }] };

  const fmt = tokenFigure(view.decimals);
  const tokens = (amount: bigint) => `${fmt(amount)} token${plural(amount)}`;
  const ref = auditRef;
  const cursor = view.cursor;
  // THE FILE'S SPELLING (desk chore 8c, §3.5): the attestation keeps its own; the card's separators are the card's.
  const checksAt = checksAtWords(cursor, String);

  // THE CAP TABLE, at its block.
  const cap: string[] = [];
  const table = view.capTable;
  if (table.kind === "refused") {
    cap.push(
      table.reason === "above-cursor" && cursor ? capRefusalWords(table.requested, cursor, String) : AUDIT_WORDS.noCursor,
      checksAt,
    );
  } else {
    cap.push(
      table.basis === "cursor" && cursor
        ? `as at block ${table.block.toString()} — the projection's cursor, ${ageWords(cursor.at, now)} ago`
        : `as at block ${table.block.toString()} — chosen`,
      checksAt,
    );
    const holder = (h: AuditHolder) => `${holderName(h)} · ${fmt(h.tokens)}`;
    if (table.holders.length === 0) {
      cap.push(`no holders yet — ${fmt(table.unissued)} unissued`);
    } else {
      if (table.holders.length === 1) cap.push(`one holder — ${holder(table.holders[0]!)}`);
      else cap.push(`${table.holders.length} holders`, ...table.holders.map(holder));
      cap.push(`unissued ${fmt(table.unissued)} of ${fmt(view.supply.declared)} — with ${view.issuer}`);
    }
    // THE DIFF (A-2, W2 §4.9): against what the last attestation signed — and
    // at the cursor's view only, a chosen block being a historical read and no
    // comparison (ruling 14).
    if (withDiff) {
      cap.push(table.basis !== "cursor" ? AUDIT_WORDS.diffAtCursorOnly : table.since ? sinceLine(table.since, fmt) : AUDIT_WORDS.noAttestation);
    }
  }

  // THE SUPPLY CHECK, four ways.
  const supply = view.supply;
  const supplyLine = [
    `declared ${fmt(supply.declared)} (the platform)`,
    supply.chainReported === null ? "chain-reported not yet read back" : `chain-reported ${fmt(supply.chainReported)} (read back from the chain)`,
    `settled ${fmt(supply.settled)} (the asset's settled platform settlements)`,
    `in positions ${fmt(supply.inPositions)}`,
    supply.agree
      ? "the four agree"
      : supply.disagreements.includes("readback-missing")
        ? "not agreed — the chain's figure is not yet read back"
        : "the four do not agree",
  ].join(" · ");

  // VERDICT COVERAGE, and the refusals I-7 holds to their reverts.
  const coverage = view.coverage;
  const coverageLines = [
    coverage.settled === 0 ? AUDIT_WORDS.noSettled : coveragePhrase(coverage.settled, coverage.covered),
    ...coverage.rows.map((row) => `${tokens(row.tokens)} · ${ref(row.settlementRef)} · ${coverageDecision(row)}`),
  ];
  // EACH SIDE ON ITS OWN (addendum 2, ruling 3), sender first.
  const sideWords = (x: AuditRevertSide): string => `${x.side}: ${revertSideWords(x)}`;
  const revertWords = (row: AuditRefusalRow): string => (row.revert === "not-owed" ? NO_REVERT_OWED : row.sides.map(sideWords).join(" · "));
  if (view.refusals.length === 0) {
    coverageLines.push(AUDIT_WORDS.noRefusals);
  } else {
    coverageLines.push(
      `refusals: ${view.refusals.length} — ${refusalsPhrase(view.refusals.map((row) => row.revert))}`,
      ...view.refusals.map((row) => `${tokens(row.tokens)} · ${ref(row.settlementRef)} · ${revertWords(row)}`),
    );
  }

  // EVIDENCE COMPLETENESS.
  const evidence = view.evidence;
  // THE FLOOR'S GAP SAYS SO (W3; R-24): a step the domain state expects and the legs do not yet imply.
  const missing = evidence.rows.flatMap((row) => row.missing.map((step) => evidenceGapWords(row, step)));
  const evidenceLines = [
    `${evidence.settlements} settlement${plural(evidence.settlements)} · ${evidence.expected} steps expected · ${evidence.present} present with block hashes`,
    AUDIT_WORDS.sixSteps,
    ...(missing.length === 0 ? [AUDIT_WORDS.nothingMissing] : missing),
  ];

  return {
    sections: [
      { heading: AUDIT_WORDS.capTable, lines: cap },
      { heading: AUDIT_WORDS.supply, lines: [supplyLine] },
      { heading: AUDIT_WORDS.coverage, lines: coverageLines },
      { heading: AUDIT_WORDS.evidence, lines: evidenceLines },
    ],
  };
}

/**
 * THE DIFF'S LINE (A-2, W2 §4.9): each holder's movement since the last
 * attestation — "+n (a → b)", "new holder", "gone", "unchanged" — the
 * unissued's, and, where nobody came or went, that said too.
 */
function sinceLine(since: CapTableDiff, fmt: (amount: bigint) => string): string {
  return `since the attestation at block ${since.block.toString()} (${clock(since.at)}): ${sinceWords(since, fmt)}`;
}

/** THE DIFF'S WORDS without its block (desk chore 8b, A1): each holder's movement, the unissued's, and that nobody came or went. */
function sinceWords(since: CapTableDiff, fmt: (amount: bigint) => string): string {
  const moved = (delta: bigint) => `${delta > 0n ? "+" : "−"}${fmt(delta > 0n ? delta : -delta)}`;
  const parts = since.rows.map((row) => {
    const who = row.name ?? `a holder known only by key ${truncate(row.accountKey)}`;
    if (row.before === null) return `${who} new holder (${fmt(row.after ?? 0n)})`;
    if (row.after === null) return `${who} gone (${fmt(row.before)} → 0)`;
    if (row.after === row.before) return `${who} unchanged`;
    return `${who} ${moved(row.after - row.before)} (${fmt(row.before)} → ${fmt(row.after)})`;
  });
  const unissued = since.unissued === 0n ? "unissued unchanged" : `unissued ${moved(since.unissued)}`;
  const nobody = since.rows.every((row) => row.before !== null && row.after !== null) ? ["no holder gone, none new"] : [];
  return [...parts, unissued, ...nobody].join(" · ");
}

/**
 * WHAT THE AUDITOR'S FORMS COME BACK TO (W2 §4.13): every gate's refusal in
 * the sentence `platform` refuses with — one definition — the acts' own
 * outcomes, and the page's two (addendum 1, ruling 15(b): `invalid` and
 * `failed` are the page's, not refusals). `?msg=` is parsed against these
 * keys on the Audit tab and nothing else.
 */
export const AUDIT_MESSAGES = {
  ...AUDIT_REFUSALS,
  recorded: "exception recorded — open until you explain or close it",
  explained: "explained",
  closed: "closed",
  reopened: "reopened",
  // THE BLOCK IS THE RECORD'S, NOT THE ADDRESS'S: the page finds the attestation
  // the redirect names among this asset's and says its block; else this.
  attested: "attested — a new attestation never edits an old one",
  invalid: "the form was not understood — a note, a subject or a finding is missing; nothing was written",
  failed: "the act could not be recorded — nothing was written; try again",
} as const;
export type AuditMessage = keyof typeof AUDIT_MESSAGES;

/**
 * `?msg=` as one of the Audit tab's messages, or nothing — an own key, never
 * one the prototype lends. `attested` says the block of the attestation the
 * redirect names, where it is one of this asset's. THE TAB ANSWERS WHAT LANDS
 * ON IT (desk chore 8b, §0.6): the form's own terms are their act pages', and
 * here they are ignored as any unknown key is — 8a's rule for the Mediate tab.
 */
export function auditMessageOf(value: string | undefined, attested: AttestationLine | null): string | null {
  if (value === undefined || !Object.hasOwn(AUDIT_MESSAGES, value)) return null;
  if ((AUDIT_FORM_ANSWERS as readonly string[]).includes(value)) return null;
  // THE BLOCK THROUGH `num` (desk chore 8c, §3.5): a sentence on the page, as every aside's block is.
  if (value === "attested" && attested) return `attested at block ${num(attested.block)} — a new attestation never edits an old one`;
  return AUDIT_MESSAGES[value as AuditMessage];
}

/** The most of a job's error the tab quotes: its first line, and no more than this many characters of it. */
const ERROR_QUOTE_LIMIT = 160;

/**
 * THE GATEWAY'S ERROR IS EVIDENCE, KEPT (C3 addendum 2, ruling 6): quoted as
 * it was written, never reworded — bounded to its first line and 160
 * characters, an ellipsis outside the quote where it was cut.
 */
function quotedError(error: string): string {
  return `the job's last error: ${quoteOf(error)}`;
}

/** An error in quotes as the desk quotes one — its first line, 160 characters, an ellipsis outside where it was cut. */
function quoteOf(error: string): string {
  const [first = ""] = error.split(/\r?\n/, 1);
  const cut = first.length > ERROR_QUOTE_LIMIT || first.length < error.length;
  return `"${first.slice(0, ERROR_QUOTE_LIMIT)}"${cut ? "…" : ""}`;
}

/** A line as the banner says it — its first line, 160 characters, an ellipsis where it was cut. */
function boundedLine(text: string): string {
  const [first = ""] = text.split(/\r?\n/, 1);
  return first.length > ERROR_QUOTE_LIMIT || first.length < text.length ? `${first.slice(0, ERROR_QUOTE_LIMIT)}…` : first;
}

/** A revert job that did not finish, in a line: none raised, failed with its quoted error, or still on its way. */
function failedJob(job: AuditRevertSide["job"]): string {
  if (job === null) return "no revert job";
  if (job.state === "failed") {
    return `the revert job failed after ${job.attempts} attempt${plural(job.attempts)}${job.lastError ? `: ${quotedError(job.lastError)}` : ""}`;
  }
  return `the revert job is ${job.state}`;
}

// ─── DESK CHORE 7 — the On chain card, the evidence page, the Terms card, the Tokenize page (the brief §3.9; addendum 1) ───

/**
 * HOW A LINE IS DRAWN (the charter's §2a rule 5; the brief §6.4): as itself;
 * muted — a fact the record does not hold, said so; or amber — the one state
 * that needs a person, a marked line and never a pill holding a sentence.
 */
export type LineTone = "plain" | "muted" | "amber";

/** A finished line and its tone. */
export interface ToneLine {
  text: string;
  tone: LineTone;
}

/**
 * A RECORD'S ROW WHOSE TONE CHANGES WITHIN IT (SPEC-0005 R1b, stop 1; addendum
 * 1, C): one or two lines, each a list of spans — a `ToneLine` each — so the
 * `MISMATCH: …` sentence alone is amber in a row that is otherwise plain, and
 * an age's parenthetical muted beside it. The console's gateway card and the
 * evidence page's keys draw one shape (`TonedRow`, rule 9); a row of one tone
 * is one line of one span (`toneRow`).
 */
export interface ToneRow {
  key: string;
  lines: readonly (readonly ToneLine[])[];
}

/** A row of one tone: one line, one span. */
export const toneRow = (key: string, line: ToneLine): ToneRow => ({ key, lines: [[line]] });

/** THE ON CHAIN CARD'S WORDS (the brief §3.1, §3.9; addendum 1, A4, A6): its title, its link, its four keys, its fixed sentences. */
export const ON_CHAIN_WORDS = {
  title: "On chain",
  evidence: "The evidence ›",
  keys: { chainAsset: "chain asset", supply: "supply", burst: "burst", settlements: "settlements" },
  notTokenised: "not tokenised",
  tokenize: "Tokenize",
  noneYet: "none yet",
  noWorker: "no worker has reported yet",
  noBlock: "no block synced yet",
} as const;

/**
 * THE EVIDENCE PAGE'S WORDS (the brief §3.2, §3.9; addendum 1, §B): its
 * sentence, its three cards, the two tables' heads, and the panel's sentences
 * re-homed under their keys — the panel's words, byte for byte (A5), save
 * the gateway's rows: the version pair, the heartbeat, the watcher, the
 * registers and their ages speak the founder's sentences of 3 November (R1b,
 * stop 1), which supersede SPEC-0004 §3.2's for them, the console's card and
 * this page one text (rule 9).
 */
export const EVIDENCE_WORDS = {
  sentence:
    "What the chain recorded for this asset, with full precision, beside what this desk recorded — open any block on Subscan to compare the two.",
  burst: "The burst",
  keys: "Keys, seats and service health",
  settlements: "Settlements",
  burstColumns: ["Step", "Block", "First observed", "Extrinsic", ""],
  settlementColumns: ["Status", "Chain", "Order", "Reference"],
  noExtrinsics: "No extrinsics recorded yet. Rows appear as each confirms.",
  subscan: "subscan",
  extrinsicNotRecorded: "not recorded",
  referenceNotYet: "not yet issued",
  keyRows: {
    versionPair: "version pair",
    issuerAccount: "issuer account",
    issuerEncryption: "issuer encryption",
    seats: "seats",
    freeSeats: "free seats",
    workerHeartbeat: "worker heartbeat",
    // CHAIN CHORE 3 (the order §0.7; addendum 1, E): the watcher's halt, beside the pulse.
    watcher: "watcher",
    // R1B (stop 1): the founder's names for the replica's root and its two ages — SPEC-0004 §3.2's superseded.
    registers: "registers",
    accountsRegisterAge: "accounts register age",
    assetsRegisterAge: "assets register age",
    jobs: "jobs",
  },
  /** *watcher* while the pulse is fresh and no halt is set (chain chore 3; addendum 1, E). */
  watcherRunning: "running",
  /** *watcher* with no fresh pulse — the heartbeat row above it says why, in amber (R1b: the founder's words). */
  watcherNoPulse: "no fresh pulse — see the heartbeat",
  /** THE TWO SENTENCES A PERSON CANNOT READ PAST (R1b, stop 1, verbatim): each amber alone in its row. */
  mismatch: {
    pair: "MISMATCH: gateway halted. Contact technical support.",
    registers: "MISMATCH: settlements will fail. Contact technical support.",
  },
  /** The panel's *not recorded — why* reasons, as the panel says them. */
  notRecorded: "not recorded",
  why: {
    versionPair: "the service has not reported one yet",
    issuerAccount: "provisioning has not run for this asset yet",
    seats: "not yet read back from the chain",
    worker: "no worker has ever reported — is `chain-gateway serve` running?",
    replica: "the service has not reported on its replica yet",
    rootAge: "not reported",
  },
} as const;

/** THE TERMS CARD'S WORDS (the brief §3.3, §3.9). */
export const TERMS_WORDS = {
  title: "Terms",
  keys: { denominatedIn: "denominated in", rules: "rules", units: "units" },
  nonePinned: "none yet — pinned when an offering is published",
} as const;

/** THE TOKENIZE PAGE'S WORDS (the brief §3.4, §3.9): the record's card and its four keys. */
export const TOKENIZE_WORDS = {
  record: "The asset",
  keys: { asset: "asset", entity: "entity", supply: "supply", denominatedIn: "denominated in" },
} as const;

/**
 * THE SERVICE'S THREE NUMBERS, the chain panel's own until desk chore 7
 * retired it: a pulse older than 120 s is stale — generous against a 5 s
 * beat, so a worker busy mid-burst is not cried wolf over (R-9) — and a
 * curve-tree root perishes after 48 h for an account, 24 h for an asset (C31).
 */
const STALE_AFTER_SECONDS = 120;
const ACCOUNT_ROOT_WINDOW = 48 * 3600;
const ASSET_ROOT_WINDOW = 24 * 3600;

/** THE EPOCH IS "NEVER" (PR 10, item 10): the pair writer's row reads as no row — no worker has ever beaten. */
const neverBeaten = (at: Date | null): boolean => at === null || at.getTime() === 0;

/** Whole seconds since `at`, by truncation — never rounded up, never below zero. The console's cards ask it too (R1b; rule 9). */
export const secondsSince = (at: Date, now: Date): number => Math.max(0, Math.floor((now.getTime() - at.getTime()) / 1000));

/** *not recorded — why*: a fact the record does not hold, said so rather than shown as a blank. */
const notRecorded = (why: string): string => `${EVIDENCE_WORDS.notRecorded} — ${why}`;

/** A DURATION in `ageWords`' units — `under a minute`, `3 min`, `2 h`, `2 d` — never rounded up (addendum 1, §0.4). */
export function durationWords(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

/**
 * A DURATION IN EXACT UNITS (SPEC-0005 R1b, stop 1): hours, minutes and
 * seconds, each shown only where it is not zero — `44 s`, `7 min 26 s`,
 * `1 h 3 min 10 s`, `48 h` — never days, never rounded; `0 s` for none.
 * Beside `durationWords`, which stays coarse for the places that use it.
 */
export function exactDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  const parts = [hours > 0 ? `${hours} h` : "", minutes > 0 ? `${minutes} min` : "", rest > 0 ? `${rest} s` : ""].filter((part) => part !== "");
  return parts.length === 0 ? "0 s" : parts.join(" ");
}

/**
 * A DURATION IN DAYS AND HOURS (console chore 1, stop 7; addendum 1, B) — the
 * third beside `exactDuration`, which never says days, and `durationWords`,
 * which is coarse: whole days and hours, floored — `6 days 23 h`, `1 day`,
 * `23 h` — and `less than an hour` under one. An invitation's time left.
 */
export function daysAndHours(seconds: number): string {
  const hours = Math.floor(Math.max(0, seconds) / 3600);
  if (hours === 0) return "less than an hour";
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return [days > 0 ? count(days, "day") : "", rest > 0 ? `${rest} h` : ""].filter((part) => part !== "").join(" ");
}

/** Where the aside's facts are as of: the block synced, or that none is yet. */
const asOf = (observed: ServiceObservation): string =>
  observed.lastSyncedBlock === null ? ON_CHAIN_WORDS.noBlock : `as of block ${num(observed.lastSyncedBlock)}`;

/** The aside's normal words (§3.9 `onChainAsOf`; A4): `as of block N · ⟨age⟩ ago`; `no block synced yet · ⟨age⟩ ago`; `no worker has reported yet`. */
export function onChainAsOf(observed: ServiceObservation | null, now: Date): ToneLine {
  if (observed === null || neverBeaten(observed.heartbeatAt)) return { text: ON_CHAIN_WORDS.noWorker, tone: "amber" };
  return { text: `${asOf(observed)} · ${ageWords(observed.heartbeatAt, now)} ago`, tone: "muted" };
}

/**
 * WHAT NEEDS A PERSON, in the aside's words and order (§3.1; A6): jobs
 * failing in the operator's queue — the service's count, the words saying
 * whose — a pulse past 120 s, a replica root that does not match, a root
 * past its window AS OF NOW (the stored age advanced by the heartbeat's own,
 * `RootAge`'s arithmetic). A worker that never beat is the aside's head, not
 * a finding; a supply the chain disagrees with is its row's.
 */
export function onChainFindings(health: ServiceHealth, now: Date): string[] {
  return [...(health.failed > 0 ? [`${count(health.failed, "job")} failing in the operator's queue`] : []), ...serviceFindings(health.observed, now)];
}

/**
 * WHAT THE SERVICE SAYS OF ITSELF THAT NEEDS A PERSON (SPEC-0005 R1a; addendum
 * 1, K): `onChainFindings` without its queue line — the pulse past 120 s, the
 * watcher's halt, a replica root that does not match, a root past its window.
 * One text, two callers (rule 9): the Desk's aside leads with its operator's
 * queue and asks this; the console, whose queue is every operator's and has
 * its own card, asks this once per instance.
 */
export function serviceFindings(observed: ServiceObservation | null, now: Date): string[] {
  const findings: string[] = [];
  if (observed === null || neverBeaten(observed.heartbeatAt)) return findings;
  const since = secondsSince(observed.heartbeatAt, now);
  if (since > STALE_AFTER_SECONDS) findings.push(`no pulse for ${ageWords(observed.heartbeatAt, now)} — is chain-gateway serve running?`);
  // THE WATCHER'S HALT (chain chore 3, the order §0.5): after the pulse, before the roots — its clock and its block, or no halt.
  if (observed.watchHaltedAt !== null && observed.watchHaltBlock !== null) {
    findings.push(
      `the watcher halted ${ageWords(observed.watchHaltedAt, now)} ago at block ${num(observed.watchHaltBlock)} — chain-derived state is stale; the fix is the gateway's README (vendor-metadata)`,
    );
  }
  if (observed.rootMatches === false) findings.push("the replica root does not match the chain's — the service refuses to prove");
  for (const [root, seconds, window] of [
    ["account", observed.accountRootAgeSeconds, ACCOUNT_ROOT_WINDOW],
    ["asset", observed.assetRootAgeSeconds, ASSET_ROOT_WINDOW],
  ] as const) {
    if (seconds === null) continue;
    const past = seconds + since - window;
    if (past > 0) findings.push(`the ${root} root is ${durationWords(past * 1000)} past its window`);
  }
  return findings;
}

/**
 * THE CARD'S ASIDE WHERE THE ASSET IS ON CHAIN (A4): silent — the block and
 * the heartbeat's age, muted; speaking — each finding after the block, in
 * amber, the age said only by the pulse's own finding; no worker — that,
 * then any other finding, in amber.
 */
export function onChainAside(health: ServiceHealth, now: Date): ToneLine {
  const findings = onChainFindings(health, now);
  const observed = health.observed;
  if (observed === null || neverBeaten(observed.heartbeatAt)) return { text: [ON_CHAIN_WORDS.noWorker, ...findings].join(" · "), tone: "amber" };
  if (findings.length === 0) return onChainAsOf(observed, now);
  return { text: [asOf(observed), ...findings].join(" · "), tone: "amber" };
}

/** The card's aside while the burst is in flight: the burst's word, then any finding, amber — for everyone the page admits (A6). */
export function inFlightAside(burstState: ChainAssetView["burstState"], health: ServiceHealth, now: Date): ToneLine {
  const observed = health.observed;
  const findings = [...(observed === null || neverBeaten(observed.heartbeatAt) ? [ON_CHAIN_WORDS.noWorker] : []), ...onChainFindings(health, now)];
  const word = `tokenizing — ${burstState}`;
  return findings.length === 0 ? { text: word, tone: "muted" } : { text: [word, ...findings].join(" · "), tone: "amber" };
}

/**
 * WHAT THE DESK'S LINE SAYS — the card's own head and findings (chain chore 3;
 * addendum 1, D(b)): *no worker has reported yet* first where no worker ever
 * has, as the card's head does, then `onChainFindings`. The Desk and the card
 * read one row and never disagree about it.
 */
export function gatewayFindings(health: ServiceHealth, now: Date): string[] {
  const observed = health.observed;
  return [...(observed === null || neverBeaten(observed.heartbeatAt) ? [ON_CHAIN_WORDS.noWorker] : []), ...onChainFindings(health, now)];
}

/**
 * THE DESK'S ONE LINE (chain chore 3, ruling 9.1): `The chain gateway needs a
 * person — ⟨the findings, joined by ·⟩`, or nothing at all where there is no
 * finding — §2a rule 7: the normal state is silent.
 */
export function gatewayLine(findings: readonly string[]): string | null {
  return findings.length === 0 ? null : `${DESK_WORDS.gateway} — ${findings.join(" · ")}`;
}

/**
 * *watcher*, the evidence page's row and the console's (chain chore 3, the
 * order §0.7; addendum 1, E; R1b, stop 1): halted — `halted at block N since
 * ⟨the clock with seconds⟩ — ⟨the halt's text⟩`, amber, the text the
 * gateway's own as it wrote it; running — only while the pulse is fresh and
 * no halt is set, muted; otherwise *no fresh pulse — see the heartbeat*,
 * muted, because the heartbeat row above it already says why.
 */
export function watcherLine(observed: ServiceObservation | null, now: Date): ToneLine {
  if (observed !== null && observed.watchHaltedAt !== null && observed.watchHaltBlock !== null) {
    return {
      text: `halted at block ${num(observed.watchHaltBlock)} since ${clockSeconds(observed.watchHaltedAt)} — ${observed.watchHaltText ?? ""}`,
      tone: "amber",
    };
  }
  const beating = observed !== null && !neverBeaten(observed.heartbeatAt) && secondsSince(observed.heartbeatAt, now) <= STALE_AFTER_SECONDS;
  return { text: beating ? EVIDENCE_WORDS.watcherRunning : EVIDENCE_WORDS.watcherNoPulse, tone: "muted" };
}

/** *chain asset*: `#40 · AHP2HVRLZR`, as the Desk's card line names it; `not tokenised` for no row, or a row without its id. */
export function chainAssetCell(identity: Pick<ChainAssetView, "onChainAssetId" | "code"> | null): string {
  return identity === null || identity.onChainAssetId === null ? ON_CHAIN_WORDS.notTokenised : `#${identity.onChainAssetId} · ${identity.code}`;
}

/**
 * *supply*: the domain's, and whether the chain agrees. THE SECOND SOURCE IS
 * READ BACK, never derived (#108): not read back is said so, never shown as
 * agreement; a disagreement is a finding, in amber — the words the panel
 * said it in, shortened to the row.
 */
export function supplyCell(domain: bigint, chain: bigint | null): ToneLine {
  if (chain === null) return { text: `${tokensWords(domain)} · not yet read back from the chain`, tone: "plain" };
  if (chain === domain) return { text: `${tokensWords(domain)} · the chain agrees`, tone: "plain" };
  return { text: `${num(domain)} — the chain reports ${num(chain)} · a finding: investigate before relying on either number`, tone: "amber" };
}

/**
 * *burst*: the state, and the body's clock when it ended. The gateway writes
 * `completed_at` with `complete` alone (`reconcile.rs`), so a failed burst
 * has no clock and reads `failed`, in amber — the third place amber stands on
 * the card (addendum 1, §G); a row written without its clock reads the state
 * word alone.
 */
export function burstCell(identity: Pick<ChainAssetView, "burstState" | "completedAt">): ToneLine {
  const ended = identity.burstState === "complete" || identity.burstState === "failed";
  const text = ended && identity.completedAt ? `${identity.burstState} · ${clock(identity.completedAt)}` : identity.burstState;
  return { text, tone: identity.burstState === "failed" ? "amber" : "plain" };
}

/** *settlements*: the count, then each state's in the order settled · pending · rejected · reverted, zeros omitted; `none yet`. */
export function settlementsCount(settlements: readonly { domainState: SettlementState }[]): string {
  if (settlements.length === 0) return ON_CHAIN_WORDS.noneYet;
  const states: readonly SettlementState[] = ["settled", "pending", "rejected", "reverted"];
  const parts = states
    .map((state) => [state, settlements.filter((settlement) => settlement.domainState === state).length] as const)
    .filter(([, n]) => n > 0)
    .map(([state, n]) => `${num(n)} ${state}`);
  return [num(settlements.length), ...parts].join(" · ");
}

/** *jobs*: `0 queued · 0 failing · nothing queued` · `3 queued · 2 failing · oldest 41s` — the panel's seconds (A5). */
export function jobsLine(health: Pick<ServiceHealth, "queued" | "failed" | "oldestQueuedAgeSeconds">): string {
  const oldest = health.oldestQueuedAgeSeconds === null ? "nothing queued" : `oldest ${health.oldestQueuedAgeSeconds}s`;
  return `${num(health.queued)} queued · ${num(health.failed)} failing · ${oldest}`;
}

/** *denominated in*: `GBP (£)` — the code and its symbol, as `denominationLine` builds them; the key says why it matters. */
export function denominatedCell(currency: string): string {
  return `${currency} (${currencyLabel(currency)})`;
}

/** One *rules* line: the label (or *Unlabelled*), its version, and what it applies to. */
export function rulesRow(label: string | null, version: string, offeringNames: readonly string[]): { label: string; version: string; explainer: string } {
  return {
    label: label ?? ISSUER_WORDS.unlabelled,
    version: `version ${version}`,
    explainer: `applies to ${listOf(offeringNames)} — who may invest, and how much, on every subscription`,
  };
}

/** *units*: one sentence for every asset — the chain's decimals are zero by constraint (`chain_assets_decimals_zero`). */
export function unitsCell(): string {
  return "whole tokens — no fractions";
}

/** The Tokenize page's heading. */
export function tokenizeTitle(name: string): string {
  return `Tokenize ${name}`;
}

/** The Tokenize page's sentence: what tokenizing does, and that it cannot be undone (rule 3). */
export function tokenizeSentence(name: string, supply: bigint): string {
  return `Tokenizing creates ${name} on the chain with its whole supply of ${tokensWords(supply)} — four extrinsics in one burst, each recorded as evidence as it confirms. It cannot be undone.`;
}

/** The Tokenize page's button, the supply in it. */
export function tokenizeButton(supply: bigint): string {
  return `Tokenize ${tokensWords(supply)}`;
}

/** The evidence page's heading, naming its asset (addendum 1, §B) — a seat holder has no crumb to say whose evidence it is. */
export function evidenceTitle(name: string): string {
  return `The evidence for ${name}`;
}

/** UTC to the second, `2026-10-02T20:17:56Z` — the evidence's stamp (the charter's §2a rule 6), the panel's clock re-homed. */
export function isoSecond(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** The node's spec and the vendored one differ — the runtime boundary a hand drive could not see (PR 9b). */
const mismatched = (o: ServiceObservation): boolean => o.vendoredSpecVersion != null && o.runtimeSpecVersion != null && o.vendoredSpecVersion !== o.runtimeSpecVersion;

/**
 * THE PAIR, IN THE FOUNDER'S WORDS (SPEC-0005 R1b, stop 1, verbatim; SPEC-0004
 * §3.2's panel words superseded by his ruling of 3 November):
 *
 *     chain: 8001030 · gateway: 8001030 · dart protocol 76f766f7 · at 1 Nov 2026, 16:13:00 UTC
 *
 * and, when the chain's spec and the gateway's differ, the halves and then
 * the one sentence an operator cannot read past, amber alone — `chain: 8001040
 * · gateway: 8001030 — MISMATCH: gateway halted. Contact technical support.`
 * — with the protocol and its clock on a SECOND line beneath it, only then.
 * *Spec* and *vendored* stay in the code and the gateway's terminal; the
 * pair's author (`version_pair_by`) leaves the display — the pulse says
 * whether `serve` is alive. A half not recorded says so, and is no MISMATCH;
 * a pair without its clock has no `· at …`.
 */
export function versionPairLines(o: ServiceObservation): ToneLine[][] {
  const halves = `chain: ${o.runtimeSpecVersion} · gateway: ${o.vendoredSpecVersion ?? EVIDENCE_WORDS.notRecorded}`;
  const protocol = `dart protocol ${(o.dartRev ?? "").slice(0, 8)}${o.versionPairAt ? ` · at ${clockSeconds(o.versionPairAt)}` : ""}`;
  if (mismatched(o)) return [[said(`${halves} — `), said(EVIDENCE_WORDS.mismatch.pair, "amber")], [said(protocol)]];
  return [[said(`${halves} · ${protocol}`)]];
}

/** What a seat does. One key commonly does both. */
export function roleOf(seat: Pick<SeatView, "isMediator" | "isAuditor">): string {
  if (seat.isMediator && seat.isAuditor) return "mediator + auditor";
  return seat.isMediator ? "mediator" : "auditor";
}

/**
 * *worker heartbeat*, three sentences. THREE STATES, DISTINCTLY (C48a): fresh,
 * stale and never are different facts, and the middle one is the one an
 * operator is usually here to find. A stale pulse says only what the page
 * knows — no pulse has come, and for how long (R-9; R1b, the founder's
 * words) — and needs a person: amber. Ages in exact units.
 */
export function heartbeatLine(at: Date | null, now: Date): ToneLine {
  if (at === null || neverBeaten(at)) return { text: notRecorded(EVIDENCE_WORDS.why.worker), tone: "muted" };
  const age = exactDuration(secondsSince(at, now));
  return secondsSince(at, now) > STALE_AFTER_SECONDS
    ? { text: `no pulse for ${age} — is chain-gateway serve running?`, tone: "amber" }
    : { text: `alive — last seen ${age} ago`, tone: "plain" };
}

/**
 * A REGISTER'S AGE against its perishability window (C31; R1b, stop 1) — AS
 * OF NOW: the stored age advanced by the heartbeat's own, expiry judged on
 * that, and both numbers shown, so a reader can check the arithmetic and a
 * stale heartbeat makes the adjustment visibly large rather than silently
 * wrong (§6a). In exact units, the window as `48 h` / `24 h`, never rounded;
 * the arithmetic's two halves muted beside the age; past its window, the age
 * and the word EXPIRED amber.
 */
export function registerAgeLine(seconds: number | null, windowSeconds: number, heartbeatAt: Date, now: Date): ToneLine[] {
  if (seconds === null) return [said(notRecorded(EVIDENCE_WORDS.why.rootAge), "muted")];
  const since = secondsSince(heartbeatAt, now);
  const ageNow = seconds + since;
  const provenance = said(`(${exactDuration(seconds)} at the last heartbeat, ${exactDuration(since)} ago)`, "muted");
  return ageNow > windowSeconds
    ? [said(`${exactDuration(ageNow)} — EXPIRED, past its ${exactDuration(windowSeconds)} window `, "amber"), provenance]
    : [said(`${exactDuration(ageNow)} of ${exactDuration(windowSeconds)} `), provenance];
}

/**
 * *free seats*, the panel's: FREE SEATS ARE A COUNT, not a belief — what the
 * chain permits less the slots occupied (one key commonly holds both roles
 * at index 0, costing one slot) — or unknown while the limit is unread.
 */
export function freeSeatsLine(occupied: number, maxSeats: number | null): string {
  return maxSeats === null ? "unknown — the chain's limit has not been read" : `${maxSeats - occupied} of ${maxSeats} free (bring-your-own auditor or regulator)`;
}

/**
 * *registers* (R1b, stop 1, the founder's words; the row once called *replica
 * root*): the chain's verdict on the gateway's copy and the block the copy is
 * at — `chain: matches · gateway's copy at block 26,553,134` — or `chain: does
 * not match · … — MISMATCH: settlements will fail. Contact technical support.`,
 * the sentence amber alone (C44: the service refuses to prove). With no fresh
 * pulse the copy is as of the last report, said muted after it (his case 4).
 */
export function registersLine(observed: ServiceObservation, now: Date): ToneLine[] {
  if (observed.rootMatches === null) return [said(notRecorded(EVIDENCE_WORDS.why.replica), "muted")];
  const copy = `gateway's copy at ${observed.lastSyncedBlock === null ? "no block reported" : `block ${num(observed.lastSyncedBlock)}`}`;
  const stale = !neverBeaten(observed.heartbeatAt) && secondsSince(observed.heartbeatAt, now) > STALE_AFTER_SECONDS;
  const asOf = said(`(as of the last report, ${exactDuration(secondsSince(observed.heartbeatAt, now))} ago)`, "muted");
  if (observed.rootMatches) return stale ? [said(`chain: matches · ${copy} `), asOf] : [said(`chain: matches · ${copy}`)];
  const sentence = [said(`chain: does not match · ${copy} — `), said(EVIDENCE_WORDS.mismatch.registers, "amber")];
  return stale ? [...sentence, said(" "), asOf] : sentence;
}

/** The Chain column: the chain's word without its *chain:* label (the column says it), *· cleared* on 3, nothing before a status. */
export function chainCell(status: number | null): string {
  return status === null ? "" : `${chainStatusWords(status)}${status === 3 ? " · cleared" : ""}`;
}

/** `1 earlier row superseded` · `2 earlier rows superseded` — spelled once (rule 9): the evidence page and the case file. */
export function supersededWords(n: number): string {
  return `${n} earlier row${n === 1 ? "" : "s"} superseded`;
}

/**
 * THE INDEPENDENT WITNESS, BY BLOCK NUMBER (PR 10, 3(c)) — spelled once
 * (rule 9). A number resolves on the explorer once finality has passed; a
 * hash stored at inclusion once named a block the chain abandoned (F-S6-1).
 */
export function subscanBlock(blockNumber: bigint): string {
  return `https://polymesh-testnet.subscan.io/block/${blockNumber.toString()}`;
}

/** The On chain card, finished on the server (rule 19): its aside, its rows, its link. */
export interface OnChainCardView {
  /** A line — muted, or amber when something needs a person — the holder's *Tokenize* link, or nothing. */
  aside: ToneLine | { text: string; href: string } | null;
  rows: readonly ({ key: string } & ToneLine)[];
  /** *The evidence ›*, where the asset is on chain (A3); null otherwise. */
  evidence: { text: string; href: string } | null;
}

/** What the card is built from: the panel's read on chain; the burst's state and the service's health in flight; neither, nothing. */
export interface OnChainCardInput {
  panel: ChainPanelView | null;
  inFlight: { burstState: ChainAssetView["burstState"]; health: ServiceHealth } | null;
  holdsOperator: boolean;
  tokenizeHref: string;
  evidenceHref: string;
  now: Date;
}

/**
 * THE ON CHAIN CARD'S VIEW (the brief §3.1; addendum 1, A3, A4, A6). ON
 * CHAIN, for everyone the page admits: four rows, the aside silent until
 * something needs a person, and the link to the evidence. NOT ON CHAIN: one
 * row — *not tokenised* — and in its head, while the burst is in flight, the
 * burst's own word and any finding, for everyone; with no chain row, the
 * holder's *Tokenize*, a link to the act's own page, and a seat's nothing.
 */
export function onChainCardView(input: OnChainCardInput): OnChainCardView {
  const { panel, inFlight, holdsOperator, tokenizeHref, evidenceHref, now } = input;
  const keys = ON_CHAIN_WORDS.keys;
  if (panel) {
    return {
      aside: onChainAside(panel.health, now),
      rows: [
        { key: keys.chainAsset, text: chainAssetCell(panel.identity), tone: "plain" },
        { key: keys.supply, ...supplyCell(panel.domainSupply, panel.chainReportedSupply) },
        { key: keys.burst, ...burstCell(panel.identity) },
        { key: keys.settlements, text: settlementsCount(panel.settlements), tone: "plain" },
      ],
      evidence: { text: ON_CHAIN_WORDS.evidence, href: evidenceHref },
    };
  }
  const rows = [{ key: keys.chainAsset, text: ON_CHAIN_WORDS.notTokenised, tone: "plain" as const }];
  if (inFlight) return { aside: inFlightAside(inFlight.burstState, inFlight.health, now), rows, evidence: null };
  return { aside: holdsOperator ? { text: ON_CHAIN_WORDS.tokenize, href: tokenizeHref } : null, rows, evidence: null };
}

/** The Terms card, finished on the server. */
export interface TermsCardView {
  denominated: string;
  rules: readonly { key: string; label: string; href: string | null; version: string; explainer: string }[];
  units: string;
}

/**
 * THE TERMS CARD'S VIEW (the brief §3.3): the denomination, each version
 * this asset's live offerings pin with the offerings under it — a link to
 * its entry in the library for a holder of the operator, the words alone for
 * a seat, whom the library would refuse — and the units.
 */
export function termsCardView(input: {
  currency: string;
  pinned: readonly { version: string; label: string | null; offerings: readonly string[] }[];
  rulesetHref: ((version: string) => string) | null;
}): TermsCardView {
  return {
    denominated: denominatedCell(input.currency),
    rules: input.pinned.map((pin) => ({
      key: pin.version,
      ...rulesRow(pin.label, pin.version, pin.offerings),
      href: input.rulesetHref ? input.rulesetHref(pin.version) : null,
    })),
    units: unitsCell(),
  };
}

/** One step of the burst, as the evidence page's table draws it. */
export interface EvidenceBurstRow {
  key: string;
  step: string;
  block: string;
  blockHash: string;
  firstObserved: string;
  /** `corrected ⟨ISO⟩ · n earlier rows superseded`, where a row was superseded; null otherwise. */
  corrected: string | null;
  extrinsic: string;
  href: string;
}

/** The evidence page, finished on the server: the burst, the keys and the service, the settlements. */
export interface EvidenceView {
  burst: { rows: readonly EvidenceBurstRow[]; events: readonly string[] };
  keys: readonly ToneRow[];
  settlements: readonly { key: string; status: SettlementState; chain: string; order: string; reference: string }[];
}

/**
 * THE VERSION PAIR'S ROW (SPEC-0005 R1a; rule 9) — the evidence page's, and the
 * console's gateway card's: the pair in words, amber on a MISMATCH, or *not
 * recorded — why*. Lifted out of `evidenceView` so the two pages say one text.
 */
export function versionPairRow(observed: ServiceObservation | null): ToneRow {
  return observed?.runtimeSpecVersion != null && observed.dartRev
    ? { key: EVIDENCE_WORDS.keyRows.versionPair, lines: versionPairLines(observed) }
    : toneRow(EVIDENCE_WORDS.keyRows.versionPair, said(notRecorded(EVIDENCE_WORDS.why.versionPair), "muted"));
}

/**
 * THE WORKER'S ROWS (SPEC-0005 R1a; rule 9) — the evidence page's, and the
 * console's gateway card's: the heartbeat and its age, the watcher (the halt,
 * amber, with its block and sentence), and the replica root — its agreement
 * and the last synced block — with the two roots' ages against their windows.
 */
export function workerRows(observed: ServiceObservation | null, now: Date): ToneRow[] {
  const named = EVIDENCE_WORDS.keyRows;
  const rows: ToneRow[] = [
    toneRow(named.workerHeartbeat, heartbeatLine(observed?.heartbeatAt ?? null, now)),
    toneRow(named.watcher, watcherLine(observed, now)),
  ];
  if (observed === null || observed.rootMatches === null) {
    rows.push(toneRow(named.registers, said(notRecorded(EVIDENCE_WORDS.why.replica), "muted")));
    return rows;
  }
  rows.push(
    { key: named.registers, lines: [registersLine(observed, now)] },
    { key: named.accountsRegisterAge, lines: [registerAgeLine(observed.accountRootAgeSeconds, ACCOUNT_ROOT_WINDOW, observed.heartbeatAt, now)] },
    { key: named.assetsRegisterAge, lines: [registerAgeLine(observed.assetRootAgeSeconds, ASSET_ROOT_WINDOW, observed.heartbeatAt, now)] },
  );
  return rows;
}

/**
 * THE EVIDENCE PAGE'S VIEW (the brief §3.2): everything the panel said, with
 * full precision, under §3.2's keys in §3.2's order — the panel's words byte
 * for byte (A5), its reds amber (§C). THE ACT FIRST, THE CORRECTION SECOND
 * (PR 11, 9(a)): a step's first observation leads its cell — `chain_evidence`
 * holds no block time — and a correction follows beneath, counted. The
 * stored hash beside the link by number is our claim, kept so a reader can
 * compare the two.
 */
export function evidenceView(panel: ChainPanelView, now: Date): EvidenceView {
  const { evidence, issuerKeys, seats, maxSeats, settlements, health } = panel;
  const observed = health.observed;
  const named = EVIDENCE_WORDS.keyRows;
  const why = EVIDENCE_WORDS.why;

  const keys: ToneRow[] = [];
  keys.push(versionPairRow(observed));
  if (issuerKeys) {
    keys.push(
      toneRow(named.issuerAccount, said(truncate(issuerKeys.accountKey))),
      toneRow(named.issuerEncryption, said(truncate(issuerKeys.encryptionKey))),
    );
  } else {
    keys.push(toneRow(named.issuerAccount, said(notRecorded(why.issuerAccount), "muted")));
  }
  if (seats.length === 0) {
    keys.push(toneRow(named.seats, said(notRecorded(why.seats), "muted")));
  } else {
    for (const seat of seats) keys.push(toneRow(`seat ${seat.seatIndex}`, said(`${roleOf(seat)} · ${truncate(seat.encryptionKey)}`)));
    keys.push(toneRow(named.freeSeats, said(freeSeatsLine(seats.length, maxSeats))));
  }
  keys.push(...workerRows(observed, now));
  keys.push(toneRow(named.jobs, said(jobsLine(health))));

  return {
    // THE ONE ROW-MAKER, the case page's too (desk chore 8a, the order §0.4; rule 9).
    burst: evidenceBurstOf(evidence),
    keys,
    settlements: settlements.map((settlement) => ({
      key: settlement.id,
      status: settlement.domainState,
      chain: chainCell(settlement.chainStatus),
      order: settlement.orderId.slice(0, 8),
      reference: settlement.settlementRef ? truncate(settlement.settlementRef) : EVIDENCE_WORDS.referenceNotYet,
    })),
  };
}

// ─── DESK CHORE 8a — the Mediate table, the case and its acts, the Settlements tab, the refuse page (the brief §3.9; addendum 1) ───
//
// The views the pages draw and the functions that finish them on the server
// (rule 19): every cell and line a row of `words-table.test.ts`.

/**
 * THE ONE SETTLEMENTS TAB'S WORDS (desk chore 8c, §3.1, §3.9; ruling 6.7): the
 * card's title, the lead for its three readers, 8a's seven columns — 8a's
 * Mediate table's words, the lead amended, under the one tab's name.
 */
export const SETTLEMENTS_TABLE_WORDS = {
  title: "Settlements",
  lead: "A case referred to a person is theirs to affirm, refuse or hold from its page; a settlement raised by others awaits the operator's verdict there; the rest are the engine's.",
  columns: ["Raised", "Settlement", "Tokens", "Amount", "Verdict", "Status", "Age"],
} as const;

/**
 * WHO READS THE SETTLEMENTS (desk chore 8c, §0.4): whether the reader holds the
 * operator — `ownsOrAdministers(desk)` — and whether they hold the mediator
 * seat on this asset — the resolver's roles. Passed down from the page, so
 * nothing reads the seats twice.
 */
export interface SettlementsReader {
  holdsOperator: boolean;
  mediates: boolean;
}

/** THE CASE PAGE'S AND ITS ACT PAGES' WORDS (§3.2, §3.9; addendum 1, A3, A5; the reading's C5): the cards, the records' keys, the legs' columns, the form's hints. */
export const CASE_PAGE_WORDS = {
  cards: { theCase: "The case", legs: "Legs", evidence: "Evidence", decision: "The decision" },
  // AN ACT PAGE'S LAST CRUMB (the order §3): the case — its heading's words too long for a crumb.
  crumb: "the case",
  keys: {
    chainStatus: "chain status",
    order: "order",
    orderVerdict: "order-time verdict",
    settlementVerdict: "settlement-time verdict",
    operatorVerdict: "the operator's verdict",
    drift: "drift",
    referral: "referral",
    provisional: "provisional",
    decision: "decision",
    holds: "holds",
    exceptions: "exceptions",
    ours: "ours",
    chain: "the chain",
    act: "act",
    settlement: "settlement",
    raised: "raised",
    // W4 (§3.3): the decision card's row where the reader whose act is open holds the issuer seat too.
    duties: "duties",
  },
  legColumns: ["Leg", "Tokens", "From", "To", "Sender", "Receiver", "Mediator"],
  reason: "reason",
  noteHint: "a note — required when the reason is other",
  // A5: THE DEFAULT AND THE CEILING, FROM THE PLATFORM'S ONE CONSTANT — the button says *Hold*; the field says how long.
  hoursHint: `hours — ${HOLD_HOURS.default} unless you change it, at most ${HOLD_HOURS.max}`,
} as const;

/**
 * THE REFUSE PAGE'S WORDS (§3.3): its heading, ruling 31's two truths said at
 * the act, its record, its button — and, since desk chore 8c (§0.8), the link
 * that opens it in the case's head, and the record's three phrases the retired
 * tables' words held (`SETTLEMENTS_WORDS`), which only this page reads now.
 */
export const REFUSE_WORDS = {
  heading: "Refuse a settlement raised by others",
  sentence:
    "Refusing records your verdict now; the chain's rejection lands when the runner signs it, and the row stays listed until the chain says so.",
  record: "The settlement",
  keys: { reference: "reference", raised: "raised", legs: "legs", chainStatus: "chain status" },
  button: "Refuse this settlement",
  link: "Refuse",
  legsNotRead: "not yet read back",
  noLegHere: "no leg opens under a seat you hold",
  referenceNotRecorded: "reference not yet recorded",
} as const;

/** A cell of lines: the facts, and beneath them, muted, what qualifies them — the evidence page's `stacked`, as data. */
export interface StackedCell {
  lines: readonly string[];
  beneath: readonly string[];
  /** Its lines never wrap — a clock is one line (R1b, the founder at the walk); what is beneath still may. */
  oneLine?: true;
}

/** One row of the Mediate table (§3.1), finished: seven cells — the case one step away, the verdict in its tone, the state a pill. */
export interface QueueRowView {
  raised: string;
  settlement: { text: string; href: string };
  tokens: string;
  amount: string;
  verdict: ToneLine;
  status: SettlementState;
  age: string;
}

/** The chain's answer for a settlement raised by others (§3.3, R-41): its words, and the witness's link by block number where there is a block. */
export interface ChainAnswerView {
  lead: string;
  link: { text: string; href: string } | null;
  tail: string | null;
}

/**
 * One row of a record card (`RecordList`): its key, its lines — a line in its tone where it needs this reader (the
 * decision line on a cleared case a person holds, chain chore 4's addendum 2, D) — and, for the chain's answer, the
 * answer with its link.
 */
export interface CaseRow {
  key: string;
  lines: readonly (string | ToneLine)[];
  answer?: ChainAnswerView;
}

/** One leg of a case, as the Legs table draws it (§3.2): seven cells, the statuses as text — the chain's words for a leg, never a pill. */
export interface LegView {
  leg: string;
  tokens: string;
  from: string;
  to: string;
  sender: string;
  receiver: string;
  mediator: string;
}

/**
 * An act the gates admit, as a link in the decision card's head (§3.2): the
 * mediator's, by its name — or, since desk chore 8c (§0.5), the operator's
 * refusal of a settlement raised by others, its page the Settlements' refuse page.
 */
export interface ActLink {
  act: CaseActName | "refuse-settlement";
  text: string;
  href: string;
}

/** A dash where a column has nothing to say for its row — an amount for one raised by others, tokens not read back. */
const NONE_CELL = "—";

/** A consideration through the currency registry (iron rule 1): its own currency, never GBP's by assumption. */
function considerationWords(consideration: { amountMinor: bigint; currency: string }): string {
  return formatMoney({ amount: consideration.amountMinor, currency: assertCurrency(consideration.currency) });
}

/**
 * A line's words after its label — the label become the row's key (the
 * reading's C5: every sentence the case file printed, under its key).
 * Refuses a line that does not carry the label: a silent slice would cut a word.
 */
function afterLabel(line: string, label: string): string {
  if (!line.startsWith(label)) throw new Error(`"${line}" does not begin "${label}"`);
  return line.slice(label.length);
}

/** The kind and its parties, in the Settlement cell's words — the queue's row and the case's heading, one spelling. */
function settlementWords(kind: MediationRow["kind"], parties: MediationRow["parties"], moreLegs: number): string {
  if (kind === "issuance") return parties ? `issuance → ${partyWords(parties.to)}` : "issuance";
  if (!parties) return `external · ${MEDIATE_WORDS.partiesNotRead}`;
  const more = moreLegs > 0 ? ` · ${moreLegs} more leg${moreLegs === 1 ? "" : "s"}` : "";
  return `external · from ${partyWords(parties.from)} to ${partyWords(parties.to)}${more}`;
}

/** The Settlement cell (§3.1): the kind and its parties — the case's heading reads it too. */
export function settlementCell(row: Pick<MediationRow, "kind" | "parties" | "moreLegs">): string {
  return settlementWords(row.kind, row.parties, row.moreLegs);
}

/** The Verdict cell's own words (§3.1; addendum 1, A1). */
const VERDICT_WORDS = {
  awaitingYours: "awaiting your decision",
  // A1(b): A PARTY'S CASE IS NOT THEIRS TO DECIDE (I-6) — a mediator's decision it awaits, and never in amber.
  awaitingMediator: "awaiting a mediator's decision",
  cleared: "cleared — the offering does not require a mediator",
  orderTime: "allowed at order time (level 1)",
  settlementAllowed: "allowed at settlement time — before W1",
  settlementRefused: "refused at settlement time — before W1",
  // A1(c): AN ORDER ACCEPTED BEFORE W1 THAT NOTHING HAS JUDGED AT SETTLEMENT TIME.
  notJudged: "not yet judged at settlement time — before W1",
  // DESK CHORE 8c (§0.4, §3.9): A SETTLEMENT RAISED BY OTHERS AWAITING OUR VERDICT, by its reader.
  strangerYours: "raised by others — awaiting your verdict",
  strangerOperator: "raised by others — awaiting the operator's verdict",
} as const;

/**
 * A SETTLEMENT RAISED BY OTHERS AWAITING THE OPERATOR'S VERDICT (desk chore 8c,
 * §0.5; addendum 1, A2): the act's own set — external, and no verdict of ours,
 * linked or recorded under its reference (the row's `verdict`, the case's
 * `decision`, both the deciding verdict `decidingVerdicts` reads), whatever its
 * state. ONE DEFINITION: the Verdict cell's amber and the case's *Refuse*.
 */
function awaitsOperatorVerdict(kind: MediationRow["kind"], ours: CaseVerdict | null): ours is null {
  return kind === "external" && ours === null;
}

/**
 * THE VERDICT CELL (§3.1; addendum 1, A1): the grounds and who has the case,
 * in one sentence. The fields that decide it: `kind`; for an issuance
 * `referral`, then for a referred case `holder` — its kind, by, until or
 * expiredAt, act and reason — `state` (A1d) and `party` (A1b); else `verdict`.
 * AMBER IS THE ONE STATE THAT NEEDS THIS READER (desk chore 8c, §0.4;
 * addendum 1, A1, A2): a referred case nobody has decided, its hold expired or
 * none taken, still pending, read by a reader who MEDIATES and is no party —
 * a reader without the seat reads the party's words, plain; and a settlement
 * raised by others with no verdict of ours, read by a reader who holds the
 * operator — anyone else reads that it is the operator's. The party test stays
 * first. The reason in the tree's words, after the separator `holderWords`
 * writes (A1a).
 */
export function verdictCell(row: MediationRow, reader: SettlementsReader): ToneLine {
  const verdict = row.verdict;
  if (row.kind === "external") {
    if (awaitsOperatorVerdict(row.kind, verdict)) {
      return reader.holdsOperator ? { text: VERDICT_WORDS.strangerYours, tone: "amber" } : { text: VERDICT_WORDS.strangerOperator, tone: "plain" };
    }
    return { text: `${verdict.allowed ? "allowed" : "refused"} · ${verdictCodes(verdict)}`, tone: "plain" };
  }
  // A CLEARED CASE A PERSON HAS TAKEN (chain chore 4; addendum 1, D) — held, its hold lapsed, or decided — reads as a
  // referred one does, under its own lead: it is a person's now, and the engine yields to them. One nobody touched
  // stays the engine's, as before.
  // TAKEN BY A PERSON — decided, held, its hold lapsed — never the rules' (R2a): the engine's landing is no hand.
  const taken = row.referral === "cleared" && (row.holder.kind === "decided" || row.holder.kind === "held" || row.holder.kind === "hold-expired");
  if (row.referral === "referred" || taken) {
    const outcome = row.referral === "referred" ? "referred" : "cleared";
    // R2a (stop 4 (a)): THE LEAD IS WHAT HELD AND THE VERSION, from the row — a row from before R2a leads as it did.
    const lead = row.record ? referralRecordWords(outcome, row.record) : outcome;
    const holder = row.holder;
    if (holder.kind === "decided") {
      // WITHHELD FROM A PARTY before it left `platform`: the reason is null, and the party's sentence stands in for the grounds.
      if (holder.reasonCode === null) return { text: PARTY_WORDS.decision, tone: "plain" };
      return { text: `${lead} — ${holder.act === "affirm" ? "affirmed" : "refused"} by ${holder.by} · ${reasonWords(holder.reasonCode)}`, tone: "plain" };
    }
    if (holder.kind === "held") {
      const why = holder.reasonCode === null ? PARTY_WORDS.reason : reasonWords(holder.reasonCode);
      return { text: `${lead} — held by ${holder.by} until ${hhmm(holder.until)} UTC — ${why}`, tone: "plain" };
    }
    // A1(d): NO LONGER PENDING, nobody can decide it — the gate's own sentence, muted, for everyone.
    if (row.state !== "pending") return { text: `${lead} — ${DECIDE_REFUSALS["not-pending"]}`, tone: "muted" };
    if (row.party) return { text: `${lead} — ${VERDICT_WORDS.awaitingMediator}`, tone: "plain" };
    // A1: WHO MAY DECIDE IT — amber for a reader who mediates; the party's words, plain, for one who does not.
    const whose = reader.mediates ? VERDICT_WORDS.awaitingYours : VERDICT_WORDS.awaitingMediator;
    const tone = reader.mediates ? "amber" : "plain";
    if (holder.kind === "hold-expired") {
      // A REFERRED case's expired hold leads with the hold, as 8a wrote it; a cleared one keeps its lead before it —
      // and since R2a, a row that records what held keeps that lead too.
      const expired = `hold expired ${hhmm(holder.expiredAt)} UTC — ${holder.by} · ${whose}`;
      return { text: outcome === "referred" && !row.record ? expired : `${lead} — ${expired}`, tone };
    }
    return { text: `${lead} — ${whose}`, tone };
  }
  if (row.referral === "cleared") {
    // R2a (stop 4 (a), (c)): what held and the version, from the row — and THE RULES NAMED as the author once the
    // engine's affirmation landed. A row from before R2a keeps its words, with the author after them.
    const lead = row.record ? referralRecordWords("cleared", row.record) : VERDICT_WORDS.cleared;
    return { text: row.holder.kind === "rules" ? `${lead} — decided: ${REFERRAL_WORDS.byTheRules}` : lead, tone: "plain" };
  }
  if (!verdict) return { text: VERDICT_WORDS.notJudged, tone: "plain" };
  if (verdict.action === "INVEST" && verdict.allowed) return { text: VERDICT_WORDS.orderTime, tone: "plain" };
  return { text: verdict.allowed ? VERDICT_WORDS.settlementAllowed : `${VERDICT_WORDS.settlementRefused} · ${verdictCodes(verdict)}`, tone: "plain" };
}

/** The Settlements table's seven cells for one row (§3.1; desk chore 8c), the Verdict cell by its reader (§0.4). */
export function queueCells(row: MediationRow, now: Date, caseHref: string, reader: SettlementsReader): QueueRowView {
  return {
    raised: day(row.raisedAt),
    settlement: { text: settlementCell(row), href: caseHref },
    tokens: row.tokens === null ? NONE_CELL : num(row.tokens),
    amount: row.consideration ? considerationWords(row.consideration) : NONE_CELL,
    verdict: verdictCell(row, reader),
    status: row.state,
    age: ageWords(row.raisedAt, now),
  };
}

/** The Mediate card's aside (§3.1; the drawing): the order, the expired holds, the open exceptions — amber when there are any (an open exception needs a person). */
export function mediateAside(openExceptions: number): ToneLine {
  const open = openExceptions === 0 ? "none" : num(openExceptions);
  return { text: `oldest first · a case whose hold expired comes back to the top · open exceptions: ${open}`, tone: openExceptions === 0 ? "muted" : "amber" };
}

/** A case's kind and parties: an issuance's investor from its order; one raised by others, its first leg's parties and how many more. */
function caseSettlementWords(file: CaseFile): string {
  if (file.kind === "issuance") return file.order ? `issuance → ${file.order.investor}` : "issuance";
  const [first] = file.legs;
  return settlementWords("external", first ? { from: first.from, to: first.to } : null, Math.max(0, file.legs.length - 1));
}

/** The case page's heading (§3.2): *Case · ⟨the Settlement cell's words⟩*. */
export function caseHeading(file: CaseFile): string {
  return `Case · ${caseSettlementWords(file)}`;
}

/** The facts line beneath the case's heading (§3.2): raised by its clock, the tokens, the amount, the reference. */
export function caseFactsLine(file: CaseFile): string {
  const raised = raisedLine(file.clock === "chain" ? file.raisedAt : null, file.raisedAt);
  const reference = `reference ${file.settlementRef ? truncate(file.settlementRef) : "not yet recorded"}`;
  if (file.order) return [raised, tokensWords(file.order.tokens), considerationWords(file.order.consideration), reference].join(" · ");
  // RAISED BY OTHERS (the reading's C5): the tokens summed over its legs, as the queue sums them — no amount.
  const tokens = file.legs.length === 0 ? "tokens not yet read back" : tokensWords(file.legs.reduce((sum, leg) => sum + leg.tokens, 0n));
  return [raised, tokens, reference].join(" · ");
}

/** The settlement-time verdict, as the case file said it, without its label (R-11, R-21, W2 addendum 1 ruling 8). */
function settlementVerdictValue(file: CaseFile): string {
  if (file.settlementVerdict) {
    if (!file.recordedRunBinds) return verdictWords(file.settlementVerdict);
    if (file.party) return afterLabel(PARTY_WORDS.settlementVerdict, "settlement-time verdict: ");
    return `${verdictWords(file.settlementVerdict)} · recorded ${clock(file.settlementVerdict.recordedAt)} by an attempt that did not complete — this run binds any decision (R-21)`;
  }
  if (file.referral.kind === "referred") return afterLabel(CASE_WORDS.notJudgedReferred, "settlement-time verdict: ");
  if (file.decision?.action === "INVEST") return "not yet judged — level 1 judges by the order-time verdict";
  return "not yet judged";
}

/** The referral, as the case file said it: its own word where the line opens with the outcome (`referred:`, `cleared:`); else after its label. */
function referralValue(referral: CaseReferral): string {
  const line = referralWords(referral);
  return line.startsWith("referral: ") ? afterLabel(line, "referral: ") : line;
}

/**
 * *THE CASE* CARD (§3.2; the reading's C5): every sentence the case file
 * printed about the case, as a row under its key — the chain's status, the
 * order and both verdicts (the operator's, for one raised by others), the
 * drift, the referral, and R-21's reading where there is one.
 */
export function caseCardRows(file: CaseFile): readonly CaseRow[] {
  const k = CASE_PAGE_WORDS.keys;
  const rows: CaseRow[] = [{ key: k.chainStatus, lines: [chainStatusWords(file.chainStatus)] }];
  if (file.kind === "issuance") {
    const order = file.order;
    rows.push(
      { key: k.order, lines: [order ? `${tokensWords(order.tokens)} · ${considerationWords(order.consideration)} · by ${order.investor} · placed ${clock(order.placedAt)}` : "not recorded"] },
      { key: k.orderVerdict, lines: [file.orderVerdict ? verdictWords(file.orderVerdict) : "not recorded"] },
      { key: k.settlementVerdict, lines: [settlementVerdictValue(file)] },
    );
  } else {
    rows.push(
      { key: k.order, lines: ["none — raised by others"] },
      { key: k.orderVerdict, lines: ["none — raised by others"] },
      { key: k.operatorVerdict, lines: [file.settlementVerdict ? verdictWords(file.settlementVerdict) : "none yet — awaiting a verdict"] },
    );
  }
  rows.push({ key: k.drift, lines: [afterLabel(driftWords(file), "drift: ")] }, { key: k.referral, lines: [referralValue(file.referral)] });
  if (file.provisional) rows.push({ key: k.provisional, lines: [provisionalLine(file.provisional)] });
  return rows;
}

/** One leg's seven cells (§3.2): the statuses the chain's words, as text — never a pill (§0.6). */
export function legCells(leg: CaseLeg): LegView {
  return {
    leg: String(leg.legId),
    tokens: num(leg.tokens),
    from: partyWords(leg.from),
    to: partyWords(leg.to),
    sender: leg.senderStatus,
    receiver: leg.receiverStatus,
    mediator: leg.mediatorStatus,
  };
}

/**
 * WHO HOLDS A CASE NOBODY HAS DECIDED, from its newest hold (chain chore 4; addendum 2, D) — the queue's own
 * `holder` shape, so the decision line and the Verdict cell say a hold in the same words. A hold the decision
 * ended, or one renewed by a later, is no holder here: the decision, or the newer hold, is.
 */
function holdHolderOf(file: CaseFile): CaseHolder {
  const [newest] = file.holds;
  if (newest?.status === "in force") return { kind: "held", by: newest.by, until: newest.until, reasonCode: newest.reasonCode };
  if (newest?.status === "expired") return { kind: "hold-expired", by: newest.by, expiredAt: newest.until };
  return { kind: "not-held" };
}

/**
 * The decision's lines, as the case file said them, the first without its label: a person's, a referred case's none
 * yet, the engine's or the operator's — and since R2a (stop 4 (c); the reading's F4), for a cleared case NOBODY TOOK
 * (no decision row, no hold) whose row records what held, the rules named first: who, then why; the lines follow.
 */
function decisionValueLines(file: CaseFile): (string | ToneLine)[] {
  const lines = decisionLinesAsBefore(file);
  const byTheRules = !file.personDecision && file.referral.kind === "cleared" && file.referral.record !== null && file.holds.length === 0;
  return byTheRules && file.referral.kind === "cleared" && file.referral.record ? [clearedByTheRulesLine(file.referral.record), ...lines] : lines;
}

/** The decision's lines before R2a named the rules — `decisionValueLines`' body, unchanged. */
function decisionLinesAsBefore(file: CaseFile): (string | ToneLine)[] {
  if (file.personDecision) {
    const [first = "", ...rest] = decisionLines(file.personDecision, file.completion);
    return [first === PARTY_WORDS.decision ? afterLabel(first, "decision: ") : afterLabel(first, "decision recorded: "), ...rest];
  }
  if (file.referral.kind === "referred") return [afterLabel(file.act?.kind === "open" ? CASE_WORDS.noneYetYours : CASE_WORDS.noneYet, "decision: ")];
  const decided = file.decision;
  if (!decided) return ["none recorded yet"];
  // UNDER THE ORDER-TIME VERDICT IT WAITS FOR THE MEDIATOR (R-11): "affirmed" only once the mediator's leg reads so.
  const mediatorAffirmed = file.legs.length > 0 && file.legs.every((leg) => leg.mediatorStatus === "affirmed");
  if (file.kind === "issuance" && decided.action === "INVEST" && decided.allowed && !mediatorAffirmed) {
    // A CLEARED CASE A PERSON HOLDS (chain chore 4; addendum 2, D — R-52): the line follows the hand. The engine
    // yields to it, so "level 1 affirms" would be false; A1's tone — amber for the reader whose act it is, plain for
    // anyone else, a party among them. No hand: as before. A person's decision: the branch above, as it stands.
    const holder = file.referral.kind === "cleared" && file.state === "pending" ? holdHolderOf(file) : null;
    if (holder?.kind === "held" || holder?.kind === "hold-expired") {
      const yours = file.act?.kind === "open";
      const hand = holder.kind === "held" ? `held by ${holder.by} until ${hhmm(holder.until)} UTC` : `hold expired ${hhmm(holder.expiredAt)} UTC — ${holder.by}`;
      const whose = yours ? VERDICT_WORDS.awaitingYours : VERDICT_WORDS.awaitingMediator;
      return [{ text: `pending — ${hand} — the engine stands down · ${whose}`, tone: yours ? "amber" : "plain" }];
    }
    return ["pending — level 1 affirms against the order-time verdict once both parties have affirmed"];
  }
  const whose = file.kind === "issuance" && decided.allowed ? "the platform affirmed against it (level 1)" : `the operator's ${decided.allowed ? "verdict" : "refusal"}`;
  return [`${decided.action} · ${decided.allowed ? "allowed" : "refused"} — ${whose}`];
}

/** The exceptions on this settlement, as `caseExceptionLines` says them, under the row's key: a line each after its heading, or its one sentence without its label. */
function exceptionsValue(file: CaseFile): string[] {
  const [head = "", ...lines] = caseExceptionLines(file);
  if (lines.length > 0) return lines;
  return [head === CASE_WORDS.exceptionsWithheld ? afterLabel(head, "exceptions: ") : afterLabel(head, `${CASE_WORDS.exceptions}: `)];
}

/**
 * *THE DECISION* CARD (§3.2): the decision and what it owes, the holds, the
 * exceptions on this settlement; for one raised by others, ours and the
 * chain's answer beside it (two witnesses, kept apart); and where the act is
 * closed — but by a decision, which says itself — the gate's sentence, last.
 * A party reads the grounds withheld, as `platform` withheld them.
 */
export function decisionCardRows(file: CaseFile, duties: CaseDuties | null = null): readonly CaseRow[] {
  const k = CASE_PAGE_WORDS.keys;
  const rows: CaseRow[] = [
    { key: k.decision, lines: decisionValueLines(file) },
    // W4 (§3.3; ruling 6.6): THE DUTIES ROW, beneath the decision — only where the act is OPEN, a referred case's or a
    // cleared case's a person may take, and the reader whose act it is holds the issuer seat too. Never on a closed act;
    // never a refusal: the decision stays the mediator's.
    ...(duties?.issues && file.act?.kind === "open" ? [{ key: k.duties, lines: [caseDutiesLine(duties)] }] : []),
    { key: k.holds, lines: file.holds.length === 0 ? [afterLabel(CASE_WORDS.noHolds, "holds: ")] : file.holds.map(holdWords) },
    { key: k.exceptions, lines: exceptionsValue(file) },
  ];
  if (file.kind === "external") {
    const decided = file.decision;
    rows.push({ key: k.ours, lines: [decided ? judgedPhrase(decided.allowed) : "no verdict recorded yet"] });
    rows.push(
      decided && file.chainAnswer
        ? { key: k.chain, lines: [], answer: chainAnswerWords(file.chainAnswer) }
        : { key: k.chain, lines: [file.chainStatus === null ? "no status published yet" : chainStatusWords(file.chainStatus)] },
    );
  }
  // A CLEARED CASE WITH ITS ACT OPEN (chain chore 4, ruling 9.4): whose it is, and until when, last — where the
  // retired refusal stood.
  if (file.act?.kind === "open" && file.referral.kind === "cleared") rows.push({ key: k.act, lines: [CASE_WORDS.clearedYours] });
  if (file.act?.kind === "closed" && file.act.refusal !== "decided") rows.push({ key: k.act, lines: [DECIDE_REFUSALS[file.act.refusal]] });
  return rows;
}

/**
 * The acts the gates admit, as links (§3.2): *Affirm · Refuse · Hold* — refuse
 * and hold once the second run refused (I-14) — *Complete the decision*, or
 * nothing. AND THE OPERATOR'S *REFUSE* (desk chore 8c, §0.5; addendum 1, A2):
 * on a settlement raised by others awaiting our verdict, for the reader the
 * page names — the page passes the refuse page's href for a reader who holds
 * the operator, and null for anyone else. Never beside the mediator's acts,
 * which are an issuance's.
 */
export function caseActs(file: CaseFile, actHref: (act: CaseActName) => string, refuseHref: string | null): readonly ActLink[] {
  if (refuseHref !== null && awaitsOperatorVerdict(file.kind, file.decision)) return [{ act: "refuse-settlement", text: REFUSE_WORDS.link, href: refuseHref }];
  if (file.act?.kind === "open") return file.act.acts.map((act) => ({ act, text: actButton(act), href: actHref(act) }));
  if (file.act?.kind === "complete") return [{ act: "complete", text: actButton("complete"), href: actHref("complete") }];
  return [];
}

/** Each act's page, in its words (§3.9; addendum 1, A5, A6): its heading, the sentence that says what it does, its one button. */
const ACT_PAGE_WORDS: Record<CaseActName, { heading: string; sentence: string; button: string }> = {
  affirm: {
    heading: "Affirm the case",
    sentence: "Affirming records your decision with its reason and queues the mediator's affirmation on chain; it cannot be undone.",
    button: CASE_WORDS.acts.affirm,
  },
  refuse: {
    heading: "Refuse the case",
    sentence: "Refusing records your decision with its reason, queues the mediator's refusal and posts the money's return; it cannot be undone.",
    button: CASE_WORDS.acts.refuse,
  },
  hold: {
    heading: "Hold the case",
    sentence: "Holding keeps the case for the hours you give; nothing moves on chain, and another mediator sees who has it and until when.",
    // A5: THE BUTTON SAYS HOLD — the hours are the field's beside it, which the page cannot follow without a script.
    button: CASE_WORDS.acts.hold,
  },
  complete: {
    heading: "Complete the decision",
    // A6: COMPLETING RECORDS — its event too, which `completeDecision` writes where it was lost (R-22).
    sentence: "Completing records what the decision still owes — its event, the mediator's act, the money's return — and nothing else.",
    button: "Complete the decision",
  },
};

/** What an act does, said where it is done (§3.9; addendum 1, A6). */
export function actSentence(act: CaseActName): string {
  return ACT_PAGE_WORDS[act].sentence;
}

/** An act page's heading (§3.9). */
export function actHeading(act: CaseActName): string {
  return ACT_PAGE_WORDS[act].heading;
}

/** An act page's one button (§3.9; addendum 1, A5). */
export function actButton(act: CaseActName): string {
  return ACT_PAGE_WORDS[act].button;
}

/** An act's reasons in words (§3.2): its own list, the platform's one map (`ACT_REASONS`) — the act page's select, in order. */
export function actReasons(act: DecideInput["act"]): readonly { code: string; words: string }[] {
  return ACT_REASONS[act].map((code) => ({ code, words: REASON_WORDS[code] }));
}

/** An act page's record of the case (§3.2): the settlement, the order, raised, the referral, the provisional reading where there is one. */
export function actRecordRows(file: CaseFile): readonly CaseRow[] {
  const k = CASE_PAGE_WORDS.keys;
  const rows: CaseRow[] = [
    { key: k.settlement, lines: [caseSettlementWords(file)] },
    { key: k.order, lines: [file.order ? `${tokensWords(file.order.tokens)} · ${considerationWords(file.order.consideration)}` : "none — raised by others"] },
    { key: k.raised, lines: [afterLabel(raisedLine(file.clock === "chain" ? file.raisedAt : null, file.raisedAt), "raised ")] },
    { key: k.referral, lines: [referralValue(file.referral)] },
  ];
  if (file.provisional) rows.push({ key: k.provisional, lines: [provisionalLine(file.provisional)] });
  return rows;
}

/**
 * WHAT *COMPLETE THE DECISION* WOULD COMPLETE (addendum 1, A6): the raise and
 * the money the decision owes, in its own lines' words, and the case's open
 * lost event — a `SettlementDecided` or `OrderReturned` never recorded, which
 * `completeDecision` writes (R-22). A closed one is owed nothing.
 */
export function owedLines(file: CaseFile): readonly string[] {
  const decision = file.personDecision;
  const lines: string[] = [];
  if (decision?.owes.raise) lines.push(`the mediator's ${decision.act === "affirm" ? "affirmation" : "refusal"}: ${CASE_WORDS.raiseOwed}`);
  if (decision?.owes.money) lines.push(CASE_WORDS.moneyOwed);
  if (file.exceptions !== "withheld") {
    for (const x of file.exceptions) {
      const lost = x.detail.kind === "event" && (x.detail.eventType === "SettlementDecided" || x.detail.eventType === "OrderReturned");
      if (lost && x.status !== "closed") lines.push(caseExceptionLine(x));
    }
  }
  return lines;
}

/**
 * THE CHAIN'S ANSWER HAS FOUR STATES — 9a ruling 1.2; SPELLED ONCE HERE (R-41),
 * the Refused table's and the case's decision card's. Two witnesses, kept
 * apart: the VERB from `rejectedAt`, the chain's word as harvested; the LINK
 * from `reject`, our evidence of where our extrinsic landed — by block number
 * (PR 10, 3(c)), the stored hash beside it as our claim, and the rows a
 * correction superseded counted after it (F-S7-3). It knows the verdict's
 * word (F-9a-F1-1): an allowed verdict's act is a mediate, never a reject.
 */
export function chainAnswerWords(s: Pick<JudgedExternal["settlement"], "verdictAllowed" | "reject" | "rejectedAt">): ChainAnswerView {
  const ours = s.verdictAllowed === true ? "mediate" : "reject";
  const link = s.reject ? { text: CASE_WORDS.subscan, href: subscanBlock(s.reject.blockNumber) } : null;
  const tail = s.reject ? `block hash ${truncate(s.reject.blockHash)}${s.reject.superseded > 0 ? ` · ${supersededWords(s.reject.superseded)}` : ""}` : null;
  if (s.rejectedAt && s.reject) return { lead: "rejected on chain", link, tail };
  if (!s.rejectedAt && s.reject) return { lead: `${ours} submitted · not yet harvested`, link, tail };
  if (!s.rejectedAt && !s.reject) return { lead: ours === "reject" ? "refused · reject not yet on chain" : "mediate not yet on chain", link: null, tail: null };
  return { lead: "rejected on chain · extrinsic not recorded", link: null, tail: null };
}

/**
 * A settlement raised by others' legs, a line each — a party of ours BY NAME,
 * as the queue names it (desk chore 9, R-43: the participation id the list it
 * replaced printed is gone), "someone not on your books" where no account of
 * ours holds the key, never a raw key — or, with none, ruling 36's two: still
 * coming, or finished and empty. The refuse page's record, since desk chore 8c
 * retired the tables that shared it; the names its own read's (`nameIngestedLegs`).
 */
function ingestedLegLines(s: IngestedForRefusal["settlement"], legs: readonly NamedLeg[]): string[] {
  if (legs.length === 0) return [s.ingestDisposition ? REFUSE_WORDS.noLegHere : REFUSE_WORDS.legsNotRead];
  return legs.map((leg) => `leg ${leg.legId} · ${tokensWords(leg.amount)} · from ${partyWords(leg.sender)} to ${partyWords(leg.receiver)}`);
}

/** A reference's short form, or that the chain has not yet named it — the refuse page's record. */
const referenceCell = (settlementRef: string | null): string => (settlementRef ? truncate(settlementRef) : REFUSE_WORDS.referenceNotRecorded);

/** The refuse page's record of the settlement (§3.3): reference, raised, the legs, the chain's status. */
export function refuseRecordRows(row: IngestedForRefusal, legs: readonly NamedLeg[]): readonly CaseRow[] {
  const s = row.settlement;
  const k = REFUSE_WORDS.keys;
  return [
    { key: k.reference, lines: [referenceCell(s.settlementRef)] },
    { key: k.raised, lines: [afterLabel(raisedLine(s.raisedAt, s.createdAt), "raised ")] },
    { key: k.legs, lines: ingestedLegLines(s, legs) },
    { key: k.chainStatus, lines: [`${chainStatusWords(s.chainStatus)}${s.chainStatus === 3 ? " · cleared" : ""}`] },
  ];
}

/**
 * THE BURST'S ROWS, ONE MAKER (the order §0.4; rule 9): the evidence page's and
 * the case page's — a step's evidence row and a settlement's are one type.
 * The step; the block through `num` with the stored hash beneath it (our
 * claim); the act's first observation, in the clock with seconds (R1b; §2a
 * rule 6 as amended), with a correction beneath, counted; the extrinsic; the
 * witness by block number. Each step's events, which no column can hold,
 * follow as lines.
 */
export function evidenceBurstOf(evidence: readonly EvidenceRow[]): EvidenceView["burst"] {
  return {
    rows: evidence.map((row) => ({
      key: `${row.step}-${row.blockNumber.toString()}`,
      step: row.step,
      block: num(row.blockNumber),
      blockHash: `block hash ${truncate(row.blockHash)}`,
      // R1b (stop 1; addendum 1, E): the evidence page's rows take the clock with seconds — §2a rule 6 as amended.
      firstObserved: clockSeconds(row.firstObservedAt),
      corrected: row.superseded > 0 ? `corrected ${clockSeconds(row.observedAt)} · ${supersededWords(row.superseded)}` : null,
      extrinsic: row.extrinsicHash ? truncate(row.extrinsicHash) : EVIDENCE_WORDS.extrinsicNotRecorded,
      href: subscanBlock(row.blockNumber),
    })),
    events: evidence.map((row) => `${row.step} · ${row.events}`),
  };
}

// ─── DESK CHORE 8b — the Audit tab's four cards and two tables, the auditor's act pages (the brief §3.4, §3.5, §3.9; addendum 1) ───

/**
 * THE AUDIT TAB'S CARD WORDS (desk chore 8b, §3.4; addendum 1, A1, A2): the
 * cards' titles — the drawing's, *Evidence* where the attestation file keeps
 * *Evidence completeness* (`AUDIT_WORDS.evidence`) — the record keys, the
 * disclosures' and the tables' words. The file's words do not move.
 */
export const AUDIT_CARD_WORDS = {
  cards: {
    capTable: "Cap table",
    supply: "Supply check",
    coverage: "Verdict coverage",
    evidence: "Evidence",
    exceptions: "Exceptions",
    attestations: "Attestations",
  },
  keys: {
    holders: "holders",
    unissued: "unissued",
    since: "since attested",
    checks: "the checks",
    declared: "declared",
    chainReported: "chain-reported",
    settled: "settled",
    inPositions: "in positions",
    refusals: "refusals",
    settlements: "settlements",
    sixSteps: "the six steps",
    missing: "missing",
  },
  // DESK CHORE 9 (addendum 1, G): the Cap table card's link to the Holders tab — a disclosure's summary until then.
  showHolders: "Show the holders",
  showRefusals: "Show the refusals",
  coverageColumns: ["Tokens", "Reference", "Decision"],
  refusalsColumns: ["Tokens", "Reference", "Sender", "Receiver"],
  exceptionsColumns: ["Finding", "Settlement", "State", "When", ""],
  attestationsColumns: ["By", "Block", "Period", "Attested", "Supply", "File"],
  record: "Record an exception",
  attest: "Attest",
  none: "none yet",
  /** The act pages' record cards (§3.5): an exception's, and the checks the attest page freezes. */
  theException: "The exception",
  theChecks: "The checks",
} as const;

/** A record row of an Audit card (§3.4): its key, and its lines in their tones. */
export interface AuditRow {
  key: string;
  lines: readonly ToneLine[];
}

/**
 * A disclosure table's cell (desk chore 8c, §3.5): a fact; a toned line (an
 * uncovered decision amber, an absent side muted); the stacked Decision cell;
 * or a link — the Reference opening its case (ruling 6.1).
 */
export type AuditCell = string | ToneLine | StackedCell | { text: string; href: string };

/** A native disclosure inside a card (§3.4; ruling 6.5; A2): its summary's words and the table it opens. */
export interface AuditDisclosure {
  summary: string;
  columns: readonly string[];
  rows: readonly { key: string; cells: readonly AuditCell[] }[];
}

/** One of the four cards (§3.4): its title, its result as the aside, its rows, its disclosures — and the link at its foot, where it has one (desk chore 9, addendum 1, G). */
export interface AuditCardView {
  title: string;
  aside: ToneLine;
  rows: readonly AuditRow[];
  disclosures: readonly AuditDisclosure[];
  link: { text: string; href: string } | null;
}

const said = (text: string, tone: LineTone = "plain"): ToneLine => ({ text, tone });
const auditRow = (key: string, ...lines: (string | ToneLine)[]): AuditRow => ({
  key,
  lines: lines.map((line) => (typeof line === "string" ? said(line) : line)),
});

/**
 * THE CAP TABLE CARD (§3.4; addendum 1, A1): its block as the aside — the
 * cursor's, or one chosen; the refusal's sentence where the block is above
 * the cursor (muted: the reader's own `?block=`) or there is no cursor (amber:
 * nothing can be attested and no check is at a block — the one state here that
 * needs a person, rule 5); the holders, the unissued, the diff since the last
 * attestation without its block — the Attestations card's aside names the
 * last, and the diff is always against it; *the checks* in the tree's two
 * spellings where the card is not at the cursor, so a chosen block is never
 * taken for the checks' own. DESK CHORE 9 (the order §0.7; addendum 1, G):
 * THE HOLDERS' DISCLOSURE IS A LINK — *Show the holders*, its words kept and
 * its use changed — to the Holders tab, at the card's foot, read and refused
 * alike: the register's own tab, live for the auditor, holds the table.
 */
export function capTableCard(view: TokenisedAudit, now: Date, holdersHref: string | null): AuditCardView {
  // NULL ONLY WHERE NO CARD IS DRAWN: the attest page reads the card's aside alone.
  const link = holdersHref === null ? null : { text: AUDIT_CARD_WORDS.showHolders, href: holdersHref };
  const k = AUDIT_CARD_WORDS.keys;
  const fmt = tokenFigure(view.decimals);
  const table = view.capTable;
  const title = AUDIT_CARD_WORDS.cards.capTable;
  const checks = auditRow(k.checks, checksAtWords(view.cursor, num));
  if (table.kind === "refused") {
    const aside =
      table.reason === "above-cursor" && view.cursor ? said(capRefusalWords(table.requested, view.cursor, num), "muted") : said(AUDIT_WORDS.noCursor, "amber");
    return { title, aside, rows: [checks], disclosures: [], link };
  }
  const atCursor = table.basis === "cursor";
  const holders = table.holders;
  // WHY THE CURSOR STANDS STILL (chain chore 3, the order §0.7): at the cursor, while the watcher is halted, the halt's
  // age after the block, in amber — a chosen block is the reader's own read and says nothing of it.
  const haltedAt = atCursor ? (view.observed?.watchHaltedAt ?? null) : null;
  const head = `at block ${num(table.block)} — ${atCursor ? "the cursor" : "chosen"}`;
  return {
    title,
    aside: haltedAt === null ? said(head, "muted") : said(`${head} · the watcher halted ${ageWords(haltedAt, now)} ago`, "amber"),
    rows: [
      auditRow(
        k.holders,
        holders.length === 0 ? AUDIT_CARD_WORDS.none : holders.length === 1 ? `one — ${holderName(holders[0]!)} · ${fmt(holders[0]!.tokens)}` : count(holders.length, "holder"),
      ),
      auditRow(k.unissued, `${fmt(table.unissued)} of ${fmt(view.supply.declared)} — with ${view.issuer}`),
      auditRow(k.since, !atCursor ? AUDIT_WORDS.diffAtCursorOnly : table.since ? sinceWords(table.since, fmt) : AUDIT_WORDS.noAttestation),
      ...(atCursor ? [] : [checks]),
    ],
    disclosures: [],
    link,
  };
}

/** The supply check's verdict in words — the card's aside and the attestation's Supply cell, one phrasing. */
function supplyVerdict(agree: boolean, disagreements: readonly SupplyDisagreement[]): string {
  return agree ? "the four agree" : disagreements.includes("readback-missing") ? "not agreed — the chain's figure is not yet read back" : "the four do not agree";
}

/**
 * THE SUPPLY CHECK CARD (§3.4): its verdict the aside — `the four agree`
 * muted; amber where they do not, or where the chain's figure is not yet read
 * back — and the four figures as rows, a figure the record does not hold yet
 * muted (rule 5).
 */
export function supplyCard(view: TokenisedAudit): AuditCardView {
  const k = AUDIT_CARD_WORDS.keys;
  const fmt = tokenFigure(view.decimals);
  const s = view.supply;
  return {
    title: AUDIT_CARD_WORDS.cards.supply,
    aside: said(supplyVerdict(s.agree, s.disagreements), s.agree ? "muted" : "amber"),
    rows: [
      auditRow(k.declared, `${fmt(s.declared)} — the platform`),
      auditRow(k.chainReported, s.chainReported === null ? said("not yet read back", "muted") : `${fmt(s.chainReported)} — read back from the chain`),
      auditRow(k.settled, fmt(s.settled)),
      auditRow(k.inPositions, fmt(s.inPositions)),
    ],
    disclosures: [],
    link: null,
  };
}

/** The refusals row's words: none; one, by what became of its revert; several, `refusalsPhrase`'s count. */
function refusalsWords(refusals: readonly AuditRefusalRow[]): string {
  if (refusals.length === 0) return "none, no revert owed";
  if (refusals.length === 1) {
    const revert = refusals[0]!.revert;
    return `1 — ${revert === "not-owed" ? "no revert owed" : `its revert ${revert === "in-progress" ? "in progress" : revert === "completed" ? "completed" : "not completed"}`}`;
  }
  return `${num(refusals.length)} — ${refusalsPhrase(refusals.map((r) => r.revert))}`;
}

/**
 * VERDICT COVERAGE'S RESULT, ITS ASIDE (§3.4; A2): the count — `8 of 8 carry
 * their decision` muted, or the uncovered in amber. Lifted out of
 * `coverageCard` by desk chore 8c (rule 9) so the attest page's record reads
 * the one maker without the card's case links.
 */
function coverageAside(view: TokenisedAudit): ToneLine {
  const { settled, covered } = view.coverage;
  const uncovered = settled - covered;
  return settled === 0
    ? said(AUDIT_WORDS.noSettled, "muted")
    : uncovered === 0
      ? said(`${num(covered)} of ${num(settled)} ${covered === 1 ? "carries its" : "carry their"} decision`, "muted")
      : said(`${num(uncovered)} of ${num(settled)} settled without a recorded decision`, "amber");
}

/**
 * VERDICT COVERAGE (§3.4; addendum 1, A2, A5): the aside the count — `8 of 8
 * carry their decision` muted, or the uncovered in amber; the settled and the
 * refusals as rows, the refusals amber where a revert is not completed (not
 * where one is in progress — moving, not stuck); and behind the two
 * disclosures, the settled table and the refusals', each side in its column
 * without its name, a refusal that owed none saying so in Sender (ruling 36's
 * shape). No disclosure where there is nothing to open. DESK CHORE 8c (§3.5;
 * rulings 6.1, 6.6): the settled table's Reference a link to its case, its
 * Decision stacked (`coverageDecisionCell`), the uncovered amber; an absent
 * side `nothing of ours`, muted — never an empty cell.
 */
export function coverageCard(view: TokenisedAudit, caseHref: (settlementId: string) => string): AuditCardView {
  const k = AUDIT_CARD_WORDS.keys;
  const fmt = tokenFigure(view.decimals);
  const { settled, covered, rows } = view.coverage;
  const uncovered = settled - covered;
  const aside = coverageAside(view);
  const settledWords =
    settled === 0
      ? AUDIT_CARD_WORDS.none
      : uncovered === 0
        ? `${num(settled)} — ${settled === 1 ? "it carries" : "every one carries"} the decision that signed it`
        : `${num(settled)} — ${covered === 0 ? "none carries" : `${num(covered)} ${covered === 1 ? "carries" : "carry"}`} the decision that signed ${covered === 1 ? "it" : "them"}`;
  const refusals = view.refusals;
  const disclosures: AuditDisclosure[] = [];
  if (rows.length > 0) {
    disclosures.push({
      summary: rows.length === 1 ? "Show the one settled" : `Show the ${num(rows.length)} settled`,
      columns: AUDIT_CARD_WORDS.coverageColumns,
      rows: rows.map((r) => ({
        key: r.settlementId,
        cells: [fmt(r.tokens), { text: auditRef(r.settlementRef), href: caseHref(r.settlementId) }, coverageDecisionCell(r)],
      })),
    });
  }
  if (refusals.length > 0) {
    const side = (r: AuditRefusalRow, which: RevertSide): AuditCell => {
      const x = r.sides.find((s) => s.side === which);
      return x ? revertSideWords(x) : said(NOTHING_OF_OURS, "muted");
    };
    disclosures.push({
      summary: AUDIT_CARD_WORDS.showRefusals,
      columns: AUDIT_CARD_WORDS.refusalsColumns,
      rows: refusals.map((r) => ({
        key: r.settlementId,
        // A REFUSAL THAT OWED NONE carries no side (the platform's `sides`: none where nothing of ours was affirmed): its Sender says so, its Receiver `nothing of ours`.
        cells: [fmt(r.tokens), auditRef(r.settlementRef), r.revert === "not-owed" ? NO_REVERT_OWED : side(r, "sender"), side(r, "receiver")],
      })),
    });
  }
  return {
    title: AUDIT_CARD_WORDS.cards.coverage,
    aside,
    rows: [auditRow(k.settled, settledWords), auditRow(k.refusals, said(refusalsWords(refusals), refusals.some((r) => r.revert === "not-completed") ? "amber" : "plain"))],
    disclosures,
    link: null,
  };
}

/**
 * EVIDENCE (§3.4): the aside `nothing missing` muted, or the count missing in
 * amber; the settlements' counts and the six steps as rows; a gap a line each,
 * amber, the floor's *the chain has not shown it yet* where it is one (R-24).
 */
export function evidenceCard(view: TokenisedAudit): AuditCardView {
  const k = AUDIT_CARD_WORDS.keys;
  const e = view.evidence;
  const gaps = e.rows.flatMap((r) => r.missing.map((step) => said(evidenceGapWords(r, step), "amber")));
  return {
    title: AUDIT_CARD_WORDS.cards.evidence,
    aside: gaps.length === 0 ? said("nothing missing", "muted") : said(`${num(gaps.length)} step${plural(gaps.length)} missing`, "amber"),
    rows: [
      auditRow(k.settlements, `${num(e.settlements)} · ${num(e.expected)} steps expected · ${num(e.present)} present`),
      auditRow(k.sixSteps, SIX_STEPS),
      ...(gaps.length === 0 ? [] : [auditRow(k.missing, ...gaps)]),
    ],
    disclosures: [],
    link: null,
  };
}

/** THE EXCEPTIONS CARD'S ASIDE (§3.4): none raised and none recorded; the count by status — amber while one is open. */
export function exceptionsAside(view: TokenisedAudit): ToneLine {
  const summary = exceptionsSummary(view.exceptions);
  return said(summary, view.exceptions.some((x) => x.status === "open") ? "amber" : "muted");
}

/** One row of the Exceptions table (§3.4; A3): five cells — the finding, the subject stacked, the state stacked, the clock, the acts. */
export interface ExceptionRowView {
  finding: string;
  settlement: StackedCell;
  /** The settlement's case, a page the auditor reads (desk chore 8c, §4; ruling 6.1) — null for the asset or a holder, which are no case. */
  settlementHref: string | null;
  state: { pill: ExceptionStatus; lines: readonly string[]; beneath: readonly string[] };
  when: StackedCell;
  acts: readonly { text: string; href: string }[];
}

/** The acts' links, as the table and the drawing capitalise them. */
const AUDIT_ACT_LINKS: Record<ExceptionActName, string> = { explain: "Explain", close: "Close", reopen: "Reopen" };

/**
 * AN EXCEPTION, A ROW (§3.4; addendum 1, A3): the finding — a finding's own
 * words in quotes, a derived one's kind and detail; the subject stacked, its
 * tokens over its reference; the state a pill with who acted last beneath it
 * — no act word, the pill says it — and their note beneath that; when — the
 * latest act's clock, or the subject's own, and each act on its own line
 * beneath where there is more than one; the acts its status admits
 * (`ACTS_BY_STATUS`), each a link to its page.
 */
export function exceptionCells(
  x: AuditException,
  view: TokenisedAudit,
  actHref: (act: ExceptionActName) => string,
  caseHref: (settlementId: string) => string,
): ExceptionRowView {
  const facts = auditFacts(view);
  const last = latestOf(x.history);
  const act = last ? exceptionActOf(last) : null;
  return {
    finding: x.detail.kind === "finding" ? facts.detail(x) : `${x.kind} · ${facts.detail(x)}`,
    settlement: facts.subjectStacked(x),
    // A SETTLEMENT'S SUBJECT OPENS ITS CASE (desk chore 8c, §4; ruling 6.1); the asset and a holder are no case.
    settlementHref: x.settlementId ? caseHref(x.settlementId) : null,
    state: {
      pill: x.status,
      lines: x.latest ? [`by ${x.latest.by} (auditor)`] : [],
      // A FINDING'S RECORDING CARRIES NO NOTE OF ITS OWN: its note is the finding, in the first column.
      beneath: x.latest && act !== "recorded" ? [`"${x.latest.note}"`] : [],
    },
    when: {
      lines: [x.latest ? clock(x.latest.at) : x.at ? clock(x.at) : "—"],
      beneath: x.history.length > 1 ? x.history.map((r) => `${exceptionActOf(r)} ${clock(r.at)}`) : [],
    },
    acts: ACTS_BY_STATUS[x.status].map((name) => ({ text: AUDIT_ACT_LINKS[name], href: actHref(name) })),
  };
}

/** The rows on keys the checks no longer raise (W2 §4.4), beneath the table, muted, with no link — their line as W2 wrote it. */
export function exceptionHistoryLines(view: TokenisedAudit): string[] {
  return view.exceptionHistory.map(historyLine);
}

/** THE ATTESTATIONS CARD'S ASIDE (§3.4; §0.4): how many, and the last one's block — or none yet. Never amber: an attestation is a record, not a check. */
export function attestationsAside(count: number, lastBlock: bigint | null): ToneLine {
  return said(count === 0 || lastBlock === null ? AUDIT_CARD_WORDS.none : `${num(count)} · the last at block ${num(lastBlock)}`, "muted");
}

/**
 * A PERIOD AS THE TABLE WRITES IT (addendum 1, A4): the one day where the two
 * agree; the month and year once where they agree — `2 – 10 Oct 2026`, `28 Sep
 * – 3 Oct 2026` — and both whole across a year. `attestationPeriod` stays the
 * file's.
 */
export function periodCell(from: string, to: string): string {
  const [a, b] = [day(storedDay(from)), day(storedDay(to))];
  if (a === b) return a;
  const [ad, am, ay] = a.split(" ");
  const [bd, bm, by] = b.split(" ");
  if (ay !== by) return `${a} – ${b}`;
  if (am !== bm) return `${ad} ${am} – ${b}`;
  return `${ad} – ${bd} ${bm} ${by}`;
}

/** One row of the Attestations table (§3.4; A4): six cells — the File cell `file` with the sum's short form, the full sum its title. */
export interface AttestationRowView {
  by: string;
  block: string;
  period: string;
  attested: string;
  supply: string;
  file: { text: string; href: string; sum: string; title: string };
}

/** AN ATTESTATION, A ROW (§3.4; A4): what the row froze, never today's read — the supply in the attestation line's three phrasings. */
export function attestationCells(a: AttestationLine, href: string, decimals: number): AttestationRowView {
  const r = a.results.supply;
  return {
    by: a.by,
    block: num(a.block),
    period: periodCell(a.periodFrom, a.periodTo),
    attested: clock(a.at),
    supply: r.agree ? `the four agree at ${tokenFigure(decimals)(BigInt(r.inPositions))}` : supplyVerdict(r.agree, r.disagreements),
    file: { text: AUDIT_WORDS.file, href, sum: truncate(a.documentSha256), title: a.documentSha256 },
  };
}

/** The auditor's five acts, each a page (§3.5): explain, close, reopen an exception; record one; attest. */
export type AuditActPage = ExceptionActName | "record" | "attest";

/** EACH ACT PAGE'S WORDS (§3.5, §3.9): its heading, the sentence that says what it records, its one button. The brief's for record and attest; the three on an exception the Builder's, said in the PR. */
const AUDIT_ACT_PAGE_WORDS: Record<AuditActPage, { heading: string; sentence: string; button: string }> = {
  explain: {
    heading: "Explain an exception",
    sentence: "Explaining records why this exception stands, in your note; it stays on the list until it is closed, and every change keeps who, when and why.",
    button: "Explain",
  },
  close: {
    heading: "Close an exception",
    sentence: "Closing records that this exception needs nothing more, in your note; it can be reopened, and every change keeps who, when and why.",
    button: "Close",
  },
  reopen: {
    heading: "Reopen an exception",
    sentence: "Reopening records that this exception needs a person again, in your note; every change keeps who, when and why.",
    button: "Reopen",
  },
  record: {
    heading: "Record an exception",
    sentence: "A finding of yours, on a settlement, a holder or the asset; it stands until you close it, and every change keeps who, when and why.",
    button: "Record",
  },
  attest: {
    heading: "Attest",
    sentence:
      "Attesting freezes the cap table and the four checks at the cursor, with the exceptions in scope and your finding, as a document with its sum; it cannot be changed, only followed by another.",
    button: "Attest",
  },
};

/** What an auditor's act records, said where it is done (§3.5, §3.9). */
export function auditActSentence(act: AuditActPage): string {
  return AUDIT_ACT_PAGE_WORDS[act].sentence;
}

/** An auditor's act page's heading. */
export function auditActHeading(act: AuditActPage): string {
  return AUDIT_ACT_PAGE_WORDS[act].heading;
}

/** An auditor's act page's one button. */
export function auditActButton(act: AuditActPage): string {
  return AUDIT_ACT_PAGE_WORDS[act].button;
}

/** AN EXCEPTION'S RECORD, ON ITS ACT PAGE (§3.5): kind, subject, block, detail, status, who acted last — nobody, muted, where the checks raised it and no one has acted. */
export function exceptionRecordRows(x: AuditException, view: TokenisedAudit): readonly AuditRow[] {
  const facts = auditFacts(view);
  const latest = latestWords(x);
  return [
    auditRow("kind", x.kind),
    auditRow("subject", facts.subject(x)),
    auditRow("block", x.block === null ? "not recorded" : num(x.block)),
    auditRow("detail", facts.detail(x)),
    auditRow("status", x.status),
    auditRow("last", latest ?? said("nobody yet — raised by the checks", "muted")),
  ];
}

/**
 * A HELD KEY'S RECORD (the order §0.5; addendum 1, §B): a key the checks no
 * longer raise, held by the auditor's rows on it — the newest ruling its
 * status: its kind, its subject, that it is no longer raised, its status, who
 * set it and why. `rows` the key's own, newest first, as the history holds them.
 */
export function heldRecordRows(rows: readonly ExceptionRow[], view: TokenisedAudit): readonly AuditRow[] {
  const newest = rows[0];
  if (!newest) return [];
  const settlementRef = view.subjects.settlements.find((s) => s.id === newest.settlementId)?.settlementRef ?? null;
  return [
    auditRow("kind", newest.kind),
    auditRow("subject", auditFacts(view).subject({ settlementId: newest.settlementId, settlementRef, accountKey: newest.accountKey })),
    auditRow("detail", AUDIT_WORDS.noLongerRaised),
    auditRow("status", newest.status),
    auditRow("last", `${exceptionActOf(newest)} by ${newest.by} (auditor) · ${clock(newest.at)} — "${newest.note}"`),
  ];
}

/** THE ATTEST PAGE'S RECORD (§3.5; §0.7): the cursor it attests at, and the four checks' results as rows — each card's aside, in its tone. */
export function attestRecordRows(view: TokenisedAudit, now: Date): readonly AuditRow[] {
  const cursor = view.cursor;
  return [
    auditRow("cursor", cursor ? `at block ${num(cursor.block)} — the projection's cursor, ${ageWords(cursor.at, now)} ago` : said(AUDIT_REFUSALS["no-cursor"], "amber")),
    auditRow("cap table", capTableCard(view, now, null).aside),
    auditRow("supply", supplyCard(view).aside),
    auditRow("coverage", coverageAside(view)),
    auditRow("evidence", evidenceCard(view).aside),
  ];
}

/** THE ATTEST FORM'S DEFAULTS (§0.7; the order §10.3): from the burst's day — today where none is recorded — to today, `YYYY-MM-DD`, a date input's values. */
export function attestDefaults(view: TokenisedAudit, now: Date): { from: string; to: string } {
  return { from: isoDay(view.tokenisedAt ?? now), to: isoDay(now) };
}

/** THE RECORD PAGE'S SUBJECTS (W2 ruling 12; §3.5): this asset's settlements, its holders today by name and key, the asset — as the tab's form offered them. */
export function recordSubjects(view: TokenisedAudit): { value: string; label: string }[] {
  return [
    ...view.subjects.settlements.map((s) => ({ value: `settlement:${s.id}`, label: `${auditRef(s.settlementRef)} · ${s.id.slice(0, 8)}` })),
    ...view.subjects.holders.map((h) => ({
      value: `holder:${h.accountKey}`,
      label: h.party.kind === "unknown" ? holderName(h) : `${h.party.name} · ${truncate(h.accountKey)}`,
    })),
    { value: "asset", label: AUDIT_WORDS.theAsset },
  ];
}

/**
 * WHAT GOES BACK TO THE FORM THAT WAS FILLED (desk chore 8b, §0.6; addendum
 * 1): the form's own terms — not understood, a subject off the list, a period
 * out of order, a finding missing — and a fault. Every success and every
 * other refusal is the Audit tab's. ONE LIST, read by `actOnAudit` to decide
 * where it answers and by the act pages to decide what they say.
 */
export const AUDIT_FORM_ANSWERS = ["invalid", "not-this-asset", "not-a-holder", "period", "finding-required", "failed"] as const satisfies readonly AuditMessage[];

/** `?msg=` as one of an auditor's act page's own answers, in its sentence — or nothing: a member of the list by value, never a name the prototype lends. */
export function auditFormAnswerOf(value: string | undefined): string | null {
  return value !== undefined && (AUDIT_FORM_ANSWERS as readonly string[]).includes(value) ? AUDIT_MESSAGES[value as AuditMessage] : null;
}

// ─── DESK CHORE 9 — the Holders tab (the order §0.5; the brief §2.C, §2.D) ───

/**
 * THE HOLDERS TAB'S WORDS (desk chore 9, the order §0.5): the card's title,
 * the controls, the six columns, the cut's two links — one home, read by name
 * (`w3-words.test.ts`). The sentences that carry a figure are the builders
 * beneath, each a row of `words-table.test.ts`.
 */
export const HOLDERS_WORDS = {
  title: "Holders",
  search: "Search",
  searchPlaceholder: "name or key",
  asAtBlock: "as at block",
  read: "Read",
  download: "Download CSV",
  columns: ["Holder", "Held", "Of issued", "Since", "Last settled", "Settlements"],
  earlier: "earlier",
  later: "later",
} as const;

/** The card's aside (§0.5): the block the register is read at, and where the cursor stands when the block is chosen. */
export function holdersAside(block: bigint, basis: "cursor" | "chosen", cursor: { block: bigint } | null): string {
  return basis === "cursor" || cursor === null ? `at block ${num(block)} — the cursor` : `at block ${num(block)} — chosen · the cursor is at ${num(cursor.block)}`;
}

/** The totals line beneath the table (§0.5): `issued 590 of 5,000 · unissued 4,410 — with Walkthrough Holdings Ltd`. */
export function holdersTotals(issued: bigint, declared: bigint, unissued: bigint, issuer: string, decimals: number): string {
  const fmt = tokenFigure(decimals);
  return `issued ${fmt(issued)} of ${fmt(declared)} · unissued ${fmt(unissued)} — with ${issuer}`;
}

/** The cut, where the view is cut (§0.5): `holders 1–100 of 237`. */
export const holdersCut = (from: number, to: number, total: number): string => `holders ${num(from)}–${num(to)} of ${num(total)}`;

/** A search that matched nothing (§0.5): `no holder matches "zzz"`. */
export const noHolderMatches = (q: string): string => `no holder matches "${q}"`;

/** A block with no position yet (§0.5): `no holder at this block — issued 0 of 5,000`. */
export function noHolderAtBlock(declared: bigint, decimals: number): string {
  const fmt = tokenFigure(decimals);
  return `no holder at this block — issued ${fmt(0n)} of ${fmt(declared)}`;
}

/** A hidden input a form carries so the other control's value, and the sort, survive it (§0.5). */
export type HiddenField = readonly [name: string, value: string];

/** One holder's row as it draws, finished on the server (rule 19): the Holder cell's two lines and its title, the five figures. */
export interface HolderRowView {
  key: string;
  name: string;
  shortKey: string;
  fullKey: string;
  held: string;
  ofIssued: string;
  since: string;
  lastSettled: string;
  settlements: string;
}

/** A header as the table draws it: the column's words, the link that sorts by it, and which way where it is the sorted one. */
export interface HolderHeadView {
  text: string;
  href: string;
  sort?: "ascending" | "descending";
}

/** The two forms and the link, as they draw (§0.5): each form's hidden inputs and its field's value; the CSV's address, where there is a register to file. */
export interface HoldersControlsView {
  search: { q: string; hidden: readonly HiddenField[] };
  block: { value: string; hidden: readonly HiddenField[] };
  csvHref: string | null;
}

/** THE HOLDERS TAB, FINISHED ON THE SERVER (desk chore 9, the order §0.5; addendum 1, H) — or the one sentence where there is no register. */
export type HoldersTabView =
  | { kind: "sentence"; text: string }
  | {
      kind: "register";
      aside: ToneLine;
      controls: HoldersControlsView;
      /** The table's heads and rows — or, in its place, the one sentence: a search with no match, a block with no position. Null on a refused block. */
      table: { heads: readonly HolderHeadView[]; rows: readonly HolderRowView[] } | { empty: string } | null;
      totals: string | null;
      cut: { line: string; earlier: string | null; later: string | null } | null;
    };

/**
 * THE HOLDERS TAB'S VIEW (desk chore 9, the order §0.5; addendum 1, A, H):
 * the read and the page's state made into what the card draws. Not tokenised,
 * the one sentence. A refused block: the Audit's sentence in the Audit's tone
 * as the aside — muted above the cursor, the reader's own ask; amber with no
 * cursor — and THE CONTROLS KEPT, so a reader who typed a block above the
 * cursor can type another; no table, no file. Read: the aside the block; the
 * forms each carrying the other's value and the sort; the CSV at the block
 * the view read at; the six heads, each a link that sorts; the hundred rows of
 * the listing's cut — or the sentence in the table's place; the totals; the
 * cut where there is one.
 */
export function holdersTabView(view: HoldersView, state: HoldersState, base: string): HoldersTabView {
  if (!view.tokenised) return { kind: "sentence", text: AUDIT_WORDS.notTokenised };
  const register = view.register;
  const blockValue = state.block === null ? "" : state.block.toString();
  const controls: HoldersControlsView = {
    search: {
      q: state.q,
      hidden: [["tab", "holders"], ...(state.block === null ? [] : [["block", blockValue] as const]), ["sort", state.sort], ["dir", state.dir]],
    },
    block: {
      value: blockValue,
      hidden: [["tab", "holders"], ...(state.q === "" ? [] : [["q", state.q] as const]), ["sort", state.sort], ["dir", state.dir]],
    },
    csvHref: register.kind === "read" ? csvHref(base, state, register.block) : null,
  };
  if (register.kind === "refused") {
    const aside =
      register.reason === "above-cursor" ? said(capRefusalWords(register.requested, { block: register.cursor }, num), "muted") : said(AUDIT_WORDS.noCursor, "amber");
    return { kind: "register", aside, controls, table: null, totals: null, cut: null };
  }
  const fmt = tokenFigure(view.decimals);
  const cut = holdersPage(register.holders, state);
  const heads = HOLDER_SORTS.map(
    (sort, i): HolderHeadView => ({
      text: HOLDERS_WORDS.columns[i]!,
      href: headerHref(base, state, sort),
      ...(state.sort === sort ? { sort: state.dir === "asc" ? ("ascending" as const) : ("descending" as const) } : {}),
    }),
  );
  const table =
    register.holders.length === 0
      ? { empty: noHolderAtBlock(view.declared, view.decimals) }
      : cut.total === 0
        ? { empty: noHolderMatches(state.q) }
        : {
            heads,
            rows: cut.rows.map(
              (h): HolderRowView => ({
                key: h.accountKey,
                name: holderName(h),
                shortKey: truncate(h.accountKey),
                fullKey: h.accountKey,
                held: fmt(h.held),
                ofIssued: `${ofIssued(h.held, register.issued)}%`,
                since: h.since ? day(h.since) : "—",
                lastSettled: h.lastSettled ? day(h.lastSettled) : "—",
                settlements: num(h.settlements),
              }),
            ),
          };
  const page = (n: number | null) => (n === null ? null : holdersHref(base, { q: state.q, block: state.block, sort: state.sort, dir: state.dir, page: n }));
  return {
    kind: "register",
    aside: said(holdersAside(register.block, register.basis, view.cursor), "muted"),
    controls,
    table,
    totals: register.holders.length === 0 ? null : holdersTotals(register.issued, view.declared, register.unissued, view.issuer, view.decimals),
    cut: cut.total > HOLDERS_PAGE_SIZE ? { line: holdersCut(cut.from, cut.to, cut.total), earlier: page(cut.earlier), later: page(cut.later) } : null,
  };
}
