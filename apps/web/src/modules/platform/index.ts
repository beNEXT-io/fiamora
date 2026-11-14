/**
 * PLATFORM MODULE — future Platform App service.
 * Tenancy, marketplaces, offerings, order workflow, investor profiles.
 * Owns the product surface; delegates verdicts to `compliance`, value movement
 * to `ledger`, and chain operations to `chain`. See src/modules/README.md.
 */
import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { hashToken, judgeExpiry, mintToken } from "./one-time-token";
import { REASON_FLOOR, SEAT_INVITATION_TTL_DAYS, SLUG_PATTERN, isUniqueViolation } from "./shared";

export {
  CONSOLE_PAGE_MAX,
  CONSOLE_PAGE_SIZE,
  ConsoleRefusal,
  JOB_ACT_REFUSALS,
  JobActRefusal,
  NO_PLATFORM_SEAT,
  OPERATOR_REFUSALS,
  OperatorRefusal,
  PLATFORM_SEAT_REFUSALS,
  PlatformSeatRefusal,
  consolePageSize,
  createOperator,
  grantPlatformSeat,
  listJobSubjects,
  listJobs,
  listOperators,
  listPlatformSeats,
  readConsoleGateway,
  readConsoleHome,
  readCustody,
  readJobActBanner,
  readJobForAct,
  readOperator,
  readPlatformSeat,
  resolveConsole,
  retireJob,
  retryJob,
  revokePlatformSeat,
} from "./console";
export {
  OPERATOR_INVITATION_REFUSALS,
  OPERATOR_REDEEM_REFUSALS,
  OPERATOR_REISSUED_REASON,
  OperatorInvitationRefusal,
  OperatorRedeemRefusal,
  issueOperatorInvitation,
  listOperatorInvitations,
  pendingOperatorInvitations,
  readOperatorInvitation,
  readOperatorInvitationByToken,
  redeemOperatorInvitation,
  withdrawOperatorInvitation,
} from "./operator-invitations";
export type {
  OperatorInvitationByToken,
  OperatorInvitationIssued,
  OperatorInvitationRefusalCode,
  OperatorInvitationRow,
  OperatorInvitationState,
  OperatorRedeemRefusalReason,
} from "./operator-invitations";
export { RESERVED_SLUGS, SLUG_PATTERN } from "./shared";
export type {
  JobActRefusalCode,
  JobForAct,
  PlatformSeatRefusalCode,
  PlatformSeatRow,
  ConsoleCustody,
  CustodyOperator,
  ConsoleGateway,
  ConsoleHome,
  ConsoleJob,
  ConsoleJobRow,
  ConsoleJobs,
  ConsolePerson,
  ConsoleSeat,
  ConsoleSubject,
  ConsoleSubjects,
  JobSubject,
  JobsHeadline,
  JobsQuery,
  OperatorCreation,
  OperatorMade,
  OperatorPage,
  OperatorRefusalCode,
  OperatorRow,
} from "./console";
/** THE ONE EXPIRY RULE (desk chore 4): an invitation's page judges *expired* by the rule the redeem refuses by. */
export { judgeExpiry };
import { db, withInvitationToken, withPublicSlug, withTenant, withUser } from "@/db";
import {
  assetPolicies,
  assets,
  attestations as attestationRows,
  exceptions as auditorRows,
  invitations,
  legalEntities,
  participations,
  marketplaces,
  memberships,
  decisions,
  holds,
  offerings,
  orders,
  platformSeats,
  referrals,
  seatInvitations,
  seats,
  tenants,
  users,
} from "@/db/schema";
import {
  type AgentReasonCode,
  type GrantReasonCode,
  type VerdictView,
  AFFIRM_REASON_CODES,
  INVESTOR_CATEGORIES,
  REFUSE_REASON_CODES,
  decideCase,
  evaluate,
  jurisdictionField,
  readApprovedCase,
  readCaseByProviderRef,
  resolveDefinitions,
  readCaseStatusForUser,
  readVerdict,
  readVerdictsByReference,
  recordVerdict,
  resolveForPublish,
  startVerification,
  verdictReferencesPresent,
} from "@/modules/compliance";
// THE FIRST platform -> chain IMPORT, and it lands against a declared edge
// rather than picking a direction in silence. `module-boundaries.test.ts` ranked
// `chain` at 2 and `platform` at 3 before either needed the other, precisely so
// this edge would either fit or fail loudly. It fits: strictly below.
import { ChainSeam, SUPPLY_CEILING, blockFor, isAccepted, isRefusal } from "@/modules/chain";
import type {
  AssetSettlementView,
  ChainPartyRef,
  HandView,
  MediateJobRead,
  RegisterPosition,
  EvidenceRow,
  IngestedSettlementView,
  JudgedExternalView,
  RejectEvidence,
  ServiceHealth,
  ServiceObservation,
  SettlementState,
} from "@/modules/chain";
import type { AccountRef, Money } from "@/modules/ledger";
import {
  assertCurrency,
  isOfferable,
  moneyFromMinorUnits,
  multiplyMoney,
  parseMoney,
  post,
  readPostingGroup,
  readStream,
  recordEvent,
  recordedReferences,
} from "@/modules/ledger";

export type TenantId = string & { readonly __brand: "TenantId" };

/**
 * The phase 0a operating default, applied where a caller names no currency —
 * an asset's denomination and an offering's price.
 *
 * Named rather than spelled inline at each site, because the two are separate
 * decisions that happen to agree today: they are checked against each other in
 * `publishOffering` (ADR-0012 invariant 4) precisely because they can diverge.
 * A shared constant makes the agreement visible; two `"GBP"` literals would
 * make it look like one fact.
 */
const DEFAULT_CURRENCY = "GBP";

/** Thrown when a request fails validation at the module boundary. */
export class InvalidRequestError extends Error {
  readonly name = "InvalidRequestError";
  constructor(detail: string) {
    super(`Invalid request: ${detail}`);
  }
}

/**
 * Thrown when a slug is already held by ANOTHER tenant (A9).
 *
 * Deliberately carries the slug and nothing else — no Postgres message, no
 * constraint name, no hint as to who holds it. Callers map it to a clean 4xx.
 */
export class SlugTakenError extends Error {
  readonly name = "SlugTakenError";
  readonly slug: string;
  constructor(slug: string) {
    super(`That address is already in use: ${slug}`);
    this.slug = slug;
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new InvalidRequestError(
      result.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  return result.data;
}

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

const oidcIdentitySchema = z.object({
  subject: z.string().min(1),
  email: z.string().email(),
  issuer: z.string().min(1),
});

export interface GetOrCreateUserResult {
  userId: string;
  created: boolean;
}

/**
 * Resolves the app's user for a verified IdP identity, creating one on first
 * sign-in (A1).
 *
 * Uses the plain `db` executor rather than `withTenant`: `users` is the global
 * identity table and carries no RLS by deliberate decision (see the 0001
 * migration), precisely because this lookup happens BEFORE any tenant exists.
 *
 * Matching is on email, not subject — see the schema comment for why that keeps
 * the ADR-0008 provider swap cheap.
 */
export async function getOrCreateUserFromOidc(identity: unknown): Promise<GetOrCreateUserResult> {
  const input = parse(oidcIdentitySchema, identity);
  const email = input.email.toLowerCase();

  let inserted;
  try {
    inserted = await db
      .insert(users)
      .values({
        email,
        oidcSubject: input.subject,
        oidcIssuer: input.issuer,
      })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });
  } catch (error) {
    // The email conflict is handled above by `onConflictDoNothing`; this one is
    // the IDENTITY conflict B1 added, and it means the same (issuer, subject)
    // already belongs to another address. Typed rather than left as a driver
    // error, so sign-in can say a sentence instead of returning a 500.
    if (isUniqueViolation(error, "users_oidc_identity_key")) {
      throw new IdentityAlreadyLinkedError();
    }
    throw error;
  }

  const created = inserted[0];
  if (created) return { userId: created.id, created: true };

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const found = existing[0];
  if (!found) {
    // The insert conflicted, so a row with this email exists. Not finding it
    // means something is wrong with the query, not with the data — better to
    // fail than to invent an identity.
    throw new InvalidRequestError(`user with email conflict could not be read back`);
  }
  return { userId: found.id, created: false };
}

/**
 * Thrown when an IdP identity already belongs to a different user (B1).
 *
 * Reachable in one real scenario: a person's email changes at the IdP, so the
 * same `(issuer, subject)` arrives carrying a new address. Before the partial
 * unique existed this silently created a SECOND user — one human, two accounts,
 * two sets of participations, and no way to tell which was which.
 *
 * Refusing loudly is the improvement. Merging the two is the Cognito finishing
 * slice's job, where matching moves to `(issuer, subject)` and this stops being
 * a conflict at all.
 */
export class IdentityAlreadyLinkedError extends Error {
  readonly name = "IdentityAlreadyLinkedError";
  constructor() {
    // Names neither address: this reaches logs, and which email an identity was
    // previously linked to is not the caller's to learn.
    super("That sign-in identity is already linked to a different account.");
  }
}

/* ------------------------------------------------------------------ */
/* Tenants                                                             */
/* ------------------------------------------------------------------ */

/*
 * AN OPERATOR IS MADE FROM THE CONSOLE AND NOWHERE ELSE (SPEC-0005 R1a; the
 * charter's P-3): `createOperator` in `./console.ts`, by a person who holds a
 * live platform seat, in ONE transaction with its `TenantCreated` (R-1,
 * closed). Sign-in's provisioning — `provisionTenantForUser`, an operator for
 * anyone with no standing, named after the mailbox, and `recordTenantCreated`,
 * its event in a transaction of its own — is retired with the branch that
 * called it (R-27, closed): sign-in provisions nothing.
 */

/* ------------------------------------------------------------------ */
/* The desk — a person's seats, and the tenant a request is bound to   */
/* ------------------------------------------------------------------ */

/** The roles a seat can carry, in the order a desk reads them. */
const SEAT_ROLES = ["issuer", "mediator", "auditor"] as const;
export type SeatRole = (typeof SEAT_ROLES)[number];

/** `memberships.role`, strongest first. */
const MEMBERSHIP_ROLES = ["owner", "admin", "member"] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export interface DeskSeat {
  assetId: string;
  role: SeatRole;
}

/**
 * A person's standing at ONE operator's desk: the tenant the request is bound
 * to, the live seats the person holds in it, and their membership of it if they
 * have one. The page renders by THESE seats — never by a second read of them —
 * so there is one source of truth per request.
 */
export interface Desk {
  tenantId: string;
  /** Ordered by asset id, then by role in the order of `SEAT_ROLES`. */
  seats: DeskSeat[];
  membership: MembershipRole | null;
}

/** The refusal, in the reader's words. One sentence for every reason. */
export const NO_SEAT_HERE = "You hold no seat here.";

/**
 * The operator's own pages' refusal (desk chore 1, §4.3): the issuance and
 * marketplaces pages, an offering's orders and an order's evidence. One
 * sentence for every reason — no standing at the slug, the wrong role, the
 * wrong seat, nothing there — so it is true in each case and names nothing.
 */
export const OWNER_OR_ADMIN_ONLY = "This page belongs to the operator's owner or an admin.";

/**
 * Thrown when a person has no seat and no membership at the operator a route
 * names — or when the route names no operator at all.
 *
 * ONE TYPE, ONE SENTENCE, NO FIELDS. A slug that belongs to another operator,
 * a slug that belongs to nobody and a slug that is not a slug are the same
 * answer, so that the desk cannot be used to learn which addresses exist
 * (`/m/[slug]`'s rule, for the same reason). It carries neither the slug nor a
 * tenant nor a cause: a refusal that carries a field can carry the answer.
 */
export class DeskRefusal extends Error {
  readonly name = "DeskRefusal";
  constructor() {
    super(NO_SEAT_HERE);
  }
}

const strongest = (roles: MembershipRole[]): MembershipRole | null =>
  MEMBERSHIP_ROLES.find((role) => roles.includes(role)) ?? null;

/**
 * Which operator's desk this request is about, and what the person holds there
 * (SPEC-0005 C1a; `docs/specs/SPEC-0005-seat-model.md` §3).
 *
 * THE ROUTE NAMES THE TENANT; THE SESSION PROVES THE PERSON; THIS PROVES THE
 * SEAT OR THE MEMBERSHIP — and only then may `withTenant` run. It replaced
 * "the person's tenant is the first one a membership names" — the legacy
 * resolver, gone with the pages it served in desk chore 1: a person may hold
 * seats in several tenants, and the request says which.
 *
 * THIS IS HOW TENANT CONTEXT IS ESTABLISHED FOR A REQUEST ON THE DESK (A3,
 * iron rule #2; the sentence the legacy resolver carried, moved here in desk
 * chore 1). Nothing accepts a tenant id from a header, a body or a query
 * parameter: the slug the URL or a form carries is compared with the slugs of
 * the person's own standing, never trusted, and the tenant is found among
 * their rows. Every page and action on the desk binds its tenant this way —
 * through this, or `ownerOrAdminDesk` and `admitIssuerOrAdmin` over it.
 *
 *   1. Under `withUser` ALONE, the person's live seats and their memberships.
 *      The self-read policies (0056, 0006) are what make that lawful before
 *      any tenant is bound — and they are SELECT-only, so nothing here could
 *      write even if it tried.
 *   2. The tenant is found AMONG THOSE ROWS. The slug is never looked up: each
 *      tenant the person's own rows name is read under its own context, and
 *      its slug compared with the route's. So the slug of an operator the
 *      person has nothing in is never sent to the database at all, and an
 *      operator's existence cannot be learned here — the reads are the same
 *      whatever the route says.
 *   3. No match is a `DeskRefusal`, whatever the reason.
 *   4. Otherwise the tenant, the person's live seats IN IT, and the strongest
 *      of their memberships OF IT. Nothing makes a person's membership of an
 *      operator unique, so that last one is a pick, and it is decided here
 *      rather than by the order of the heap.
 *
 * A revoked seat is not a seat: it is not read in step 1, so it neither lists
 * an asset nor keeps a desk open. A participation is not a seat either — the
 * investor's seat is derived, and it opens the marketplace, not the desk.
 */
export async function resolveDesk(userId: string, slug: string): Promise<Desk> {
  const person = parse(z.string().uuid(), userId);
  // THE SLUG IS NOT PARSED, BECAUSE IT IS NEVER SENT ANYWHERE. It is compared,
  // below, with slugs this function read for itself; an ill-formed one simply
  // equals none of them. A second refusal path here would be a second place
  // for the two answers to come apart.

  const own = await withUser(person, async (tx) => ({
    seats: await tx
      .select({ tenantId: seats.tenantId, assetId: seats.assetId, role: seats.role })
      .from(seats)
      .where(and(eq(seats.userId, person), isNull(seats.revokedAt))),
    memberships: await tx
      .select({ tenantId: memberships.tenantId, role: memberships.role })
      .from(memberships)
      .where(eq(memberships.userId, person)),
  }));

  const candidates = [
    ...new Set([...own.seats, ...own.memberships].map((row) => row.tenantId)),
  ].sort();

  // EVERY candidate is read, whether or not an earlier one matched: what this
  // asks of the database is a function of the person, never of the slug.
  let tenantId: string | null = null;
  for (const candidate of candidates) {
    const [named] = await withTenant(candidate, (tx) =>
      tx.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, candidate)),
    );
    if (named?.slug === slug) tenantId = candidate;
  }
  if (tenantId === null) throw new DeskRefusal();

  const rank = (role: SeatRole) => SEAT_ROLES.indexOf(role);
  return {
    tenantId,
    seats: own.seats
      .filter((held) => held.tenantId === tenantId)
      .map(({ assetId, role }) => ({ assetId, role }))
      .sort((a, b) =>
        a.assetId === b.assetId ? rank(a.role) - rank(b.role) : a.assetId < b.assetId ? -1 : 1,
      ),
    membership: strongest(
      own.memberships.filter((held) => held.tenantId === tenantId).map((held) => held.role),
    ),
  };
}

/** One line of a desk: an asset, and what the person holds on it. */
export interface DeskLine {
  assetId: string;
  assetName: string;
  /** In the order of `SEAT_ROLES`, whatever order they were granted in. */
  roles: SeatRole[];
}

const deskSchema = z.object({
  tenantId: z.string().uuid(),
  seats: z.array(z.object({ assetId: z.string().uuid(), role: z.enum(SEAT_ROLES) })),
  membership: z.enum(MEMBERSHIP_ROLES).nullable(),
});

/**
 * What a desk renders: one line per asset the person holds a seat on in this
 * operator, oldest asset first, the roles beside it.
 *
 * THE SEATS ARE THE RESOLVER'S. This reads the assets' names and nothing else
 * — it does not read `seats` again — so what a request lists and what it was
 * admitted by are the same rows, read once.
 *
 * THE READ RUNS UNDER THE DESK'S TENANT, AND THAT IS THE WHOLE CHECK. There is
 * no comparison of tenant ids here to forget: an asset of another tenant is
 * not a row under this context (the policy), and a seat on one could not have
 * been granted (the composite key, `seats_tenant_asset_fk`). So a desk that
 * names an asset this tenant cannot see is not a desk `resolveDesk` made, and
 * it is refused in the same sentence as every other refusal.
 */
export async function listDeskLines(desk: Desk): Promise<DeskLine[]> {
  const input = parse(deskSchema, desk);
  const assetIds = [...new Set(input.seats.map((held) => held.assetId))];
  if (assetIds.length === 0) return [];

  const named = await withTenant(input.tenantId, (tx) =>
    tx
      .select({ id: assets.id, name: assets.name })
      .from(assets)
      .where(inArray(assets.id, assetIds))
      .orderBy(assets.createdAt, assets.id),
  );
  if (named.length !== assetIds.length) throw new DeskRefusal();

  return named.map((asset) => ({
    assetId: asset.id,
    assetName: asset.name,
    roles: SEAT_ROLES.filter((role) =>
      input.seats.some((held) => held.assetId === asset.id && held.role === role),
    ),
  }));
}

/** What a member who holds no seat is told — a membership is not a seat. */
export const MEMBER_WITHOUT_SEAT =
  "You belong to this operator but hold no seat on any of its assets.";

/**
 * The sentence an EMPTY desk carries, or nothing.
 *
 * About the desk, not about the membership: an owner who also holds seats is
 * told nothing, and a desk can only be empty for a member — a person with
 * neither a seat nor a membership has no desk here at all (`DeskRefusal`).
 */
export function deskSentence(desk: Desk): string | null {
  return desk.seats.length === 0 ? MEMBER_WITHOUT_SEAT : null;
}

/* ------------------------------------------------------------------ */
/* The desk's cards, a person's standing, the landing (SPEC-0005 C1b) */
/* ------------------------------------------------------------------ */

import { TOKEN_AMOUNT_MAX, formatTokenAmount, parseTokenAmount, typedTokenAmount } from "./token-amount";

export { formatTokenAmount, parseTokenAmount, typedTokenAmount };

/** One card of a desk: an asset, its facts, and what the person holds on it. */
export interface DeskCard {
  assetId: string;
  name: string;
  /** The legal entity's name — ADR-0012: the operator runs the desk, the entity issues. */
  issuerOfRecord: string;
  /** The instrument in the reader's words: ordinary shares · loan notes · fund units · revenue share · other. */
  instrument: string;
  /** The supply through the one formatter, exactly `decimals` places. */
  supply: string;
  /** The chain row's facts when one exists, else null — "not yet tokenised". */
  chain: { onChainAssetId: number; code: string } | null;
  /** In the order of `SEAT_ROLES`, whatever order they were granted in. */
  roles: SeatRole[];
}

/** The instrument in the reader's words, from `assets.instrument_type`. */
const INSTRUMENT_WORDS: Record<(typeof assets.$inferSelect)["instrumentType"], string> = {
  equity_share: "ordinary shares",
  bond_note: "loan notes",
  fund_unit: "fund units",
  revenue_share: "revenue share",
  other: "other",
};

/**
 * TOKENISED, IN ONE PLACE (SPEC-0005 C3, addendum 2, ruling 6): a
 * `chain_assets` row WITH its on-chain asset id. The desk's card and the asset
 * page read it as `chain` — "chain asset #N · CODE" on the card, and the Issue
 * tab's chain panel rendered (`page.tsx`) — and the Audit tab reads the same,
 * so it says "Not tokenised" exactly where the card says "not yet tokenised":
 * a row whose Tokenize burst has not yet given it an id is not tokenised.
 */
function isTokenised<T extends { onChainAssetId: number | null }>(chain: T | null | undefined): chain is T & { onChainAssetId: number } {
  return chain !== null && chain !== undefined && chain.onChainAssetId !== null;
}

/** What a card is read from: the asset and its issuer of record. */
const CARD_COLUMNS = {
  id: assets.id,
  name: assets.name,
  instrumentType: assets.instrumentType,
  totalSupply: assets.totalSupply,
  issuerOfRecord: legalEntities.legalName,
};

/** ONE CARD, MADE ONE WAY (rule 9): the Desk's cards and the entity page's both. */
function cardOf(
  row: {
    id: string;
    name: string;
    instrumentType: (typeof assets.$inferSelect)["instrumentType"];
    totalSupply: bigint;
    issuerOfRecord: string;
  },
  onChain: Awaited<ReturnType<ChainSeam["chainAssetsByAsset"]>>,
  seats: readonly DeskSeat[],
): DeskCard {
  const chain = onChain.get(row.id);
  const tokenised = isTokenised(chain);
  return {
    assetId: row.id,
    name: row.name,
    issuerOfRecord: row.issuerOfRecord,
    instrument: INSTRUMENT_WORDS[row.instrumentType],
    supply: formatTokenAmount(row.totalSupply, tokenised ? chain.decimals : 0),
    chain: tokenised ? { onChainAssetId: chain.onChainAssetId, code: chain.code } : null,
    roles: SEAT_ROLES.filter((role) => seats.some((held) => held.assetId === row.id && held.role === role)),
  };
}

/**
 * What a desk renders by: one card per asset the person holds a seat on in
 * this operator, oldest asset first — the asset's name, its issuer of record
 * (the legal entity, ADR-0012: the operator runs the desk, the entity
 * issues), its instrument in words, its supply through the one formatter,
 * the chain row's facts when it has one, and the person's roles on it.
 *
 * THE SEATS ARE THE RESOLVER'S, as `listDeskLines`'s are: `seats` is not read
 * again, so what a request lists and what it was admitted by are the same
 * rows. And THE READ RUNS UNDER THE DESK'S TENANT, which is the whole check:
 * an asset of another tenant is not a row under this context, nor is its
 * issuer of record — the join finds nothing to join — so a desk that names an
 * asset this tenant cannot see is refused in the same sentence as every other
 * refusal, whether the asset is another operator's or nobody's.
 *
 * THE CHAIN FACTS COME THROUGH `chain`'S SEAM, never from its table: the
 * order's sentence reads "the chain_assets row if one exists", and the row
 * is `chain`'s (iron rule 5, the ownership guard). `chainAssetsByAsset` reads
 * the tenant's chain rows under the same tenant context, keyed by asset, so
 * the belt is the same belt: another tenant's chain row is not a row either.
 *
 * THE SUPPLY'S EXPONENT IS READ, NEVER ASSUMED (I-13): the chain row's
 * `decimals` when the asset is tokenised, and zero when it is not — an
 * untokenised supply is a count of whole units, which the formatter prints
 * with no places. The chain row's `supply` is not what is shown: the card is
 * about the asset the operator issued, and `assets.total_supply` is the
 * issuer's figure; whether the chain agrees is the auditor's question (C3).
 * A chain row whose `on_chain_asset_id` is still null — the burst not yet
 * through — reads as not yet tokenised: there is no number to print.
 */
export async function listDeskCards(desk: Desk): Promise<DeskCard[]> {
  const input = parse(deskSchema, desk);
  const assetIds = [...new Set(input.seats.map((held) => held.assetId))];
  if (assetIds.length === 0) return [];

  const rows = await withTenant(input.tenantId, (tx) =>
    tx
      .select(CARD_COLUMNS)
      .from(assets)
      .innerJoin(legalEntities, eq(legalEntities.id, assets.legalEntityId))
      .where(inArray(assets.id, assetIds))
      .orderBy(assets.createdAt, assets.id),
  );
  if (rows.length !== assetIds.length) throw new DeskRefusal();

  const onChain = await new ChainSeam().chainAssetsByAsset(input.tenantId);
  return rows.map((row) => cardOf(row, onChain, input.seats));
}

/**
 * EVERY ASSET OF THE OPERATOR AS A CARD (desk chore 4, addendum 1 §1.2): the
 * entity page's cards, for the owner or an admin — every asset, not only
 * those a seat is on — by name, the menu's order, each with the person's own
 * roles on it, possibly none. Anyone else is refused in the one sentence:
 * the operator's every asset is the owner's or an admin's view. Built by the
 * Desk's own mapper under the desk's tenant, so a card is made one way
 * (rule 9) and the chain facts arrive through `chain`'s seam as there.
 */
export async function listAssetCards(desk: Desk): Promise<DeskCard[]> {
  const input = parse(deskSchema, desk);
  if (!ownsOrAdministers(input)) throw new DeskRefusal();

  const rows = await withTenant(input.tenantId, (tx) =>
    tx
      .select(CARD_COLUMNS)
      .from(assets)
      .innerJoin(legalEntities, eq(legalEntities.id, assets.legalEntityId))
      .orderBy(assets.name, assets.id),
  );

  const onChain = await new ChainSeam().chainAssetsByAsset(input.tenantId);
  return rows.map((row) => cardOf(row, onChain, input.seats));
}

/** An operator the person holds a live seat or a membership at, and what they hold there. */
export interface OperatorStanding {
  tenantId: string;
  name: string;
  slug: string;
  /** Live seats by role — the count of assets the person holds that role on. */
  seats: Record<SeatRole, number>;
  membership: MembershipRole | null;
}

/** A venue the person holds a participation on. */
export interface VenueStanding {
  marketplaceId: string;
  name: string;
  slug: string;
}

/** Everything a person stands in, read under their own context. */
export interface Standing {
  /** Oldest operator first. */
  operators: OperatorStanding[];
  /** Oldest venue first. */
  venues: VenueStanding[];
  /**
   * Whether the person holds a live platform seat (R1a) — read through 0065's self-read, before any tenant is
   * bound. Not standing AT an operator: platform staff are not an operator's people (the charter's §2). It adds a
   * landing (`/console`, for a seat and nothing else), a row in the profile block and a list on the chooser.
   */
  platform: boolean;
}

/**
 * Everything a person stands in (SPEC-0005 C1b): the operators they hold a
 * LIVE seat or a membership at, and the venues they hold a participation on.
 *
 * READ AS `resolveDesk` READS, and for the same reason: first the person's
 * own rows under `withUser` ALONE — the self-read policies on `seats`,
 * `memberships` and `participations` are what make that lawful before any
 * tenant is bound — then every tenant those rows name under ITS OWN context,
 * for its name and slug, all of them whatever the caller wants with the
 * answer. Nothing here looks a tenant up by anything but the person's rows.
 *
 * A revoked seat is not standing: it is not read. A participation is standing
 * at a VENUE, never at an operator — the investor's seat is derived (charter
 * §2), and Tom's participation on ABC's marketplace must not open ABC's desk
 * (C1a's decoy 2), so the venue card lives on the chooser, not on a desk.
 *
 * Seats are counted by role as ASSETS held — the live unique is per (asset,
 * person, role), so a count of rows is a count of assets. Membership is the
 * strongest of a person's rows at that operator, as the desk's is.
 *
 * ORDERED OLDEST FIRST, operators and venues alike — the desk's own
 * convention for its assets — and never by name or by id: the brief's click
 * 2 lists Halford Demo, the older operator, before ABC Fintech.
 */
export async function listStanding(userId: string): Promise<Standing> {
  const person = parse(z.string().uuid(), userId);

  const own = await withUser(person, async (tx) => ({
    seats: await tx
      .select({ tenantId: seats.tenantId, assetId: seats.assetId, role: seats.role })
      .from(seats)
      .where(and(eq(seats.userId, person), isNull(seats.revokedAt))),
    memberships: await tx
      .select({ tenantId: memberships.tenantId, role: memberships.role })
      .from(memberships)
      .where(eq(memberships.userId, person)),
    participations: await tx
      .select({ tenantId: participations.tenantId, marketplaceId: participations.marketplaceId })
      .from(participations)
      .where(eq(participations.userId, person)),
    // R1a: a LIVE platform seat, by 0065's self-read — a revoked one is history, as a revoked desk seat is.
    platform: await tx
      .select({ id: platformSeats.id })
      .from(platformSeats)
      .where(and(eq(platformSeats.userId, person), isNull(platformSeats.revokedAt)))
      .limit(1),
  }));

  const operatorIds = [...new Set([...own.seats, ...own.memberships].map((row) => row.tenantId))].sort();
  const operators: (OperatorStanding & { createdAt: Date })[] = [];
  for (const tenantId of operatorIds) {
    const [named] = await withTenant(tenantId, (tx) =>
      tx
        .select({ name: tenants.name, slug: tenants.slug, createdAt: tenants.createdAt })
        .from(tenants)
        .where(eq(tenants.id, tenantId)),
    );
    // Unreachable while every tenant_id has its foreign key: a row of the
    // person's names a tenant that exists. Loud rather than skipped, because
    // a desk the chooser silently dropped is a desk nobody can reach.
    if (!named) throw new Error(`a tenant the person's own rows name is not readable under its own context`);
    const held = own.seats.filter((seat) => seat.tenantId === tenantId);
    const assetsHeldAs = (role: SeatRole) =>
      new Set(held.filter((seat) => seat.role === role).map((seat) => seat.assetId)).size;
    operators.push({
      tenantId,
      name: named.name,
      slug: named.slug,
      seats: { issuer: assetsHeldAs("issuer"), mediator: assetsHeldAs("mediator"), auditor: assetsHeldAs("auditor") },
      membership: strongest(
        own.memberships.filter((row) => row.tenantId === tenantId).map((row) => row.role),
      ),
      createdAt: named.createdAt,
    });
  }

  const venueIdsByTenant = new Map<string, Set<string>>();
  for (const row of own.participations) {
    venueIdsByTenant.set(row.tenantId, (venueIdsByTenant.get(row.tenantId) ?? new Set()).add(row.marketplaceId));
  }
  const venues: (VenueStanding & { createdAt: Date })[] = [];
  for (const [tenantId, venueIds] of [...venueIdsByTenant.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const rows = await withTenant(tenantId, (tx) =>
      tx
        .select({ marketplaceId: marketplaces.id, name: marketplaces.name, slug: marketplaces.slug, createdAt: marketplaces.createdAt })
        .from(marketplaces)
        .where(inArray(marketplaces.id, [...venueIds])),
    );
    if (rows.length !== venueIds.size) throw new Error(`a venue the person's own rows name is not readable under its tenant`);
    venues.push(...rows);
  }

  const oldestFirst = <T extends { createdAt: Date }>(key: (row: T) => string) => (a: T, b: T) =>
    a.createdAt.getTime() - b.createdAt.getTime() || (key(a) < key(b) ? -1 : 1);
  return {
    operators: operators
      .sort(oldestFirst((row) => row.tenantId))
      .map((row) => ({
        tenantId: row.tenantId,
        name: row.name,
        slug: row.slug,
        seats: row.seats,
        membership: row.membership,
      })),
    venues: venues
      .sort(oldestFirst((row) => row.marketplaceId))
      .map((row) => ({ marketplaceId: row.marketplaceId, name: row.name, slug: row.slug })),
    platform: own.platform.length > 0,
  };
}

/** Where sign-in lands a person: a desk, the chooser, a venue (desk chore 1), or the console (R1a) — there is no fifth. */
export type Landing = "/o" | `/o/${string}/desk` | `/m/${string}` | "/console";

/**
 * Where a standing already read lands its person — or NULL FOR NONE AT ALL
 * (desk chore 1, addendum 1 item 13). Pure: the caller read the standing and
 * decides from it, so the two answers cannot come from two reads. Null means
 * the chooser and its one sentence — never a tenant: sign-in provisions
 * nothing (R1a, R-27).
 */
export function landingOf(standing: Standing): Landing | null {
  const { operators, venues } = standing;
  const [operator] = operators;
  if (operator && operators.length === 1) return `/o/${encodeURIComponent(operator.slug)}/desk`;
  if (operators.length > 1) return "/o";
  const [venue] = venues;
  if (venue && venues.length === 1) return `/m/${encodeURIComponent(venue.slug)}`;
  if (venues.length > 1) return "/o";
  // R1a: a live platform seat and no operator and no venue — the console. With either, the standing lands where it
  // says, and the console is a row of the profile block (ruling 3.2's combined case).
  if (standing.platform) return "/console";
  return null;
}

/**
 * Where sign-in lands a person (SPEC-0005 C1b, the brief's rule): any seat or
 * membership at exactly one operator → that desk; at several → the chooser;
 * none, but a participation on exactly one venue → that venue; on several →
 * the chooser; none of those but a live platform seat → the console (R1a);
 * nothing at all → the chooser too, whose empty state says so
 * (desk chore 1 — the legacy issuer page it once answered is retired). One
 * function, used by sign-in's completion, by `/sign-in`'s "already signed in"
 * redirect and by `/`, so none of them can disagree. No landing makes
 * anything: on null it is the chooser, for the stranger, the revoked
 * professional and the invitee whose invitation is all their history alike
 * (R1a, R-27 — an operator is made from the console and nowhere else).
 *
 * The invite flow is not here: an invitee's landing is the venue the hop
 * cookie names, decided before this is asked (`sign-in/page.tsx`, THE FORK).
 *
 * The slug is encoded as the join route encodes the one it writes — a belt;
 * slugs are validated on write and compared, never parsed, on the way back.
 */
export async function landingFor(userId: string): Promise<Landing> {
  return landingOf(await listStanding(userId)) ?? "/o";
}

/** The operator a desk belongs to — its name for the header, its slug for the address. */
export interface DeskOperator {
  name: string;
  slug: string;
}

/**
 * The operator a desk belongs to, read under the desk's own tenant: the
 * `tenants` row is policied on its own id, so nothing but that context can
 * read it, and a desk `resolveDesk` made always can. A desk that cannot is
 * not one it made, and is refused in the one sentence.
 */
export async function readDeskOperator(desk: Desk): Promise<DeskOperator> {
  const input = parse(deskSchema, desk);
  const [row] = await withTenant(input.tenantId, (tx) =>
    tx.select({ name: tenants.name, slug: tenants.slug }).from(tenants).where(eq(tenants.id, input.tenantId)),
  );
  if (!row) throw new DeskRefusal();
  return row;
}

/**
 * Is the person the operator's OWNER or an ADMIN (desk chore 1)? The one
 * definition the gates below ask, and the one the desk's pages ask before
 * they render a link to a page that would otherwise refuse the reader. A
 * `member`, and any role the column holds that is not one of these two, is
 * not — an admit-list, so a role nothing checks for admits nothing (R-25).
 */
export function ownsOrAdministers(desk: Desk): boolean {
  return operatorRole(parse(deskSchema, desk).membership);
}

/** The admit-list itself, once (rule 9): a desk's membership, or a membership row's role (`assertMemberOrIssuer`). */
function operatorRole(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/**
 * THE GATEWAY, AS THE DESK'S LINE READS IT (chain chore 3, ruling 9.1;
 * addendum 1, D): the service's health for the operator's owner or an admin,
 * where the operator has something on chain — a tokenised asset, or a job
 * queued or failing in its queue. Null for anyone else, and for an operator
 * with no stake in the gateway: a stopped `serve` is no news to an operator
 * that has never tokenised. The findings are the card's own (`words.ts`).
 */
export async function readDeskGateway(desk: Desk): Promise<ServiceHealth | null> {
  if (!ownsOrAdministers(desk)) return null;
  const tenantId = parse(deskSchema, desk).tenantId;
  const seam = new ChainSeam();
  const [health, onChain] = await Promise.all([seam.serviceHealth(tenantId), seam.chainAssetsByAsset(tenantId)]);
  const stake = [...onChain.values()].some((chain) => isTokenised(chain)) || health.queued > 0 || health.failed > 0;
  return stake ? health : null;
}

/**
 * The desk at `slug`, if the person is its owner or an admin — the issuance
 * and marketplaces pages and every one of their actions (desk chore 1, §4.2;
 * addendum 1, item 16). `resolveDesk` first, so a slug the person has no
 * standing at, a slug that is nobody's and a slug that is not one refuse
 * exactly as the desk does; then the role, read here and never from a form.
 * Every refusal is the one `DeskRefusal`, with no field.
 */
export async function ownerOrAdminDesk(userId: string, slug: string): Promise<Desk> {
  const desk = await resolveDesk(userId, slug);
  if (!ownsOrAdministers(desk)) throw new DeskRefusal();
  return desk;
}

/**
 * The second step for an offering's orders and an order's evidence (desk
 * chore 1, addendum 1 item 7): the operator's owner or an admin, or a LIVE
 * ISSUER SEAT ON THIS ASSET — the issuer reading the evidence of its own
 * offering. A seat on another asset, a mediator's or an auditor's seat on this
 * one, and a plain member are the one `DeskRefusal`. `desk.seats` are live by
 * construction: `resolveDesk` never reads a revoked one.
 */
export function admitIssuerOrAdmin(desk: Desk, assetId: string): void {
  if (ownsOrAdministers(desk)) return;
  const input = parse(deskSchema, desk);
  if (input.seats.some((seat) => seat.assetId === assetId && seat.role === "issuer")) return;
  throw new DeskRefusal();
}

/** An offering as the desk's orders pages name it: its name, and its asset by id and name. */
export interface DeskOffering {
  name: string;
  assetId: string;
  assetName: string;
  /** Its status — a draft is the one publishable state, and the publish act answers anything past it on the tab (desk chore 5). */
  status: (typeof offerings.$inferSelect)["status"];
}

/**
 * One offering, READ UNDER THE DESK'S TENANT (desk chore 1, addendum 1 item
 * 7): what the orders pages need before they can admit an issuer seat — the
 * offering's asset — and the names their crumbs say. Null for an offering
 * that is another operator's, nobody's, or not an id at all: the caller
 * refuses all three alike. The asset's name rides along for the seat-only
 * reader's crumb, which runs through the asset (item 9).
 */
export async function readOffering(desk: Desk, offeringId: string): Promise<DeskOffering | null> {
  const input = parse(deskSchema, desk);
  const id = z.string().uuid().safeParse(offeringId);
  if (!id.success) return null;
  const [row] = await withTenant(input.tenantId, (tx) =>
    tx
      .select({ name: offerings.name, assetId: offerings.assetId, assetName: assets.name, status: offerings.status })
      .from(offerings)
      .innerJoin(assets, eq(assets.id, offerings.assetId))
      .where(and(eq(offerings.tenantId, input.tenantId), eq(offerings.id, id.data))),
  );
  return row ?? null;
}

/**
 * How a person is named on a page: their display name, or null when they have
 * none — the caller falls back to the session's email. `users` is the global
 * identity table and carries no RLS (the 0001 migration), so this is a plain
 * read, as `getOrCreateUserFromOidc`'s is.
 */
export async function displayNameOf(userId: string): Promise<string | null> {
  const person = parse(z.string().uuid(), userId);
  const [row] = await db.select({ displayName: users.displayName }).from(users).where(eq(users.id, person));
  return row?.displayName ?? null;
}

/**
 * People by id, as a desk names them — the display name, else the address
 * (SPEC-0005 W1). `users` carries no RLS (0001), as `displayNameOf` reads it.
 * One read for the desk's new surfaces; the three that predate it
 * (`listAssetSeats`, `caseNames`, `readAudit`) each hold a copy of the same
 * three lines, flagged to converge here (rule 9).
 *
 * DESK CHORE 6 (§3.4; the reading's B2, taken): the read is `peopleOf`'s,
 * which hands back the address beside the name for the seats page that shows
 * both; this is it, named only — the rule *the display name, else the
 * address* spelled once, and its eight callers untouched.
 */
async function peopleNamed(userIds: readonly string[]): Promise<Map<string, string>> {
  return new Map([...(await peopleOf(userIds))].map(([userId, person]) => [userId, person.name]));
}

/** People by id: the house's name for each — the display name, else the address — and their address beside it (desk chore 6, §3.4). */
async function peopleOf(userIds: readonly string[]): Promise<Map<string, { name: string; email: string }>> {
  const wanted = [...new Set(userIds)];
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, email: users.email, displayName: users.displayName })
    .from(users)
    .where(inArray(users.id, wanted));
  return new Map(rows.map((person) => [person.id, { name: person.displayName ?? person.email, email: person.email }]));
}

/* ------------------------------------------------------------------ */
/* The asset page: the resolver, the strip, the offerings, the tabs   */
/* (SPEC-0005 C1c)                                                     */
/* ------------------------------------------------------------------ */

/**
 * One asset's page, as `resolveAsset` admits it: the card's facts (the same
 * shape the desk renders, so one line-maker serves both), the person's live
 * roles on THIS asset, their membership of the operator, and the two facts
 * the chain panel's feed needs exactly as the issuance page supplies them.
 */
export interface AssetDesk extends DeskCard {
  tenantId: string;
  /** The operator's membership, if the person holds one — what opens the page with no seat. */
  membership: MembershipRole | null;
  /** For `chainPanelFor`, as the issuance page (`o/[slug]/issuance/page.tsx`) feeds it. */
  legalEntityId: string;
  totalSupply: bigint;
  /**
   * The asset's own denomination (ADR-0012 invariant 4: every offering of it
   * prices in this currency) — read from its column for the Overview's line
   * (desk chore 4, addendum 3), never assumed to be the default.
   */
  denominationCurrency: string;
}

/**
 * Which asset's page this request is about, and whether this person may open
 * it (SPEC-0005 C1c; the brief's "Who may open an asset's page").
 *
 * ON TOP OF `resolveDesk`: the desk has already bound the tenant and proved a
 * seat or a membership THERE. This decides the asset: a person with a LIVE
 * seat on this asset, or a membership of the operator, may open it. A seat
 * elsewhere in the same operator is not admission — Tom, auditor on A, is
 * refused on B — and the roles are read from the resolver's seats, never
 * from a second read of them (one source of truth per request).
 *
 * THE READ RUNS UNDER THE DESK'S TENANT, AND THAT IS THE WHOLE CHECK (the
 * design page's decoy 3): another operator's asset is not a row under this
 * context — the policy — and a seat on one could never have been granted —
 * the composite key. So a membership opens only the operator's OWN assets,
 * and the admitted desk's roles can only name assets this tenant can see.
 *
 * ONE REFUSAL, in one sentence, for every reason: no seat and no membership;
 * another operator's asset; an id that is nobody's; an id that is not an id
 * at all — that last refused BEFORE it is sent anywhere, as `resolveDesk`
 * compares a slug rather than parsing it. The page cannot be used to learn
 * which assets exist.
 *
 * THE CHAIN FACTS COME THROUGH `chain`'S SEAM (iron rule 5), as the cards'
 * do, and the supply's exponent is read, never assumed (I-13): the chain
 * row's `decimals` when tokenised, zero when not.
 */
export async function resolveAsset(desk: Desk, assetId: string): Promise<AssetDesk> {
  const input = parse(deskSchema, desk);
  const wanted = z.string().uuid().safeParse(assetId);
  if (!wanted.success) throw new DeskRefusal();
  const id = wanted.data;

  const roles = SEAT_ROLES.filter((role) =>
    input.seats.some((held) => held.assetId === id && held.role === role),
  );
  if (roles.length === 0 && input.membership === null) throw new DeskRefusal();

  const [row] = await withTenant(input.tenantId, (tx) =>
    tx
      .select({
        id: assets.id,
        name: assets.name,
        instrumentType: assets.instrumentType,
        totalSupply: assets.totalSupply,
        denominationCurrency: assets.denominationCurrency,
        legalEntityId: assets.legalEntityId,
        issuerOfRecord: legalEntities.legalName,
      })
      .from(assets)
      .innerJoin(legalEntities, eq(legalEntities.id, assets.legalEntityId))
      .where(eq(assets.id, id)),
  );
  if (!row) throw new DeskRefusal();

  const chain = await new ChainSeam().chainAssetFor({ tenantId: input.tenantId, assetId: id });
  const tokenised = isTokenised(chain);
  return {
    tenantId: input.tenantId,
    assetId: row.id,
    name: row.name,
    issuerOfRecord: row.issuerOfRecord,
    instrument: INSTRUMENT_WORDS[row.instrumentType],
    supply: formatTokenAmount(row.totalSupply, tokenised ? chain.decimals : 0),
    chain: tokenised ? { onChainAssetId: chain.onChainAssetId, code: chain.code } : null,
    roles,
    membership: input.membership,
    legalEntityId: row.legalEntityId,
    totalSupply: row.totalSupply,
    denominationCurrency: row.denominationCurrency,
  };
}

/** One person's live seats on one asset, for the strip. */
export interface AssetSeat {
  userId: string;
  /** The display name, else the address. */
  name: string;
  /** In the order of `SEAT_ROLES`, whatever order they were granted in. */
  roles: SeatRole[];
}

/**
 * Who holds which seat on an asset (SPEC-0005 C1c, the seat strip): every
 * LIVE seat on it, one entry per person, OLDEST GRANT FIRST — a person's
 * place is their earliest live grant on this asset — with the roles in the
 * order of the roles, and the display name, else the address.
 *
 * READ UNDER THE DESK'S TENANT: the `seats` rows are the tenant's, so an
 * asset of another operator has none here (the policy); the names come from
 * `users` by id — the global identity table, which no tenant owns and which
 * carries no RLS (the 0001 migration), as `displayNameOf` reads it. A
 * revoked seat is not read. Visible to anyone who can open the page: a
 * mediator should know who the auditor is. Granting and revoking are W3's.
 *
 * ORDERED BY THE GRANT'S CLOCK, then by the row's id — never by the heap,
 * never by name, never by user id: the test plants the oldest grant as the
 * last row inserted, the largest id and the last name, so only this order
 * reads right.
 */
export async function listAssetSeats(desk: Desk, assetId: string): Promise<AssetSeat[]> {
  const input = parse(deskSchema, desk);
  const id = parse(z.string().uuid(), assetId);

  const held = await withTenant(input.tenantId, (tx) =>
    tx
      .select({ userId: seats.userId, role: seats.role, grantedAt: seats.grantedAt, id: seats.id })
      .from(seats)
      .where(and(eq(seats.assetId, id), isNull(seats.revokedAt)))
      .orderBy(seats.grantedAt, seats.id),
  );
  if (held.length === 0) return [];

  const holders = [...new Set(held.map((seat) => seat.userId))];
  const named = await db
    .select({ id: users.id, email: users.email, displayName: users.displayName })
    .from(users)
    .where(inArray(users.id, holders));
  const nameOf = new Map(named.map((person) => [person.id, person.displayName ?? person.email]));

  return holders.map((userId) => {
    const name = nameOf.get(userId);
    // Unreachable while `seats.user_id` keeps its foreign key: a seat names a
    // person who exists. Loud rather than blank, because a strip that showed
    // an empty name would be a strip that hid a seat-holder.
    if (name === undefined) throw new Error("a seat names a person the identity table does not hold");
    return {
      userId,
      name,
      roles: SEAT_ROLES.filter((role) => held.some((seat) => seat.userId === userId && seat.role === role)),
    };
  });
}

/** One offering of the asset, as the Issue tab lists it: read-only. */
export interface AssetOffering {
  id: string;
  name: string;
  /** The marketplace's name. */
  marketplace: string;
  status: (typeof offerings.$inferSelect)["status"];
  /** The mediator requirement as published (SPEC-0005 W1); null on a draft, whose requirement is chosen when it publishes. */
  requirement: OfferingRequirement | null;
  /** The ruleset version it pinned at publication (ADR-0016); null on a draft (desk chore 4: the Offerings tab's row, *Rulesets in use*). */
  rulesetVersion: string | null;
  /** The price per token in minor units of `currency` — the row's price, through the ledger's formatter. */
  pricePerTokenMinor: bigint;
  /** ISO 4217, from the column. */
  currency: string;
  /** The tokens it offers: an allocation from the asset's supply. */
  tokensOffered: bigint;
}

/** Who pinned a requirement and when — the `OfferingPublished` event's actor and clock. */
export interface RequirementPin {
  by: string;
  at: Date;
}

/**
 * AN OFFERING'S MEDIATOR REQUIREMENT, AS PUBLISHED (SPEC-0005 W1). An offering
 * published before W1 stated none: its columns hold their defaults, and the
 * absent reason is what says so. The pin is null where no `OfferingPublished`
 * event names the offering — a row planted by hand, never a publish.
 */
export type OfferingRequirement =
  | { kind: "required"; reason: string; pin: RequirementPin | null }
  | { kind: "not-required"; reason: string; pin: RequirementPin | null }
  | { kind: "before-w1" };

/** The requirement a published offering's row and its publication event say. */
function requirementOf(row: { mediatorRequired: boolean; mediatorRequirementReason: string | null }, pin: RequirementPin | null): OfferingRequirement {
  if (row.mediatorRequirementReason === null) return { kind: "before-w1" };
  return { kind: row.mediatorRequired ? "required" : "not-required", reason: row.mediatorRequirementReason, pin };
}

/**
 * WHO PINNED EACH OFFERING'S REQUIREMENT, AND WHEN — from its `OfferingPublished`
 * event, read through `ledger`'s door (`events` is ledger's table) under the
 * tenant, and the actor named as the desk names people.
 */
async function requirementPins(tenantId: string, offeringIds: readonly string[]): Promise<Map<string, RequirementPin>> {
  const published = new Map<string, { actorUserId: string | null; at: Date }>();
  for (const offeringId of offeringIds) {
    const event = (await readStream(tenantId, `offering:${offeringId}`)).find((row) => row.type === "OfferingPublished");
    if (event) published.set(offeringId, { actorUserId: event.actorUserId, at: event.createdAt });
  }
  const names = await peopleNamed([...published.values()].flatMap((row) => (row.actorUserId ? [row.actorUserId] : [])));
  const pins = new Map<string, RequirementPin>();
  for (const [offeringId, row] of published) {
    const by = row.actorUserId ? names.get(row.actorUserId) : undefined;
    if (by) pins.set(offeringId, { by, at: row.at });
  }
  return pins;
}

/**
 * This asset's offerings — name, marketplace, status — for the Issue tab
 * (SPEC-0005 C1c), oldest first. READ UNDER THE DESK'S TENANT and BY THE
 * ASSET: the sibling asset's offerings in the same tenant are rows under this
 * context and must not appear, so the asset is the WHERE, not a filter
 * applied after; another operator's asset has none here (the policy). The
 * marketplace is joined by id under the same context — its same-tenant edge
 * (ADR-0015) is what makes the join find it. Read-only: Tokenize and the
 * offering forms stay on the issuance page (`/o/[slug]/issuance` since desk
 * chore 1) until their own bite — the per-asset split, R3's.
 */
export async function listAssetOfferings(desk: Desk, assetId: string): Promise<AssetOffering[]> {
  const input = parse(deskSchema, desk);
  const id = parse(z.string().uuid(), assetId);

  const rows = await withTenant(input.tenantId, (tx) =>
    tx
      .select({
        id: offerings.id,
        name: offerings.name,
        marketplace: marketplaces.name,
        status: offerings.status,
        mediatorRequired: offerings.mediatorRequired,
        mediatorRequirementReason: offerings.mediatorRequirementReason,
        rulesetVersion: offerings.rulesetVersion,
        pricePerTokenMinor: offerings.pricePerTokenMinor,
        currency: offerings.currency,
        tokensOffered: offerings.tokensOffered,
      })
      .from(offerings)
      .innerJoin(marketplaces, eq(marketplaces.id, offerings.marketplaceId))
      .where(eq(offerings.assetId, id))
      .orderBy(offerings.createdAt, offerings.id),
  );
  // THE PIN, where there is one to read: a reason stated at publication.
  const pins = await requirementPins(
    input.tenantId,
    rows.filter((row) => row.status !== "draft" && row.mediatorRequirementReason !== null).map((row) => row.id),
  );
  return rows.map(({ mediatorRequired, mediatorRequirementReason, ...offering }) => ({
    ...offering,
    requirement: offering.status === "draft" ? null : requirementOf({ mediatorRequired, mediatorRequirementReason }, pins.get(offering.id) ?? null),
  }));
}

/**
 * The tabs, in the order the page shows them (desk chore 4, §3) — five since desk chore 8c folded Mediate into
 * Settlements; SIX since desk chore 9, Holders between Orders and Settlements, as drawn.
 */
export const ASSET_TABS = ["overview", "offerings", "orders", "holders", "settlements", "audit"] as const;
export type AssetTabId = (typeof ASSET_TABS)[number];

/** Why a tab is a ghost where it is one: the issuer's tabs, the holders' three readers (desk chore 9), the settlements' three (desk chore 8c), a seat's. */
export type GhostReason = "issuer-or-admin" | "issuer-auditor-or-admin" | "owner-mediator-or-auditor" | "no-seat";

export interface AssetTab {
  id: AssetTabId;
  live: boolean;
  /** Why it is a ghost when it is one — fixed per tab; null for Overview, which never is. */
  reason: GhostReason | null;
}

export interface AssetTabs {
  tabs: AssetTab[];
  /** The tab the page opens on: the requested one if it is live, else Overview, which always is. */
  open: AssetTabId;
}

/** What opens a tab: the person's seats on this asset, and whether they hold the operator (its owner or an admin). */
export interface AssetStanding {
  roles: readonly SeatRole[];
  holdsOperator: boolean;
}

/**
 * EACH TAB'S RULE AND ITS REASON (desk chore 4, §3), in the tabs' order:
 * Overview for anyone the page admits; Offerings and Orders for the owner, an
 * admin or the issuer seat — `admitIssuerOrAdmin`'s rule as a predicate on
 * the standing; Holders, the register, for its three readers — the owner or
 * an admin, the issuer seat, the auditor seat — `readsHolders`, the read's own
 * gate (desk chore 9, ruling 9.1); Settlements, the asset's every settlement,
 * for its three readers — `readsSettlements`, the read's own gate (desk chore
 * 8c, §0.3); Audit by its seat. `?tab=mediate` is a retired name, as `?tab=issue` is.
 */
const TAB_RULES: Record<AssetTabId, { live: (standing: AssetStanding) => boolean; reason: GhostReason | null }> = {
  overview: { live: () => true, reason: null },
  offerings: { live: (standing) => standing.holdsOperator || standing.roles.includes("issuer"), reason: "issuer-or-admin" },
  orders: { live: (standing) => standing.holdsOperator || standing.roles.includes("issuer"), reason: "issuer-or-admin" },
  holders: { live: readsHolders, reason: "issuer-auditor-or-admin" },
  settlements: { live: readsSettlements, reason: "owner-mediator-or-auditor" },
  audit: { live: (standing) => standing.roles.includes("auditor"), reason: "no-seat" },
};

/**
 * The tab rule (SPEC-0005 C1c; desk chore 4, §3): the six tabs in their
 * order, each live by its rule and a ghost otherwise, saying why. The page
 * opens on Overview, which is always live — so every person the page admits
 * has a tab open. A tab asked for by name opens when it is live; a ghost asked
 * for by name — a ghost is not a link, so only a typed address can ask — opens
 * Overview instead, and so does a retired tab (`issue`) and anything that is
 * not a tab's name. Framework-free, so the rule is one function the tests pin.
 */
export function tabsFor(standing: AssetStanding, requested?: string | null): AssetTabs {
  const tabs = ASSET_TABS.map((id) => ({ id, live: TAB_RULES[id].live(standing), reason: TAB_RULES[id].reason }));
  const asked = tabs.find((tab) => tab.id === requested && tab.live);
  return { tabs, open: asked?.id ?? "overview" };
}

/* ------------------------------------------------------------------ */
/* The Mediate tab: the queue (M-1) and the case file (M-2)            */
/* (SPEC-0005 C2)                                                      */
/* ------------------------------------------------------------------ */

/** A settlement's kind on the desk (charter §2): ours, from an order, or raised by others. */
export type SettlementKind = "issuance" | "external";

/**
 * A party to a case as the platform knows it: the issuer of record, one of
 * our investors by their display name else their address, or a key no
 * account of ours holds.
 */
/** A case's party — the one naming read's type (desk chore 9, addendum 1, C): `issuer` renamed `entity`, which no reader branched on. */
export type CaseParty = PartyName;

/** A verdict as the queue and the case file cite it: the codes and the version, never the investor's words. */
export interface CaseVerdict {
  id: string;
  action: string;
  allowed: boolean;
  /** Its codes — empty, and `withheld` set, where the viewer is a party to the case (addendum 3, #8). */
  reasons: readonly string[];
  rulesetVersion: string | null;
  recordedAt: Date;
  /** Set where the codes were withheld from a party, so the words say so rather than "none". */
  withheld?: true;
}

/** Which clock a row's "raised" reads: the chain's block time, else our own record's. */
export type RaisedClock = "chain" | "ours";

/** One row of an asset's mediation queue — the charter's M-1. */
export interface MediationRow {
  settlementId: string;
  kind: SettlementKind;
  state: SettlementState;
  /** The first leg's parties; null while an external settlement's legs are not read back. */
  parties: { from: CaseParty; to: CaseParty } | null;
  /** How many legs beyond the first the row does not name. */
  moreLegs: number;
  /** The tokens the settlement moves; null while an external settlement's legs are not read back. */
  tokens: bigint | null;
  /** An issuance's price × tokens, as its order recorded them; null for one raised by others. */
  consideration: { amountMinor: bigint; currency: string } | null;
  /** The verdict that decides the case — SETTLE for an issuance, REFUSE_SETTLEMENT for an external — linked or recorded under its reference; null when none is. */
  verdict: CaseVerdict | null;
  raisedAt: Date;
  clock: RaisedClock;
  /** What the offering's requirement said at acceptance (W1): null for one born before W1, or raised by others. */
  referral: "cleared" | "referred" | null;
  /** R2a: what held and the version, as the row records them — null before R2a, raised by others, or for a party. */
  record: ReferralRecord | null;
  /** Who has the case (W1): decided by, held by, a hold expired, the rules (R2a), or nobody. */
  holder: CaseHolder;
  /** The viewer is the investor behind the order (addendum 3, #8): the row carries no grounds. */
  party: boolean;
}

/**
 * WHO HAS THE CASE — the queue's last column (SPEC-0005 W1). A decision
 * outranks a hold; a hold whose expiry has passed is a marker, never an act —
 * it says who had it, and the case returns to the top of the queue.
 */
export type CaseHolder =
  // THE REASON IS NULL WHERE IT IS WITHHELD FROM A PARTY (addendum 3, #8).
  // R2b: `by` is the agent's words where an agent decided (`byAgent`), from the row.
  | { kind: "decided"; act: "affirm" | "refuse"; by: string; byAgent: boolean; reasonCode: string | null }
  | { kind: "held"; by: string; until: Date; reasonCode: string | null }
  | { kind: "hold-expired"; by: string; expiredAt: Date }
  // R2a (stop 4 (c); the reading's F4, F11): A CLEARED CASE NOBODY TOOK, whose engine affirmation has landed — the
  // rules decided it. Never where a decision row or a hold stands; never told to a party.
  | { kind: "rules" }
  | { kind: "not-held" };

/**
 * WHAT A REFERRAL ROW RECORDS AS HAVING HELD (SPEC-0005 R2a, stop 3): *every*, the *offering*'s requirement, or each of
 * the policy's grounds that held. `referrals_grounds_known` says the same.
 */
export type ReferralCause = "every" | "offering" | ReferralGround;

/**
 * A REFERRAL ROW'S RECORD (R2a, stop 4) — what held and the version it was judged under, as the row records them,
 * with that version's setting and two numbers and the asset's exponent the threshold is counted in (I-13): what the
 * words need to say *referred: first-time counterparty · above 25,000 units · policy v3* and never recompute it.
 */
export interface ReferralRecord {
  setting: ReferralSetting;
  grounds: readonly ReferralCause[];
  version: number;
  threshold: bigint | null;
  sample: number | null;
  exponent: number;
}

/**
 * The requirement as it spoke for one case (W1) — and since R2a what held and the version it was judged under
 * (`record`: the grounds, the version, its setting and numbers). `record` null is a row from before R2a, read as level
 * 1 — the offering's requirement, no grounds recorded — or a party's own case, whose grounds are withheld (addendum 3,
 * #8's rule).
 */
export type CaseReferral =
  | {
      kind: "referred" | "cleared";
      offering: string;
      requirement: OfferingRequirement;
      record: ReferralRecord | null;
    }
  | { kind: "before-w1" }
  | { kind: "external" };

/**
 * One hold on a case, and how it stands: in force, expired, renewed by a later
 * one before it ran out — or, from W2 (§4.12), ended by the decision that fell
 * inside its window. Derived; no row changes.
 */
export interface CaseHold {
  by: string;
  /** Null, with the note, where withheld from a party (addendum 3, #8). */
  reasonCode: string | null;
  note: string | null;
  from: Date;
  until: Date;
  status: "in force" | "expired" | "renewed" | "ended";
  /** For a hold the decision ended: the decision's clock; null otherwise. */
  endedAt: Date | null;
}

/**
 * An exception on a case's settlement, as the case file shows it to a seated
 * mediator (A-6, W2 §4.10(b)): its kind and status, and who last acted on it,
 * when and why — with the act's own word (a finding's first row is its
 * recording; an open after another is a reopening) and the facts its detail
 * is worded from. Null where no row names its key.
 */
export interface CaseException {
  key: string;
  kind: ExceptionKind;
  status: ExceptionStatus;
  detail: AuditExceptionDetail;
  act: "recorded" | "explained" | "closed" | "reopened" | null;
  by: string | null;
  at: Date | null;
  note: string | null;
}

/**
 * THE PROVISIONAL READING (R-21, W2 §4.11): what the rules would say if the
 * case were decided now — the same facts and the same pure `evaluate` as the
 * run at the decision, recorded nowhere. Unavailable where the rules could
 * not be read, with the cause for the page to log; the decision is unaffected.
 */
export type CaseProvisional =
  | { allowed: boolean; reasons: readonly string[]; rulesetVersion: string }
  | { unavailable: true; cause: string };

/** A decision on a case — a person's, or since R2b the agent's — and what it still owes (W1, addendum 2). */
export interface CaseDecision {
  act: "affirm" | "refuse";
  by: string;
  /** R2b: the agent decided — `by` is *the agent ⟨name⟩*, and no seat stands behind it. */
  byAgent: boolean;
  /** Null, with the note, where withheld from a party (addendum 3, #8). */
  reasonCode: string | null;
  note: string | null;
  decidedAt: Date;
  verdictId: string;
  /** The mediate job, found by the decision's reference: the live row, and the failed ones as history. */
  job: MediateJobRead;
  /** The block the mediator's signature landed in, where the evidence names one. */
  signedAtBlock: bigint | null;
  /** A refusal's money — returned (its reversal posted, its order `returned`), or still owed; null for an affirm. */
  money: { state: "posted" | "owed"; reference: string } | null;
  /** What it still owes, as "complete the decision" would find it (addendum 3, #3). */
  owes: { raise: boolean; money: boolean };
}

/** What the person viewing may do: the acts the form offers, the one control a decision that still owes offers, or the gate that closes it (W1). */
export type CaseAct =
  | { kind: "open"; acts: readonly DecideInput["act"][] }
  // "COMPLETE THE DECISION" (addendum 3, #3): decided, and still owing a raise or the money.
  | { kind: "complete" }
  | { kind: "closed"; refusal: DecideRefusalKey };

/** One leg of a case, with the three affirmations as the chain left them. */
export interface CaseLeg {
  legId: number;
  tokens: bigint;
  from: CaseParty;
  to: CaseParty;
  senderStatus: string;
  receiverStatus: string;
  mediatorStatus: string;
}

/** One settlement's case file — the charter's M-2, composed at read time from records that exist. */
export interface CaseFile {
  settlementId: string;
  kind: SettlementKind;
  state: SettlementState;
  settlementRef: string | null;
  raisedAt: Date;
  clock: RaisedClock;
  /** The chain's own status byte, or null until it has published one. */
  chainStatus: number | null;
  /** An issuance's order; null for a settlement raised by others. */
  order: { tokens: bigint; consideration: { amountMinor: bigint; currency: string }; investor: string; placedAt: Date } | null;
  /** The order-time verdict (INVEST); null for a settlement raised by others. */
  orderVerdict: CaseVerdict | null;
  /**
   * The settlement-time verdict — SETTLE, for an issuance — or the refusal
   * (REFUSE_SETTLEMENT) for one raised by others. Null for an issuance born
   * carrying its order's INVEST (chain chore 1): that verdict is its decision,
   * and nothing judged it at settlement time (R-11).
   */
  settlementVerdict: CaseVerdict | null;
  /**
   * THE DECISION — the verdict the mediator signed, or will sign, against:
   * linked on the row, else recorded under the settlement's own reference.
   * The order's INVEST for a settlement born carrying it; SETTLE where the
   * operator's recovery judged; the refusal for one raised by others (R-11).
   */
  decision: CaseVerdict | null;
  /** The two verdicts compared (charter §2, verdict drift); null when either is missing. */
  drift: { reasons: boolean; ruleset: boolean } | null;
  legs: readonly CaseLeg[];
  /** The evidence rows so far, the latest per step, oldest first. */
  evidence: readonly EvidenceRow[];
  /** For a settlement raised by others, the chain's answer kept apart from ours — two witnesses; null for an issuance. */
  chainAnswer: { verdictAllowed: boolean | null; rejectedAt: Date | null; reject: RejectEvidence | null } | null;
  /** The requirement as it spoke for this case (W1). */
  referral: CaseReferral;
  /** Every hold on it, newest first (W1). */
  holds: readonly CaseHold[];
  /** A person's decision on it, and what it still owes (W1); null where none is. */
  personDecision: CaseDecision | null;
  /** What the person viewing may do here (W1); null where no viewer was named. */
  act: CaseAct | null;
  /** The viewer is the investor behind the order (addendum 3, #8): no code, no note, no hold's reason reaches them. */
  party: boolean;
  /**
   * The latest "complete the decision" and why anything is still owed (addendum
   * 3, #3), with its clock — and `completedAt`, the clock of the FIRST attempt
   * after which nothing was owed, which a later press finding nothing owed
   * does not move (addendum 4, #5); null where none, or for a party.
   */
  completion: { at: Date; owed: { raise: boolean; money: boolean }; why: string | null; completedAt: Date | null } | null;
  /** The exceptions on this settlement, every status (W2 §4.10); withheld from a party — an exception's words carry job errors and the auditor's own. */
  exceptions: CaseException[] | "withheld";
  /** R-21's provisional reading: on a referred, undecided case, for a seated mediator who is no party; null elsewhere. */
  provisional: CaseProvisional | null;
  /**
   * A second run recorded by an attempt that did not complete, with no decision
   * yet (W2 addendum 1, ruling 8): that run binds any decision — `decide`
   * converges on it — so the case file says so, and prints no provisional line.
   */
  recordedRunBinds: boolean;
}

/**
 * The clock a queue row reads, and which clock it is (P33): the chain's block
 * time when the harvest carries one, else our own record's — and the row says
 * which, as the operator's queue does. For a settlement raised by others the
 * two disagree (the chain raised it before we recorded it), and the chain's
 * is the one that says how long it has waited.
 */
export function raisedClock(chainRaisedAt: Date | null, createdAt: Date): { at: Date; clock: RaisedClock } {
  return chainRaisedAt ? { at: chainRaisedAt, clock: "chain" } : { at: createdAt, clock: "ours" };
}

/**
 * The queue's order (M-1): oldest first by the clock each row SHOWS, then by
 * id so equal clocks still read one way; nothing dropped, the caller's list
 * left as it was. The heap's order and the id index's are both wrong here,
 * and the tests plant rows so that either would read so.
 */
export function oldestFirst<T extends { raisedAt: Date; settlementId: string }>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      a.raisedAt.getTime() - b.raisedAt.getTime() ||
      (a.settlementId < b.settlementId ? -1 : a.settlementId > b.settlementId ? 1 : 0),
  );
}

/**
 * THE MEDIATE TAB'S GATE — the mediator seat on THIS asset, as the Issue tab
 * is gated on the issuer seat (SPEC-0005 C2). From the resolver's seats, never
 * a second read of them; a seat of another role on the asset, or a mediator
 * seat on another asset, opens nothing. One refusal, the desk's, for every
 * reason — an id that is not one included, refused before it is sent anywhere.
 */
function mediatedAsset(desk: Desk, assetId: string): { tenantId: string; assetId: string } {
  return seatedOn(desk, assetId, "mediator");
}

/**
 * A TAB'S GATE — this role's seat on THIS asset (SPEC-0005 C2, C3): from the
 * resolver's seats, never a second read of them; a seat of another role on
 * the asset, or this role's seat on another asset, opens nothing. One refusal,
 * the desk's, for every reason — an id that is not one included, refused
 * before it is sent anywhere.
 */
function seatedOn(desk: Desk, assetId: string, role: SeatRole): { tenantId: string; assetId: string } {
  const input = parse(deskSchema, desk);
  const wanted = z.string().uuid().safeParse(assetId);
  if (!wanted.success) throw new DeskRefusal();
  if (!holdsSeatOn(input.seats, wanted.data, role)) {
    throw new DeskRefusal();
  }
  return { tenantId: input.tenantId, assetId: wanted.data };
}

/** THIS ROLE'S SEAT ON THIS ASSET, among the resolver's seats — the one test `seatedOn` and the case file's act both ask (desk chore 8c, §0.2). */
function holdsSeatOn(seats: readonly { assetId: string; role: SeatRole }[], assetId: string, role: SeatRole): boolean {
  return seats.some((seat) => seat.assetId === assetId && seat.role === role);
}

/**
 * WHO READS AN ASSET'S SETTLEMENTS (SPEC-0005 desk chore 8c, §0.1, §0.3;
 * ruling 6.1): the operator's owner or an admin, the mediator seat on the
 * asset, the auditor seat on it — and not the issuer seat (ruling 6.2), whose
 * view of its issuances is the Orders tab. ONE PREDICATE, the Settlements
 * tab's rule (`TAB_RULES`) and its read's gate (`settlementsReaderOn`), so the
 * tab and the read cannot disagree. The acts are by seat, elsewhere.
 */
export function readsSettlements(standing: AssetStanding): boolean {
  return standing.holdsOperator || standing.roles.includes("mediator") || standing.roles.includes("auditor");
}

/**
 * THE SETTLEMENTS' READER GATE (SPEC-0005 desk chore 8c, §0.1): `readsSettlements`
 * over the desk's standing on THIS asset — the resolver's seats, never a second
 * read of them, and the membership. One refusal, the desk's, for every reason;
 * an id that is not one refused before it is sent anywhere.
 *
 * THE OWNER OR AN ADMIN IS ADMITTED BY MEMBERSHIP, as `admitIssuerOrAdmin`
 * admits them: no seat names the asset, so whether it is this operator's rests
 * on the read, which runs under the desk's tenant — another operator's asset
 * reads no settlement, and the pages ask `resolveAsset` first.
 */
function settlementsReaderOn(desk: Desk, assetId: string): { tenantId: string; assetId: string } {
  const input = parse(deskSchema, desk);
  const wanted = z.string().uuid().safeParse(assetId);
  if (!wanted.success) throw new DeskRefusal();
  const roles = input.seats.filter((seat) => seat.assetId === wanted.data).map((seat) => seat.role);
  if (!readsSettlements({ roles, holdsOperator: ownsOrAdministers(desk) })) throw new DeskRefusal();
  return { tenantId: input.tenantId, assetId: wanted.data };
}

/** The desk's person holds the mediator seat on this asset — the act's seat, from the resolver's seats (desk chore 8c, §0.2). */
function mediatesOn(desk: Desk, assetId: string): boolean {
  return holdsSeatOn(parse(deskSchema, desk).seats, assetId, "mediator");
}

/** What `platform`'s own tables say about the people and the orders behind an asset's settlements. */
interface CaseNames {
  /** The asset's issuer of record — the sender of every issuance. */
  issuerOfRecord: string;
  orders: Map<
    string,
    {
      tokens: bigint;
      pricePerTokenMinor: bigint;
      currency: string;
      createdAt: Date;
      verdictId: string | null;
      investor: string;
      /** The investor's own id — the party the act's I-6 gate compares (W1). */
      userId: string;
      /** Where it stands — `returned` once a person's refusal gave its money back (addendum 3, #5). */
      status: string;
    }
  >;
  /** A leg's party by name — `nameParties`, the one naming read (desk chore 9; R-43). */
  party: (ref: ChainPartyRef) => PartyName;
}

/**
 * THE NAMES, from `platform`'s own tables under the asset's tenant — the chain
 * seam hands over ids and nothing else (iron rule 5). The people come from
 * `users` by id: the global identity table, which no tenant owns, read as
 * `listAssetSeats` reads it. A name that cannot be found is LOUD rather than
 * blank: every id here came from a row this tenant holds, so a missing one is
 * a defect, and a queue that printed nothing for a party would hide it.
 */
async function caseNames(tenantId: string, assetId: string, settlements: readonly AssetSettlementView[]): Promise<CaseNames> {
  const orderIds = settlements.flatMap((s) => (s.orderId ? [s.orderId] : []));
  // THE LEGS' PARTIES BY THE ONE NAMING READ (desk chore 9; R-43) — the orders' people are this read's own.
  const party = await nameParties(
    tenantId,
    settlements.flatMap((s) => s.legs.flatMap((leg) => [leg.sender, leg.receiver])),
  );

  const read = await withTenant(tenantId, async (tx) => {
    const [asset] = await tx
      .select({ issuerOfRecord: legalEntities.legalName })
      .from(assets)
      .innerJoin(legalEntities, eq(legalEntities.id, assets.legalEntityId))
      .where(eq(assets.id, assetId));
    const orderRows =
      orderIds.length === 0
        ? []
        : await tx
            .select({
              id: orders.id,
              tokens: orders.tokens,
              pricePerTokenMinor: orders.pricePerTokenMinor,
              currency: orders.currency,
              createdAt: orders.createdAt,
              verdictId: orders.verdictId,
              userId: participations.userId,
              status: orders.status,
            })
            .from(orders)
            .innerJoin(
              participations,
              and(eq(participations.tenantId, orders.tenantId), eq(participations.id, orders.participationId)),
            )
            .where(inArray(orders.id, orderIds));
    return { asset, orderRows };
  });
  if (!read.asset) throw new DeskRefusal();

  const userIds = [...new Set(read.orderRows.map((o) => o.userId))];
  const people =
    userIds.length === 0
      ? []
      : await db.select({ id: users.id, email: users.email, displayName: users.displayName }).from(users).where(inArray(users.id, userIds));
  const nameOf = new Map(people.map((person) => [person.id, person.displayName ?? person.email]));
  const named = (userId: string): string => {
    const name = nameOf.get(userId);
    if (name === undefined) throw new Error("a participation names a person the identity table does not hold");
    return name;
  };

  return {
    issuerOfRecord: read.asset.issuerOfRecord,
    orders: new Map(
      read.orderRows.map((o) => [
        o.id,
        {
          tokens: o.tokens, pricePerTokenMinor: o.pricePerTokenMinor, currency: o.currency, createdAt: o.createdAt, verdictId: o.verdictId,
          investor: named(o.userId), userId: o.userId, status: o.status,
        },
      ]),
    ),
    party,
  };
}

/**
 * THE DESK'S OWN ROWS ABOUT A SET OF SETTLEMENTS (SPEC-0005 W1) — the
 * referral each order's evaluation wrote, every hold newest first, the
 * decision — under the tenant, with the people named. `platform`'s tables,
 * read by `platform`.
 */
async function deskFacts(tenantId: string, settlements: readonly AssetSettlementView[]) {
  const ids = settlements.map((s) => s.id);
  const orderIds = settlements.flatMap((s) => (s.orderId ? [s.orderId] : []));
  const read = await withTenant(tenantId, async (tx) => ({
    referrals:
      orderIds.length === 0
        ? []
        : await tx
            .select({
              id: referrals.id, orderId: referrals.orderId, offeringId: referrals.offeringId, outcome: referrals.outcome,
              // R2a: WHAT HELD AND THE VERSION, with that version's two numbers — by the row's own key, never the asset's latest.
              grounds: referrals.grounds, policyVersion: referrals.policyVersion,
              setting: assetPolicies.referral, threshold: assetPolicies.referralThreshold, sample: assetPolicies.referralSample,
            })
            .from(referrals)
            .leftJoin(
              assetPolicies,
              and(
                eq(assetPolicies.tenantId, referrals.tenantId),
                eq(assetPolicies.assetId, referrals.policyAssetId),
                eq(assetPolicies.version, referrals.policyVersion),
              ),
            )
            .where(inArray(referrals.orderId, orderIds)),
    holds:
      ids.length === 0
        ? []
        : await tx
            .select({
              id: holds.id, settlementId: holds.settlementId, userId: holds.userId, reasonCode: holds.reasonCode,
              note: holds.note, createdAt: holds.createdAt, expiresAt: holds.expiresAt,
            })
            .from(holds)
            .where(inArray(holds.settlementId, ids))
            .orderBy(desc(holds.createdAt), desc(holds.id)),
    decisions:
      ids.length === 0
        ? []
        : await tx
            .select({
              settlementId: decisions.settlementId, verdictId: decisions.verdictId, userId: decisions.userId, act: decisions.act,
              reasonCode: decisions.reasonCode, note: decisions.note, decidedAt: decisions.decidedAt,
              authorKind: decisions.authorKind, agent: decisions.agent,
            })
            .from(decisions)
            .where(inArray(decisions.settlementId, ids)),
  }));
  const names = await peopleNamed([
    ...read.holds.map((row) => row.userId),
    ...read.decisions.flatMap((row) => (row.userId ? [row.userId] : [])),
  ]);
  const named = (userId: string | null): string => {
    const name = userId ? names.get(userId) : undefined;
    // Unreachable while both tables keep their FKs to `users`: loud, never blank.
    if (name === undefined) throw new Error("a hold or a decision names a person the identity table does not hold");
    return name;
  };
  return {
    referralOf: new Map(read.referrals.map((row) => [row.orderId, row])),
    // R2a: A ROW'S RECORD, at the exponent its asset counts in — null for a row from before R2a.
    recordOf: (row: (typeof read.referrals)[number], exponent: number): ReferralRecord | null =>
      row.policyVersion === null || row.setting === null
        ? null
        : { setting: row.setting, grounds: referralCausesOf(row.grounds), version: row.policyVersion, threshold: row.threshold, sample: row.sample, exponent },
    holdsOf: (settlementId: string) => read.holds.filter((row) => row.settlementId === settlementId),
    decisionOf: new Map(read.decisions.map((row) => [row.settlementId, row])),
    named,
    deciderOf: (row: (typeof read.decisions)[number]) => deciderOf(row, named),
  };
}

/**
 * WHO DECIDED, IN THE READER'S WORDS, FROM THE ROW (R2b, stop 3 — never recomputed): a person by name, an agent as
 * *the agent ⟨name and version⟩* — wherever a person's name stands, the agent's stands in its place. `byAgent` lets
 * the words leave off what only a person is (*(mediator)*). A rule engine's row is a kind nothing writes: loud.
 */
function deciderOf(
  row: { authorKind: "person" | "rule_engine" | "agent"; agent: string | null; userId: string | null },
  named: (userId: string | null) => string,
): { by: string; byAgent: boolean } {
  if (row.authorKind === "agent") {
    if (row.agent === null) throw new Error("an agent's decision row names no agent — decisions_agent_names_itself should have refused it");
    return { by: agentAsDecider(row.agent), byAgent: true };
  }
  if (row.authorKind === "rule_engine") throw new Error("a decision row by the rule engine, which nothing writes and no page words");
  return { by: named(row.userId), byAgent: false };
}

/** An agent where a person's name stands (R2b; the brief's drawing 4): *the agent rules-mirror v1*. */
export function agentAsDecider(agent: string): string {
  return `the agent ${agent}`;
}

/**
 * Who has the case, from the desk's rows: a decision, else the newest hold — in
 * force, or expired at the page's clock. For a PARTY (addendum 3, #8) the who
 * and the when, never the why: the reason is withheld here, on the server.
 */
function holderOf(settlementId: string, facts: Awaited<ReturnType<typeof deskFacts>>, now: Date, party = false): CaseHolder {
  const decided = facts.decisionOf.get(settlementId);
  if (decided) return { kind: "decided", act: decided.act, ...facts.deciderOf(decided), reasonCode: party ? null : decided.reasonCode };
  const [newest] = facts.holdsOf(settlementId);
  if (!newest) return { kind: "not-held" };
  return newest.expiresAt > now
    ? { kind: "held", by: facts.named(newest.userId), until: newest.expiresAt, reasonCode: party ? null : newest.reasonCode }
    : { kind: "hold-expired", by: facts.named(newest.userId), expiredAt: newest.expiresAt };
}

/** A verdict as a PARTY may read it (addendum 3, #8): its action, letter and version — its codes withheld. */
function forParty(verdict: CaseVerdict | null, party: boolean): CaseVerdict | null {
  return verdict && party ? { ...verdict, reasons: [], withheld: true } : verdict;
}

/**
 * THE GATES, IN THE ACT'S ORDER, over facts already read — the refusal that
 * would meet the act, or null where it is admitted (SPEC-0005 W1). ONE
 * DEFINITION: `decide` throws the refusal, and the case file shows it in the
 * form's place, so the form appears exactly where the act would be admitted.
 */
function gateOf(facts: {
  seated: boolean;
  settlement: { origin: "platform" | "external"; orderId: string | null; domainState: SettlementState; verdictId: string | null } | null;
  investorUserId: string | null;
  /** The person acting — null for an agent (R2b): I-6 is a party's rule, and an agent is no party. */
  actorUserId: string | null;
  decided: boolean;
  referral: "cleared" | "referred" | null;
  /**
   * The engine has a cleared case's affirmation in flight (chain chore 4) — `engineMediating`'s answer, read
   * where the facts are read; `false` from a caller whose gates close earlier.
   */
  engineMediating: boolean;
}): DecideRefusalKey | null {
  if (!facts.seated) return "no-seat";
  if (!facts.settlement) return "unknown";
  if (facts.settlement.origin !== "platform" || facts.settlement.orderId === null) return "external";
  // I-6 BEFORE "decided": a party is refused as a party, and never runs another person's heal.
  if (facts.actorUserId !== null && facts.investorUserId === facts.actorUserId) return "party";
  if (facts.decided) return "decided";
  // NOT PENDING FIRST (chain chore 4; addendum 2, B): a settled case says the true thing — before W1 or after it —
  // and only a PENDING case from before W1 reaches its sentence.
  if (facts.settlement.domainState !== "pending") return "not-pending";
  // BEFORE W1: no referral — not a person's; the engine's or the operator's recovery (R-16, R-50).
  if (facts.referral === null) return "before-w1";
  // A REFERRED case's verdict is a person's answer already; a CLEARED case carries its birth verdict by construction.
  if (facts.referral === "referred" && facts.settlement.verdictId !== null) return "carries-verdict";
  // A CLEARED CASE IS A PERSON'S TO TAKE (ruling 9.4) — unless the engine's own affirmation is in flight.
  if (facts.referral === "cleared" && facts.engineMediating) return "engine-mediating";
  return null;
}

/**
 * IS THE ENGINE MEDIATING THIS CLEARED CASE (chain chore 4; addendum 1, I) — the fact `gateOf` reads for
 * `engine-mediating`: a cleared case, pending, carrying its birth verdict, whose `mediate` under
 * `<settlement>:<verdict>` is LIVE — `mediateJobFor`'s job, the row that is not failed. A `done` one refuses
 * too: its affirmation has landed, and the settlement's state will follow the watcher. A `failed` one admits:
 * the engine's answer was no answer, and a person's hand is right there. `false` for every other case — the
 * gate never reaches the clause for them.
 */
async function engineMediating(
  tenantId: string,
  settlement: { id: string; domainState: SettlementState; verdictId: string | null },
  referral: "cleared" | "referred" | null,
): Promise<boolean> {
  if (referral !== "cleared" || settlement.domainState !== "pending" || settlement.verdictId === null) return false;
  const read = await new ChainSeam().mediateJobFor({ tenantId, settlementId: settlement.id }, { tenantId, verdictId: settlement.verdictId });
  return read.job !== null;
}

/** A chain party as the platform names it. */
function casePartyOf(ref: ChainPartyRef, names: CaseNames): CaseParty {
  return names.party(ref);
}

/** A verdict as the case cites it. */
function caseVerdictOf(view: VerdictView): CaseVerdict {
  return {
    id: view.id,
    action: view.action,
    allowed: view.allowed,
    reasons: view.reasons,
    rulesetVersion: view.rulesetVersion,
    recordedAt: view.createdAt,
  };
}

/** The reference a settlement's deciding verdict is recorded under: the judgment for ours, the refusal for a stranger's. */
function decidingReference(settlement: AssetSettlementView): string {
  return settlement.origin === "platform" ? settlementJudgmentReference(settlement.id) : refusalReference(settlement.id);
}

/**
 * THE VERDICT THAT DECIDES EACH CASE — what is linked on the row, else what
 * was recorded under the settlement's own reference and is waiting to be
 * linked. Read by reference in one batch, and a linked verdict the reference
 * does not name by its id.
 *
 * THAT LINKED VERDICT IS THE NORMAL CASE, NOT A DEFECT (R-11): since chain
 * chore 1 a platform settlement is born carrying its order's INVEST, which no
 * settlement-time reference names. It is the case's decision; only a SETTLE
 * verdict is its settlement-time verdict, and `readCaseFile` tells the two
 * apart.
 */
async function decidingVerdicts(
  tenantId: string,
  settlements: readonly AssetSettlementView[],
): Promise<Map<string, CaseVerdict>> {
  const byReference = await readVerdictsByReference(tenantId, settlements.map(decidingReference));
  const deciding = new Map<string, CaseVerdict>();
  for (const settlement of settlements) {
    const referenced = byReference.get(decidingReference(settlement));
    if (settlement.verdictId && referenced?.id !== settlement.verdictId) {
      const linked = await readVerdict(tenantId, settlement.verdictId);
      if (linked) deciding.set(settlement.id, caseVerdictOf(linked));
      continue;
    }
    if (referenced) deciding.set(settlement.id, caseVerdictOf(referenced));
  }
  return deciding;
}

/** The viewer's participations at this operator — the places whose accounts are theirs (W2 addendum 2, #1 and #7). */
async function viewerParticipations(tenantId: string, viewerUserId: string | null): Promise<Set<string>> {
  if (viewerUserId === null) return new Set();
  const rows = await withTenant(tenantId, (tx) => tx.select({ id: participations.id }).from(participations).where(eq(participations.userId, viewerUserId)));
  return new Set(rows.map((row) => row.id));
}

/**
 * THE VIEWER'S OWN ACCOUNT KEYS ON THIS ASSET (W2 addendum 2, #1 and #7): the
 * register's keys whose investor participation is the viewer's — read through
 * the seam, as `holdersOf` maps keys to participations, over the whole
 * register, so a key that held and holds no more is still theirs. It takes
 * the participations read once, so the queue's party (by its legs) and its
 * count (by its keys) share one read.
 */
async function viewerAccountKeys(scope: { tenantId: string; assetId: string }, participationIds: ReadonlySet<string>): Promise<Set<string>> {
  if (participationIds.size === 0) return new Set();
  const positions = await new ChainSeam().holdingsAt(scope, WHOLE_REGISTER);
  return new Set(positions.flatMap((p) => (p.party.kind === "investor" && participationIds.has(p.party.participationId) ? [p.accountKey] : [])));
}

/**
 * A SETTLEMENT THE VIEWER'S OWN ACCOUNT IS ON (W2 addendum 2, #7): a leg
 * naming one of their participations — the seam resolves a leg's key to its
 * participation, so this is the key on the legs, whoever placed the order.
 */
function onTheirLegs(settlement: { legs: readonly { sender: ChainPartyRef; receiver: ChainPartyRef }[] }, participationIds: ReadonlySet<string>): boolean {
  return settlement.legs.some((leg) => [leg.sender, leg.receiver].some((party) => party.kind === "investor" && participationIds.has(party.participationId)));
}

/**
 * AN ASSET'S MEDIATION QUEUE — the charter's M-1, per asset, on the Mediate
 * tab (SPEC-0005 C2). Every settlement of the asset, of both origins and in
 * every state — nothing hidden — oldest first, one row each: the kind, the
 * parties as the platform knows them, the amount, the verdict that decides it,
 * the clock, and who holds it (nobody: holds arrive with W1).
 *
 * FOR THE SETTLEMENTS' THREE READERS (`settlementsReaderOn`; desk chore 8c,
 * §0.1): the operator's owner or an admin, the mediator seat on this asset,
 * the auditor seat on it. Composed at read time, as `listIngestedForRefusal`
 * is, from three doors and no table of another module's: the settlements
 * through `chain`'s seam, BY THE ASSET; the orders, the people and the issuer
 * of record from `platform`'s own tables, under the asset's tenant; the
 * verdicts through `compliance`.
 *
 * THE ONE SETTLEMENTS TAB'S READ (desk chore 8c): one asset's every
 * settlement, with no act at all — the operator's queue of strangers awaiting
 * a verdict is the rows here with no verdict of ours, and its act a link on
 * the case page; the mediator's acts and the auditor's are their seats'.
 */
export async function listMediationQueue(
  desk: Desk,
  assetId: string,
  /** The person viewing (addendum 3, #8): their own cases' rows carry no grounds. REQUIRED (addendum 4, #8) — null names nobody, said on purpose. */
  viewerUserId: string | null,
): Promise<MediationQueue> {
  const scope = settlementsReaderOn(desk, assetId);
  const settlements = await new ChainSeam().settlementsOfAsset(scope);
  const { rows, mine } = await queueRowsOf(scope, settlements, viewerUserId);
  // A HELD-AND-EXPIRED CASE RETURNS TO THE TOP (W1): nobody has it any more.
  // Oldest first otherwise, and among the expired too.
  const ordered = queueOrder(rows);
  // THE ASSET'S OPEN EXCEPTIONS (A-6, W2 §4.10): open and explained count,
  // closed does not — and none on a settlement the viewer is a party to
  // (addendum 1, ruling 13), so the number is true for its reader and says
  // nothing about their own case.
  //
  // AND NONE ON THE VIEWER'S OWN HOLDER KEY (addendum 2, #1): a finding that
  // names it, and the `event:row:` shadow of such a row whose event was lost.
  const own = new Set(rows.filter((row) => row.party).map((row) => row.settlementId));
  const [audited, keys] = await Promise.all([assetFacts(scope), viewerAccountKeys(scope, mine)]);
  const rowAccount = new Map([...audited.exceptions.flatMap((x) => x.history), ...audited.history].map((row) => [row.id, row.accountKey]));
  const theirs = (x: AuditException): boolean =>
    (x.settlementId !== null && own.has(x.settlementId)) ||
    (x.accountKey !== null && keys.has(x.accountKey)) ||
    (x.detail.kind === "event" && x.detail.of === "row" && keys.has(rowAccount.get(x.detail.id) ?? ""));
  const openExceptions = audited.exceptions.filter((x) => x.status !== "closed" && !theirs(x)).length;
  return { rows: ordered, openExceptions };
}

/** The queue's order (W1): a held-and-expired case at the top — nobody has it any more — then oldest first, among the expired too. */
function queueOrder<T extends MediationRow>(rows: readonly T[]): T[] {
  return expiredFirst(rows, (row) => row.holder.kind === "hold-expired");
}

/** THE QUEUE'S RULE, ONCE (desk chore 8c, §0.6; rule 9): oldest first, and the rows whose hold expired ahead of the rest. The tab's and the Desk's one list. */
function expiredFirst<T extends { raisedAt: Date; settlementId: string }>(rows: readonly T[], expired: (row: T) => boolean): T[] {
  const ordered = oldestFirst(rows);
  return [...ordered.filter(expired), ...ordered.filter((row) => !expired(row))];
}

/**
 * THE QUEUE'S ROWS FOR SETTLEMENTS OF ONE MEDIATED ASSET — one builder, the
 * Mediate tab's and the Inbox's (W3 §4.9; the Builder's reading of the brief,
 * item 11): the kind, the parties as the platform knows them, the amount, the
 * verdict that decides it, the clock, who holds it — and, for the viewer's own
 * case, none of the grounds. Unordered; `queueOrder` orders. Returns the
 * viewer's participations too, which the tab's exception count reads.
 */
async function queueRowsOf(
  scope: { tenantId: string; assetId: string },
  settlements: readonly AssetSettlementView[],
  viewerUserId: string | null,
): Promise<{ rows: MediationRow[]; mine: Set<string> }> {
  const [names, verdicts, facts, mine, exponent] = await Promise.all([
    caseNames(scope.tenantId, scope.assetId, settlements),
    decidingVerdicts(scope.tenantId, settlements),
    deskFacts(scope.tenantId, settlements),
    viewerParticipations(scope.tenantId, viewerUserId),
    tokenExponentOf(scope.tenantId, scope.assetId),
  ]);
  const now = new Date();
  // R2a (stop 4 (c); F11): THE ENGINE'S AFFIRMATIONS THAT LANDED, for every cleared case of ours carrying its birth
  // verdict — one read for the page, never one per row.
  const landed = await new ChainSeam().mediationsLanded(
    scope.tenantId,
    settlements.flatMap((settlement) =>
      settlement.origin === "platform" && settlement.orderId !== null && settlement.verdictId !== null && facts.referralOf.get(settlement.orderId)?.outcome === "cleared"
        ? [{ settlementId: settlement.id, verdictId: settlement.verdictId }]
        : [],
    ),
  );

  const rows = settlements.map((settlement): MediationRow => {
    const { at, clock } = raisedClock(settlement.raisedAt, settlement.createdAt);
    // THE VIEWER'S OWN CASE (addendum 3, #8): the gate's own comparison, the investor behind the order by user id —
    // or, from W2's addendum 2 (#7), a viewer whose own account is on its legs, whoever placed the order.
    const party =
      viewerUserId !== null &&
      ((settlement.orderId !== null && names.orders.get(settlement.orderId)?.userId === viewerUserId) || onTheirLegs(settlement, mine));
    const referralRow = settlement.orderId ? facts.referralOf.get(settlement.orderId) : undefined;
    const held = holderOf(settlement.id, facts, now, party);
    const common = {
      settlementId: settlement.id,
      state: settlement.domainState,
      verdict: forParty(verdicts.get(settlement.id) ?? null, party),
      raisedAt: at,
      clock,
      // THE REQUIREMENT AS IT SPOKE, read from its row rather than inferred (W1).
      referral: referralRow?.outcome ?? null,
      // R2a: WHAT HELD AND THE VERSION — never a party's: the grounds are about them (addendum 3, #8's rule).
      record: referralRow && !party ? facts.recordOf(referralRow, exponent) : null,
      // R2a: THE RULES DECIDED A CLEARED CASE NOBODY TOOK, once the engine's affirmation landed (F4) — never told to a party.
      holder: held.kind === "not-held" && !party && landed.has(settlement.id) ? ({ kind: "rules" } as const) : held,
      party,
    };
    if (settlement.origin === "platform") {
      // OURS, AS THE ORDER RECORDED IT: the issuer of record sends, the
      // investor who placed it receives, and the amount is what was agreed.
      const order = settlement.orderId ? names.orders.get(settlement.orderId) : undefined;
      if (!order) throw new Error(`settlement ${settlement.id} names an order this tenant does not hold`);
      return {
        ...common,
        kind: "issuance",
        parties: { from: { kind: "entity", name: names.issuerOfRecord }, to: { kind: "investor", name: order.investor } },
        moreLegs: 0,
        tokens: order.tokens,
        consideration: { amountMinor: considerationOf(order), currency: order.currency },
      };
    }
    // RAISED BY OTHERS, AS THE CHAIN LEFT IT: the legs say who and how much,
    // and until they are read back the row says that rather than guessing.
    const [first, ...rest] = settlement.legs;
    return {
      ...common,
      kind: "external",
      parties: first ? { from: casePartyOf(first.sender, names), to: casePartyOf(first.receiver, names) } : null,
      moreLegs: rest.length,
      tokens: settlement.legs.length === 0 ? null : settlement.legs.reduce((sum, leg) => sum + leg.amount, 0n),
      consideration: null,
    };
  });
  return { rows, mine };
}

/** The Mediate tab's read (M-1): the queue's rows, and the count of the asset's open exceptions for this viewer (W2 §4.10). */
export interface MediationQueue {
  rows: MediationRow[];
  openExceptions: number;
}

/** Whether two verdicts' reasons differ — as recorded, in order. */
function reasonsDiffer(a: readonly string[], b: readonly string[]): boolean {
  return a.length !== b.length || a.some((reason, i) => reason !== b[i]);
}

/**
 * ONE HOLD AS IT STANDS — THE ONE DERIVATION (W2 §4.12; R2a's review, 6: the case file's and the report's, once — rule
 * 9), judged in this order: RENEWED by a later hold taken up before it ran out; ENDED by the decision that fell inside
 * its window; IN FORCE until it runs out; EXPIRED. With the instant its span ended: the later hold's start, the
 * decision, its own expiry, or now while it stands. Pure.
 */
export function holdStanding(
  hold: { createdAt: Date; expiresAt: Date },
  /** The next hold taken on the same case, if any — the holds are read newest first. */
  later: { createdAt: Date } | undefined,
  decidedAt: Date | null,
  now: Date,
): { status: CaseHold["status"]; end: Date } {
  if (later !== undefined && later.createdAt < hold.expiresAt) return { status: "renewed", end: later.createdAt };
  if (decidedAt !== null && decidedAt < hold.expiresAt && decidedAt > hold.createdAt) return { status: "ended", end: decidedAt };
  return hold.expiresAt > now ? { status: "in force", end: now } : { status: "expired", end: hold.expiresAt };
}

/**
 * ONE SETTLEMENT'S CASE FILE — the charter's M-2 (SPEC-0005 C2), composed at
 * read time from records that exist, for the settlements' three readers on
 * its asset (`settlementsReaderOn`; desk chore 8c, §0.1) — and its ACT for the
 * viewer by the mediator seat (§0.2): a reader without it reads the gate's
 * `no-seat`, on an issuance and on one raised by others alike, which is what
 * `decide` would throw. R-21's provisional reading stays the mediator's.
 *
 * ONLY ON ITS OWN ASSET: the settlement is found among this asset's own
 * (`settlementsOfAsset`, by the asset), so a case id of another asset, of
 * another operator, or not an id at all opens NOTHING — null, not a refusal:
 * `?case=` is a view's state, ignored like any other the page cannot use, and
 * a null cannot tell an id that exists elsewhere from one that exists nowhere.
 *
 * WHAT IT CARRIES: for an issuance, the order and BOTH verdicts — the
 * order-time INVEST and the settlement-time SETTLE — and whether they drifted
 * (charter §2: the reasons or the ruleset version differ); for a settlement
 * raised by others, the one verdict — the operator's refusal — and the CHAIN'S
 * ANSWER kept apart from ours (two witnesses: the outcome the runner linked or
 * the verdict recorded, the rejection the interpreter harvested, and where our
 * reject landed). Both: the legs with their three affirmations, the evidence so
 * far. No prior decision, no hold, no exception: those arrive with W1 and C3,
 * and the panel says so in words rather than in fields that are always empty.
 */
export async function readCaseFile(
  desk: Desk,
  assetId: string,
  settlementId: string,
  /** The person viewing (W1): the act is offered, or its gate said, for them. REQUIRED (addendum 4, #8) — null names nobody, offers nothing, and is said on purpose. */
  viewerUserId: string | null,
): Promise<CaseFile | null> {
  const scope = settlementsReaderOn(desk, assetId);
  // THE ACT'S SEAT, the viewer's own on this asset (§0.2): the read is the three readers', the act the mediator's.
  const mediates = mediatesOn(desk, scope.assetId);
  const wanted = z.string().uuid().safeParse(settlementId);
  if (!wanted.success) return null;

  const seam = new ChainSeam();
  const settlement = (await seam.settlementsOfAsset(scope)).find((s) => s.id === wanted.data);
  if (!settlement) return null;

  const [names, verdicts, evidence, facts, judged] = await Promise.all([
    caseNames(scope.tenantId, scope.assetId, [settlement]),
    decidingVerdicts(scope.tenantId, [settlement]),
    seam.settlementEvidence({ tenantId: scope.tenantId, settlementId: settlement.id }),
    deskFacts(scope.tenantId, [settlement]),
    readVerdictsByReference(scope.tenantId, [settlementJudgmentReference(settlement.id)]),
  ]);
  const { at, clock } = raisedClock(settlement.raisedAt, settlement.createdAt);
  // THE VIEWER A PARTY TO THE CASE (addendum 3, #8): the investor behind the
  // order, by user id — the act's own gate's comparison. They see the case and
  // its state; no reason code, no note and no hold's reason reaches them, and
  // all three are withheld HERE, before anything is published (rule 19).
  // Tipping-off is the reason (POCA s.333A).
  // AND FROM W2's ADDENDUM 2 (#7): a viewer whose own account is on the settlement's legs, whoever placed the order.
  const party =
    viewerUserId !== null &&
    ((settlement.orderId !== null && names.orders.get(settlement.orderId)?.userId === viewerUserId) ||
      onTheirLegs(settlement, await viewerParticipations(scope.tenantId, viewerUserId)));
  // THE DECISION AND THE SETTLEMENT-TIME VERDICT, TOLD APART (R-11): an
  // issuance's settlement-time verdict is a SETTLE one; born carrying its
  // order's INVEST, it has a decision and no settlement-time verdict. For a
  // settlement raised by others the decision is the operator's verdict, and
  // the case file has always shown it in that place.
  //
  // AND A PERSON'S DECISION DOES NOT HIDE THE SECOND RUN (W1): once the mediate
  // job links the DECIDE_SETTLEMENT verdict, the SETTLE one is still the
  // settlement-time verdict — read under its own reference, never inferred
  // from what is linked.
  const decision = verdicts.get(settlement.id) ?? null;
  const secondRun = judged.get(settlementJudgmentReference(settlement.id));
  const settlementVerdict =
    settlement.origin === "platform"
      ? secondRun
        ? caseVerdictOf(secondRun)
        : decision !== null && decision.action === "SETTLE"
          ? decision
          : null
      : decision;
  const legs = settlement.legs.map(
    (leg): CaseLeg => ({
      legId: leg.legId,
      tokens: leg.amount,
      from: casePartyOf(leg.sender, names),
      to: casePartyOf(leg.receiver, names),
      senderStatus: leg.senderStatus,
      receiverStatus: leg.receiverStatus,
      mediatorStatus: leg.mediatorStatus,
    }),
  );
  // A PERSON'S DECISION, read first: a hold its clock fell inside is one it ended.
  const decidedRow = facts.decisionOf.get(settlement.id);
  const decidedAt = decidedRow?.decidedAt ?? null;
  // THE HOLDS, newest first, each as it stands — judged in this order:
  // renewed by a later hold taken up before it ran out; ENDED BY THE DECISION
  // that fell inside its window (W2 §4.12); expired; in force.
  const now = new Date();
  const holdRows = facts.holdsOf(settlement.id);
  const caseHolds = holdRows.map((row, i): CaseHold => {
    const { status } = holdStanding(row, i > 0 ? holdRows[i - 1] : undefined, decidedAt, now);
    return {
      by: facts.named(row.userId),
      reasonCode: party ? null : row.reasonCode,
      note: party ? null : row.note,
      from: row.createdAt,
      until: row.expiresAt,
      status,
      endedAt: status === "ended" ? decidedAt : null,
    };
  });

  // THE EXCEPTIONS ON THIS SETTLEMENT (A-6, W2 §4.10): the asset's, through
  // the one derivation (ruling 6), every status — and a lost event among them
  // is what the one control below may complete (R-22, §4.3).
  const caseExceptions: CaseException[] = (await assetFacts(scope)).exceptions
    .filter((x) => x.settlementId === settlement.id)
    .map((x) => {
      const last = latestOf(x.history);
      const act = last ? exceptionActOf(last) : null;
      return { key: x.key, kind: x.kind, status: x.status, detail: x.detail, act, by: x.latest?.by ?? null, at: x.latest?.at ?? null, note: x.latest?.note ?? null };
    });
  const lostEvent = caseExceptions.some(
    (x) => x.detail.kind === "event" && (x.detail.eventType === "SettlementDecided" || x.detail.eventType === "OrderReturned") && x.status !== "closed",
  );

  // A PERSON'S DECISION, and what it still owes, read rather than attempted
  // (`owedBy`): its job by its reference, the block its signature landed in,
  // a refusal's money — returned only once its reversal is posted AND its
  // order reads `returned` (addendum 3, #5).
  let personDecision: CaseDecision | null = null;
  if (decidedRow && settlement.orderId) {
    const order = names.orders.get(settlement.orderId);
    if (!order) throw new Error(`settlement ${settlement.id} names an order this tenant does not hold`);
    const owed = await owedBy(scope.tenantId, settlement, decidedRow, { id: settlement.orderId, status: order.status });
    const signed = evidence.find((row) => row.step === "mediator_affirmation");
    personDecision = {
      act: decidedRow.act,
      // A PERSON'S OR, SINCE R2b, THE AGENT'S — named from the row (`deciderOf`).
      ...facts.deciderOf(decidedRow),
      reasonCode: party ? null : decidedRow.reasonCode,
      note: party ? null : decidedRow.note,
      decidedAt: decidedRow.decidedAt,
      verdictId: decidedRow.verdictId,
      job: owed.job,
      signedAtBlock: signed ? signed.blockNumber : null,
      money: decidedRow.act === "refuse" ? { state: owed.money ? "owed" : "posted", reference: orderRefusedReference(settlement.orderId) } : null,
      owes: { raise: owed.raise, money: owed.money },
    };
  }

  const common = {
    settlementId: settlement.id,
    state: settlement.domainState,
    settlementRef: settlement.settlementRef,
    raisedAt: at,
    clock,
    chainStatus: settlement.chainStatus,
    settlementVerdict: forParty(settlementVerdict, party),
    decision: forParty(decision, party),
    legs,
    evidence,
    holds: caseHolds,
    personDecision,
    party,
    // WHAT "COMPLETE THE DECISION" LAST ANSWERED — never a party's to read.
    completion: personDecision && !party ? await lastCompletion(scope.tenantId, settlement.id) : null,
    // NEVER A PARTY'S (W2 §4.10; addendum 3 #8's rule): an exception's words carry job errors and the auditor's own.
    exceptions: party ? ("withheld" as const) : caseExceptions,
  };

  if (settlement.origin === "platform") {
    const order = settlement.orderId ? names.orders.get(settlement.orderId) : undefined;
    if (!order) throw new Error(`settlement ${settlement.id} names an order this tenant does not hold`);
    const invest = order.verdictId ? await readVerdict(scope.tenantId, order.verdictId) : null;
    const orderVerdict = invest ? caseVerdictOf(invest) : null;

    // THE REFERRAL (W1): the row the order's evaluation wrote, and the
    // offering it names with its requirement as published — or none, for an
    // order accepted before W1.
    const referralRow = settlement.orderId ? facts.referralOf.get(settlement.orderId) : undefined;
    let referral: CaseReferral = { kind: "before-w1" };
    if (referralRow) {
      const [offered] = await withTenant(scope.tenantId, (tx) =>
        tx
          .select({
            name: offerings.name,
            mediatorRequired: offerings.mediatorRequired,
            mediatorRequirementReason: offerings.mediatorRequirementReason,
          })
          .from(offerings)
          .where(eq(offerings.id, referralRow.offeringId))
          .limit(1),
      );
      if (!offered) throw new Error(`referral ${referralRow.id} names an offering this tenant does not hold`);
      const pins = await requirementPins(scope.tenantId, offered.mediatorRequirementReason === null ? [] : [referralRow.offeringId]);
      referral = {
        kind: referralRow.outcome,
        offering: offered.name,
        requirement: requirementOf(offered, pins.get(referralRow.offeringId) ?? null),
        // R2a: WHAT HELD, AS THE ROW RECORDS IT — never recomputed, so a later version cannot rewrite why; never a
        // party's (addendum 3, #8's rule), whose own case reads the words from before R2a.
        record: party ? null : facts.recordOf(referralRow, await tokenExponentOf(scope.tenantId, scope.assetId)),
      };
    }

    // R-21 — THE PROVISIONAL READING (W2 §4.11): on a referred case with no
    // decision, for a seated mediator who is no party, the rules' answer now —
    // the same facts and the same pure `evaluate` as the run at the decision,
    // recorded nowhere. NOT where an attempt that did not complete left its
    // second run recorded: that run binds any decision (`decide` converges on
    // it), so the case file says so and prints no fresh reading beside it
    // (addendum 1, ruling 8).
    const undecidedReferred = referralRow?.outcome === "referred" && decidedRow === undefined;
    const recordedRunBinds = undecidedReferred && secondRun !== undefined;
    let provisional: CaseProvisional | null = null;
    // FOR A SEATED MEDIATOR (desk chore 8c, addendum 1 §B): the reading is the mediator's aid, and the owner and the auditor read none.
    if (undecidedReferred && !recordedRunBinds && !party && mediates && settlement.orderId) {
      try {
        const reading = await evaluateSettlement(scope.tenantId, settlement.orderId);
        provisional = { allowed: reading.outcome.allowed, reasons: reading.outcome.reasons, rulesetVersion: reading.rulesetVersion };
      } catch (cause) {
        // THE CAUSE RETURNED FOR THE PAGE TO LOG — no module logs (ruling 15(a)).
        provisional = { unavailable: true, cause: firstLineOf(cause) };
      }
    }

    // WHAT THE VIEWER MAY DO: the gates over these facts, and the ratchet over
    // the second run where one has been recorded — and on a decided case that
    // still owes a raise or the money, or whose event was lost (R-22, W2
    // §4.3), the one control that completes it (addendum 3, #3), behind the
    // same seat and party gates. `owedBy` learns nothing of events.
    let act: CaseAct | null = null;
    if (viewerUserId) {
      const refusal = gateOf({
        // THE VIEWER'S MEDIATOR SEAT ON THIS ASSET (desk chore 8c, §0.2) — no longer true by the read's gate.
        seated: mediates,
        settlement,
        investorUserId: order.userId,
        actorUserId: viewerUserId,
        decided: decidedRow !== undefined,
        referral: referralRow?.outcome ?? null,
        // THE ENGINE'S FACT, as `decide` reads it (chain chore 4): the form appears exactly where the act is admitted.
        engineMediating: await engineMediating(scope.tenantId, settlement, referralRow?.outcome ?? null),
      });
      act =
        refusal === "decided" && personDecision && (personDecision.owes.raise || personDecision.owes.money || lostEvent)
          ? { kind: "complete" }
          : refusal !== null
            ? { kind: "closed", refusal }
            : { kind: "open", acts: secondRun && !secondRun.allowed ? ["refuse", "hold"] : ["affirm", "refuse", "hold"] };
    }
    return {
      ...common,
      kind: "issuance",
      referral,
      act,
      provisional,
      recordedRunBinds,
      order: {
        tokens: order.tokens,
        consideration: { amountMinor: considerationOf(order), currency: order.currency },
        investor: order.investor,
        placedAt: order.createdAt,
      },
      orderVerdict: forParty(orderVerdict, party),
      // THE DRIFT FROM THE VERDICTS AS RECORDED — and none for a party
      // (addendum 4, #17): that the reasons changed is a fact about the grounds.
      drift:
        !party && orderVerdict && settlementVerdict
          ? {
              reasons: reasonsDiffer(orderVerdict.reasons, settlementVerdict.reasons),
              ruleset: orderVerdict.rulesetVersion !== settlementVerdict.rulesetVersion,
            }
          : null,
      chainAnswer: null,
    };
  }

  // OUR REJECT, WHERE IT LANDED: the mediate runner's row. It cannot say which
  // way it went (the step label is the same for both), which is why the verb
  // comes from the chain's own word beside it, never from this.
  const ours = evidence.find((row) => row.step === "mediator_affirmation");
  // THE ACT THROUGH `gateOf` (desk chore 8c, §0.2): the one definition — `no-seat` first, then `external` for the
  // mediator. It never admits one raised by others; were it to, the case file would not invent an act.
  const externalRefusal = viewerUserId
    ? gateOf({ seated: mediates, settlement, investorUserId: null, actorUserId: viewerUserId, decided: false, referral: null, engineMediating: false })
    : null;
  return {
    ...common,
    kind: "external",
    referral: { kind: "external" },
    act: viewerUserId ? { kind: "closed", refusal: externalRefusal ?? "external" } : null,
    provisional: null,
    recordedRunBinds: false,
    order: null,
    orderVerdict: null,
    drift: null,
    chainAnswer: {
      verdictAllowed: settlement.verdictAllowed ?? settlementVerdict?.allowed ?? null,
      rejectedAt: settlement.rejectedAt,
      reject: ours
        ? {
            blockNumber: ours.blockNumber,
            blockHash: ours.blockHash,
            extrinsicHash: ours.extrinsicHash,
            observedAt: ours.observedAt,
            superseded: ours.superseded,
          }
        : null,
    },
  };
}

/* ------------------------------------------------------------------ */
/* The Holders tab: one naming read, the register at a block           */
/* (SPEC-0005 desk chore 9)                                            */
/* ------------------------------------------------------------------ */

/**
 * A PARTY BY NAME (desk chore 9, the order §0.2; addendum 1, C; R-43): an
 * investor by their participation's person, an issuer account by its legal
 * entity, or a key no account of ours holds. ONE TYPE for the case's parties,
 * the cap table's holders, the holders read and the refuse page's legs.
 */
export type PartyName =
  | { kind: "investor"; name: string }
  /** An issuer account, named by its legal entity — the asset's issuer of record or another's. */
  | { kind: "entity"; name: string }
  | { kind: "unknown" };

/**
 * THE ONE NAMING READ (desk chore 9, the order §0.2; addendum 1, C; R-43):
 * the parties the chain seam hands over as ids, named from `platform`'s own
 * tables under the tenant — participations and entities by id — and the
 * people from the identity table by id, the global table no tenant owns, as
 * `listAssetSeats` reads it: the display name, else the address. Nothing is
 * read for a list with no party of ours in it. A name that cannot be found is
 * LOUD, never blank: every id came from a row this tenant holds, so a missing
 * one is a defect, and a page that printed nothing for a party would hide it.
 * The names are made where a page prints them and nowhere else — the case's
 * parties, the cap table, the holders read, the refuse page's legs; a count
 * needs none, and the verdict's recorded `context` keeps its ids.
 */
export async function nameParties(tenantId: string, refs: readonly ChainPartyRef[]): Promise<(ref: ChainPartyRef) => PartyName> {
  const participationIds = [...new Set(refs.flatMap((r) => (r.kind === "investor" ? [r.participationId] : [])))];
  const entityIds = [...new Set(refs.flatMap((r) => (r.kind === "issuer" ? [r.legalEntityId] : [])))];
  const read =
    participationIds.length === 0 && entityIds.length === 0
      ? { participations: [], entities: [] }
      : await withTenant(tenantId, async (tx) => ({
          participations:
            participationIds.length === 0
              ? []
              : await tx.select({ id: participations.id, userId: participations.userId }).from(participations).where(inArray(participations.id, participationIds)),
          entities:
            entityIds.length === 0
              ? []
              : await tx.select({ id: legalEntities.id, name: legalEntities.legalName }).from(legalEntities).where(inArray(legalEntities.id, entityIds)),
        }));
  const people = await peopleNamed(read.participations.map((p) => p.userId));
  const personOf = new Map(read.participations.map((p) => [p.id, people.get(p.userId)]));
  const entityOf = new Map(read.entities.map((e) => [e.id, e.name]));
  return (ref) => {
    if (ref.kind === "unknown") return { kind: "unknown" };
    if (ref.kind === "investor") {
      const name = personOf.get(ref.participationId);
      if (name === undefined) throw new Error("a party names a participation this tenant does not hold, or a person the identity table does not");
      return { kind: "investor", name };
    }
    const name = entityOf.get(ref.legalEntityId);
    if (name === undefined) throw new Error("a party names an entity this tenant does not hold");
    return { kind: "entity", name };
  };
}

/** One leg of a stranger's settlement with its parties named — the refuse page's record (desk chore 9, addendum 1, C). */
export interface NamedLeg {
  legId: number;
  amount: bigint;
  sender: PartyName;
  receiver: PartyName;
}

/**
 * THE REFUSE PAGE'S LEGS, NAMED (desk chore 9, addendum 1, C; R-43): the
 * page's own read, through `nameParties`, of one settlement's legs as the seam
 * resolved them — a party of ours by name, an issuer's account by its entity,
 * a key no account of ours holds unknown. `listIngestedForRefusal` does not
 * name: it feeds the menu's count on every desk page, and a count needs none.
 */
export async function nameIngestedLegs(tenantId: string, settlement: IngestedSettlementView): Promise<readonly NamedLeg[]> {
  const named = await nameParties(tenantId, settlement.legs.flatMap((leg) => [leg.sender, leg.receiver]));
  return settlement.legs.map((leg) => ({ legId: leg.legId, amount: leg.amount, sender: named(leg.sender), receiver: named(leg.receiver) }));
}

/**
 * THE REGISTER'S POSITIONS (desk chore 9, the order §0.3; addendum 1, I) —
 * `holderOf`'s rule, once: the asset's own issuer's account is the remainder,
 * never a position, and a zero is not a holder. The cap table, the holders
 * read, the label's count and the audit's facts call it.
 */
function positionsOf(rows: readonly RegisterPosition[], issuerEntityId: string): RegisterPosition[] {
  return rows.filter((p) => p.tokens !== 0n && !(p.party.kind === "issuer" && p.party.legalEntityId === issuerEntityId));
}

/** One holder of the register at a block (desk chore 9, the order §0.3; addendum 1, A). */
export interface RegisterHolder {
  /** `0x` + the 32-byte account key — the register is kept by it. */
  accountKey: string;
  party: PartyName;
  held: bigint;
  /** The account's first and last row's block clock to the block; null where none was recorded. */
  since: Date | null;
  lastSettled: Date | null;
  /** The distinct settlements that moved it. */
  settlements: number;
}

/** The register at the block asked for, or why it was not read (desk chore 9; `blockFor`'s refusals). */
export type HoldersRegister =
  | {
      kind: "read";
      block: bigint;
      basis: "cursor" | "chosen";
      /** Every holder, ordered by key — the view's order and cut are the page's (addendum 1, A). */
      holders: RegisterHolder[];
      /** Σ positions. */
      issued: bigint;
      /** Declared − Σ positions: the remainder with the issuer. */
      unissued: bigint;
    }
  | { kind: "refused"; reason: "above-cursor"; requested: bigint; cursor: bigint }
  | { kind: "refused"; reason: "no-cursor" };

/** THE HOLDERS READ (desk chore 9, the order §0.3; addendum 1, A): the asset and its register at a block — or that it is not on chain. */
export type HoldersView =
  | { tokenised: false; assetId: string }
  | {
      tokenised: true;
      assetId: string;
      assetName: string;
      decimals: number;
      declared: bigint;
      /** The asset's issuer of record: the remainder is with it. */
      issuer: string;
      cursor: { block: bigint } | null;
      register: HoldersRegister;
    };

/**
 * WHO READS AN ASSET'S HOLDERS (desk chore 9, the order §0.3; ruling 9.1):
 * the operator's owner or an admin, the issuer seat, the auditor seat — and
 * not the mediator, who judges settlements and has no stake in the register.
 * ONE PREDICATE, the Holders tab's rule (`TAB_RULES`) and its read's gate
 * (`holdersReaderOn`), so the tab and the read cannot disagree.
 */
export function readsHolders(standing: AssetStanding): boolean {
  return standing.holdsOperator || standing.roles.includes("issuer") || standing.roles.includes("auditor");
}

/**
 * THE HOLDERS' READER GATE (desk chore 9, the order §0.3): `readsHolders` over
 * the desk's standing on THIS asset — the resolver's seats, never a second
 * read of them, and the membership; one refusal, the desk's, for every
 * reason; an id that is not one refused before it is sent anywhere. The owner
 * or an admin is admitted by membership, as `settlementsReaderOn` admits them:
 * the read runs under the desk's tenant, so another operator's asset is no row.
 */
function holdersReaderOn(desk: Desk, assetId: string): { tenantId: string; assetId: string } {
  const input = parse(deskSchema, desk);
  const wanted = z.string().uuid().safeParse(assetId);
  if (!wanted.success) throw new DeskRefusal();
  const roles = input.seats.filter((seat) => seat.assetId === wanted.data).map((seat) => seat.role);
  if (!readsHolders({ roles, holdsOperator: ownsOrAdministers(desk) })) throw new DeskRefusal();
  return { tenantId: input.tenantId, assetId: wanted.data };
}

/** The asset as the holders read needs it, the chain's row and the cursor — or the desk's refusal where it is no row. */
async function holdersFacts(scope: { tenantId: string; assetId: string }) {
  const seam = new ChainSeam();
  const [asset, chain, cursor] = await Promise.all([
    withTenant(scope.tenantId, async (tx) => {
      const [row] = await tx
        .select({ name: assets.name, declared: assets.totalSupply, entityId: assets.legalEntityId, issuer: legalEntities.legalName })
        .from(assets)
        .innerJoin(legalEntities, eq(legalEntities.id, assets.legalEntityId))
        .where(eq(assets.id, scope.assetId));
      return row;
    }),
    seam.chainAssetFor(scope),
    seam.interpreterCursor(),
  ]);
  if (!asset) throw new DeskRefusal();
  return { seam, asset, chain, cursor };
}

/**
 * THE REGISTER AT A BLOCK, NAMED (desk chore 9, the order §0.3; addendum 1,
 * A) — the Holders tab's read and its file's. The register summed to the
 * block `blockFor` chooses: the interpreter's cursor by default, a block at or
 * below it when asked, refused above it or with no cursor. Every holder named
 * by the one naming read and keyed by its account, with what it holds, its
 * first and last row's block clock and the settlements that moved it; the
 * asset's own issuer the remainder and never a row, a zero no holder
 * (`positionsOf`); the totals — issued, Σ positions; unissued, declared −
 * issued; the issuer's name. Ordered by key, and NOTHING ABOUT THE VIEW'S
 * ORDER OR CUT: those are the page's, and the file's (`holders.ts`). An asset
 * with no on-chain id has no register to read, and says so.
 */
export async function readHolders(desk: Desk, assetId: string, options: { block?: bigint | null } = {}): Promise<HoldersView> {
  const scope = holdersReaderOn(desk, assetId);
  const { seam, asset, chain, cursor } = await holdersFacts(scope);
  if (!isTokenised(chain)) return { tokenised: false, assetId: scope.assetId };
  const base = {
    tokenised: true as const,
    assetId: scope.assetId,
    assetName: asset.name,
    decimals: chain.decimals,
    declared: asset.declared,
    issuer: asset.issuer,
    cursor: cursor ? { block: cursor.block } : null,
  };
  const choice = blockFor(cursor?.block ?? null, options.block ?? null);
  if ("refused" in choice) {
    return {
      ...base,
      register: choice.refused === "above-cursor" ? { kind: "refused", reason: "above-cursor", requested: choice.requested, cursor: choice.cursor } : { kind: "refused", reason: "no-cursor" },
    };
  }
  const positions = positionsOf(await seam.holdingsAt(scope, choice.block), asset.entityId);
  const named = await nameParties(scope.tenantId, positions.map((p) => p.party));
  const holders = positions.map(
    (p): RegisterHolder => ({ accountKey: p.accountKey, party: named(p.party), held: p.tokens, since: p.since, lastSettled: p.lastSettled, settlements: p.settlements }),
  );
  const issued = holders.reduce((total, holder) => total + holder.held, 0n);
  return { ...base, register: { kind: "read", block: choice.block, basis: choice.basis, holders, issued, unissued: asset.declared - issued } };
}

/**
 * THE HOLDERS AT THE CURSOR, COUNTED — the live tab's label, `Holders · n`
 * (desk chore 9, the order §0.4; addendum 1, A): the register read at the
 * cursor through the same gate and the same positions rule, and no names — a
 * count needs none. Null where the asset is not tokenised or no cursor is
 * recorded: the label then carries no count.
 */
export async function countHolders(desk: Desk, assetId: string): Promise<number | null> {
  const scope = holdersReaderOn(desk, assetId);
  const { seam, asset, chain, cursor } = await holdersFacts(scope);
  if (!isTokenised(chain) || cursor === null) return null;
  return positionsOf(await seam.holdingsAt(scope, cursor.block), asset.entityId).length;
}

/* ------------------------------------------------------------------ */
/* The Audit tab: the cap table at a block, the supply check, verdict  */
/* coverage, evidence completeness, exceptions (SPEC-0005 C3)          */
/* ------------------------------------------------------------------ */

/**
 * A holder as the platform names it — the one naming read's type (desk chore 9, addendum 1, C): one of our
 * investors, an issuer account of an entity other than this asset's issuer — named by the entity, a holder like
 * any other — or a key no account of ours holds.
 */
export type AuditHolderParty = PartyName;

/** One line of the cap table: the account, who it is, and its position as at the block. */
export interface AuditHolder {
  /** `0x` + the 32-byte account key. */
  accountKey: string;
  party: AuditHolderParty;
  tokens: bigint;
}

/**
 * THE CAP TABLE AT A BLOCK (charter A-2) — the register summed to the block,
 * or why it was not: a block above the projection's cursor, or no cursor yet.
 */
export type AuditCapTable =
  | {
      kind: "read";
      block: bigint;
      /** The cursor's own block, or one the reader chose below it. */
      basis: "cursor" | "chosen";
      /** Largest position first; an account the platform cannot name by its key, never dropped. */
      holders: AuditHolder[];
      inPositions: bigint;
      /** Declared − Σ positions: the remainder with the issuer. */
      unissued: bigint;
      /**
       * THE DIFF (A-2, W2 §4.9) against the last attestation's OWN cap table —
       * the statement the auditor signed, never the projection's memory of
       * that block. On the cursor's view only (W2 addendum 1, ruling 14): a
       * chosen block is a historical read, not a comparison. Null with no
       * attestation yet. (If the projection's memory of the attested block
       * ever disagrees with what was signed, that is a kind of exception for a
       * later increment; nothing here looks.)
       */
      since: CapTableDiff | null;
    }
  | { kind: "refused"; reason: "above-cursor"; requested: bigint }
  | { kind: "refused"; reason: "no-cursor" };

/** One holder in the diff: what the last attestation recorded, and what the register holds now; null where absent. */
export interface CapTableDiffRow {
  accountKey: string;
  /** The holder's name — the register's now, the attestation's for one now gone; null for a key no account of ours holds. */
  name: string | null;
  before: bigint | null;
  after: bigint | null;
}

/** The cap table against the last attestation: its id, block and clock, every holder's movement, and the unissued's. */
export interface CapTableDiff {
  attestationId: string;
  block: bigint;
  at: Date;
  /** The current holders in the cap table's order, then those gone. */
  rows: CapTableDiffRow[];
  /** The unissued now, less the unissued attested. */
  unissued: bigint;
}

/** The four figures of the supply check (charter A-3, the order's fourth: settled). */
export interface SupplyFigures {
  /** `assets.total_supply` — the platform's. */
  declared: bigint;
  /** `chain_assets.chain_total_supply` — read back from the chain; null until it has been. */
  chainReported: bigint | null;
  /** Σ tokens of the asset's settled platform settlements. */
  settled: bigint;
  /** The register summed at the cursor, the issuer's account aside. */
  inPositions: bigint;
}

/** Why the four do not agree — each one an exception of kind `supply`. */
export type SupplyDisagreement = "readback-missing" | "declared-vs-chain" | "positions-vs-settled" | "positions-above-declared";

/** The supply check: the figures, whether they agree, and each way they do not. */
export interface SupplyCheck extends SupplyFigures {
  agree: boolean;
  disagreements: SupplyDisagreement[];
}

/** The decision a settled settlement carries, named for what it was (chain chore 1's decision 43). */
export type CoverageKind = "settlement-time" | "level-1" | "person" | "agent" | "other";

/** One settled settlement under verdict coverage (charter A-4). */
export interface AuditCoverageRow {
  settlementId: string;
  settlementRef: string | null;
  tokens: bigint;
  /** The verdict LINKED on the row — the one the mediator signed against — or null. */
  decision: CaseVerdict | null;
  /** From the decision's action; null with no decision. */
  kind: CoverageKind | null;
  /** A linked, allowed decision, and the mediator's leg reads affirmed. */
  covered: boolean;
  /** For a PERSON's decision (W1) or the AGENT's (R2b): who decided, as the decisions row names them; null otherwise. */
  decidedBy: string | null;
  /** For a person's decision: the offering whose requirement referred it; null otherwise. */
  offering: string | null;
}

/** The revert job as the outbox left it, when there is one. */
export interface AuditRevertJob {
  state: "queued" | "running" | "done" | "failed";
  attempts: number;
  lastError: string | null;
}

/** A side of a settlement a revert discharges — one job each, as the gateway raises them (ruling 47). */
export type RevertSide = "sender" | "receiver";

/** One side of a refusal under I-7, judged on its own (addendum 2, ruling 3). */
export interface AuditRevertSide {
  side: RevertSide;
  revert: "completed" | "in-progress" | "not-completed";
  /** The side's latest revert job, by its own reference — or null where none was raised. */
  job: AuditRevertJob | null;
}

/** One refusal under I-7: every refusal is followed by a revert that completed. */
export interface AuditRefusalRow {
  settlementId: string;
  settlementRef: string | null;
  tokens: bigint;
  /** The refusal as a whole — the worst of its sides; `not-owed` where no side's affirmation was ours. */
  revert: "completed" | "in-progress" | "not-completed" | "not-owed";
  /** Each side the platform custodies and affirmed, sender first; none where nothing of ours was. */
  sides: AuditRevertSide[];
}

/** One settlement under evidence completeness (charter A-5): the steps its legs imply, and those absent. */
export interface AuditEvidenceRow {
  settlementId: string;
  settlementRef: string | null;
  expected: string[];
  missing: string[];
  /**
   * W3's FLOOR (R-24): the missing steps the domain state alone expects —
   * the chain has not shown them yet. Present only where there are any.
   */
  ahead?: string[];
}

/** The events W2's check looks for (R-22): a decision's, a returned order's, an auditor's row's, an attestation's. */
export type CheckedEventType = "SettlementDecided" | "OrderReturned" | "ExceptionRecorded" | "ExceptionStatusSet" | "AssetAttested";

/** What an exception says, as facts — its line is the app's to word (rule 19). */
export type AuditExceptionDetail =
  | { kind: "supply"; disagreement: SupplyDisagreement; figures: SupplyFigures }
  | { kind: "coverage" }
  | { kind: "revert"; side: RevertSide; job: AuditRevertJob | null }
  | { kind: "evidence"; step: string }
  /** R-22 (W2 §4.3): a row whose event was never recorded — named by what it is and its id. */
  | { kind: "event"; eventType: CheckedEventType; of: "decision" | "order" | "row" | "attestation"; id: string }
  /** A finding recorded by hand (I-5): its recording row — the row's note is the finding. */
  | { kind: "finding"; rowId: string };

/**
 * One exception (charter A-6): typed, dated, and either derived by the checks
 * at read time or recorded by hand — its status the auditor's latest row on
 * its key (W2): with no row, open.
 */
export interface AuditException {
  /** C3's four, and W2's two: `event` (R-22) and `finding` (I-5). */
  kind: ExceptionKind;
  /** The settlement it is about; null for the asset's supply. */
  settlementId: string | null;
  settlementRef: string | null;
  /** The holder it is about — a finding recorded on a holder (W2); null for every derived kind. */
  accountKey: string | null;
  /** The block it is judged at: the projection's cursor. */
  block: bigint | null;
  detail: AuditExceptionDetail;
  /** Its key — one spelling per kind, the same on every read (`exceptionKey`, W2 §4.2). */
  key: string;
  /** The auditor's latest row on its key rules (W2); with no row, open. */
  status: ExceptionStatus;
  /** That latest row — who, when and why; null where no row names the key. */
  latest: { by: string; at: Date; note: string } | null;
  /** Every row on its key, oldest first. */
  history: ExceptionRow[];
  /** The clock the list is ordered by, newest first: the subject's own. */
  at: Date | null;
}

/** The Audit tab's read, composed at read time; nothing stored, nothing written. */
export type AuditView =
  | { tokenised: false; assetId: string }
  | {
      tokenised: true;
      assetId: string;
      decimals: number;
      /** The asset's issuer of record — the issuer's line names it. */
      issuer: string;
      /** The interpreter's cursor; the four checks are always at it. */
      cursor: { block: bigint; at: Date } | null;
      /**
       * WHAT THE GATEWAY LAST SAID OF ITSELF (chain chore 3; addendum 1, H) —
       * the chain module's own observation, one read of the status row, so the
       * Cap table head can say why the cursor stands still while the watcher is
       * halted. Null where no worker has ever reported.
       */
      observed: ServiceObservation | null;
      /** When the asset's burst completed — the attest form's default period begins there (W2 §4.13); null where not recorded. */
      tokenisedAt: Date | null;
      /** The register at the block asked for — the only thing that follows `?block=`. */
      capTable: AuditCapTable;
      supply: SupplyCheck;
      coverage: { settled: number; covered: number; rows: AuditCoverageRow[] };
      refusals: AuditRefusalRow[];
      evidence: { settlements: number; expected: number; present: number; rows: AuditEvidenceRow[] };
      /** Newest first. */
      exceptions: AuditException[];
      /** The auditor's rows on keys this read no longer raises — history, with their own clocks, newest first (W2 §4.4). */
      exceptionHistory: ExceptionRow[];
      /**
       * WHAT A FINDING MAY BE RECORDED ON (W2 §4.13, addendum 1 ruling 12):
       * this asset's settlements, oldest first, by reference with their
       * tokens; and its holders TODAY — the register at the cursor, whatever
       * block the cap table follows — by key with their names. A key that
       * holds nothing today is not offered, as `recordFinding` refuses it.
       */
      subjects: { settlements: AuditSubjectSettlement[]; holders: AuditHolder[] };
    };

/** One settlement the record form offers (W2 §4.13): its id, its reference where recorded, and its tokens. */
export interface AuditSubjectSettlement {
  id: string;
  settlementRef: string | null;
  tokens: bigint;
}

/**
 * THE SUPPLY CHECK (charter A-3, four ways — the order's addition: settled).
 *
 * Agreement is three facts at once: the declared supply equals the chain's
 * own readback; the register's positions equal what the asset's settled
 * platform settlements delivered (every settled issuance must have reached the
 * register); and the positions do not exceed the declared supply. A readback
 * that has not run is SAID — `readback-missing` — and is never agreement,
 * whatever the other three say. Pure, and every way it disagrees is listed,
 * in one order, because each one is an exception of its own.
 */
export function supplyCheck(figures: SupplyFigures): SupplyCheck {
  const disagreements: SupplyDisagreement[] = [];
  if (figures.chainReported === null) disagreements.push("readback-missing");
  else if (figures.chainReported !== figures.declared) disagreements.push("declared-vs-chain");
  if (figures.inPositions !== figures.settled) disagreements.push("positions-vs-settled");
  if (figures.inPositions > figures.declared) disagreements.push("positions-above-declared");
  return { ...figures, agree: disagreements.length === 0, disagreements };
}

/** The steps a settlement can be evidenced by, in the order the chain takes them (A-5). */
const AUDIT_STEPS = [
  "create_settlement",
  "sender_affirmation",
  "receiver_affirmation",
  "mediator_affirmation",
  "receiver_claim",
  "sender_update_counter",
  "sender_revert_affirmation",
  "receiver_revert_affirmation",
] as const;

/**
 * THE STEPS A SETTLEMENT'S LEGS IMPLY — evidence completeness (A-5), the
 * brief's rule, derived from the legs and never a fixed six:
 *
 *   created ⇒ `create_settlement` — "created" being a leg read back: the
 *     gateway records a platform settlement's leg once the chain has created
 *     it (an adopted one included, whose creating block it never learned —
 *     which is exactly a gap, and shown as one);
 *   sender affirmed ⇒ `sender_affirmation`; receiver affirmed ⇒
 *     `receiver_affirmation` — a FINALISED side affirmed first, so it implies
 *     its affirmation too;
 *   mediator affirmed or rejected ⇒ `mediator_affirmation` — one extrinsic
 *     carries either answer;
 *   receiver finalized ⇒ `receiver_claim`; sender finalized ⇒
 *     `sender_update_counter`;
 *   a side's revert recorded ⇒ that side's revert affirmation.
 *
 * ALL OF THEM FOR A PLATFORM SETTLEMENT; for one raised by others, ONLY THE
 * PLATFORM'S OWN ACTS: the mediator's (the platform's seat on every asset) and
 * a party's where its account is ours. A stranger's act is the watcher's to
 * see, not ours to evidence — and its creation is the stranger's.
 *
 * THE DOMAIN STATE IS A FLOOR UNDER THEM (SPEC-0005 W3 §2, §4.10; R-24;
 * addendum 1, ruling 9) — `stepsFloor`, added after, never instead: the
 * harvest that makes a step present is the same harvest that moves its leg,
 * so a settled settlement whose counter never landed would otherwise read
 * nothing missing.
 */
function stepsExpected(settlement: AssetSettlementView): string[] {
  const steps = new Set([...stepsImplied(settlement), ...stepsFloor(settlement)]);
  return AUDIT_STEPS.filter((step) => steps.has(step));
}

/**
 * THE FLOOR (W3; R-24): what the domain state expects whatever the legs say,
 * keeping the derivation's own `ours`. SETTLED ⇒ `receiver_claim` for a
 * receiver of ours and `sender_update_counter` for a sender of ours. REVERTED
 * ⇒ the revert affirmation of each side of ours whose status still reads
 * affirmed or finalized with no revert recorded — the revert the chain has
 * not shown yet. The expectation may run ahead of the present; the present
 * never ahead of the expectation.
 */
function stepsFloor(settlement: AssetSettlementView): Set<string> {
  const platform = settlement.origin === "platform";
  const ours = (party: ChainPartyRef) => platform || party.kind !== "unknown";
  const held = (status: string) => status === "affirmed" || status === "finalized";
  const steps = new Set<string>();
  for (const leg of settlement.legs) {
    if (settlement.domainState === "settled") {
      if (ours(leg.receiver)) steps.add("receiver_claim");
      if (ours(leg.sender)) steps.add("sender_update_counter");
    }
    if (settlement.domainState === "reverted") {
      if (ours(leg.sender) && held(leg.senderStatus) && leg.senderRevertedAt === null) steps.add("sender_revert_affirmation");
      if (ours(leg.receiver) && held(leg.receiverStatus) && leg.receiverRevertedAt === null) steps.add("receiver_revert_affirmation");
    }
  }
  return steps;
}

/** What the legs themselves imply (A-5, as C3 built it) — the floor stands beneath this, never in its place. */
function stepsImplied(settlement: AssetSettlementView): Set<string> {
  const platform = settlement.origin === "platform";
  const ours = (party: ChainPartyRef) => platform || party.kind !== "unknown";
  const steps = new Set<string>();
  for (const leg of settlement.legs) {
    if (platform) steps.add("create_settlement");
    const sender = ours(leg.sender);
    const receiver = ours(leg.receiver);
    // A REVERTED SIDE WAS AN AFFIRMED ONE (addendum 2, ruling 6): one cannot revert what one did not affirm.
    if (sender && (leg.senderStatus === "affirmed" || leg.senderStatus === "finalized" || leg.senderRevertedAt !== null)) steps.add("sender_affirmation");
    if (receiver && (leg.receiverStatus === "affirmed" || leg.receiverStatus === "finalized" || leg.receiverRevertedAt !== null)) steps.add("receiver_affirmation");
    if (leg.mediatorStatus === "affirmed" || leg.mediatorStatus === "rejected") steps.add("mediator_affirmation");
    if (receiver && leg.receiverStatus === "finalized") steps.add("receiver_claim");
    if (sender && leg.senderStatus === "finalized") steps.add("sender_update_counter");
    if (sender && leg.senderRevertedAt !== null) steps.add("sender_revert_affirmation");
    if (receiver && leg.receiverRevertedAt !== null) steps.add("receiver_revert_affirmation");
  }
  return steps;
}

/** The register's widest block: the whole of it, when no cursor says where it was read to. */
const WHOLE_REGISTER = 9_223_372_036_854_775_807n;

/** Oldest first by our own record, then by id — so equal clocks still read one way. */
const byCreated = (a: AssetSettlementView, b: AssetSettlementView): number =>
  a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const tokensOf = (settlement: AssetSettlementView): bigint => settlement.legs.reduce((sum, leg) => sum + leg.amount, 0n);

/** The order the exceptions' kinds read in when their clocks tie — W2's `event` after `evidence`, findings last. */
const EXCEPTION_ORDER: readonly AuditException["kind"][] = ["supply", "coverage", "revert", "evidence", "event", "finding"];

/** A refusal's sides, sender first — the order each one's revert is judged and listed in. */
const SIDES: readonly RevertSide[] = ["sender", "receiver"];

/** Σ tokens of the asset's settled platform settlements — the supply check's fourth figure (A-3). */
function settledTokens(ordered: readonly AssetSettlementView[]): bigint {
  return ordered.filter((s) => s.origin === "platform" && s.domainState === "settled").reduce((total, s) => total + tokensOf(s), 0n);
}

/** Verdict coverage for one settled settlement (A-4): the LINKED decision, and whether it covers — allowed, the mediator's leg affirmed. */
function coverageOf(s: AssetSettlementView, found: CaseVerdict | undefined): { decision: CaseVerdict | null; covered: boolean } {
  const decision = found && s.verdictId !== null && found.id === s.verdictId ? found : null;
  const mediatorAffirmed = s.legs.length > 0 && s.legs.every((leg) => leg.mediatorStatus === "affirmed");
  return { decision, covered: mediatorAffirmed && (decision?.allowed ?? false) };
}

/**
 * I-7: EVERY REFUSAL IS FOLLOWED BY A REVERT — JUDGED PER SIDE THE PLATFORM
 * CUSTODIES AND AFFIRMED (addendum 2, ruling 3): the sender's by the job
 * `<settlement>:sender` and the leg's `sender_reverted_at`, the receiver's
 * by `<settlement>:receiver` and `receiver_reverted_at` — never the latest
 * job across sides. A side is owed where a leg of ours on it was affirmed —
 * standing, or since reverted; it is completed when EVERY such leg records
 * its revert, or its job is done; in progress while its job is queued or
 * running; not completed otherwise — and each side not completed is an
 * exception that names it. (A settlement reading `reverted` needs no word of
 * its own: the interpreter writes it only when no leg of ours is still
 * affirmed, so every owed leg already records its revert.) Pure over the
 * settlements — one definition for the auditor's read and the mediator's.
 */
function refusalRowsOf(ordered: readonly AssetSettlementView[]): AuditRefusalRow[] {
  return ordered
    .filter((s) => s.domainState === "rejected" || s.domainState === "reverted")
    .map((s) => {
      const ours = (party: ChainPartyRef) => s.origin === "platform" || party.kind !== "unknown";
      const sides = SIDES.flatMap((side): AuditRevertSide[] => {
        const owedLegs = s.legs.filter((leg) => {
          const [party, status, revertedAt] =
            side === "sender" ? [leg.sender, leg.senderStatus, leg.senderRevertedAt] : [leg.receiver, leg.receiverStatus, leg.receiverRevertedAt];
          return ours(party) && (status === "affirmed" || status === "finalized" || revertedAt !== null);
        });
        if (owedLegs.length === 0) return [];
        const job = s.revertJobs[side];
        const discharged =
          owedLegs.every((leg) => (side === "sender" ? leg.senderRevertedAt : leg.receiverRevertedAt) !== null) || job?.state === "done";
        const revert: AuditRevertSide["revert"] = discharged
          ? "completed"
          : job?.state === "queued" || job?.state === "running"
            ? "in-progress"
            : "not-completed";
        return [{ side, revert, job }];
      });
      const revert: AuditRefusalRow["revert"] =
        sides.length === 0
          ? "not-owed"
          : sides.some((x) => x.revert === "not-completed")
            ? "not-completed"
            : sides.some((x) => x.revert === "in-progress")
              ? "in-progress"
              : "completed";
      return { settlementId: s.id, settlementRef: s.settlementRef, tokens: tokensOf(s), revert, sides };
    });
}

/** Evidence completeness (A-5): every settlement of the asset, its implied steps, those absent — pure. */
function evidenceRowsOf(ordered: readonly AssetSettlementView[], evidence: ReadonlyMap<string, readonly EvidenceRow[]>): AuditEvidenceRow[] {
  return ordered.map((s) => {
    const present = new Set((evidence.get(s.id) ?? []).map((row) => row.step));
    const expected = stepsExpected(s);
    const missing = expected.filter((step) => !present.has(step));
    const implied = stepsImplied(s);
    const ahead = missing.filter((step) => !implied.has(step));
    return { settlementId: s.id, settlementRef: s.settlementRef, expected, missing, ...(ahead.length > 0 ? { ahead } : {}) };
  });
}

/** An auditor's row's event (W2 §4.6): its recording, for a finding's first row; a status set, for every other. */
function eventTypeOfRow(row: { id: string; kind: string; key: string }): "ExceptionRecorded" | "ExceptionStatusSet" {
  return row.kind === "finding" && row.key === `finding:${row.id}` ? "ExceptionRecorded" : "ExceptionStatusSet";
}

/** The auditor's rows on an asset, oldest first by their clock then id — each with its author named (W2 §4.2). */
async function auditorRowsOf(tenantId: string, assetId: string): Promise<ExceptionRow[]> {
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: auditorRows.id, key: auditorRows.key, kind: auditorRows.kind, status: auditorRows.status, note: auditorRows.note,
        userId: auditorRows.userId, at: auditorRows.createdAt, settlementId: auditorRows.settlementId, accountKey: auditorRows.accountKey,
      })
      .from(auditorRows)
      .where(eq(auditorRows.assetId, assetId))
      .orderBy(asc(auditorRows.createdAt), asc(auditorRows.id)),
  );
  const names = await peopleNamed(rows.map((row) => row.userId));
  return rows.map((row) => ({
    ...row,
    kind: row.kind as ExceptionKind,
    status: row.status as ExceptionStatus,
    by: names.get(row.userId) ?? row.userId,
  }));
}

/** A row the `event` check found without its event (R-22). */
interface MissingEvent {
  eventType: CheckedEventType;
  of: "decision" | "order" | "row" | "attestation";
  id: string;
  settlementId: string | null;
  at: Date | null;
}

/**
 * THE FIFTH KIND'S FACTS (W2 §4.3, addendum 1 rulings 7 and 11): every
 * decision on this asset's settlements must have its `SettlementDecided`,
 * every returned order its `OrderReturned`, every auditor's row its
 * `ExceptionRecorded` or `ExceptionStatusSet`, every attestation its
 * `AssetAttested` — each a reference unique in its tenant, so the whole check
 * is one ledger read by reference. A decision is one per settlement
 * (`decisions_tenant_settlement_key`), so its reference names it as surely as
 * its payload would. Dated by the row's own clock — a returned order by its
 * refusal's. A read writes nothing (A-1): what is missing is said, never
 * healed here.
 */
async function missingEvents(
  tenantId: string,
  assetId: string,
  settlements: readonly AssetSettlementView[],
  rows: readonly ExceptionRow[],
): Promise<MissingEvent[]> {
  const ids = settlements.map((s) => s.id);
  const orderIds = settlements.flatMap((s) => (s.orderId ? [s.orderId] : []));
  const read = await withTenant(tenantId, async (tx) => ({
    decided:
      ids.length === 0
        ? []
        : await tx
            .select({ id: decisions.id, settlementId: decisions.settlementId, decidedAt: decisions.decidedAt })
            .from(decisions)
            .where(inArray(decisions.settlementId, ids)),
    returned:
      orderIds.length === 0
        ? []
        : await tx.select({ id: orders.id }).from(orders).where(and(inArray(orders.id, orderIds), eq(orders.status, "returned"))),
    attested: await tx
      .select({ id: attestationRows.id, at: attestationRows.createdAt })
      .from(attestationRows)
      .where(eq(attestationRows.assetId, assetId)),
  }));
  const settlementOfOrder = new Map(settlements.flatMap((s) => (s.orderId ? [[s.orderId, s.id] as const] : [])));
  const decidedAt = new Map(read.decided.map((d) => [d.settlementId, d.decidedAt]));
  const expected: (MissingEvent & { reference: string })[] = [
    ...read.decided.map((d) => ({
      reference: decidedEventReference(d.settlementId), eventType: "SettlementDecided" as const, of: "decision" as const,
      id: d.id, settlementId: d.settlementId, at: d.decidedAt,
    })),
    ...read.returned.map((o) => {
      const settlementId = settlementOfOrder.get(o.id) ?? null;
      return {
        reference: returnedEventReference(o.id), eventType: "OrderReturned" as const, of: "order" as const,
        id: o.id, settlementId, at: settlementId === null ? null : (decidedAt.get(settlementId) ?? null),
      };
    }),
    ...rows.map((row) => ({
      reference: exceptionEventReference(row.id), eventType: eventTypeOfRow(row), of: "row" as const, id: row.id, settlementId: row.settlementId, at: row.at,
    })),
    ...read.attested.map((a) => ({
      reference: attestationEventReference(a.id), eventType: "AssetAttested" as const, of: "attestation" as const, id: a.id, settlementId: null, at: a.at,
    })),
  ];
  const recorded = await recordedReferences(tenantId, expected.map((e) => e.reference));
  return expected
    .filter((e) => !recorded.has(e.reference))
    .map((e) => ({ eventType: e.eventType, of: e.of, id: e.id, settlementId: e.settlementId, at: e.at }));
}

/** What the checks' exceptions are derived from — the same facts, whichever seat gathered them (W2 addendum 1, ruling 6). */
interface ExceptionFacts {
  /** The cursor's block — every exception is judged at it. */
  judgedAt: bigint | null;
  cursorAt: Date | null;
  supply: SupplyCheck;
  coverage: readonly { settlementId: string; covered: boolean }[];
  refusals: readonly AuditRefusalRow[];
  evidenceRows: readonly AuditEvidenceRow[];
  byId: ReadonlyMap<string, AssetSettlementView>;
  missingEvents: readonly MissingEvent[];
  /** The auditor's rows on the asset, oldest first. */
  rows: readonly ExceptionRow[];
}

/**
 * THE EXCEPTIONS (A-6), DERIVED — pure, one definition for the auditor's read
 * and the mediator's (W2 addendum 1, ruling 6): the checks' five kinds —
 * supply, coverage, revert, evidence and, from W2, event (R-22) — and the
 * findings recorded by hand, each keyed by `exceptionKey`, each given the
 * status of the auditor's LATEST row on its key (by its clock, then its id;
 * W2 §4.2) with its history, oldest first; judged at the cursor's block,
 * dated by its subject's own clock and listed newest first. A row on a key
 * this read no longer raises is history, never dropped (§4.4).
 */
function exceptionsOf(facts: ExceptionFacts): { exceptions: AuditException[]; history: ExceptionRow[] } {
  const { judgedAt, byId } = facts;
  const refOf = (settlementId: string | null) => (settlementId === null ? null : (byId.get(settlementId)?.settlementRef ?? null));
  type Derived = Omit<AuditException, "key" | "status" | "latest" | "history">;
  const derived: Derived[] = [
    ...facts.supply.disagreements.map(
      (disagreement): Derived => ({
        kind: "supply", settlementId: null, settlementRef: null, accountKey: null, block: judgedAt, at: facts.cursorAt,
        detail: {
          kind: "supply", disagreement,
          figures: { declared: facts.supply.declared, chainReported: facts.supply.chainReported, settled: facts.supply.settled, inPositions: facts.supply.inPositions },
        },
      }),
    ),
    ...facts.coverage
      .filter((row) => !row.covered)
      .map((row): Derived => {
        const s = byId.get(row.settlementId)!;
        return { kind: "coverage", settlementId: s.id, settlementRef: s.settlementRef, accountKey: null, block: judgedAt, at: s.settledAt ?? s.createdAt, detail: { kind: "coverage" } };
      }),
    ...facts.refusals.flatMap((row) =>
      row.sides
        .filter((x) => x.revert === "not-completed")
        .map((x): Derived => {
          const s = byId.get(row.settlementId)!;
          return {
            kind: "revert", settlementId: s.id, settlementRef: s.settlementRef, accountKey: null, block: judgedAt,
            at: s.rejectedAt ?? s.createdAt, detail: { kind: "revert", side: x.side, job: x.job },
          };
        }),
    ),
    ...facts.evidenceRows.flatMap((row) =>
      row.missing.map((step): Derived => {
        const s = byId.get(row.settlementId)!;
        return { kind: "evidence", settlementId: s.id, settlementRef: s.settlementRef, accountKey: null, block: judgedAt, at: s.createdAt, detail: { kind: "evidence", step } };
      }),
    ),
    ...facts.missingEvents.map(
      (m): Derived => ({
        kind: "event", settlementId: m.settlementId, settlementRef: refOf(m.settlementId), accountKey: null, block: judgedAt, at: m.at,
        detail: { kind: "event", eventType: m.eventType, of: m.of, id: m.id },
      }),
    ),
    // A FINDING IS ITS RECORDING ROW: the row whose key names its own id.
    ...facts.rows
      .filter((row) => row.kind === "finding" && row.key === `finding:${row.id}`)
      .map(
        (row): Derived => ({
          kind: "finding", settlementId: row.settlementId, settlementRef: refOf(row.settlementId), accountKey: row.accountKey, block: judgedAt,
          at: row.at, detail: { kind: "finding", rowId: row.id },
        }),
      ),
  ];
  const rowsByKey = new Map<string, ExceptionRow[]>();
  for (const row of facts.rows) rowsByKey.set(row.key, [...(rowsByKey.get(row.key) ?? []), row]);
  const exceptions: AuditException[] = derived.map((x) => {
    const key = exceptionKey(x);
    const history = rowsByKey.get(key) ?? [];
    const last = latestOf(history);
    return { ...x, key, status: last?.status ?? "open", latest: last ? { by: last.by, at: last.at, note: last.note } : null, history };
  });
  const time = (at: Date | null) => (at === null ? Number.NEGATIVE_INFINITY : at.getTime());
  // WITHIN ONE SETTLEMENT: its evidence in the steps' order, its revert's sides sender first.
  const stepRank = (x: AuditException) =>
    x.detail.kind === "evidence"
      ? AUDIT_STEPS.indexOf(x.detail.step as (typeof AUDIT_STEPS)[number])
      : x.detail.kind === "revert"
        ? SIDES.indexOf(x.detail.side)
        : -1;
  exceptions.sort(
    (a, b) =>
      time(b.at) - time(a.at) ||
      EXCEPTION_ORDER.indexOf(a.kind) - EXCEPTION_ORDER.indexOf(b.kind) ||
      (a.settlementId ?? "").localeCompare(b.settlementId ?? "") ||
      stepRank(a) - stepRank(b) ||
      a.key.localeCompare(b.key),
  );
  const raised = new Set(exceptions.map((x) => x.key));
  const history = facts.rows.filter((row) => !raised.has(row.key)).sort((a, b) => b.at.getTime() - a.at.getTime() || (a.id < b.id ? 1 : -1));
  return { exceptions, history };
}

/**
 * ONE ASSET'S AUDIT — the charter's A-2 to A-6 (SPEC-0005 C3), for the
 * auditor seat on THIS asset only (`seatedOn`, as the Mediate tab is for the
 * mediator's). Composed at read time from records that exist — the register,
 * the settlements with their legs, verdicts and jobs, their evidence, the
 * interpreter's cursor — through `chain`'s seam and `compliance`'s door, under
 * the asset's tenant. NOTHING STORED, NOTHING WRITTEN (A-1, I-5): no exceptions
 * table, no attestations table; every exception is open until W2.
 *
 *   the cap table (A-2) — the register summed to the block: the interpreter's
 *     cursor by default, a block at or below it when asked (`blockFor`),
 *     refused above it. Holders named through `platform`'s own tables — an
 *     investor by their participation's person, another entity's account by
 *     the entity — and a key no account of ours holds listed by its key, never
 *     dropped; the asset's own issuer is the remainder, declared − Σ
 *     positions. A zero position is not a holder. Largest first.
 *   THE FOUR CHECKS ARE ALWAYS AT THE CURSOR — a settlement's state is
 *     current, not historical; only the cap table follows `block`:
 *   the supply check (A-3) — `supplyCheck` over declared, chain-reported,
 *     settled and in positions;
 *   verdict coverage (A-4) — every settled settlement covered by a LINKED,
 *     allowed decision with its mediator's leg affirmed, named by the
 *     decision's action; I-7 for every refusal: a revert that completed, or
 *     an exception carrying the job's last error;
 *   evidence completeness (A-5) — the steps the legs imply (`stepsExpected`),
 *     each one present in `chain_evidence` with its block hash, or a gap;
 *   the exceptions (A-6) — each typed, judged at the cursor's block, dated by
 *     its subject's own clock and listed newest first.
 *
 * An asset with no chain row has nothing on chain to audit, and says so.
 */
export async function readAudit(desk: Desk, assetId: string, block?: bigint | null): Promise<AuditView> {
  const scope = seatedOn(desk, assetId, "auditor");
  const seam = new ChainSeam();

  const [asset, chain, cursor, observed] = await Promise.all([
    withTenant(scope.tenantId, async (tx) => {
      const [row] = await tx
        .select({ declared: assets.totalSupply, entityId: assets.legalEntityId, issuer: legalEntities.legalName })
        .from(assets)
        .innerJoin(legalEntities, eq(legalEntities.id, assets.legalEntityId))
        .where(eq(assets.id, scope.assetId));
      return row;
    }),
    seam.chainAssetFor(scope),
    seam.interpreterCursor(),
    // WHY THE CURSOR MAY STAND STILL (chain chore 3; addendum 1, H): the gateway's own word on itself, one read.
    seam.serviceObservation(),
  ]);
  if (!asset) throw new DeskRefusal();
  if (!isTokenised(chain)) return { tokenised: false, assetId: scope.assetId };

  const choice = blockFor(cursor?.block ?? null, block ?? null);
  const [atCursor, settlements, evidence] = await Promise.all([
    seam.holdingsAt(scope, cursor?.block ?? WHOLE_REGISTER),
    seam.settlementsOfAsset(scope),
    seam.evidenceOfAsset(scope),
  ]);
  const atBlock = "refused" in choice ? [] : choice.block === cursor?.block ? atCursor : await seam.holdingsAt(scope, choice.block);

  // THE NAMES, BY THE ONE NAMING READ (desk chore 9; R-43) — of the positions alone: the asset's own issuer is
  // the remainder, never a holder, and a zero is not a holder (`positionsOf`, the rule's one home).
  const named = await nameParties(scope.tenantId, [...positionsOf(atCursor, asset.entityId), ...positionsOf(atBlock, asset.entityId)].map((p) => p.party));
  const holdersOf = (rows: readonly RegisterPosition[]): AuditHolder[] =>
    positionsOf(rows, asset.entityId)
      .map((position): AuditHolder => ({ accountKey: position.accountKey, party: named(position.party), tokens: position.tokens }))
      .sort((a, b) => (a.tokens > b.tokens ? -1 : a.tokens < b.tokens ? 1 : a.accountKey < b.accountKey ? -1 : 1));
  const sum = (holders: readonly AuditHolder[]): bigint => holders.reduce((total, holder) => total + holder.tokens, 0n);

  const capTable: AuditCapTable =
    "refused" in choice
      ? choice.refused === "above-cursor"
        ? { kind: "refused", reason: "above-cursor", requested: choice.requested }
        : { kind: "refused", reason: "no-cursor" }
      : await (async () => {
          const holders = holdersOf(atBlock);
          const inPositions = sum(holders);
          const unissued = asset.declared - inPositions;
          // THE DIFF, AT THE CURSOR'S VIEW ONLY (ruling 14).
          const since = choice.basis === "cursor" ? await diffSince(scope.tenantId, scope.assetId, holders, unissued) : null;
          return { kind: "read" as const, block: choice.block, basis: choice.basis, holders, inPositions, unissued, since };
        })();

  // THE FOUR CHECKS, AT THE CURSOR.
  const ordered = [...settlements].sort(byCreated);
  const supply = supplyCheck({
    declared: asset.declared,
    chainReported: chain.chainTotalSupply,
    settled: settledTokens(ordered),
    inPositions: sum(holdersOf(atCursor)),
  });

  // VERDICT COVERAGE: the decision is the LINKED verdict — one only recorded
  // under the settlement's reference has signed nothing yet.
  const settled = ordered.filter((s) => s.domainState === "settled");
  const deciding = await decidingVerdicts(scope.tenantId, settled);
  // A PERSON'S DECISION NAMED FOR WHAT IT WAS (W1): who decided, from the
  // decisions row, and the offering whose requirement referred it.
  const personal = settled.filter((s) => {
    const found = deciding.get(s.id);
    return found !== undefined && found.id === s.verdictId && found.action === "DECIDE_SETTLEMENT";
  });
  const deciders = await deskFacts(scope.tenantId, personal);
  const offeringOfOrder = new Map(
    personal.length === 0
      ? []
      : (
          await withTenant(scope.tenantId, (tx) =>
            tx
              .select({ orderId: orders.id, name: offerings.name })
              .from(orders)
              .innerJoin(offerings, and(eq(offerings.tenantId, orders.tenantId), eq(offerings.id, orders.offeringId)))
              .where(inArray(orders.id, personal.flatMap((s) => (s.orderId ? [s.orderId] : [])))),
          )
        ).map((row) => [row.orderId, row.name]),
  );
  const coverageRows: AuditCoverageRow[] = settled.map((s) => {
    const { decision, covered } = coverageOf(s, deciding.get(s.id));
    const decided = deciders.decisionOf.get(s.id);
    const kind: CoverageKind | null =
      decision === null
        ? null
        : decision.action === "SETTLE"
          ? "settlement-time"
          : decision.action === "INVEST"
            ? "level-1"
            : decision.action === "DECIDE_SETTLEMENT" && decided
              ? // R2b: THE AGENT'S DECISION, named for what it was — by the row's author.
                decided.authorKind === "agent"
                ? "agent"
                : "person"
              : "other";
    return {
      settlementId: s.id,
      settlementRef: s.settlementRef,
      tokens: tokensOf(s),
      decision,
      kind,
      covered,
      decidedBy: (kind === "person" || kind === "agent") && decided ? deciders.deciderOf(decided).by : null,
      offering: kind === "person" && s.orderId ? (offeringOfOrder.get(s.orderId) ?? null) : null,
    };
  });

  // I-7 BY SIDE, AND EVIDENCE COMPLETENESS — one definition each (`refusalRowsOf`, `evidenceRowsOf`).
  const refusals = refusalRowsOf(ordered);
  const evidenceRows = evidenceRowsOf(ordered, evidence);
  const expectedCount = evidenceRows.reduce((total, row) => total + row.expected.length, 0);
  const missingCount = evidenceRows.reduce((total, row) => total + row.missing.length, 0);

  // THE EXCEPTIONS: the checks' derivation, the same for the mediator's read
  // (W2 addendum 1, ruling 6), joined to the auditor's rows on their keys.
  const rows = await auditorRowsOf(scope.tenantId, scope.assetId);
  const { exceptions, history } = exceptionsOf({
    judgedAt: cursor?.block ?? null,
    cursorAt: cursor?.at ?? null,
    supply,
    coverage: coverageRows,
    refusals,
    evidenceRows,
    byId: new Map(ordered.map((s) => [s.id, s])),
    missingEvents: await missingEvents(scope.tenantId, scope.assetId, ordered, rows),
    rows,
  });

  return {
    tokenised: true,
    assetId: scope.assetId,
    decimals: chain.decimals,
    issuer: asset.issuer,
    cursor,
    observed,
    tokenisedAt: chain.completedAt ?? null,
    capTable,
    supply,
    coverage: { settled: settled.length, covered: coverageRows.filter((row) => row.covered).length, rows: coverageRows },
    refusals,
    evidence: { settlements: ordered.length, expected: expectedCount, present: expectedCount - missingCount, rows: evidenceRows },
    exceptions,
    exceptionHistory: history,
    subjects: {
      settlements: ordered.map((s) => ({ id: s.id, settlementRef: s.settlementRef, tokens: tokensOf(s) })),
      holders: holdersOf(atCursor),
    },
  };
}

/* ------------------------------------------------------------------ */
/* SPEC-0005 W2 — the auditor's two writes, and the mediator's view    */
/* ------------------------------------------------------------------ */

/*
 * COMMITTED RED (W2 commit 1): every function below is a throwing stub, so
 * the decoys that call them compile and fail on their own assertions; each
 * stub's sentence names the commit that builds it (the order's §5).
 */

/** An exception's status (A-6): the auditor's latest row on its key rules; with no row, open. */
export type ExceptionStatus = "open" | "explained" | "closed";

/**
 * THE CHANGES AN EXCEPTION'S STATUS ADMITS (W2 §4.13; R-45, chain chore 3,
 * addendum 1, F) — the platform's table and the one definition: open →
 * explained or closed; explained → closed or open; closed → open.
 * `setExceptionStatus` refuses anything else, whatever a form posted, and the
 * desk's `ACTS_BY_STATUS` is derived from this rather than kept beside it.
 */
export const ADMITTED_STATUS_CHANGES = {
  open: ["explained", "closed"],
  explained: ["closed", "open"],
  closed: ["open"],
} as const satisfies Record<ExceptionStatus, readonly ExceptionStatus[]>;

/** The kinds an exception can be: C3's four, the `event` W2 derives (R-22), and a finding recorded by hand (I-5). */
export type ExceptionKind = "supply" | "coverage" | "revert" | "evidence" | "event" | "finding";

/** One row in `exceptions` — the auditor's act on a key, as recorded; never changed (W2 addendum 1, ruling 1). */
export interface ExceptionRow {
  id: string;
  key: string;
  kind: ExceptionKind;
  status: ExceptionStatus;
  /** Why — a finding's first row carries the finding itself. */
  note: string;
  /** The auditor, named as the desk names people. */
  by: string;
  userId: string;
  /** The database's clock at the insert. */
  at: Date;
  settlementId: string | null;
  accountKey: string | null;
}

/** What a finding recorded by hand is about (I-5): a settlement of this asset, a holder by key, or the asset itself. */
export type FindingSubject = { kind: "settlement"; settlementId: string } | { kind: "holder"; accountKey: string } | { kind: "asset" };

/**
 * THE AUDITOR'S REFUSALS — every gate's sentence, one definition; the page's
 * `?msg=` is parsed against the Audit tab's map, never indexed (W2 addendum 1,
 * ruling 15(b)). `invalid` and `failed` are the page's messages, not refusals.
 */
export const AUDIT_REFUSALS = {
  "no-seat": "no auditor seat on this asset",
  "not-this-asset": "not this asset's settlement",
  "not-a-holder": "not a holder of this asset at the cursor",
  "no-such-exception": "no such exception on this asset",
  already: "already in that status — nothing was recorded",
  // R-45 (chain chore 3; addendum 1, F): the platform's own refusal of an act the status does not admit — the page's gate is a 404 and has no words.
  "not-admitted": "not an act this exception's status admits — nothing was recorded",
  "no-cursor": "no cursor is recorded — there is no block to attest at",
  period: "the period must end today or before, and begin before it ends",
  "finding-required": "a finding is required — \"no findings\" is one",
  // W2 ADDENDUM 2, NIT (f): a finding needs something on chain to be about — the tab already says so.
  "not-tokenised": "not tokenised — nothing to audit",
} as const;
export type AuditRefusalKey = keyof typeof AUDIT_REFUSALS;

/** An auditor's act refused at a gate — nothing written; the key is what the page says. */
export class AuditRefusal extends Error {
  readonly name = "AuditRefusal";
  readonly key: AuditRefusalKey;
  constructor(key: AuditRefusalKey) {
    super(AUDIT_REFUSALS[key]);
    this.key = key;
  }
}

/**
 * A ROW'S ACT, IN A WORD (W2 §4.14) — one definition for the Audit tab and the
 * case file: a finding's first row is its recording; a row that sets `open`
 * after another is a reopening; every other row is its status.
 */
export function exceptionActOf(row: Pick<ExceptionRow, "id" | "key" | "kind" | "status">): "recorded" | "explained" | "closed" | "reopened" {
  if (row.kind === "finding" && row.key === `finding:${row.id}`) return "recorded";
  return row.status === "open" ? "reopened" : row.status;
}

/** What an auditor's act wrote: its row, its key and the status it set — and every fault caught after the row landed. */
export interface AuditActResult {
  rowId: string;
  key: string;
  status: ExceptionStatus;
  /** The event or the heal that failed after the row stood — returned for the caller to log; no module logs. */
  faults: readonly unknown[];
}

/** The tab's read where the asset is tokenised — what an attestation freezes. */
export type TokenisedAudit = Extract<AuditView, { tokenised: true }>;

/** The checks' results as an attestation records them — JSON, every bigint a decimal string (W2 §4.5). */
export interface AttestationResults {
  block: string;
  supply: { declared: string; chainReported: string | null; settled: string; inPositions: string; agree: boolean; disagreements: SupplyDisagreement[] };
  coverage: {
    settled: number;
    covered: number;
    rows: { settlementRef: string | null; tokens: string; kind: CoverageKind | null; covered: boolean; decidedBy: string | null }[];
  };
  refusals: { settlementRef: string | null; tokens: string; revert: AuditRefusalRow["revert"]; sides: { side: RevertSide; revert: AuditRevertSide["revert"] }[] }[];
  evidence: { settlements: number; expected: number; present: number; missing: { settlementRef: string | null; steps: string[] }[] };
  capTable: { block: string; holders: { accountKey: string; name: string | null; tokens: string }[]; inPositions: string; unissued: string } | null;
}

/** One exception in an attestation's scope, as it stood when the auditor attested. */
export interface AttestedException {
  key: string;
  kind: ExceptionKind;
  settlementRef: string | null;
  status: ExceptionStatus;
  latest: { by: string; at: string; note: string } | null;
}

/** What the renderer is handed (W2 addendum 1, ruling 3): the read, the auditor's words, and the row's own clock and id. */
export interface AttestationFacts {
  view: TokenisedAudit;
  /** The asset's name — the document's heading; the read itself does not carry it (declared, W2 commit 5). */
  assetName: string;
  periodFrom: string;
  periodTo: string;
  finding: string;
  attestedBy: string;
  at: Date;
  attestationId: string;
}

/** An attestation as the tab lists it, newest first — the line of the brief's click 5, and its sum. */
export interface AttestationLine {
  id: string;
  block: bigint;
  periodFrom: string;
  periodTo: string;
  at: Date;
  by: string;
  finding: string;
  documentSha256: string;
  results: AttestationResults;
  exceptions: AttestedException[];
}

/** What `attest` wrote. */
export interface AttestResult {
  attestationId: string;
  block: bigint;
  at: Date;
  documentSha256: string;
  /** The event that failed after the row stood — returned for the caller to log. */
  faults: readonly unknown[];
}

/**
 * THE EXCEPTION'S KEY — one function, one spelling, the same on every read
 * (W2 §4.2): `supply:⟨disagreement⟩`, `coverage:⟨settlement⟩`,
 * `revert:⟨settlement⟩:⟨side⟩`, `evidence:⟨settlement⟩:⟨step⟩`; a lost
 * event keyed by settlement for a decision's and a returned order's, and BY
 * ROW for an auditor's row's and an attestation's, whatever their subject
 * (addendum 1, ruling 11) — `event:row:⟨id⟩`, `event:attestation:⟨id⟩`; a
 * finding by its recording row, `finding:⟨id⟩`.
 */
export function exceptionKey(exception: Pick<AuditException, "settlementId" | "detail">): string {
  const d = exception.detail;
  switch (d.kind) {
    case "supply":
      return `supply:${d.disagreement}`;
    case "coverage":
      return `coverage:${exception.settlementId}`;
    case "revert":
      return `revert:${exception.settlementId}:${d.side}`;
    case "evidence":
      return `evidence:${exception.settlementId}:${d.step}`;
    case "event":
      return d.of === "row" ? `event:row:${d.id}` : d.of === "attestation" ? `event:attestation:${d.id}` : `event:${exception.settlementId}:${d.eventType}`;
    case "finding":
      return `finding:${d.rowId}`;
  }
}

/*
 * THE EVENT CHECK'S FOUR REFERENCES — one spelling each (W2 addendum 2, #5),
 * used by the writer, the checker (`missingEvents`) and the heal alike, so a
 * writer and the check that looks for its event can never disagree. Each is
 * unique in its tenant (`events_tenant_reference_key`).
 */

/** A decision's `SettlementDecided`, by its settlement — one decision per settlement (0058). Not `decidedReference`, its verdict's. */
export function decidedEventReference(settlementId: string): string {
  return `settlement.decided:${settlementId}`;
}

/** A returned order's `OrderReturned` (W1 addendum 4, #2). */
export function returnedEventReference(orderId: string): string {
  return `order.returned:${orderId}`;
}

/** An auditor's row's `ExceptionRecorded` or `ExceptionStatusSet` (W2 §4.6). */
export function exceptionEventReference(rowId: string): string {
  return `exception:${rowId}`;
}

/** An attestation's `AssetAttested` (W2 §4.5). */
export function attestationEventReference(attestationId: string): string {
  return `attestation:${attestationId}`;
}

/**
 * THE LATEST ROW ON A KEY (W2 §4.2; addendum 2, #2) — by its clock, then its
 * id, whatever order the rows arrive in: one definition for the join, the
 * act's gate, the case file and the tab's words, so they cannot disagree.
 */
export function latestOf<T extends { id: string; at: Date }>(rows: readonly T[]): T | undefined {
  let latest: T | undefined;
  for (const row of rows) {
    const later = latest === undefined || row.at.getTime() > latest.at.getTime() || (row.at.getTime() === latest.at.getTime() && row.id > latest.id);
    if (later) latest = row;
  }
  return latest;
}

/**
 * THE ASSET'S EXCEPTIONS, FOR ITS MEDIATOR (charter A-6; W2 addendum 1,
 * ruling 6) — the auditor's facts, gathered under the mediator's own gate
 * and WITHOUT names, through the same derivation (`exceptionsOf`): the
 * register summed at the cursor as `holdersOf` sums it — the asset's own
 * issuer the remainder, never a holder — the settlements, their evidence,
 * the deciding verdicts, the decisions and the references. Same facts, same
 * exceptions, key for key and status for status. An untokenised asset has
 * nothing on chain to audit, and raises nothing.
 *
 * A TEST SEAM (W2 addendum 2, nit e): nothing in the app reads the list
 * whole — the queue counts it for its viewer and the case file shows a
 * settlement's, each with the party's rules applied — so it is exported only
 * for ruling 6's key-for-key comparison, under a name that says so.
 */
export async function readMediatorExceptionsForTests(desk: Desk, assetId: string): Promise<AuditException[]> {
  return (await assetFacts(mediatedAsset(desk, assetId))).exceptions;
}

/**
 * WHAT THE AUDITOR'S ACTS AND THE MEDIATOR'S READ STAND ON — the asset's
 * exceptions and its rows' history, through the one derivation, and the
 * register's current holders at the cursor by key (the asset's own issuer
 * never one). Gathered without names; no gate inside — each caller asks its
 * own first.
 */
interface AssetFacts {
  /** Whether the asset is on chain — an auditor's finding needs something to be about (W2 addendum 2, nit f). */
  tokenised: boolean;
  exceptions: AuditException[];
  history: ExceptionRow[];
  /** The register's holders at the cursor — a position above zero, the asset's own issuer aside. */
  holders: ReadonlySet<string>;
  /** The asset's settlements, by id. */
  settlementIds: ReadonlySet<string>;
}

async function assetFacts(scope: { tenantId: string; assetId: string }): Promise<AssetFacts> {
  const seam = new ChainSeam();
  const [asset, chain, cursor] = await Promise.all([
    withTenant(scope.tenantId, async (tx) => {
      const [row] = await tx
        .select({ declared: assets.totalSupply, entityId: assets.legalEntityId })
        .from(assets)
        .where(eq(assets.id, scope.assetId));
      return row;
    }),
    seam.chainAssetFor(scope),
    seam.interpreterCursor(),
  ]);
  if (!asset) throw new DeskRefusal();
  if (!isTokenised(chain)) return { tokenised: false, exceptions: [], history: [], holders: new Set(), settlementIds: new Set() };
  const [atCursor, settlements, evidence] = await Promise.all([
    seam.holdingsAt(scope, cursor?.block ?? WHOLE_REGISTER),
    seam.settlementsOfAsset(scope),
    seam.evidenceOfAsset(scope),
  ]);
  const ordered = [...settlements].sort(byCreated);
  // THE POSITIONS' ONE RULE (desk chore 9, addendum 1, I): the issuer's remainder out, a zero dropped — no names.
  const positions = positionsOf(atCursor, asset.entityId);
  const inPositions = positions.reduce((total, position) => total + position.tokens, 0n);
  const settled = ordered.filter((s) => s.domainState === "settled");
  const deciding = await decidingVerdicts(scope.tenantId, settled);
  const rows = await auditorRowsOf(scope.tenantId, scope.assetId);
  const derived = exceptionsOf({
    judgedAt: cursor?.block ?? null,
    cursorAt: cursor?.at ?? null,
    supply: supplyCheck({ declared: asset.declared, chainReported: chain.chainTotalSupply, settled: settledTokens(ordered), inPositions }),
    coverage: settled.map((s) => ({ settlementId: s.id, covered: coverageOf(s, deciding.get(s.id)).covered })),
    refusals: refusalRowsOf(ordered),
    evidenceRows: evidenceRowsOf(ordered, evidence),
    byId: new Map(ordered.map((s) => [s.id, s])),
    missingEvents: await missingEvents(scope.tenantId, scope.assetId, ordered, rows),
    rows,
  });
  return {
    tokenised: true,
    ...derived,
    holders: new Set(positions.filter((position) => position.tokens > 0n).map((position) => position.accountKey)),
    settlementIds: new Set(ordered.map((s) => s.id)),
  };
}

/** The auditor seat on this asset, LIVE — looked up, never trusted from the desk (W2 §3, §4.7): its id, or null. */
async function liveAuditorSeat(tenantId: string, assetId: string, actorUserId: string): Promise<string | null> {
  const [seat] = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: seats.id })
      .from(seats)
      .where(and(eq(seats.assetId, assetId), eq(seats.userId, actorUserId), eq(seats.role, "auditor"), isNull(seats.revokedAt)))
      .limit(1),
  );
  return seat?.id ?? null;
}

/** An auditor's row, as its event carries it — the row's columns less the ids its stream names, and its own clock (W2 §4.6). */
function exceptionRowEvent(row: {
  id: string; assetId: string; key: string; kind: string; settlementId: string | null; accountKey: string | null;
  status: string; note: string; seatId: string; userId: string; createdAt: Date;
}) {
  return {
    stream: row.settlementId ? `settlement:${row.settlementId}` : `asset:${row.assetId}`,
    type: eventTypeOfRow(row),
    payload: {
      exceptionId: row.id, key: row.key, kind: row.kind, status: row.status, note: row.note,
      // THE IDS THE STREAM CARRIES ARE NOT REPEATED: a settlement's stream names the settlement, the asset's the asset.
      ...(row.settlementId ? { assetId: row.assetId } : {}),
      accountKey: row.accountKey, seatId: row.seatId, recordedAt: row.createdAt.toISOString(),
    },
    actorUserId: row.userId,
    reference: exceptionEventReference(row.id),
  };
}

/** An attestation, as its event carries it (W2 §4.5). */
function attestationEvent(row: {
  id: string; assetId: string; block: bigint; periodFrom: string; periodTo: string; documentSha256: string; userId: string; createdAt: Date;
}) {
  return {
    stream: `asset:${row.assetId}`,
    type: "AssetAttested",
    payload: {
      attestationId: row.id, block: row.block.toString(), periodFrom: row.periodFrom, periodTo: row.periodTo,
      documentSha256: row.documentSha256, attestedAt: row.createdAt.toISOString(),
    },
    actorUserId: row.userId,
    reference: attestationEventReference(row.id),
  };
}

/**
 * THE HEAL, BEFORE EVERY ACT WRITES ITS ROW (W2 §4.6, addendum 1 ruling 7):
 * one read by reference finds which of the asset's auditor rows and
 * attestations lack their events, and only those are written — each in its
 * row's own author's name, its row's clock in its payload. An act that died
 * between its row and its event is mended by the next act on the asset; a
 * read heals nothing (A-1). What fails here is returned, never thrown.
 */
async function healAuditEvents(tenantId: string, assetId: string): Promise<unknown[]> {
  const read = await withTenant(tenantId, async (tx) => ({
    rows: await tx
      .select({
        id: auditorRows.id, assetId: auditorRows.assetId, key: auditorRows.key, kind: auditorRows.kind, settlementId: auditorRows.settlementId,
        accountKey: auditorRows.accountKey, status: auditorRows.status, note: auditorRows.note, seatId: auditorRows.seatId,
        userId: auditorRows.userId, createdAt: auditorRows.createdAt,
      })
      .from(auditorRows)
      .where(eq(auditorRows.assetId, assetId)),
    attested: await tx
      .select({
        id: attestationRows.id, assetId: attestationRows.assetId, block: attestationRows.block, periodFrom: attestationRows.periodFrom,
        periodTo: attestationRows.periodTo, documentSha256: attestationRows.documentSha256, userId: attestationRows.userId,
        createdAt: attestationRows.createdAt,
      })
      .from(attestationRows)
      .where(eq(attestationRows.assetId, assetId)),
  }));
  const owed = [...read.rows.map(exceptionRowEvent), ...read.attested.map(attestationEvent)];
  if (owed.length === 0) return [];
  const recorded = await recordedReferences(tenantId, owed.map((event) => event.reference));
  const faults: unknown[] = [];
  for (const event of owed.filter((e) => !recorded.has(e.reference))) {
    try {
      await recordEvent({ tenantId, ...event });
    } catch (cause) {
      faults.push(cause);
    }
  }
  return faults;
}

const noteSchema = z
  .string()
  .max(2000)
  .refine((note) => note.trim().length > 0, "a note is required — every row says why");

const findingInputSchema = z.object({
  actorUserId: z.string().uuid(),
  subject: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("settlement"), settlementId: z.string().uuid() }),
    z.object({ kind: z.literal("holder"), accountKey: z.string().regex(/^0x[0-9a-f]{64}$/) }),
    z.object({ kind: z.literal("asset") }),
  ]),
  note: noteSchema,
});

const statusInputSchema = z.object({
  actorUserId: z.string().uuid(),
  key: z.string().min(1).max(200),
  status: z.enum(["open", "explained", "closed"]),
  note: noteSchema,
});

/** The tenant, the asset and the auditor's live seat — every act's first gate; refused before anything is read further. */
async function auditorScope(desk: Desk, assetId: string, actorUserId: string): Promise<{ tenantId: string; assetId: string; seatId: string }> {
  const { tenantId } = parse(deskSchema, desk);
  const asset = z.string().uuid().safeParse(assetId);
  if (!asset.success) throw new AuditRefusal("no-seat");
  const seatId = await liveAuditorSeat(tenantId, asset.data, actorUserId);
  if (seatId === null) throw new AuditRefusal("no-seat");
  return { tenantId, assetId: asset.data, seatId };
}

/** Writes an auditor's row, then its event — the row first, the event a copy the heal mends if lost. */
async function writeAuditorRow(
  scope: { tenantId: string; assetId: string; seatId: string },
  actorUserId: string,
  row: { id: string; key: string; kind: ExceptionKind; settlementId: string | null; accountKey: string | null; status: ExceptionStatus; note: string },
  faults: unknown[],
): Promise<void> {
  const [written] = await withTenant(scope.tenantId, (tx) =>
    tx
      .insert(auditorRows)
      .values({ ...row, tenantId: scope.tenantId, assetId: scope.assetId, seatId: scope.seatId, userId: actorUserId })
      .returning({ createdAt: auditorRows.createdAt }),
  );
  try {
    await recordEvent({
      tenantId: scope.tenantId,
      ...exceptionRowEvent({ ...row, assetId: scope.assetId, seatId: scope.seatId, userId: actorUserId, createdAt: written!.createdAt }),
    });
  } catch (cause) {
    faults.push(cause);
  }
}

/** A finding recorded by hand (I-5) — on a settlement of this asset, a holder by key, or the asset. */
export async function recordFinding(
  desk: Desk,
  assetId: string,
  input: { actorUserId: string; subject: FindingSubject; note: string },
): Promise<AuditActResult> {
  const request = parse(findingInputSchema, input);
  const scope = await auditorScope(desk, assetId, request.actorUserId);
  const facts = await assetFacts(scope);
  // NOTHING ON CHAIN, NOTHING TO AUDIT (W2 addendum 2, nit f): the tab says so, and so does the act.
  if (!facts.tokenised) throw new AuditRefusal("not-tokenised");
  const subject = request.subject;
  if (subject.kind === "settlement" && !facts.settlementIds.has(subject.settlementId)) throw new AuditRefusal("not-this-asset");
  if (subject.kind === "holder" && !facts.holders.has(subject.accountKey)) throw new AuditRefusal("not-a-holder");
  const faults = await healAuditEvents(scope.tenantId, scope.assetId);
  // THE ID FIRST, SO THE KEY IS ITS OWN (§4.4); every later row on it carries the key and its own id.
  const id = randomUUID();
  const key = `finding:${id}`;
  await writeAuditorRow(
    scope,
    request.actorUserId,
    {
      id, key, kind: "finding", status: "open", note: request.note.trim(),
      settlementId: subject.kind === "settlement" ? subject.settlementId : null,
      accountKey: subject.kind === "holder" ? subject.accountKey : null,
    },
    faults,
  );
  return { rowId: id, key, status: "open", faults };
}

/** An exception explained, closed or reopened — a new row on its key, never an edit (I-4, A-6). */
export async function setExceptionStatus(
  desk: Desk,
  assetId: string,
  input: { actorUserId: string; key: string; status: ExceptionStatus; note: string },
): Promise<AuditActResult> {
  const request = parse(statusInputSchema, input);
  const scope = await auditorScope(desk, assetId, request.actorUserId);
  const facts = await assetFacts(scope);
  // A KEY THIS READ RAISES, OR ONE WITH ROWS (ruling 2): a key nobody ever raised is no exception on this asset.
  // On a key no longer raised, the NEWEST row rules (addendum 2, #2) — `latestOf`, the join's own definition.
  const raised = facts.exceptions.find((x) => x.key === request.key);
  const rows = facts.history.filter((row) => row.key === request.key);
  const subject = raised
    ? { kind: raised.kind, settlementId: raised.settlementId, accountKey: raised.accountKey, status: raised.status }
    : rows.length > 0
      ? { kind: rows[0]!.kind, settlementId: rows[0]!.settlementId, accountKey: rows[0]!.accountKey, status: latestOf(rows)!.status }
      : null;
  if (subject === null) throw new AuditRefusal("no-such-exception");
  if (subject.status === request.status) throw new AuditRefusal("already");
  // R-45 (chain chore 3; addendum 1, F): THE PLATFORM'S OWN REFUSAL of an act the status does not admit — the page's
  // gate 404s it, and a forged post meets this. Nothing is healed or written before it.
  const admitted: readonly ExceptionStatus[] = ADMITTED_STATUS_CHANGES[subject.status];
  if (!admitted.includes(request.status)) throw new AuditRefusal("not-admitted");
  const faults = await healAuditEvents(scope.tenantId, scope.assetId);
  const id = randomUUID();
  await writeAuditorRow(
    scope,
    request.actorUserId,
    { id, key: request.key, kind: subject.kind, status: request.status, note: request.note.trim(), settlementId: subject.settlementId, accountKey: subject.accountKey },
    faults,
  );
  return { rowId: id, key: request.key, status: request.status, faults };
}

/** The attestation's gates over facts — pure (W2 §4.5): the period, the finding, a cursor recorded. Null admits. */
/** A real calendar date, `YYYY-MM-DD` — round-tripped through `Date.UTC`, which carries 2026-02-30 over into March (W2 addendum 2, nit c). */
function isCalendarDate(value: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return false;
  const [year, month, day] = [parts[1]!, parts[2]!, parts[3]!].map((part) => Number.parseInt(part, 10)) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value;
}

export function attestationRefusal(facts: {
  periodFrom: string;
  periodTo: string;
  today: string;
  finding: string;
  cursor: bigint | null;
}): AuditRefusalKey | null {
  // REAL CALENDAR DATES (W2 addendum 2, nit c): 2026-02-30 is refused here in
  // the period's sentence, never left to fail at the insert as "failed".
  if (!isCalendarDate(facts.periodFrom) || !isCalendarDate(facts.periodTo)) return "period";
  // UTC DATES, `YYYY-MM-DD`: their order is their strings' order.
  if (facts.periodFrom > facts.periodTo || facts.periodTo > facts.today) return "period";
  // "NO FINDINGS" IS A FINDING; SILENCE IS NOT.
  if (facts.finding.trim().length === 0) return "finding-required";
  // NO BLOCK, NO ATTESTATION: the statement is made at the projection's cursor.
  if (facts.cursor === null) return "no-cursor";
  return null;
}

/** The checks' results as an attestation records them, from the tab's read at the cursor (W2 §4.5). */
export function attestationResults(view: TokenisedAudit): AttestationResults {
  const supply = view.supply;
  return {
    block: (view.cursor?.block ?? 0n).toString(),
    supply: {
      declared: supply.declared.toString(), chainReported: supply.chainReported === null ? null : supply.chainReported.toString(),
      settled: supply.settled.toString(), inPositions: supply.inPositions.toString(), agree: supply.agree, disagreements: supply.disagreements,
    },
    coverage: {
      settled: view.coverage.settled,
      covered: view.coverage.covered,
      rows: view.coverage.rows.map((row) => ({
        settlementRef: row.settlementRef, tokens: row.tokens.toString(), kind: row.kind, covered: row.covered, decidedBy: row.decidedBy,
      })),
    },
    refusals: view.refusals.map((row) => ({
      settlementRef: row.settlementRef, tokens: row.tokens.toString(), revert: row.revert, sides: row.sides.map((x) => ({ side: x.side, revert: x.revert })),
    })),
    evidence: {
      settlements: view.evidence.settlements,
      expected: view.evidence.expected,
      present: view.evidence.present,
      missing: view.evidence.rows.filter((row) => row.missing.length > 0).map((row) => ({ settlementRef: row.settlementRef, steps: row.missing })),
    },
    capTable:
      view.capTable.kind === "read"
        ? {
            block: view.capTable.block.toString(),
            holders: view.capTable.holders.map((h) => ({ accountKey: h.accountKey, name: h.party.kind === "unknown" ? null : h.party.name, tokens: h.tokens.toString() })),
            inPositions: view.capTable.inPositions.toString(),
            unissued: view.capTable.unissued.toString(),
          }
        : null,
  };
}

/** The diff against the last attestation's own cap table (W2 §4.9) — read by `readAudit` at the cursor's view. */
async function diffSince(tenantId: string, assetId: string, holders: readonly AuditHolder[], unissued: bigint): Promise<CapTableDiff | null> {
  const [last] = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: attestationRows.id, block: attestationRows.block, at: attestationRows.createdAt, results: attestationRows.results })
      .from(attestationRows)
      .where(eq(attestationRows.assetId, assetId))
      .orderBy(desc(attestationRows.createdAt), desc(attestationRows.id))
      .limit(1),
  );
  const signed = last ? (last.results as AttestationResults).capTable : null;
  if (!last || !signed) return null;
  const before = new Map(signed.holders.map((h) => [h.accountKey, h]));
  const now = new Set(holders.map((h) => h.accountKey));
  return {
    attestationId: last.id,
    block: last.block,
    at: last.at,
    rows: [
      ...holders.map((h) => {
        const was = before.get(h.accountKey);
        return { accountKey: h.accountKey, name: h.party.kind === "unknown" ? null : h.party.name, before: was ? BigInt(was.tokens) : null, after: h.tokens };
      }),
      ...signed.holders.filter((h) => !now.has(h.accountKey)).map((h) => ({ accountKey: h.accountKey, name: h.name, before: BigInt(h.tokens), after: null })),
    ],
    unissued: unissued - BigInt(signed.unissued),
  };
}

const attestInputSchema = z.object({
  actorUserId: z.string().uuid(),
  periodFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  finding: z.string().max(4000),
});

/** The attestation (A-7, D-6): the asset at the cursor's block, over a period, frozen — rendered once, summed, stored. */
export async function attest(
  desk: Desk,
  assetId: string,
  input: { actorUserId: string; periodFrom: string; periodTo: string; finding: string },
  render: (facts: AttestationFacts) => string,
): Promise<AttestResult> {
  const request = parse(attestInputSchema, input);
  const scope = await auditorScope(desk, assetId, request.actorUserId);
  // THE GATES FIRST, ON WHAT NEEDS NO READ OF THE AUDIT — nothing is written on a refusal.
  const cursorNow = await new ChainSeam().interpreterCursor();
  const refusal = attestationRefusal({
    periodFrom: request.periodFrom,
    periodTo: request.periodTo,
    today: new Date().toISOString().slice(0, 10),
    finding: request.finding,
    cursor: cursorNow?.block ?? null,
  });
  if (refusal !== null) throw new AuditRefusal(refusal);
  // HEAL, THEN READ (W2 addendum 2, #3): an auditor row's lost event is written
  // before the read the attestation freezes, so it never freezes as open an
  // exception this very act repairs before its own clock.
  const faults = await healAuditEvents(scope.tenantId, scope.assetId);
  // THE READ THE TAB MAKES, AT THE CURSOR — never `?block=`.
  const view = await readAudit(desk, scope.assetId);
  if (!view.tokenised || view.cursor === null) throw new AuditRefusal("no-cursor");
  const block = view.cursor.block;
  const [named] = await withTenant(scope.tenantId, (tx) => tx.select({ name: assets.name }).from(assets).where(eq(assets.id, scope.assetId)));
  const attestedBy = (await peopleNamed([request.actorUserId])).get(request.actorUserId) ?? request.actorUserId;
  const finding = request.finding.trim();
  const results = attestationResults(view);
  const inScope: AttestedException[] = view.exceptions.map((x) => ({
    key: x.key, kind: x.kind, settlementRef: x.settlementRef, status: x.status,
    latest: x.latest ? { by: x.latest.by, at: x.latest.at.toISOString(), note: x.latest.note } : null,
  }));
  const id = randomUUID();
  // ONE TRANSACTION (W2 addendum 1, ruling 5): the database's clock read first,
  // the document rendered ONCE from it and the id minted before, its sum, and
  // the row inserted with that clock set explicitly — so the row and its
  // document agree by construction.
  const written = await withTenant(scope.tenantId, async (tx) => {
    // AS AN ISO STRING, TO THE MILLISECOND: the raw read returns text, and a JS Date holds milliseconds —
    // the instant the document prints is the instant the row stores.
    const clock = await tx.execute(sql`select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at`);
    const at = new Date(String((clock.rows[0] as { at: unknown }).at));
    const document = render({ view, assetName: named?.name ?? scope.assetId, periodFrom: request.periodFrom, periodTo: request.periodTo, finding, attestedBy, at, attestationId: id });
    const documentSha256 = createHash("sha256").update(document, "utf8").digest("hex");
    await tx.insert(attestationRows).values({
      id, tenantId: scope.tenantId, assetId: scope.assetId, block, periodFrom: request.periodFrom, periodTo: request.periodTo, finding,
      results, exceptions: inScope, document, documentSha256, seatId: scope.seatId, userId: request.actorUserId, createdAt: at,
    });
    return { at, documentSha256 };
  });
  try {
    await recordEvent({
      tenantId: scope.tenantId,
      ...attestationEvent({
        id, assetId: scope.assetId, block, periodFrom: request.periodFrom, periodTo: request.periodTo,
        documentSha256: written.documentSha256, userId: request.actorUserId, createdAt: written.at,
      }),
    });
  } catch (cause) {
    faults.push(cause);
  }
  return { attestationId: id, block, at: written.at, documentSha256: written.documentSha256, faults };
}

/** The asset's attestations, newest first. */
export async function listAttestations(desk: Desk, assetId: string): Promise<AttestationLine[]> {
  const scope = seatedOn(desk, assetId, "auditor");
  const rows = await withTenant(scope.tenantId, (tx) =>
    tx
      .select({
        id: attestationRows.id, block: attestationRows.block, periodFrom: attestationRows.periodFrom, periodTo: attestationRows.periodTo,
        at: attestationRows.createdAt, userId: attestationRows.userId, finding: attestationRows.finding,
        documentSha256: attestationRows.documentSha256, results: attestationRows.results, exceptions: attestationRows.exceptions,
      })
      .from(attestationRows)
      .where(eq(attestationRows.assetId, scope.assetId))
      .orderBy(desc(attestationRows.createdAt), desc(attestationRows.id)),
  );
  const names = await peopleNamed(rows.map((row) => row.userId));
  return rows.map((row) => ({
    id: row.id, block: row.block, periodFrom: row.periodFrom, periodTo: row.periodTo, at: row.at, by: names.get(row.userId) ?? row.userId,
    finding: row.finding, documentSha256: row.documentSha256, results: row.results as AttestationResults, exceptions: row.exceptions as AttestedException[],
  }));
}

/** One attestation's file — its stored bytes, their sum, its name — for the auditor seat on this asset; null where none. */
export async function readAttestationFile(
  desk: Desk,
  assetId: string,
  attestationId: string,
): Promise<{ document: string; sha256: string; filename: string; block: bigint } | null> {
  // THE TAB'S OWN GATE (W2 addendum 1, ruling 4): the auditor seat on this asset — a refusal is the route's 404.
  const scope = seatedOn(desk, assetId, "auditor");
  const wanted = z.string().uuid().safeParse(attestationId);
  if (!wanted.success) return null;
  const [row] = await withTenant(scope.tenantId, (tx) =>
    tx
      .select({ document: attestationRows.document, sha256: attestationRows.documentSha256, block: attestationRows.block, assetName: assets.name })
      .from(attestationRows)
      .innerJoin(assets, and(eq(assets.tenantId, attestationRows.tenantId), eq(assets.id, attestationRows.assetId)))
      // ANOTHER ASSET'S ATTESTATION IS NONE OF THIS ONE'S.
      .where(and(eq(attestationRows.id, wanted.data), eq(attestationRows.assetId, scope.assetId)))
      .limit(1),
  );
  if (!row) return null;
  // THE FILE'S NAME FROM THE ASSET'S (ruling 10): `assets` carries no slug, so the private `slugify` makes one, `asset` where nothing is left.
  return { document: row.document, sha256: row.sha256, filename: `attestation-${slugify(row.assetName, "asset")}-${row.block.toString()}.md`, block: row.block };
}

/* ------------------------------------------------------------------ */
/* Marketplaces                                                        */
/* ------------------------------------------------------------------ */

/**
 * Branding rules, defined once and applied on BOTH write and read.
 *
 * Re-validating on read is not belt-and-braces: `branding` is free-form jsonb,
 * so a row can be written by anything with INSERT on the table — a fixture, a
 * migration, a future import job — without passing through `createMarketplace`.
 * These values are rendered into an <img src> and a style attribute on a page
 * that is public, so the render path must not trust what it reads.
 */
const logoUrlSchema = z
  .string()
  .url()
  .max(2048)
  // Allowlisted, not blocklisted: `javascript:` and `data:` are URLs too. http
  // is excluded as well — it is mixed content on an https page and blocked.
  .refine((value) => value.startsWith("https://"), "must be an https:// URL");

/** Anything looser than an exact hex literal is CSS injection. */
const primaryColorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "must be a hex colour such as #1a2b3c");

const createMarketplaceSchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  slug: z
    .string()
    .regex(
      SLUG_PATTERN,
      "must be 1–63 lowercase letters, digits or hyphens, and may not start or end with a hyphen",
    ),
  logoUrl: logoUrlSchema,
  primaryColor: primaryColorSchema,
});

export interface CreateMarketplaceResult {
  marketplaceId: string;
  /** False when this tenant already had that slug — see the idempotency note. */
  created: boolean;
}

export interface MarketplaceSummary {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string | null;
}

/**
 * Reads stored branding, nulling anything that does not satisfy the same rules
 * a write would have to. Fields are validated independently so one bad value
 * does not discard a good one, and a missing field is simply absent rather
 * than an error — rows predating this feature carry `{}`.
 */
function readBranding(value: unknown): { logoUrl: string | null; primaryColor: string | null } {
  const source: Record<string, unknown> =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const logoUrl = logoUrlSchema.safeParse(source.logoUrl);
  const primaryColor = primaryColorSchema.safeParse(source.primaryColor);

  return {
    logoUrl: logoUrl.success ? logoUrl.data : null,
    primaryColor: primaryColor.success ? primaryColor.data : null,
  };
}

/**
 * Creates a marketplace for a tenant (A7), rejecting a slug another tenant
 * already holds (A9) and an ill-formed slug (A10).
 *
 * WHY THERE IS NO PRE-FLIGHT "IS THIS SLUG FREE?" SELECT
 *
 * `marketplaces.slug` is globally unique, but the table is RLS-scoped by
 * tenant. Selecting a slug held by another tenant returns ZERO ROWS — so a
 * pre-check does not merely race, it returns the wrong answer and the insert
 * fails anyway. The unique index is enforced beneath RLS, so the constraint
 * violation is the only truthful signal. (Verified against Postgres 16 as
 * `fiamora_app`: invisible row, and 23505 on insert.)
 *
 * WHY A SAME-TENANT DUPLICATE IS IDEMPOTENT RATHER THAN AN ERROR
 *
 * The event is appended in `recordEvent`'s own transaction (modules/README
 * rule 3), so a crash between the two commits leaves a marketplace with no
 * creation record — permanently, in an append-only table, exactly the audit gap
 * ADR-0005 exists to close. Returning the caller's existing row instead of
 * throwing means a retry reaches the unconditional `recordEvent` below and
 * repairs it.
 *
 * Note the limit: this heals only if the same slug is submitted again, which is
 * why the failure banner tells the user to retry with the same address rather
 * than a different one. An operator's own `TenantCreated` never needs this —
 * since R1a it is written inside the one transaction that makes the operator
 * (`createOperator`, `recordEventIn`), and this act could take the same writer
 * the day it is worth it. A reconciliation pass belongs here eventually; it is
 * not worth a job table in phase 0a (CLAUDE.md extraction triggers).
 *
 * A duplicate is still refused at the UI: `created: false` is what the caller
 * turns into "you already have one of those". The distinction that matters here
 * is between *your own* slug (repairable) and *someone else's* (refused).
 */
export async function createMarketplace(request: unknown): Promise<CreateMarketplaceResult> {
  const input = parse(createMarketplaceSchema, request);

  // The actor must belong to the tenant being written to. The page already
  // derives both from the session, so this is redundant today — but this
  // signature becomes an RPC at extraction time (ADR-0002), and an unverified
  // actor id in `events.actor_user_id` is a forged audit attribution.
  await assertMembership(input.actorUserId, input.tenantId);

  let row = await findOwnMarketplaceBySlug(input.tenantId, input.slug);
  let created = false;

  if (!row) {
    const marketplaceId = randomUUID();
    try {
      await withTenant(input.tenantId, (tx) =>
        tx.insert(marketplaces).values({
          id: marketplaceId,
          tenantId: input.tenantId,
          name: input.name,
          slug: input.slug,
          branding: { logoUrl: input.logoUrl, primaryColor: input.primaryColor },
        }),
      );
      row = { id: marketplaceId, name: input.name, slug: input.slug };
      created = true;
    } catch (error) {
      if (!isUniqueViolation(error, "marketplaces_slug_unique")) throw error;

      // Two possibilities, and the aborted transaction above cannot tell them
      // apart: another tenant holds the slug, or this tenant raced itself
      // between the lookup and the insert. Only a fresh look distinguishes
      // them, and calling the loser of a self-race "taken by someone else"
      // would be a lie.
      row = await findOwnMarketplaceBySlug(input.tenantId, input.slug);
      if (!row) throw new SlugTakenError(input.slug);
    }
  }

  // Unconditional, with a deterministic reference: a normal call de-duplicates,
  // and a call that follows a crashed one repairs the missing event.
  await recordEvent({
    tenantId: input.tenantId,
    stream: `marketplace:${row.id}`,
    type: "MarketplaceCreated",
    // Built from the PERSISTED row, not the request. On the idempotent path the
    // request may carry a different name, and an audit record that disagrees
    // with the row it describes is worse than one that is missing.
    payload: { marketplaceId: row.id, name: row.name, slug: row.slug },
    actorUserId: input.actorUserId,
    reference: `marketplace.created:${row.id}`,
  });

  return { marketplaceId: row.id, created };
}

export interface PublicMarketplace {
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string | null;
}

/**
 * A marketplace as an anonymous visitor sees it (A8), or null when no such slug
 * exists — which the caller renders as a clean 404.
 *
 * Reads through `withPublicSlug`, which activates a FOR SELECT policy admitting
 * only the named slug (migration 0005). A visitor has no session, so there is
 * no tenant context to be had; this is the narrowest thing that answers the
 * question without weakening A6.
 *
 * Returns presentation fields ONLY. `tenant_id`, `id` and `created_at` are read
 * by the query but never leave this function: the page has no use for them, and
 * a public page is the wrong place to publish internal identifiers.
 *
 * Branding is re-validated on the way out by `readBranding`, because the column
 * is free-form jsonb and these values become an <img src> and a style attribute
 * on a page anyone can load.
 */
export async function getPublicMarketplace(slug: unknown): Promise<PublicMarketplace | null> {
  const parsed = z.string().regex(SLUG_PATTERN).safeParse(slug);
  // An ill-formed slug cannot name a marketplace, so it is a 404, not an error.
  // Failing here also keeps obvious nonsense off the database entirely.
  if (!parsed.success) return null;

  const rows = await withPublicSlug(parsed.data, (tx) =>
    tx
      .select({
        name: marketplaces.name,
        slug: marketplaces.slug,
        branding: marketplaces.branding,
      })
      .from(marketplaces)
      .where(eq(marketplaces.slug, parsed.data))
      .limit(1),
  );

  const found = rows[0];
  if (!found) return null;

  return { name: found.name, slug: found.slug, ...readBranding(found.branding) };
}

/** The tenant's own row for a slug, or null. Another tenant's row is invisible here. */
async function findOwnMarketplaceBySlug(
  tenantId: string,
  slug: string,
): Promise<{ id: string; name: string; slug: string } | null> {
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: marketplaces.id, name: marketplaces.name, slug: marketplaces.slug })
      .from(marketplaces)
      .where(eq(marketplaces.slug, slug))
      .limit(1),
  );
  return rows[0] ?? null;
}

/**
 * WHAT ADMITTED THE ACTOR to the issuer seat's own writes (SPEC-0005 W4,
 * addendum 2, B): the operator's owner or an admin (`operator`); the live
 * issuer seat on the asset where no owner's or admin's membership does
 * (`issuer`) — a plain member who also holds the seat is admitted by the seat,
 * and the action's gate admits it by the seat alone; or a plain membership and
 * nothing else (`member`), the rule from before seats wrote, which the
 * action's gate never lets through.
 */
type IssuerWriteStanding = "operator" | "issuer" | "member";

/**
 * THE ISSUER SEAT'S OWN WRITES, THE PLATFORM'S HALF (SPEC-0005 W4, ruling 6.5;
 * addendum 1, B): a membership of the tenant, OR a live issuer seat on this
 * asset — read under `withUser`, through the two self-read policies, as
 * `resolveDesk` reads them. `createOffering` and `publishOffering` ask it; the
 * other callers of `assertMembership` keep that, because their writes are the
 * operator's. The action's gate (`issuerOrAdminFrom`) is the first door; this
 * is the second, so a seat-only issuer the form admitted is not answered
 * `offering_invalid` by a rule written before seats wrote.
 *
 * IT ANSWERS THE STANDING THAT ADMITTED (addendum 2, B), so `publishOffering`
 * can hold the issuer seat to a mediator required (R-55) — the owner-or-admin
 * test `ownsOrAdministers` asks of a desk, asked here of the row.
 */
async function assertMemberOrIssuer(userId: string, tenantId: string, assetId: string): Promise<IssuerWriteStanding> {
  const standing = await withUser(userId, async (tx) => ({
    membership: await tx
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId)))
      .limit(1),
    issuer: await tx
      .select({ id: seats.id })
      .from(seats)
      .where(
        and(eq(seats.userId, userId), eq(seats.tenantId, tenantId), eq(seats.assetId, assetId), eq(seats.role, "issuer"), isNull(seats.revokedAt)),
      )
      .limit(1),
  }));
  const role = standing.membership[0]?.role;
  if (operatorRole(role)) return "operator";
  if (standing.issuer[0]) return "issuer";
  if (role !== undefined) return "member";
  throw new InvalidRequestError("actorUserId is neither a member of tenantId nor the issuer seat on the asset");
}

/** Throws unless `userId` holds a membership in `tenantId`. */
async function assertMembership(userId: string, tenantId: string): Promise<void> {
  const rows = await withUser(userId, (tx) =>
    tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId)))
      .limit(1),
  );
  if (!rows[0]) {
    throw new InvalidRequestError("actorUserId is not a member of tenantId");
  }
}

/**
 * The tenant's own marketplaces (A7). Scoped by `withTenant`, so another
 * tenant's rows are not merely filtered out — they are never returned by the
 * database in the first place.
 */
export async function listMarketplaces(tenantId: string): Promise<MarketplaceSummary[]> {
  const input = parse(z.string().uuid(), tenantId);

  const rows = await withTenant(input, (tx) =>
    tx
      .select({
        id: marketplaces.id,
        name: marketplaces.name,
        slug: marketplaces.slug,
        branding: marketplaces.branding,
      })
      .from(marketplaces)
      .orderBy(desc(marketplaces.createdAt)),
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    ...readBranding(row.branding),
  }));
}

/**
 * True when `error` — or anything it wraps — is a unique violation on the named
 * constraint.
 *
 * The cause chain is walked because drizzle may wrap the driver error, and the
 * constraint name is checked because "some unique index was violated" is not
 * specific enough to turn into a message about a slug.
 */
/* ------------------------------------------------------------------ */
/* Offerings — the junction of ADR-0012's two axes                     */
/* ------------------------------------------------------------------ */

/** Thrown when an asset names nothing this tenant can see. */
export class UnknownAssetError extends Error {
  readonly name = "UnknownAssetError";
  readonly assetId: string;
  constructor(assetId: string) {
    super(`No such asset: ${assetId}`);
    this.assetId = assetId;
  }
}

/** Thrown when a marketplace names nothing this tenant can see. */
export class UnknownMarketplaceError extends Error {
  readonly name = "UnknownMarketplaceError";
  readonly marketplaceId: string;
  constructor(marketplaceId: string) {
    super(`No such marketplace: ${marketplaceId}`);
    this.marketplaceId = marketplaceId;
  }
}

/** Thrown when an offering names nothing this tenant can see. */
export class UnknownOfferingError extends Error {
  readonly name = "UnknownOfferingError";
  readonly offeringId: string;
  constructor(offeringId: string) {
    super(`No such offering: ${offeringId}`);
    this.offeringId = offeringId;
  }
}

/**
 * Thrown when publishing would allocate more of an asset than exists (B13).
 *
 * Carries the three numbers a caller needs to say something useful — "you have
 * 40 left" beats "that failed" — as strings, because they are token quantities
 * and a JSON number would lose precision on a large supply.
 */
/**
 * Thrown when a declared supply exceeds the chain's ceiling — ruling 21.
 *
 * REFUSED AT DECLARATION, not months later at tokenize. The ceiling is a
 * decryption-cost bound (C13): confidential-leg decryption is flat to roughly
 * 10^8 and doubles per bit above it, and with `decimals = 0` no leg can exceed
 * supply. The seam already refused it at tokenize — but by then the asset has
 * been declared, offerings may have been cut from it, and the operator learns
 * the number is impossible at the moment they try to use it.
 *
 * It names the ceiling for the reason the seam's refusal does: an operator told
 * "too large" goes looking, and one told "above 100,000,000" has a decision.
 *
 * The seam's late refusal STAYS. This is the early one, not a replacement —
 * declaration, action and chain table each hold the line, and an asset that
 * somehow reached the seam above the ceiling should still be stopped there.
 */
export class AssetSupplyAboveCeilingError extends Error {
  readonly name = "AssetSupplyAboveCeilingError";
  readonly requested: string;
  readonly ceiling: string;
  constructor(requested: bigint, ceiling: bigint) {
    super(`A declared supply of ${requested} is above the ceiling of ${ceiling} tokens per asset`);
    this.requested = requested.toString();
    this.ceiling = ceiling.toString();
  }
}

export class SupplyExceededError extends Error {
  readonly name = "SupplyExceededError";
  readonly requested: string;
  readonly alreadyPublished: string;
  readonly totalSupply: string;
  constructor(requested: bigint, alreadyPublished: bigint, totalSupply: bigint) {
    super(
      `Publishing ${requested} tokens would exceed the asset's supply: ` +
        `${alreadyPublished} of ${totalSupply} are already published`,
    );
    this.requested = requested.toString();
    this.alreadyPublished = alreadyPublished.toString();
    this.totalSupply = totalSupply.toString();
  }
}

/**
 * Thrown when an offering's price is denominated differently from the asset it
 * allocates from — ADR-0012 invariant 4, amendment 2026-08-16.
 *
 * The rule it protects is ADR-0011's: amounts only mean something paired with a
 * currency, and a £1.50 price against a USD-denominated bond is not a cheap
 * bond, it is an unanswerable question. There is no FX in phase 0a to answer
 * it with, so the offering is refused rather than converted.
 *
 * Carries both codes, unlike `InvalidAmountError` which carries none. A
 * currency code is an identifier, not someone's financial data — and a log line
 * saying only "currencies disagreed" is a log line nobody can act on.
 */
export class OfferingCurrencyMismatchError extends Error {
  readonly name = "OfferingCurrencyMismatchError";
  readonly assetId: string;
  readonly offeringCurrency: string;
  readonly denominationCurrency: string;
  constructor(assetId: string, offeringCurrency: string, denominationCurrency: string) {
    super(
      `Offering is priced in ${offeringCurrency} but its asset is denominated ` +
        `in ${denominationCurrency}`,
    );
    this.assetId = assetId;
    this.offeringCurrency = offeringCurrency;
    this.denominationCurrency = denominationCurrency;
  }
}

/**
 * Thrown when a publish names no ruleset at all — B8's first successor under
 * ADR-0016.
 *
 * `NoActiveRulesetError` stood here until rulesets became a library. It said
 * "activate one before publishing", which described a mechanism that no longer
 * exists: nothing is activated, and publishing chooses. The other two
 * successors — unknown version, archived version — belong to `compliance`,
 * which is the module that knows what a version is.
 *
 * Reachable through zod's own refusal too, but named here so the app layer can
 * turn "you did not choose" into a sentence rather than a validation dump.
 */
export class RulesetNotSelectedError extends Error {
  readonly name = "RulesetNotSelectedError";
  constructor() {
    super("Publishing needs a ruleset: choose the rules this offering is judged against");
  }
}

/**
 * Thrown when publishing would put a second PUBLISHED offering of one asset
 * under a name the asset already has published — live, paused or completed
 * (SPEC-0004 P42; the words sized to the rule by F-C3).
 *
 * The panel lists offerings as status + name + asset, so two offerings of one
 * asset under one name cannot be told apart there, and every statement that
 * cites an offering by name becomes ambiguous — the defect B17 refuses for
 * assets, one level down. Refused at PUBLISH rather than at draft, on the Σ
 * check's doctrine: drafts sketch, publishing enforces.
 *
 * WHY COMPLETED IS IN. A completed offering is not gone: its name is the name
 * on every order, statement and event it produced, and investors hold what
 * they bought under it. A second offering published under that name would be
 * indistinguishable from it in the history — "Series A" would then name two
 * different things that both sold. Paused is in for the plainer reason that
 * unpausing would otherwise create the very pair this refuses.
 *
 * Carries the id of the offering that holds the name, so a caller can point at
 * it; never its stored values.
 */
export class OfferingNameTakenError extends Error {
  readonly name = "OfferingNameTakenError";
  readonly liveOfferingId: string;
  constructor(liveOfferingId: string) {
    super(
      "An offering of this asset has already been published under that name (live, paused or " +
        "completed). Rename this draft so the two can be told apart.",
    );
    this.liveOfferingId = liveOfferingId;
  }
}

/**
 * AN ISSUER SEAT PUBLISHES WITH A MEDIATOR REQUIRED (SPEC-0005 W4, addendum 2;
 * R-55, ruled by the founder on 2 November 2026): only the operator's owner or
 * an admin may publish an offering *not required*. `publishOffering` throws it
 * before the ruleset is read or anything is written — never a silent flip to
 * *required*: the request is refused and the draft stays a draft. A default for
 * now, relaxable later (the charter's §16 *Later*).
 */
export class IssuerSeatRequiresMediatorError extends Error {
  readonly name = "IssuerSeatRequiresMediatorError";
  readonly offeringId: string;
  constructor(offeringId: string) {
    super("An issuer seat publishes with a mediator required; only the operator's owner or an admin may publish without.");
    this.offeringId = offeringId;
  }
}

/**
 * A DRAFT PUBLISHES ONLY ON AN ASSET THAT IS ON CHAIN (desk chore 10, R-56; the founder's ruling 3.1): the settle
 * interlock's own question, asked at publication (`ChainSeam.assetOnChain`). An order under an offering on an asset
 * whose chain half is not complete would be accepted and its money posted, and its settlement refused
 * `AssetNotOnChain` with no re-raise built (ruling 18) — a promise the chain could not keep. `publishOffering` throws
 * it before the ruleset is read or anything is written: the draft stays a draft, for the owner and the seat alike —
 * the asset's fact, not the reader's. Named apart from the seam's `AssetNotOnChain` code, which is the settle door's.
 */
export class OfferingAssetNotOnChainError extends Error {
  readonly name = "OfferingAssetNotOnChainError";
  readonly offeringId: string;
  readonly assetId: string;
  constructor(offeringId: string, assetId: string) {
    super(`Offering ${offeringId} cannot be published: its asset ${assetId} is not on chain — an order under it could not settle until it is.`);
    this.offeringId = offeringId;
    this.assetId = assetId;
  }
}

/**
 * Offering statuses that count against an asset's supply: everything ever
 * published. Drafts are excluded deliberately — an operator may sketch more
 * than exists, and publishing is where reality is enforced.
 *
 * `completed` contributing its full `tokens_offered` is deliberately
 * conservative. It becomes sold-not-offered once order data exists to say how
 * much actually moved; until then, over-counting refuses a legitimate offering
 * where under-counting would permit an oversell.
 *
 * No `cancelled` here because there is no `cancelled` status: an enum value no
 * code path can set is worse than none at all. It arrives with the feature
 * (ADR-0009).
 */
const PUBLISHED_STATUSES = ["live", "paused", "completed"] as const;

const createOfferingSchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  assetId: z.string().uuid(),
  marketplaceId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  /** Entered in pounds, as a string. Never a number — see parseMoney. */
  pricePerToken: z.string().min(1),
  /** Optional; defaults to GBP at the use site, where the default is visible. */
  currency: z.string().trim().length(3).optional(),
  tokensOffered: z.bigint().positive(),
});

export interface CreateOfferingResult {
  offeringId: string;
}

/**
 * Drafts an offering: *what* (`assetId`) × *where* (`marketplaceId`) × terms.
 *
 * Both foreign keys are checked against what this tenant can see, for the
 * reason `createAsset` documents: PostgreSQL runs referential-integrity checks
 * as the table owner and does not apply RLS to them, so either FK would happily
 * accept another tenant's row and leave an offering pointing at something its
 * own tenant cannot read.
 *
 * The price is parsed by `ledger`, the one place minor-unit scale is known
 * (ADR-0011). Currency is an input with a GBP default rather than a constant:
 * GBP is the operating default, never an assumption baked into code, and
 * `isOfferable` is what refuses the rest.
 *
 * No supply check here — see `publishOffering`.
 */
export async function createOffering(request: unknown): Promise<CreateOfferingResult> {
  const input = parse(createOfferingSchema, request);
  // W4 (ruling 6.5): the issuer seat drafts on its own asset, beside the operator's members.
  await assertMemberOrIssuer(input.actorUserId, input.tenantId, input.assetId);

  // GBP is the phase 0a operating default, stated here rather than baked into
  // the parser — ADR-0011's distinction between a default and an assumption.
  const currency = input.currency ?? DEFAULT_CURRENCY;
  if (!isOfferable(currency)) {
    throw new InvalidRequestError(`currency ${currency} is not available for settlement`);
  }
  const price = parseMoney(input.pricePerToken, currency);

  await assertAssetVisible(input.tenantId, input.assetId);

  const marketplace = await withTenant(input.tenantId, (tx) =>
    tx
      .select({ id: marketplaces.id })
      .from(marketplaces)
      .where(eq(marketplaces.id, input.marketplaceId))
      .limit(1),
  );
  if (!marketplace[0]) throw new UnknownMarketplaceError(input.marketplaceId);

  const name = tidyName(input.name);
  const offeringId = randomUUID();

  await withTenant(input.tenantId, (tx) =>
    tx.insert(offerings).values({
      id: offeringId,
      tenantId: input.tenantId,
      assetId: input.assetId,
      marketplaceId: input.marketplaceId,
      name,
      pricePerTokenMinor: price.amount,
      currency: price.currency,
      tokensOffered: input.tokensOffered,
    }),
  );

  await recordEvent({
    tenantId: input.tenantId,
    stream: `offering:${offeringId}`,
    type: "OfferingCreated",
    payload: {
      offeringId,
      assetId: input.assetId,
      marketplaceId: input.marketplaceId,
      name,
      pricePerTokenMinor: price.amount.toString(),
      currency: price.currency,
      tokensOffered: input.tokensOffered.toString(),
    },
    actorUserId: input.actorUserId,
    reference: `offering.created:${offeringId}`,
  });

  return { offeringId };
}

async function assertAssetVisible(tenantId: string, assetId: string): Promise<void> {
  const rows = await withTenant(tenantId, (tx) =>
    tx.select({ id: assets.id }).from(assets).where(eq(assets.id, assetId)).limit(1),
  );
  if (!rows[0]) throw new UnknownAssetError(assetId);
}

const publishOfferingSchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  offeringId: z.string().uuid(),
  /**
   * Which ruleset this offering is judged against (ADR-0016). Required, with no
   * default and no "latest": eligibility is the most policy-bearing field in
   * the product, and inferring it is exactly the ambient default this codebase
   * refuses on far less important fields.
   */
  rulesetVersion: z.string().min(1).max(64),
  /**
   * Whether a mediator reviews every subscription under this offering
   * (SPEC-0005 W1; D-1, ruled 5 October 2026). Required, with no default, for
   * the ruleset's own reason: the requirement is the regime, and inferring it
   * is exactly the ambient default this codebase refuses. Pinned beside the
   * ruleset and never changed once live — a change of mind is a new offering.
   */
  mediatorRequired: z.boolean(),
  /**
   * The regime in the issuer's own words, EITHER WAY: a regulator asks why a
   * review was not required as readily as why it was.
   */
  mediatorRequirementReason: z.string().trim().min(1).max(500),
});

export interface PublishOfferingResult {
  offeringId: string;
  rulesetVersion: string;
  /** As pinned: on a repeat, the row's values, never the request's. */
  mediatorRequired: boolean;
  /** Null only for an offering published before W1, which stated none. */
  mediatorRequirementReason: string | null;
}

/**
 * Puts an offering live, pinning the ruleset it was published against and
 * refusing to allocate more of an asset than exists.
 *
 * The ruleset is read BEFORE the transaction, on purpose. `compliance` opens its
 * own (modules/README rule 3 — a live handle cannot cross a gRPC boundary, so a
 * cross-module call is shaped as a remote one), and reading first means the
 * common refusal costs no lock. The cost is a window in which a ruleset could be
 * deactivated between the read and the write; the pinned version records what
 * was in force when the decision was made, which is the fact a replay needs.
 *
 * The supply invariant (B13, ADR-0012 invariant 1) is enforced under
 * `SELECT … FOR UPDATE` on the asset row. Without that lock two concurrent
 * publishes both read the same sum, both pass the check, and both commit — an
 * oversell that no constraint would catch, because a cross-row SUM cannot be a
 * CHECK. The lock is the invariant; the arithmetic is only its arithmetic.
 *
 * THE ISSUER SEAT PUBLISHES WITH A MEDIATOR REQUIRED (W4, addendum 2; R-55):
 * where the seat alone admitted the actor, *not required* is refused by name
 * (`IssuerSeatRequiresMediatorError`) before anything else is asked. The
 * owner's and an admin's path is unchanged.
 *
 * ON AN ASSET THAT IS ON CHAIN (desk chore 10, R-56): then the settle
 * interlock's own question, `ChainSeam.assetOnChain` — where the asset's chain
 * half is not complete, `OfferingAssetNotOnChainError`, nothing written.
 */
export async function publishOffering(request: unknown): Promise<PublishOfferingResult> {
  const input = parse(publishOfferingSchema, request);
  // W4 (ruling 6.5; addendum 1, B): the issuer seat publishes its own asset's draft — asked once the offering's asset is
  // read, under the tenant: an offering of another tenant's, or nobody's, is the unknown offering it always was.
  const [target] = await withTenant(input.tenantId, (tx) =>
    tx.select({ assetId: offerings.assetId }).from(offerings).where(eq(offerings.id, input.offeringId)).limit(1),
  );
  if (!target) throw new UnknownOfferingError(input.offeringId);
  const standing = await assertMemberOrIssuer(input.actorUserId, input.tenantId, target.assetId);
  // R-55, RULED (addendum 2, A–B): an issuer seat publishes with a mediator required; the owner or an admin alone may
  // publish *not required*. Refused here, before the ruleset is read or anything written — never flipped to required.
  if (standing === "issuer" && !input.mediatorRequired) throw new IssuerSeatRequiresMediatorError(input.offeringId);
  // ON CHAIN, OR NOT PUBLISHED (desk chore 10, R-56): the settle interlock's own question, asked here — the asset's fact,
  // for every reader alike. Before the ruleset is read and outside the transaction: a chain half only moves forward to
  // `complete`, so an asset found on chain stays on chain. Before the *already live* branch too, so a repeat of an
  // offering put live before this gate on an asset not on chain is refused by name; no page reaches it (addendum 1, K).
  if (!(await new ChainSeam().assetOnChain({ tenantId: input.tenantId, assetId: target.assetId }))) {
    throw new OfferingAssetNotOnChainError(input.offeringId, target.assetId);
  }

  // The publish gate (ADR-0016). Refuses an unknown version and an archived one
  // separately — see `resolveForPublish`, whose docblock also owns the residual
  // window between this check and the pin below.
  //
  // Deliberately NOT inside the transaction opened next: `platform` may not read
  // `rulesets` (iron rule #5), and a live handle may not cross a module boundary
  // (modules/README rule 3). What that buys is that extraction stays a move
  // rather than a rewrite; what it costs is documented where it is created.
  const selected = await resolveForPublish(input.tenantId, input.rulesetVersion);

  const published = await withTenant(input.tenantId, async (tx) => {
    const existing = await tx
      .select({
        id: offerings.id,
        assetId: offerings.assetId,
        name: offerings.name,
        status: offerings.status,
        tokensOffered: offerings.tokensOffered,
        currency: offerings.currency,
        rulesetVersion: offerings.rulesetVersion,
        mediatorRequired: offerings.mediatorRequired,
        mediatorRequirementReason: offerings.mediatorRequirementReason,
      })
      .from(offerings)
      .where(eq(offerings.id, input.offeringId))
      .limit(1);

    const offering = existing[0];
    if (!offering) throw new UnknownOfferingError(input.offeringId);

    // Already live: return what was pinned. Re-running the sum would count this
    // offering against itself and refuse a retry that changes nothing — and
    // the requirement it returns is the ROW'S, never the request's: a repeat
    // that asked for something else is not a way to change it (W1).
    if (offering.status !== "draft") {
      if (!offering.rulesetVersion) {
        throw new InvalidRequestError("a published offering is missing its ruleset version");
      }
      return {
        id: offering.id,
        rulesetVersion: offering.rulesetVersion,
        mediatorRequired: offering.mediatorRequired,
        mediatorRequirementReason: offering.mediatorRequirementReason,
        alreadyLive: true,
      };
    }

    // The serialisation point. Everything below reads a supply figure that
    // cannot change underneath it until this transaction commits.
    const lockedAsset = await tx
      .select({
        totalSupply: assets.totalSupply,
        denominationCurrency: assets.denominationCurrency,
      })
      .from(assets)
      .where(eq(assets.id, offering.assetId))
      .for("update")
      .limit(1);

    const asset = lockedAsset[0];
    if (!asset) throw new UnknownAssetError(offering.assetId);

    // ADR-0012 invariant 4, checked before the supply arithmetic: a currency
    // mismatch is a definitional error, and reporting it as "not enough tokens"
    // would send someone to fix the wrong thing.
    //
    // Here rather than in `createOffering`, on the same doctrine as the Σ check
    // beneath it: drafts sketch, publishing enforces. And here rather than
    // outside the transaction because the row is under FOR UPDATE — an asset
    // whose denomination moved after the draft was written is exactly the case
    // this exists for, and reading it unlocked would race with that.
    //
    // Compared directly. Both columns carry `CHECK (… ~ '^[A-Z]{3}$')` since
    // migrations 0010 and 0011, so neither can hold 'gbp' or a padded 'GB ' —
    // the two spellings that once made one currency look like two. The
    // normaliser that used to sit here was retired with the threat it guarded:
    // code that outlives its reason tells the next reader the column is still
    // dangerous, which is a worse lie than no comment at all.
    if (asset.denominationCurrency !== offering.currency) {
      throw new OfferingCurrencyMismatchError(
        offering.assetId,
        offering.currency,
        asset.denominationCurrency,
      );
    }

    // ONE LIVE NAME PER ASSET (SPEC-0004 P42), checked before the supply
    // arithmetic for the currency check's reason: a name collision is a
    // definitional fault, and "not enough tokens" would send the operator to
    // fix the wrong thing. Under the asset's FOR UPDATE lock, so two same-named
    // drafts publishing at once cannot both pass — the second reads a set that
    // now includes the first.
    //
    // PUBLISHED, not merely live: a paused offering still holds its name, or
    // unpausing it would create the very pair this refuses. Compared after
    // `tidyName` (stored names are already tidied) and case-folded, so
    // "  series   a " collides with "Series A". In code rather than a unique
    // index, because the collision is on a case-folded, tidied form of one
    // column among published rows only — a partial expression index would be a
    // second copy of `tidyName` in SQL, and iron rule 7 forbids hand-written
    // DDL besides.
    const published = await tx
      .select({ id: offerings.id, name: offerings.name })
      .from(offerings)
      .where(
        and(
          eq(offerings.assetId, offering.assetId),
          inArray(offerings.status, [...PUBLISHED_STATUSES]),
        ),
      );
    const wanted = foldName(offering.name);
    const holder = published.find((o) => o.id !== offering.id && foldName(o.name) === wanted);
    if (holder) throw new OfferingNameTakenError(holder.id);

    const allocated = await tx
      .select({ total: sql<string>`coalesce(sum(${offerings.tokensOffered}), 0)` })
      .from(offerings)
      .where(
        and(
          eq(offerings.assetId, offering.assetId),
          inArray(offerings.status, [...PUBLISHED_STATUSES]),
        ),
      );

    // `sum()` over bigint returns numeric, which arrives as a string. BigInt,
    // never Number — a supply figure can exceed 2^53, and the boundary scan
    // forbids `Number(` on this path anyway.
    const alreadyPublished = BigInt(allocated[0]?.total ?? "0");
    if (alreadyPublished + offering.tokensOffered > asset.totalSupply) {
      throw new SupplyExceededError(
        offering.tokensOffered,
        alreadyPublished,
        asset.totalSupply,
      );
    }

    // THE REGIME PINNED BESIDE ITS RULES, in the one write that makes the
    // offering live (W1). The row is still a draft as this runs, so 0058's
    // trigger lets it pass; from the next statement on, it refuses any change.
    await tx
      .update(offerings)
      .set({
        status: "live",
        rulesetVersion: selected.version,
        mediatorRequired: input.mediatorRequired,
        mediatorRequirementReason: input.mediatorRequirementReason,
      })
      .where(eq(offerings.id, offering.id));

    return {
      id: offering.id,
      rulesetVersion: selected.version,
      mediatorRequired: input.mediatorRequired,
      mediatorRequirementReason: input.mediatorRequirementReason,
      alreadyLive: false,
    };
  });

  await recordEvent({
    tenantId: input.tenantId,
    stream: `offering:${published.id}`,
    type: "OfferingPublished",
    // The pinned version, not the currently-active one: on the idempotent path
    // a newer ruleset may since have been activated, and the event must describe
    // the offering as it is rather than as the tenant is now configured.
    // And the requirement beside it, as pinned (W1): the Issue tab reads who
    // pinned it and when from this event.
    payload: {
      offeringId: published.id,
      rulesetVersion: published.rulesetVersion,
      mediatorRequired: published.mediatorRequired,
      mediatorRequirementReason: published.mediatorRequirementReason,
    },
    actorUserId: input.actorUserId,
    reference: `offering.published:${published.id}`,
  });

  return {
    offeringId: published.id,
    rulesetVersion: published.rulesetVersion,
    mediatorRequired: published.mediatorRequired,
    mediatorRequirementReason: published.mediatorRequirementReason,
  };
}

/**
 * An entity's verification as stored — compliance's label, shown and never
 * edited here (B15). The schema's own enum, exported so the desk's pill can
 * name its words without a copy (desk chore 5).
 */
export type VerificationStatus = (typeof legalEntities.$inferSelect)["verificationStatus"];

export interface LegalEntitySummary {
  id: string;
  legalName: string;
  entityKind: string;
  jurisdiction: string;
  registrationRef: string | null;
  verificationStatus: VerificationStatus;
}

/**
 * The tenant's issuers (ADR-0012).
 *
 * Plural because an operator may hold many, and nothing downstream is allowed
 * to assume otherwise — the demo creates one, which is not the same fact.
 */
export async function listLegalEntities(tenantId: string): Promise<LegalEntitySummary[]> {
  const input = parse(z.string().uuid(), tenantId);

  return withTenant(input, (tx) =>
    tx
      .select({
        id: legalEntities.id,
        legalName: legalEntities.legalName,
        entityKind: legalEntities.entityKind,
        jurisdiction: legalEntities.jurisdiction,
        registrationRef: legalEntities.registrationRef,
        verificationStatus: legalEntities.verificationStatus,
      })
      .from(legalEntities)
      .orderBy(legalEntities.legalName),
  );
}

export interface AssetSummary {
  id: string;
  legalEntityId: string;
  name: string;
  instrumentType: string;
  totalSupply: bigint;
  /** ISO 4217 — what offerings of this asset must price in (ADR-0012). */
  denominationCurrency: string;
}

/**
 * The tenant's asset classes.
 *
 * Carries `legalEntityId` so a caller can group by issuer without a second
 * query — an issuer with ordinaries and a bond is two assets (ADR-0012), and
 * that is the shape a screen has to render even while the demo shows one.
 */
export async function listAssets(tenantId: string): Promise<AssetSummary[]> {
  const input = parse(z.string().uuid(), tenantId);

  return withTenant(input, (tx) =>
    tx
      .select({
        id: assets.id,
        legalEntityId: assets.legalEntityId,
        name: assets.name,
        instrumentType: assets.instrumentType,
        totalSupply: assets.totalSupply,
        denominationCurrency: assets.denominationCurrency,
      })
      .from(assets)
      .orderBy(assets.name),
  );
}

export interface OfferingSummary {
  id: string;
  name: string;
  assetId: string;
  marketplaceId: string;
  status: string;
  pricePerTokenMinor: bigint;
  currency: string;
  tokensOffered: bigint;
  rulesetVersion: string | null;
}

/** A live offering as the ruleset library names it under a version: the offering and its asset (desk chore 4). */
export interface PinnedOffering {
  offeringId: string;
  offeringName: string;
  assetId: string;
  assetName: string;
}

/**
 * WHO USES EACH VERSION (desk chore 4, the founder's ruling of 24 October):
 * the non-draft offerings pinned to each ruleset version, each with its asset,
 * keyed by the version, oldest offering first. A draft pins nothing, and a
 * version no live offering pins is simply absent — the library says *not yet
 * pinned* for it. Read under the tenant, so another operator's tranche at the
 * same version string is not a row here. `rulesets` are `compliance`'s and
 * `offerings` `platform`'s: the join is on the version string this module
 * already holds, never on compliance's table.
 */
export async function listOfferingsByRuleset(tenantId: string): Promise<Map<string, PinnedOffering[]>> {
  const input = parse(z.string().uuid(), tenantId);
  const rows = await withTenant(input, (tx) =>
    tx
      .select({
        version: offerings.rulesetVersion,
        offeringId: offerings.id,
        offeringName: offerings.name,
        assetId: offerings.assetId,
        assetName: assets.name,
      })
      .from(offerings)
      .innerJoin(assets, eq(assets.id, offerings.assetId))
      .where(sql`${offerings.status} <> 'draft' and ${offerings.rulesetVersion} is not null`)
      .orderBy(offerings.createdAt, offerings.id),
  );
  const pinned = new Map<string, PinnedOffering[]>();
  for (const { version, ...offering } of rows) {
    if (version === null) continue;
    pinned.set(version, [...(pinned.get(version) ?? []), offering]);
  }
  return pinned;
}

/**
 * The tenant's offerings, drafts included (B4).
 *
 * Scoped by `withTenant`, so another tenant's rows are not filtered out — they
 * are never returned by the database at all. Plural by construction: an asset
 * may carry many offerings (ADR-0012), and nothing here assumes otherwise.
 */
export async function listOfferings(tenantId: string): Promise<OfferingSummary[]> {
  const input = parse(z.string().uuid(), tenantId);

  return withTenant(input, (tx) =>
    tx
      .select({
        id: offerings.id,
        name: offerings.name,
        assetId: offerings.assetId,
        marketplaceId: offerings.marketplaceId,
        status: offerings.status,
        pricePerTokenMinor: offerings.pricePerTokenMinor,
        currency: offerings.currency,
        tokensOffered: offerings.tokensOffered,
        rulesetVersion: offerings.rulesetVersion,
      })
      .from(offerings)
      .orderBy(desc(offerings.createdAt)),
  );
}

function slugify(value: string, fallback = "tenant"): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return cleaned.length > 0 ? cleaned : fallback;
}

/* ------------------------------------------------------------------ */
/* Issuance — LegalEntity and Asset (ADR-0012, SPEC-0002 step 3)       */
/* ------------------------------------------------------------------ */

/**
 * Thrown when a registration already names an entity, and the caller is
 * describing a *different* one.
 *
 * Carries the existing id so the caller can offer "did you mean this?" rather
 * than a dead end. It does not carry the stored values: the caller can read
 * them through the id if the user is entitled to, and an error message is a
 * poor place to publish another record's contents.
 */
export class LegalEntityConflictError extends Error {
  readonly name = "LegalEntityConflictError";
  readonly legalEntityId: string;
  readonly field: string;
  constructor(legalEntityId: string, field: string) {
    super(`That registration already names a different entity (differs by ${field})`);
    this.legalEntityId = legalEntityId;
    this.field = field;
  }
}

/**
 * Thrown when an asset names a legal entity this tenant cannot see.
 *
 * Deliberately does not distinguish "no such entity" from "belongs to another
 * tenant" — the same reasoning `SlugTakenError` carries no owner. A caller who
 * can tell the two apart can enumerate other tenants' identifiers.
 */
export class UnknownLegalEntityError extends Error {
  readonly name = "UnknownLegalEntityError";
  readonly legalEntityId: string;
  constructor(legalEntityId: string) {
    super(`No such legal entity: ${legalEntityId}`);
    this.legalEntityId = legalEntityId;
  }
}

/**
 * The canonical form of a registration reference (SPEC-0002 B16).
 *
 * The unique index dedups exact strings, so without this "12345678",
 * " 12345678 " and "1234 5678" are three entities — the constraint satisfied by
 * spelling rather than by identity, which is the failure it exists to prevent.
 *
 * Whitespace is REMOVED, not merely collapsed: registers print the same number
 * as "SC 123456" and "SC123456", and a space inside an identifier is
 * formatting rather than content. So "1234 5678" and "12345678" are one
 * registration, which is what B16 asks for.
 *
 * Punctuation is left alone, deliberately. Some registers use it meaningfully,
 * and folding "SC-123456" into "SC123456" would merge references this platform
 * has no authority to declare equal.
 */
function canonicalRegistrationRef(value: string): string {
  // NFC for the same reason as `tidyName` — this also feeds a uniqueness rule,
  // and a registration ref is no more allowed two byte-spellings than a name is.
  return value.normalize("NFC").replace(/\s+/g, "").toUpperCase();
}

/**
 * Trimmed and whitespace-collapsed, but NOT case-folded — the operator's chosen
 * spelling of a name is theirs to keep.
 *
 * NFC first, because this feeds a uniqueness rule. Postgres's `lower()` does no
 * Unicode normalisation and the database's collation compares byte-wise, so
 * "Café Shares" typed with a composed é (U+00E9) and the same name with a
 * decomposed one (e + U+0301) are different index keys — one issuer, two
 * visually identical assets, B17 defeated by a spelling nothing renders
 * differently. Composed form is what a keyboard produces; decomposed arrives
 * from PDF extraction and older macOS paths.
 *
 * Cheaper now than once duplicates exist, which is the same argument that put
 * the whole constraint here.
 */
function tidyName(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

/**
 * The form two names are compared in when the question is "are these the same
 * name": tidied, then case-folded. `toLowerCase` after NFC is the fold every
 * Unicode-aware comparison here has used; a locale-specific fold would make
 * "same name" depend on the server's locale, which is worse than the edge cases
 * it would fix.
 */
function foldName(value: string): string {
  return tidyName(value).toLowerCase();
}

const ENTITY_KINDS = [
  "company",
  "fund",
  "trust",
  "partnership",
  "public_body",
  "natural_person",
] as const;

const INSTRUMENT_TYPES = [
  "equity_share",
  "bond_note",
  "fund_unit",
  "revenue_share",
  "other",
] as const;

const createLegalEntitySchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  legalName: z.string().trim().min(1).max(200),
  entityKind: z.enum(ENTITY_KINDS),
  /**
   * ISO 3166-1 alpha-2. The shape and the upper-casing both come from
   * `compliance`, which owns them — `platform` states no jurisdiction rule of
   * its own, exactly as it states no investor-category values (B19a).
   */
  jurisdiction: jurisdictionField(),
  /** Absent for a natural person, who has no company number. */
  registrationRef: z.string().trim().min(1).max(100).optional(),
});

export interface CreateLegalEntityResult {
  legalEntityId: string;
  /** False when this call matched an entity that already existed. */
  created: boolean;
}

/**
 * Records the issuer of record for an asset (ADR-0012). A record only —
 * `verification_status` takes its `unverified` default and nothing here moves
 * it, because compliance owns verification truth and platform only projects it.
 *
 * Get-or-create when the payload matches after normalisation; a typed conflict
 * when it does not. Those two look identical at the database — both are the
 * unique index refusing a second row — but they are opposite intentions: one is
 * a retry, the other is a user asserting different facts about the same
 * registration. Silently returning the existing row would discard the second
 * user's edit without telling them it had happened.
 */
export async function createLegalEntity(request: unknown): Promise<CreateLegalEntityResult> {
  const input = parse(createLegalEntitySchema, request);
  await assertMembership(input.actorUserId, input.tenantId);

  const legalName = tidyName(input.legalName);
  // Already normalised by `jurisdictionField` — the validator emits the stored
  // form, so no caller can forget to upper-case before the unique key uses it.
  const jurisdiction = input.jurisdiction;
  const registrationRef = input.registrationRef
    ? canonicalRegistrationRef(input.registrationRef)
    : null;

  // A natural person has no registration, so there is no natural key and no
  // lookup to do: two people with the same name are two people, and the partial
  // index allows exactly that. Stated because a lookup silently not running
  // otherwise reads like a bug.
  const existing = registrationRef
    ? await findLegalEntityByRegistration(input.tenantId, jurisdiction, registrationRef)
    : null;

  let row = existing;
  let created = false;

  if (!row) {
    const legalEntityId = randomUUID();
    try {
      await withTenant(input.tenantId, (tx) =>
        tx.insert(legalEntities).values({
          id: legalEntityId,
          tenantId: input.tenantId,
          legalName,
          entityKind: input.entityKind,
          jurisdiction,
          registrationRef,
        }),
      );
      row = { id: legalEntityId, legalName, entityKind: input.entityKind };
      created = true;
    } catch (error) {
      if (
        !registrationRef ||
        !isUniqueViolation(error, "legal_entities_tenant_jurisdiction_registration_key")
      ) {
        throw error;
      }
      // Lost a race with a concurrent call for the same registration. The
      // aborted transaction cannot say what the winner wrote, so read it back
      // and fall through to the same comparison a first-look hit would take.
      row = await findLegalEntityByRegistration(input.tenantId, jurisdiction, registrationRef);
      if (!row) throw error;
    }
  }

  if (!created) {
    // Case-folded: "ACME LTD" and "Acme Ltd" are one company, and the stored
    // spelling stays as whoever created it first wrote it.
    if (row.legalName.toLowerCase() !== legalName.toLowerCase()) {
      throw new LegalEntityConflictError(row.id, "legalName");
    }
    if (row.entityKind !== input.entityKind) {
      throw new LegalEntityConflictError(row.id, "entityKind");
    }
  }

  // Unconditional, deterministic reference: a repeat call de-duplicates, and a
  // call following a crashed one repairs the event that never landed.
  await recordEvent({
    tenantId: input.tenantId,
    stream: `legalEntity:${row.id}`,
    type: "LegalEntityCreated",
    // From the persisted row, not the request: on the idempotent path the
    // request may spell the name differently, and an audit record that
    // disagrees with the row it describes is worse than one that is missing.
    payload: {
      legalEntityId: row.id,
      legalName: row.legalName,
      entityKind: row.entityKind,
      jurisdiction,
      registrationRef,
    },
    actorUserId: input.actorUserId,
    reference: `legalEntity.created:${row.id}`,
  });

  return { legalEntityId: row.id, created };
}

async function findLegalEntityByRegistration(
  tenantId: string,
  jurisdiction: string,
  registrationRef: string,
): Promise<{ id: string; legalName: string; entityKind: string } | null> {
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: legalEntities.id,
        legalName: legalEntities.legalName,
        entityKind: legalEntities.entityKind,
      })
      .from(legalEntities)
      .where(
        and(
          eq(legalEntities.jurisdiction, jurisdiction),
          eq(legalEntities.registrationRef, registrationRef),
        ),
      )
      .limit(1),
  );
  return rows[0] ?? null;
}

const createAssetSchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  legalEntityId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  instrumentType: z.enum(INSTRUMENT_TYPES),
  /** Token units, not money — no currency pairs with it (ADR-0011 §4). */
  totalSupply: z.bigint().positive(),
  /**
   * What the instrument is denominated in (ADR-0012 invariant 4). Optional
   * here and defaulted at the use site rather than with zod's `.default()`,
   * which makes the *input* type optional and hides an omission that should be
   * visible in the call.
   */
  denominationCurrency: z.string().trim().length(3).optional(),
});

/**
 * Thrown when an issuer already holds a differently-specified asset class under
 * the same display name (SPEC-0002 B17).
 *
 * Carries the existing id so a caller can offer "did you mean this?", and the
 * field that disagreed so it can say why. Not the stored values — an error
 * message is a poor place to publish another record's contents.
 */
export class AssetNameTaken extends Error {
  readonly name = "AssetNameTaken";
  readonly assetId: string;
  readonly field: string;
  constructor(assetId: string, field: string) {
    super(`That issuer already has a different asset by that name (differs by ${field})`);
    this.assetId = assetId;
    this.field = field;
  }
}

export interface CreateAssetResult {
  assetId: string;
  /** False when this call matched an asset that already existed. */
  created: boolean;
}

/**
 * Records one fungible class of security issued by one LegalEntity (ADR-0012).
 *
 * The entity is looked up under `withTenant` before the insert, and that is not
 * belt-and-braces. PostgreSQL runs referential-integrity checks as the table
 * owner and does NOT apply row-level security to them, so the foreign key alone
 * would happily accept another tenant's `legal_entity_id`. RLS would then hide
 * that entity from every subsequent read, leaving an asset permanently pointing
 * at something its own tenant cannot see — a broken row that no later query
 * could explain.
 *
 * Get-or-create on `(tenant, legal entity, case-folded name)` — the same shape
 * as `createLegalEntity`, and for the same reason. An issuer holding two
 * "Ordinary Shares" makes the asset picker ambiguous and every statement naming
 * an asset unciteable (B17), so a repeat call returns the existing asset with
 * `created: false`, and a call describing a *different* asset under a name
 * already in use throws `AssetNameTaken` rather than silently discarding it.
 */
export async function createAsset(request: unknown): Promise<CreateAssetResult> {
  const input = parse(createAssetSchema, request);
  await assertMembership(input.actorUserId, input.tenantId);

  // THE CEILING, AT DECLARATION (ruling 21). Before the row exists, before any
  // offering can be cut from it, and before the seam would have refused it at a
  // moment when refusing is already expensive.
  //
  // ONE CONSTANT, IMPORTED. `SUPPLY_CEILING` is `chain`'s — it is a fact about
  // confidential-leg decryption cost — and `platform` may import it under the
  // declared layering. A copy of the number here would be a third hand-written
  // instance of one fact, which is the shape rule 9 forbids.
  if (input.totalSupply > SUPPLY_CEILING) {
    throw new AssetSupplyAboveCeilingError(input.totalSupply, SUPPLY_CEILING);
  }

  const visible = await withTenant(input.tenantId, (tx) =>
    tx
      .select({ id: legalEntities.id })
      .from(legalEntities)
      .where(eq(legalEntities.id, input.legalEntityId))
      .limit(1),
  );
  if (!visible[0]) throw new UnknownLegalEntityError(input.legalEntityId);

  const name = tidyName(input.name);
  // Validated against the registry, NOT against `isOfferable`. Denomination is
  // what the instrument is worth in; offerable is what this platform settles.
  // ADR-0012 is explicit that a UK entity may issue a USD bond, so a USD asset
  // is a legitimate record even while GBP is the only currency we can take
  // money in — such an asset simply has no publishable offering yet, which the
  // guard in `publishOffering` is what enforces.
  const denominationCurrency = assertCurrency(input.denominationCurrency ?? DEFAULT_CURRENCY);

  // Get-or-create when the payload matches, a typed conflict when it does not —
  // the shape `createLegalEntity` established. At the database these are the
  // same event (a unique index refusing a second row), but they are opposite
  // intentions: one is a retry, the other is someone describing a different
  // asset class under a name already in use.
  let row = await findAssetByName(input.tenantId, input.legalEntityId, name);
  let created = false;

  if (!row) {
    const assetId = randomUUID();
    try {
      await withTenant(input.tenantId, async (tx) => {
        await tx.insert(assets).values({
          id: assetId,
          tenantId: input.tenantId,
          legalEntityId: input.legalEntityId,
          name,
          instrumentType: input.instrumentType,
          totalSupply: input.totalSupply,
          denominationCurrency,
        });
        // W4 (stop 1; ruling 6.1): THE ASSET'S V1, IN ITS OWN TRANSACTION — `permit`, the recorder, the default — so no
        // asset is ever without a policy, and none is born under a word nobody recorded. The race below writes none:
        // the winner of the name wrote its own.
        await tx.insert(assetPolicies).values({
          tenantId: input.tenantId,
          assetId,
          version: 1,
          duties: "permit",
          authorUserId: input.actorUserId,
          reason: ASSET_POLICY_DEFAULT_REASON,
        });
      });
      row = {
        id: assetId,
        name,
        instrumentType: input.instrumentType,
        totalSupply: input.totalSupply,
        denominationCurrency,
      };
      created = true;
    } catch (error) {
      if (!isUniqueViolation(error, "assets_tenant_entity_name_key")) throw error;
      // Lost a race for the same name. The aborted transaction cannot say what
      // the winner wrote, so read it back and take the same comparison a
      // first-look hit would have taken.
      row = await findAssetByName(input.tenantId, input.legalEntityId, name);
      if (!row) throw error;
    }
  }

  if (!created) {
    // `total_supply` is load-bearing for the Σ invariant (B13), so a changed
    // supply is emphatically not a retry.
    if (row.instrumentType !== input.instrumentType) {
      throw new AssetNameTaken(row.id, "instrumentType");
    }
    if (row.totalSupply !== input.totalSupply) {
      throw new AssetNameTaken(row.id, "totalSupply");
    }
    // Denomination is part of what the asset *is*, so it belongs in this
    // comparison rather than being carried along by whichever call happened to
    // create the row. Omitting it would make "same name, different currency"
    // an idempotent hit that silently returns the existing asset in the OTHER
    // currency — and the caller would then price an offering against a
    // denomination it never asked for.
    // Both sides are canonical by construction: the request went through
    // `assertCurrency`, and the column cannot hold anything but three uppercase
    // letters (migration 0010). No normalisation needed on either side.
    if (row.denominationCurrency !== denominationCurrency) {
      throw new AssetNameTaken(row.id, "denominationCurrency");
    }
  }

  const assetId = row.id;

  await recordEvent({
    tenantId: input.tenantId,
    stream: `asset:${assetId}`,
    type: "AssetCreated",
    // From the persisted row, not the request: on the idempotent path the
    // request may spell the name differently, and an audit record that
    // disagrees with the row it describes is worse than one that is missing.
    payload: {
      assetId,
      legalEntityId: input.legalEntityId,
      name: row.name,
      instrumentType: row.instrumentType,
      denominationCurrency: row.denominationCurrency,
      // Serialised: a bigint has no JSON representation, and the payload column
      // is jsonb. String rather than number, because supply can exceed 2^53.
      totalSupply: row.totalSupply.toString(),
    },
    actorUserId: input.actorUserId,
    reference: `asset.created:${assetId}`,
  });

  return { assetId, created };
}

/**
 * An issuer's asset by case-folded name, within this tenant's visibility.
 *
 * `lower(name)` matches the expression the unique index is built on, so the
 * lookup and the constraint agree on what "the same name" means — the two
 * drifting apart is how a get-or-create quietly becomes a duplicate.
 */
async function findAssetByName(
  tenantId: string,
  legalEntityId: string,
  name: string,
): Promise<{
  id: string;
  name: string;
  instrumentType: string;
  totalSupply: bigint;
  denominationCurrency: string;
} | null> {
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: assets.id,
        name: assets.name,
        instrumentType: assets.instrumentType,
        totalSupply: assets.totalSupply,
        denominationCurrency: assets.denominationCurrency,
      })
      .from(assets)
      .where(
        and(
          eq(assets.legalEntityId, legalEntityId),
          sql`lower(${assets.name}) = lower(${name})`,
        ),
      )
      .limit(1),
  );
  return rows[0] ?? null;
}

/* ------------------------------------------------------------------ */
/* Invitations and participations (SPEC-0003 step 2)                   */
/* ------------------------------------------------------------------ */

/**
 * How long an invitation stays redeemable. Days, because an emailed link is
 * read on a human schedule — and deliberately NOT the same clock as the
 * short-lived cookie that carries the token through sign-in. Those measure
 * different things: this is how long an offer stands, that is how long one hop
 * through a form takes.
 */
const INVITATION_TTL_DAYS = 14;

/** Thrown when no invitation matches the token presented. */
export class UnknownInvitationError extends Error {
  readonly name = "UnknownInvitationError";
  constructor() {
    // Carries nothing. The token is a credential and this reaches logs; and a
    // message distinguishing "no such token" from "not yours" would be an
    // oracle for guessing tokens.
    super("That invitation link is not valid.");
  }
}

/** Thrown when an invitation has already been used (B2). */
export class InvitationAlreadyRedeemedError extends Error {
  readonly name = "InvitationAlreadyRedeemedError";
  constructor() {
    super("That invitation has already been used.");
  }
}

/** Thrown when an invitation is past `expires_at` — computed, never stored (B2b). */
export class InvitationExpiredError extends Error {
  readonly name = "InvitationExpiredError";
  constructor() {
    super("That invitation has expired. Ask the operator for a new one.");
  }
}

/**
 * Thrown when the signed-in address is not the invited one (B2a).
 *
 * This is what makes emailing a bearer token acceptable: forwarded, leaked from
 * an inbox, or pasted into a chat, the link admits nobody but the person it was
 * addressed to. The invitation is the s21 door, so the promotion has to have
 * been made to a person the operator actually assessed.
 */
export class InvitationEmailMismatchError extends Error {
  readonly name = "InvitationEmailMismatchError";
  constructor() {
    // Does not name the invited address: that would leak who was invited to
    // whoever holds the link.
    super("That invitation was sent to a different address. Sign in as the invited address.");
  }
}

/** Thrown when a token is redeemed against a venue it was not issued for (B2). */
export class InvitationVenueMismatchError extends Error {
  readonly name = "InvitationVenueMismatchError";
  constructor() {
    super("That invitation is for a different marketplace.");
  }
}

// `hashToken` lived here until W3 lifted the token's mechanics into
// `./one-time-token` (§4.5), where a seat invitation shares them.

const createInvitationSchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  marketplaceId: z.string().uuid(),
  email: z.string().email(),
});

export interface CreateInvitationResult {
  invitationId: string;
  /**
   * The RAW token, returned exactly once and never stored.
   *
   * The caller puts it in a link and forgets it. It appears in no event payload
   * and no log line — asserted by test — because an audit trail that records
   * credentials is a credential store with extra steps.
   */
  token: string;
  expiresAt: Date;
}

/** Creates an invitation to one venue for one address (SPEC-0003 B2). */
export async function createInvitation(request: unknown): Promise<CreateInvitationResult> {
  const input = parse(createInvitationSchema, request);
  await assertMembership(input.actorUserId, input.tenantId);

  const email = input.email.toLowerCase();
  const { token, hash: tokenHash } = mintToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const invitationId = randomUUID();

  await withTenant(input.tenantId, async (tx) => {
    // The marketplace must be this tenant's. PostgreSQL runs FK checks as the
    // table owner and does NOT apply RLS to them, so the composite FK alone
    // would accept another tenant's venue — the same gap `createAsset` guards.
    const venue = await tx
      .select({ id: marketplaces.id })
      .from(marketplaces)
      .where(eq(marketplaces.id, input.marketplaceId))
      .limit(1);
    if (!venue[0]) throw new UnknownMarketplaceError(input.marketplaceId);

    await tx.insert(invitations).values({
      id: invitationId,
      tenantId: input.tenantId,
      marketplaceId: input.marketplaceId,
      email,
      tokenHash,
      expiresAt,
      invitedBy: input.actorUserId,
    });
  });

  await recordEvent({
    tenantId: input.tenantId,
    stream: `invitation:${invitationId}`,
    type: "InvitationCreated",
    // The token is absent, deliberately. `events` is append-only, so a
    // credential written here could never be removed — only compensated by
    // another row, which does not un-leak it.
    payload: { invitationId, marketplaceId: input.marketplaceId, email },
    actorUserId: input.actorUserId,
    reference: `invitation.created:${invitationId}`,
  });

  return { invitationId, token, expiresAt };
}

/** An investor invitation as the Invitations page lists it (desk chore 4): who, to which venue, and what became of it. */
export interface InvitationRow {
  id: string;
  /** The marketplace's name. */
  marketplace: string;
  email: string;
  /** As stored — `pending` or `redeemed`. *Expired* is read against the clock where it is shown, never stored. */
  status: "pending" | "redeemed";
  expiresAt: Date;
  redeemedAt: Date | null;
  /** Who redeemed it, by display name else address; null while it is not. */
  redeemedBy: string | null;
  /** Who invited, by display name else address. */
  invitedBy: string;
  createdAt: Date;
}

/**
 * THE OPERATOR'S INVESTOR INVITATIONS, NEWEST FIRST (desk chore 4): every
 * invitation its marketplaces have minted, with the venue's name, and who
 * invited and who redeemed by name else address (`peopleNamed`, the one
 * home for that). Read under the tenant — another operator's invitations,
 * to the same address or not, are not rows here. The status as stored:
 * *expired* is the page's word, read against the clock.
 *
 * NO TOKEN: only its hash is stored, and nothing here reads even that.
 */
export async function listInvitations(tenantId: string): Promise<InvitationRow[]> {
  const input = parse(z.string().uuid(), tenantId);
  const rows = await withTenant(input, (tx) =>
    tx
      .select({
        id: invitations.id,
        marketplace: marketplaces.name,
        email: invitations.email,
        status: invitations.status,
        expiresAt: invitations.expiresAt,
        redeemedAt: invitations.redeemedAt,
        redeemedById: invitations.redeemedBy,
        invitedById: invitations.invitedBy,
        createdAt: invitations.createdAt,
      })
      .from(invitations)
      .innerJoin(marketplaces, eq(marketplaces.id, invitations.marketplaceId))
      .orderBy(desc(invitations.createdAt), desc(invitations.id)),
  );
  const named = await peopleNamed(rows.flatMap((row) => (row.redeemedById === null ? [row.invitedById] : [row.invitedById, row.redeemedById])));
  // Unreachable while both columns keep their FK to `users`: loud, never blank.
  const nameOf = (userId: string): string => {
    const name = named.get(userId);
    if (name === undefined) throw new Error(`listInvitations: no user ${userId} for an invitation's person`);
    return name;
  };
  return rows.map(({ redeemedById, invitedById, ...row }) => ({
    ...row,
    redeemedBy: redeemedById === null ? null : nameOf(redeemedById),
    invitedBy: nameOf(invitedById),
  }));
}

export interface InvitationSummary {
  id: string;
  tenantId: string;
  marketplaceId: string;
  email: string;
  status: string;
  expiresAt: Date;
  redeemedBy: string | null;
  /** Selected because the GRANT_PARTICIPATION verdict's context names it. */
  invitedBy: string;
}

/**
 * Reads the one invitation a token names, for someone with no tenant context
 * (B3).
 *
 * Holding a token authorises READING the invitation, not joining: redemption
 * applies the email binding on top. This exists so the join page can say what
 * the invitation is for before asking anyone to sign in.
 */
export async function readInvitationByToken(token: string): Promise<InvitationSummary | null> {
  if (typeof token !== "string" || token.length === 0) return null;

  const rows = await withInvitationToken(hashToken(token), (tx) =>
    tx
      .select({
        id: invitations.id,
        tenantId: invitations.tenantId,
        marketplaceId: invitations.marketplaceId,
        email: invitations.email,
        status: invitations.status,
        expiresAt: invitations.expiresAt,
        redeemedBy: invitations.redeemedBy,
        invitedBy: invitations.invitedBy,
      })
      .from(invitations)
      .limit(1),
  );
  return rows[0] ?? null;
}

const redeemInvitationSchema = z.object({
  token: z.string().min(1),
  userId: z.string().uuid(),
  /** The address the session is signed in as — from the session, never a form. */
  email: z.string().email(),
  /**
   * The venue the redemption arrived at, so a token cannot be used elsewhere.
   *
   * A SLUG, not an id: the public marketplace read deliberately exposes no ids
   * (A8 — smoke asserts none reach the wire), so the route calling this has a
   * slug and nothing else. Resolving it here, inside the invitation's own tenant
   * context, keeps that property intact rather than widening a read to satisfy a
   * caller.
   */
  marketplaceSlug: z.string().min(1).max(64).optional(),
});

export interface RedeemInvitationResult {
  participationId: string;
  tenantId: string;
  marketplaceId: string;
  created: boolean;
}

/**
 * Turns a held token into a participation — the join (SPEC-0003 B2, B2a, B2b, B4).
 *
 * THE ORDER OF THE CHECKS IS THE DESIGN. The token is read first, without tenant
 * context, because only it can say which tenant this concerns. The row it
 * returns NAMES the tenant, and only then is `withTenant` opened to write. Tenant
 * context is therefore established because the token proved which tenant — never
 * from anything the caller asserted. Reversing those steps would let a request
 * choose its own tenant.
 *
 * NO TENANT IS EVER CREATED HERE (invariant 1). An investor's relationship is a
 * participation; an operator is made from the console and nowhere else (R1a).
 */
export async function redeemInvitation(request: unknown): Promise<RedeemInvitationResult> {
  const input = parse(redeemInvitationSchema, request);

  const invitation = await readInvitationByToken(input.token);
  // NOT VERDICT-BEARING, and it cannot be: no invitation resolved, so no tenant
  // is knowable, so there is nowhere lawful to write. A verdict for a token that
  // names no tenant would have to guess one, which is the forgery iron rule 2
  // exists to prevent. A typed refusal is the whole answer.
  if (!invitation) throw new UnknownInvitationError();

  /*
   * FROM HERE THE TENANT IS KNOWN, so every refusal is evidence (ADR-0005:
   * refusals are first-class). The grounds are COLLECTED rather than thrown on
   * sight: the verdict records all of them, while the error reports the first,
   * which keeps the caller's contract unchanged and still answers "why" in full.
   */
  const grounds: GrantReasonCode[] = [];

  // Already spent. Refused — UNLESS it was this same user who spent it, in which
  // case this is a double-submit and the honest answer is the participation they
  // already have. Refusing a retry would show an error to someone who succeeded,
  // and the distinction is exactly `redeemed_by`: a DIFFERENT person presenting
  // a used token is the case B2 exists to refuse.
  //
  // The same-user branch is idempotency, not evidence, so it contributes NO
  // ground: nothing was withheld. It is safe because the lookup below is scoped
  // to `userId`, so the row returned is the presenter's own or there is none.
  if (invitation.status === "redeemed" && invitation.redeemedBy !== input.userId) {
    grounds.push("INVITATION_ALREADY_REDEEMED");
  }

  // Computed, not stored (B2b): the only writer of a stored `expired` would be a
  // job this slice does not have, so the flag would sit permanently false.
  if (judgeExpiry(invitation.expiresAt, new Date()) === "expired") grounds.push("INVITATION_EXPIRED");

  // B2a. Compared lower-cased on both sides, as `users.email` is stored.
  if (invitation.email !== input.email.toLowerCase()) grounds.push("INVITATION_EMAIL_MISMATCH");

  if (input.marketplaceSlug) {
    const venue = await withTenant(invitation.tenantId, (tx) =>
      tx
        .select({ id: marketplaces.id })
        .from(marketplaces)
        .where(eq(marketplaces.slug, input.marketplaceSlug as string))
        .limit(1),
    );
    if (venue[0]?.id !== invitation.marketplaceId) grounds.push("INVITATION_VENUE_MISMATCH");
  }

  /*
   * THE VERDICT IS WRITTEN BEFORE THE GRANT, and the order is the safety
   * property. `verdicts` is compliance's table, so it cannot join this module's
   * transaction without sharing a live handle across a boundary that becomes a
   * gRPC call at extraction (modules/README rule 3) — the trade ADR-0016
   * decision 4 already made and recorded.
   *
   * Two commits cannot be made atomic across that boundary, but they can be
   * ordered so the survivable failure is the one that happens: a crash between
   * them leaves a verdict with no grant, which is a judgment reached and not
   * acted on — inert, and visibly so. The reverse would leave standing nobody
   * can account for, which is the case Amendment 2 exists to forbid.
   */
  const judgment = evaluate({
    action: "GRANT_PARTICIPATION",
    subject: { investorCategory: null, jurisdiction: null },
    grounds,
  });

  await recordVerdict({
    tenantId: invitation.tenantId,
    subjectId: input.userId,
    action: "GRANT_PARTICIPATION",
    allowed: judgment.allowed,
    reasons: judgment.reasons,
    rulesetVersion: judgment.rulesetVersion,
    // What acceptance contributed, so this one row answers both of ADR-0013's
    // names — who invited, when it was redeemed, which venue — without anyone
    // having to reconstruct it from a second verdict that does not exist.
    context: {
      invitationId: invitation.id,
      marketplaceId: invitation.marketplaceId,
      invitedBy: invitation.invitedBy,
      invitationStatus: invitation.status,
      expiresAt: invitation.expiresAt.toISOString(),
    },
    reference: `grant.participation:${invitation.id}:${input.userId}`,
  });

  // The first ground reported as its typed error, so the caller's contract is
  // exactly what it was. The verdict above already holds all of them.
  if (grounds.includes("INVITATION_ALREADY_REDEEMED")) throw new InvitationAlreadyRedeemedError();
  if (grounds.includes("INVITATION_EXPIRED")) throw new InvitationExpiredError();
  if (grounds.includes("INVITATION_EMAIL_MISMATCH")) throw new InvitationEmailMismatchError();
  if (grounds.includes("INVITATION_VENUE_MISMATCH")) throw new InvitationVenueMismatchError();

  // BORN VERIFIED, when this operator has already cleared this person.
  //
  // The late joiner: approved via venue A, then invited to venue B of the same
  // tenant. B8 says KYC is once per operator and never per venue, so there is no
  // webhook coming for venue B — the standing has to be applied at birth or it
  // never arrives, and the invitee would be asked to verify a second time for
  // the same operator, which B8 says is neither required nor possible.
  const cleared = await readApprovedCase(invitation.tenantId, input.userId);

  const participationId = randomUUID();
  const created = await withTenant(invitation.tenantId, async (tx) => {
    // Already joined this venue? Return that, idempotently — a double-submitted
    // redemption is a retry, not a second relationship. Scoped to `userId`, so
    // what comes back is the presenter's own row or nothing at all: the
    // idempotent path never hands over a participation on identity it did not
    // check.
    const existing = await tx
      .select({ id: participations.id })
      .from(participations)
      .where(
        and(
          eq(participations.marketplaceId, invitation.marketplaceId),
          eq(participations.userId, input.userId),
        ),
      )
      .limit(1);
    if (existing[0]) return { id: existing[0].id, fresh: false };

    await tx.insert(participations).values({
      id: participationId,
      tenantId: invitation.tenantId,
      marketplaceId: invitation.marketplaceId,
      userId: input.userId,
      invitationId: invitation.id,
      // Both fields or neither — never `verified_at` alone. A verified
      // participation with a null jurisdiction makes `evaluate` report
      // SUBJECT_JURISDICTION_UNDECLARED about someone who is in fact verified.
      verifiedAt: cleared?.decidedAt ?? null,
      jurisdiction: cleared?.jurisdiction ?? null,
    });

    // Same transaction as the insert: a participation without its invitation
    // marked spent would leave the token live, and marking it spent without the
    // participation would strand the invitee with no way back in.
    await tx
      .update(invitations)
      .set({ status: "redeemed", redeemedAt: new Date(), redeemedBy: input.userId })
      .where(eq(invitations.id, invitation.id));

    return { id: participationId, fresh: true };
  });

  if (created.fresh) {
    await recordEvent({
      tenantId: invitation.tenantId,
      stream: `participation:${created.id}`,
      type: "ParticipationCreated",
      payload: {
        participationId: created.id,
        marketplaceId: invitation.marketplaceId,
        userId: input.userId,
        invitationId: invitation.id,
      },
      actorUserId: input.userId,
      reference: `participation.created:${created.id}`,
    });
  }

  return {
    participationId: created.id,
    tenantId: invitation.tenantId,
    marketplaceId: invitation.marketplaceId,
    created: created.fresh,
  };
}

const declareCategorisationSchema = z.object({
  participationId: z.string().uuid(),
  userId: z.string().uuid(),
  tenantId: z.string().uuid(),
  /**
   * Validated against `compliance`'s vocabulary — the single owner of the list.
   * `platform` names no categories of its own (B19a); it defers to the module
   * that decides what a ruleset can express.
   */
  investorCategory: z.enum(INVESTOR_CATEGORIES),
});

/**
 * Records the investor's own statement of what they are (SPEC-0003 B5a).
 *
 * Self-declaration in the demo, and an EVENT because it is a regulated
 * assertion the investor makes and an input `evaluate` reads. A verdict whose
 * inputs have no history of their own is a verdict nobody can audit — and beat 5
 * exists to show exactly that history.
 */
export async function declareCategorisation(request: unknown): Promise<{ participationId: string }> {
  const input = parse(declareCategorisationSchema, request);

  const updated = await withTenant(input.tenantId, async (tx) => {
    const rows = await tx
      .update(participations)
      .set({ investorCategory: input.investorCategory })
      .where(
        and(eq(participations.id, input.participationId), eq(participations.userId, input.userId)),
      )
      .returning({ id: participations.id });
    return rows[0] ?? null;
  });

  if (!updated) throw new InvalidRequestError("no such participation for this user");

  await recordEvent({
    tenantId: input.tenantId,
    stream: `participation:${input.participationId}`,
    type: "CategorisationDeclared",
    payload: { participationId: input.participationId, investorCategory: input.investorCategory },
    actorUserId: input.userId,
    // Keyed on the value: re-declaring the SAME category is a retry, while
    // changing it is a new assertion that must leave its own record.
    reference: `participation.categorised:${input.participationId}:${input.investorCategory}`,
  });

  return { participationId: input.participationId };
}

/* ------------------------------------------------------------------ */
/* Verification (SPEC-0003 step 3)                                     */
/* ------------------------------------------------------------------ */

/** Thrown when a webhook names a case that does not exist. Discloses nothing. */
export class UnknownVerificationCaseError extends Error {
  readonly name = "UnknownVerificationCaseError";
  constructor() {
    super("No verification case for that reference.");
  }
}

const startVerificationForParticipantSchema = z.object({
  participationId: z.string().uuid(),
  userId: z.string().uuid(),
  tenantId: z.string().uuid(),
});

/**
 * The investor starts their own verification (SPEC-0003 step 3, founder ruling).
 *
 * SUBJECT-INITIATED, DELIBERATELY. Every real vendor flow is subject-present and
 * subject-initiated, so a stub that opened a case automatically at redemption
 * would teach a contract no adapter could honour — and invariant 8 says a vendor
 * change must be a provider change, never an interface change. It also keeps CDD
 * commencing when the subject engages, rather than manufacturing cases for
 * invitees who never come back, which would be workflow debris with a regulatory
 * flavour.
 *
 * GET-OR-CREATE, so a second venue of the same operator finds the case that
 * already exists rather than opening a second (B8).
 */
export async function startVerificationForParticipant(
  request: unknown,
): Promise<{ caseId: string; existing: boolean; providerRef: string | null }> {
  const input = parse(startVerificationForParticipantSchema, request);

  // The participation is the authority for "this person belongs to this venue".
  // Scoped to `userId`, so nobody can start verification on another person's
  // behalf by naming their participation id.
  const owned = await withTenant(input.tenantId, (tx) =>
    tx
      .select({ id: participations.id })
      .from(participations)
      .where(
        and(eq(participations.id, input.participationId), eq(participations.userId, input.userId)),
      )
      .limit(1),
  );
  if (!owned[0]) throw new InvalidRequestError("no such participation for this user");

  // Minted here so it can be RETURNED. Only a hash is stored, so a reference
  // that is not handed back at this moment is gone — which is correct for a real
  // provider (it keeps its own) and would make the stub undrivable, including by
  // the demo and by `pnpm smoke`.
  const providerRef = randomUUID();
  const started = await startVerification({
    tenantId: input.tenantId,
    userId: input.userId,
    providerRef,
  });

  if (!started.existing) {
    await recordEvent({
      tenantId: input.tenantId,
      stream: `kycCase:${started.caseId}`,
      type: "VerificationStarted",
      // NO PROVIDER REF. It is a credential the webhook presents, and an event
      // payload is the one place a credential is guaranteed to be readable
      // forever by anyone who can read the audit trail.
      payload: { caseId: started.caseId, userId: input.userId },
      actorUserId: input.userId,
      reference: `verification.started:${started.caseId}`,
    });
  }

  // Null for an existing case, because it genuinely cannot be recovered — the
  // stored form is a hash. Returning a fresh one would hand back a reference
  // that names nothing.
  return { ...started, providerRef: started.existing ? null : providerRef };
}

const applyCaseOutcomeSchema = z
  .object({
    providerRef: z.string().min(1).max(200),
    outcome: z.enum(["approved", "rejected"]),
    // THROUGH `compliance`'s validator, not a bare string. It was
    // `z.string().optional()`, which the refinement below is satisfied by: `""`
    // is not `undefined`, so an approval carrying an EMPTY jurisdiction passed
    // this boundary and was refused two layers down by `decideCaseSchema` and
    // then by the column's shape CHECK. The wall held; the docblock did not —
    // it says the typed refusal lives here, and for a malformed value it did
    // not. One shared validator rather than a second spelling of `^[A-Z]{2}$`
    // (ADR-0011's rule, and workflow rule 9's).
    jurisdiction: jurisdictionField().optional(),
  })
  /**
   * AN APPROVAL MUST SAY WHERE. Standing is granted in a jurisdiction, and
   * `evaluate` judges on it — so an approval that omits it stamps a
   * participation that then reports SUBJECT_JURISDICTION_UNDECLARED for someone
   * who is in fact verified.
   *
   * REFUSED, NOT DEFAULTED. There is no sensible fallback: guessing GB would put
   * a country in a regulated record on a provider's behalf, and the provider is
   * the only party entitled to assert it.
   *
   * ONE PLACE, DELIBERATELY. `decideCaseSchema` in `compliance` is NOT given the
   * same refinement — a third copy of one rule is workflow rule 9, and copies
   * drift in whichever direction someone last edited. This is the outer boundary,
   * where the refusal can be TYPED and become a 400 rather than a driver error;
   * `kyc_cases_approved_has_jurisdiction` is the wall, and it holds for any
   * caller that never passes through here at all.
   */
  .refine((request) => request.outcome !== "approved" || request.jurisdiction !== undefined, {
    message: "an approved outcome must carry the jurisdiction it was approved in",
    path: ["jurisdiction"],
  });

export interface AppliedCaseOutcome {
  tenantId: string;
  stamped: number;
  transitioned: boolean;
  /**
   * True when the delivered outcome contradicted the settled case, so nothing
   * was written and the settled truth stands.
   *
   * Returned rather than logged here because no module in this repo logs —
   * `logDriverError` lives in the app layer, and `platform` becomes a service
   * whose console nobody reads. The caller decides what a convergence is worth
   * saying, which is also what makes it assertable in a test.
   */
  converged: boolean;
}

/**
 * Applies a provider's decision — the webhook's whole job (B7).
 *
 * THE ORDER IS THE SAFETY PROPERTY, and it is the same choreography redemption
 * uses. The reference resolves ONE case with no tenant context; that row names
 * its tenant; only then is tenant context opened to write. A webhook body is the
 * least trustworthy input in the system, so there is deliberately no tenant
 * parameter in it to forge.
 *
 * Then: decide, record the verdict, and only afterwards grant standing. A crash
 * between any two leaves something inert — a decided case nobody acted on, or a
 * judgment nobody applied — and never standing that no verdict accounts for.
 * Every step is idempotent, so a redelivery converges rather than duplicating.
 *
 * EVERYTHING DOWNSTREAM KEYS ON THE SETTLED STATUS, never on the delivered one.
 * That distinction is the whole of this function's correctness. A redelivery may
 * carry an outcome the case was NOT decided as, and the delivered value then
 * describes nothing that happened: keying the stamp on it grants standing on a
 * case that was refused, and keying the event reference on it produces a
 * reference the original never used, so the append-once guarantee misses and a
 * `VerificationRejected` lands on an approved case's stream.
 *
 * STAMPS EVERY PARTICIPATION of the `(tenant, user)`, not just one. B8 says KYC
 * is once per operator and serves all of that operator's venues, so a person in
 * two of this tenant's venues gets standing in both from one approval.
 */
export async function applyCaseOutcome(request: unknown): Promise<AppliedCaseOutcome> {
  const input = parse(applyCaseOutcomeSchema, request);

  const kycCase = await readCaseByProviderRef(input.providerRef);
  if (!kycCase) throw new UnknownVerificationCaseError();

  const decided = await decideCase({
    tenantId: kycCase.tenantId,
    caseId: kycCase.id,
    outcome: input.outcome,
    jurisdiction: input.jurisdiction,
  });

  /*
   * A DELIVERY THAT CONTRADICTS THE SETTLED CASE CONVERGES, and writes nothing.
   *
   * Not an error: the caller is a machine that may be retrying, and a 4xx would
   * invite it to retry harder against a case whose answer is already final. Not
   * an action either — acting on it would mean treating a stale or mistaken
   * delivery as authority over a decision the provider already gave.
   *
   * A provider that genuinely CHANGES a decision is out of contract for this
   * step, and is registered as a vendor-adapter design question rather than
   * quietly implemented here (ADR-0009).
   */
  if (input.outcome !== decided.status) {
    return { tenantId: kycCase.tenantId, stamped: 0, transitioned: false, converged: true };
  }

  const approved = decided.status === "approved";

  // Judgment in `compliance`; persistence follows it. A refusal is evidence too
  // (ADR-0005) — the case event proves what the provider said, and this proves
  // the platform withheld the grant on it. Two different facts, and the trail
  // must not have a hole exactly where the story is "we refused".
  const judgment = evaluate({
    action: "GRANT_VERIFICATION",
    subject: { investorCategory: null, jurisdiction: decided.jurisdiction },
    grounds: approved ? [] : (["VERIFICATION_REJECTED"] as const),
  });

  await recordVerdict({
    tenantId: kycCase.tenantId,
    subjectId: kycCase.userId,
    action: "GRANT_VERIFICATION",
    allowed: judgment.allowed,
    reasons: judgment.reasons,
    rulesetVersion: judgment.rulesetVersion,
    // No provider ref here either — a verdict context is audit-readable forever.
    // The outcome recorded is the SETTLED one, so the trail says what the case
    // is, not what some delivery claimed.
    context: { caseId: kycCase.id, outcome: decided.status, jurisdiction: decided.jurisdiction },
    reference: `grant.verification:${kycCase.id}`,
  });

  let stamped = 0;
  if (approved) {
    const rows = await withTenant(kycCase.tenantId, (tx) =>
      tx
        .update(participations)
        .set({ verifiedAt: decided.decidedAt, jurisdiction: decided.jurisdiction })
        .where(eq(participations.userId, kycCase.userId))
        .returning({ id: participations.id }),
    );
    stamped = rows.length;
  }

  await recordEvent({
    tenantId: kycCase.tenantId,
    stream: `kycCase:${kycCase.id}`,
    type: approved ? "VerificationApproved" : "VerificationRejected",
    payload: { caseId: kycCase.id, userId: kycCase.userId, jurisdiction: decided.jurisdiction },
    // The SETTLED status, so a redelivery reproduces the original reference and
    // dedupes. Keyed on the delivered value, a contradicting delivery would mint
    // a reference nothing had used and append a second, contradicting event.
    reference: `verification.${decided.status}:${kycCase.id}`,
  });

  return {
    tenantId: kycCase.tenantId,
    stamped,
    transitioned: decided.transitioned,
    converged: false,
  };
}

export interface ParticipantStanding {
  participationId: string;
  tenantId: string;
  /**
   * The venue this standing is at. Carried so a caller can prove an offering
   * belongs HERE rather than merely to the same tenant — an operator may run
   * several marketplaces, and a participation admits its holder to exactly one.
   */
  marketplaceId: string;
  /** Non-null once verification cleared — the standing step 4's reads filter on. */
  verifiedAt: Date | null;
  /** `null` when no case has been started: absence of a row, not a status. */
  caseStatus: "open" | "approved" | "rejected" | null;
  /** `null` until the investor declares it (B5a) — the declaration gate reads this. */
  investorCategory: string | null;
  /** Snapshotted at approval, and an input `evaluate` judges on. */
  jurisdiction: string | null;
}

/**
 * What one investor's standing at one venue is (B11's three states).
 *
 * UNDER `withUser` ALONE, with NO tenant context anywhere — the founder's ruling
 * 1, and the C1 lesson it comes from: permissive policies OR, so establishing a
 * broad context and narrowing it with policy lets the broad one win. Narrow the
 * context instead. An investor has no tenant to establish in the first place
 * (invariant 1), so any code path here that reached for one would be inventing
 * authority rather than exercising it.
 *
 * Three reads, each through the narrowest door that answers its question: the
 * venue by public slug, the participation by self-read, the case by self-read.
 * None of them can see another person's row, and none needs to.
 */
export async function readParticipantStanding(
  userId: string,
  marketplaceSlug: string,
): Promise<ParticipantStanding | null> {
  const slug = z.string().regex(SLUG_PATTERN).safeParse(marketplaceSlug);
  if (!slug.success) return null;

  const venue = await withPublicSlug(slug.data, (tx) =>
    tx
      .select({ id: marketplaces.id })
      .from(marketplaces)
      .where(eq(marketplaces.slug, slug.data))
      .limit(1),
  );
  const venueId = venue[0]?.id;
  if (!venueId) return null;

  const rows = await withUser(userId, (tx) =>
    tx
      .select({
        id: participations.id,
        tenantId: participations.tenantId,
        marketplaceId: participations.marketplaceId,
        verifiedAt: participations.verifiedAt,
        investorCategory: participations.investorCategory,
        jurisdiction: participations.jurisdiction,
      })
      .from(participations)
      .where(
        and(eq(participations.marketplaceId, venueId), eq(participations.userId, userId)),
      )
      .limit(1),
  );
  const participation = rows[0];
  if (!participation) return null;

  // The case is per OPERATOR, not per venue (B8), so it is read by tenant rather
  // than by marketplace — the same case serves every venue of this tenant, which
  // is the whole point of "KYC once per operator, never per venue".
  const caseStatus = await readCaseStatusForUser(participation.tenantId, userId);

  return {
    participationId: participation.id,
    tenantId: participation.tenantId,
    marketplaceId: participation.marketplaceId,
    verifiedAt: participation.verifiedAt,
    caseStatus,
    investorCategory: participation.investorCategory,
    jurisdiction: participation.jurisdiction,
  };
}

export interface VisibleOffering {
  id: string;
  name: string;
  assetName: string;
  pricePerTokenMinor: bigint;
  currency: string;
  tokensOffered: bigint;
  rulesetVersion: string;
}

/**
 * The offerings one participant may see at one venue (SPEC-0003 B11).
 *
 * UNDER `withUser` ALONE — no tenant context anywhere in this function, and
 * `withUser` now refuses to run if any is set. An investor has no tenant
 * (invariant 1), so a code path here that reached for one would be inventing
 * authority rather than exercising it.
 *
 * THE FILTERING IS THE POLICY'S, NOT THIS FUNCTION'S. There is no `status` check
 * and no verification check in the SQL below, and their absence is deliberate:
 * `offerings_participant_read` admits only live, pinned offerings of a venue the
 * caller is VERIFIED in. Repeating those conditions here would look like
 * defence in depth and actually be a second copy of the security property, free
 * to drift from the one that enforces it. If this query is wrong, it returns
 * too FEW rows; it cannot return too many.
 *
 * The asset name comes through `assets_participant_read`, which admits an asset
 * exactly when an offering the caller can see references it — so the join
 * cannot widen what the first policy decided.
 *
 * Eligibility — whether this participant's category and jurisdiction satisfy the
 * pinned ruleset — is NOT decided here. That is `compliance`'s judgment, and it
 * happens on the definitions this function's `rulesetVersion` values name.
 */
export async function listVisibleOfferings(
  userId: string,
  marketplaceSlug: string,
): Promise<VisibleOffering[]> {
  const slug = z.string().regex(SLUG_PATTERN).safeParse(marketplaceSlug);
  if (!slug.success) return [];

  const venue = await withPublicSlug(slug.data, (tx) =>
    tx
      .select({ id: marketplaces.id })
      .from(marketplaces)
      .where(eq(marketplaces.slug, slug.data))
      .limit(1),
  );
  const venueId = venue[0]?.id;
  if (!venueId) return [];

  const rows = await withUser(userId, (tx) =>
    tx
      .select({
        id: offerings.id,
        name: offerings.name,
        assetName: assets.name,
        pricePerTokenMinor: offerings.pricePerTokenMinor,
        currency: offerings.currency,
        tokensOffered: offerings.tokensOffered,
        rulesetVersion: offerings.rulesetVersion,
      })
      .from(offerings)
      .innerJoin(assets, eq(assets.id, offerings.assetId))
      .where(eq(offerings.marketplaceId, venueId))
      .orderBy(offerings.name),
  );

  // `ruleset_version` is nullable on the column, and the policy already refuses
  // rows without one — this narrows the TYPE rather than the result set, so the
  // caller never has to decide what an unjudgeable offering means.
  return rows.flatMap((r) =>
    r.rulesetVersion ? [{ ...r, rulesetVersion: r.rulesetVersion }] : [],
  );
}

/**
 * The offerings one participant may see AND is eligible for (SPEC-0003 B11,
 * founder ruling 1).
 *
 * TWO LAYERS, DOING TWO DIFFERENT JOBS. The policy decides VISIBILITY — live,
 * pinned, this venue, verified — and it is the wall. `evaluate` decides
 * ELIGIBILITY — does this ruleset admit this category and jurisdiction — and it
 * is a judgment, which is why it lives in `compliance` and not in SQL. Matching
 * rules-as-data inside a policy predicate would put the thing this whole
 * architecture exists to keep in one place into the database.
 *
 * AN INELIGIBLE OFFERING IS INVISIBLE, NOT GREYED (founder ruling). Nothing is
 * rendered for it — no card, no name, no count, no "deals you cannot see". A
 * greyed card is still a financial promotion made to somebody the operator never
 * assessed for it, and s21 does not care that the button was disabled.
 *
 * NOTHING IS PERSISTED HERE. A read writes no verdict — ADR-0013 decision 2:
 * "Gate at state transitions, not per page render... without a verdict per
 * SELECT." Verdicts are written when standing CHANGES, which happened in step 3
 * and happens again when an order is placed.
 */
export async function listEligibleOfferings(
  userId: string,
  marketplaceSlug: string,
): Promise<VisibleOffering[]> {
  const standing = await readParticipantStanding(userId, marketplaceSlug);
  // No participation, or not verified: the policy would return nothing anyway.
  // Returning early keeps this function from asking `compliance` to judge an
  // empty list, and keeps the tenant lookup below off a path that has no reader.
  if (!standing?.verifiedAt) return [];

  const visible = await listVisibleOfferings(userId, marketplaceSlug);
  if (visible.length === 0) return [];

  const definitions = await resolveDefinitions(
    standing.tenantId,
    visible.map((o) => o.rulesetVersion),
  );

  const subject = {
    investorCategory: standing.investorCategory,
    jurisdiction: standing.jurisdiction,
    verifiedAt: standing.verifiedAt,
  };

  return visible.filter((offering) => {
    const definition = definitions.get(offering.rulesetVersion);
    // A pin that resolves to nothing cannot be judged, so it is not shown. The
    // alternative — showing it because we failed to check — is the one outcome
    // this whole path exists to prevent.
    if (!definition) return false;

    return evaluate({
      action: "VIEW_OFFERING",
      subject,
      definition,
      rulesetVersion: offering.rulesetVersion,
    }).allowed;
  });
}

/* ------------------------------------------------------------------ */
/* SPEC-0003 step 5 — invest                                           */
/* ------------------------------------------------------------------ */

/** The offering exists but is not open to investment right now. */
export class OfferingNotOpenError extends Error {
  readonly name = "OfferingNotOpenError";
  readonly offeringId: string;
  constructor(offeringId: string) {
    super(`Offering ${offeringId} is not open for investment.`);
    this.offeringId = offeringId;
  }
}

/**
 * The same idempotency key came back with different terms.
 *
 * Not a merge and not a second order: a key identifies ONE intent, and the
 * request that reuses it while changing the numbers is asking which of two
 * answers to believe. There is no answer that is not a guess, and both guesses
 * write a figure nobody agreed to.
 */
export class OrderTermsMismatchError extends Error {
  readonly name = "OrderTermsMismatchError";
  readonly orderId: string;
  constructor(orderId: string, agreed: bigint, requested: bigint) {
    super(`Order ${orderId} was placed for ${agreed} tokens; this retry asks for ${requested}.`);
    this.orderId = orderId;
  }
}

/** The caller has no verified participation at the venue they are investing in. */
export class NoStandingError extends Error {
  readonly name = "NoStandingError";
}

export interface SubmitOrderResult {
  orderId: string;
  /**
   * `returned` only on a repeated key (B23) for an order a person's refusal
   * returned after acceptance (SPEC-0005 W1, addendum 4 #3): it buys nothing,
   * and its banner says so in a party's words.
   */
  status: "accepted" | "refused" | "unfilled" | "returned";
  /** `compliance`'s ordered reason codes. Empty when allowed and filled. */
  reasons: string[];
  /** True when this key had already been used, so nothing new was written. */
  deduplicated: boolean;
  /**
   * What the chain raise did — `null` unless the order was accepted (C7/C32).
   *
   * RETURNED RATHER THAN LOGGED, because no module in this repo logs: the caller
   * decides what a refusal is worth saying, and a returned outcome is assertable
   * in a test where a console line is not. Same reasoning as `converged` above.
   */
  chainRaise: ChainRaiseOutcome | null;
}

/**
 * The outcome of the chain work an accepted order raises.
 *
 * Neither field can fail the ORDER. It is accepted and its money is posted
 * before any of this runs, and a chain half that could not be raised is
 * reconcilable afterwards where a ledger posting is not.
 */
export interface ChainRaiseOutcome {
  /** `"queued"`, or the refusal code the seam returned. */
  investorAccount: "queued" | string;
  /**
   * `"queued"`, or the refusal code.
   *
   * `AssetNotOnChain` is the interlock working, not a fault: the asset's burst
   * has not completed, the order stands, and C32's idempotency makes a later
   * re-raise converge on one settlement rather than a second.
   */
  settlement: "queued" | string;
  /**
   * Set when the seam threw rather than refused — a fault, not a decision.
   * The order still stands; this says the chain half needs reconciling.
   */
  fault?: string;
}

const submitOrderSchema = z.object({
  userId: z.string().uuid(),
  marketplaceSlug: z.string().min(1).max(64),
  offeringId: z.string().uuid(),
  /**
   * A string of digits, converted with `BigInt` — never `Number`, never
   * `parseInt`. Iron rule 1 is about money, and a token count is not money, but
   * the same failure applies: `Number("9007199254740993")` is quietly wrong, and
   * a count that silently changes on its way in is worse than one refused.
   */
  tokens: z.string().regex(/^[1-9]\d{0,17}$/, "must be a whole number of tokens"),
  /** Bounded here and by a CHECK, which agree. See `orders.client_ref`. */
  clientRef: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
});

/** The reference an accepted order's consideration is posted under — one definition: the writer, the refusal that mirrors it, the evidence page. */
export function orderAcceptedReference(orderId: string): string {
  return `order.accepted:${orderId}`;
}

/**
 * The posting an accepted order makes. Shared by the first pass and the resume,
 * so a healed order settles through exactly the code the original would have.
 */
async function postConsideration(
  standing: ParticipantStanding,
  offeringId: string,
  orderId: string,
  consideration: Money,
): Promise<void> {
  await post({
    tenantId: standing.tenantId,
    reference: orderAcceptedReference(orderId),
    kind: "order.accepted",
    legs: [
      {
        account: { kind: "participant_commitment", externalRef: standing.participationId },
        direction: "debit",
        money: consideration,
      },
      {
        account: { kind: "offering_subscription", externalRef: offeringId },
        direction: "credit",
        money: consideration,
      },
    ],
  });
}

/** The order's audit line. Shared by the first pass and the resume, as above. */
async function recordDecided(input: {
  tenantId: string;
  orderId: string;
  offeringId: string;
  status: SubmitOrderResult["status"];
  tokens: bigint;
  consideration: Money;
  verdictId: string | null;
  actorUserId: string;
  reasons: readonly string[] | null;
}): Promise<void> {
  await recordEvent({
    tenantId: input.tenantId,
    stream: `order:${input.orderId}`,
    type:
      input.status === "accepted"
        ? "OrderAccepted"
        : input.status === "refused"
          ? "OrderRefused"
          : "OrderUnfilled",
    payload: {
      offeringId: input.offeringId,
      tokens: input.tokens.toString(),
      amountMinor: input.consideration.amount.toString(),
      currency: input.consideration.currency,
      verdictId: input.verdictId,
      reasons: input.reasons,
    },
    actorUserId: input.actorUserId,
    reference: `order.decided:${input.orderId}`,
  });
}

/**
 * An investor commits to part of an offering (SPEC-0003 step 5).
 *
 * THE SEQUENCE IS THE DESIGN, and it spans three modules and therefore three
 * transactions. None of them can be joined: a live database handle cannot cross
 * a boundary that becomes a gRPC call (modules/README rule 3), so the ordering
 * is the safety property rather than atomicity.
 *
 *   1. read standing FRESH          ← never trusted from the render
 *   2. insert the order, submitted  ← a decision must have a row to land on
 *   3. evaluate                     ← pure; no persistence
 *   4. record the verdict           ← REFUSALS INCLUDED (B17, invariant 4)
 *   5. transition, under the lock   ← accepted | refused | unfilled
 *   6. post to the ledger           ← ACCEPTED ONLY
 *   7. append the event
 *
 * STEP 1 IS NOT PARANOIA. The read path filtered what was SHOWN, and time has
 * passed since. The pinned ruleset is immutable (ADR-0016) but the subject is
 * not: verification can lapse and a category can be re-declared between seeing
 * a deal and taking it. The offering's own status is re-read again in step 5,
 * inside the transaction that locks it, because that is the only read of it
 * that cannot be stale.
 *
 * STEP 5 CAN REFUSE SOMETHING COMPLIANCE ALLOWED, and that is why `unfilled`
 * exists. Eligible-but-the-book-was-full is not a regulatory statement about a
 * person, and folding it into `refused` would make the demo's closing slide say
 * something about an investor that is not true of them.
 *
 * ORDER BEFORE POST (founder ruling, Q6). An accepted order whose posting has
 * not landed is a recorded sale awaiting its money movement — visible, and
 * completable by retry, since `post` is idempotent on its reference. A posting
 * with no order is money in the books for a sale that did not happen.
 */
export async function submitOrder(request: unknown): Promise<SubmitOrderResult> {
  const input = parse(submitOrderSchema, request);
  const tokens = BigInt(input.tokens);

  // 1 — standing, read now rather than trusted from whatever the page showed.
  const standing = await readParticipantStanding(input.userId, input.marketplaceSlug);
  if (!standing?.verifiedAt) throw new NoStandingError("no verified participation at this venue");

  const offering = await withTenant(standing.tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: offerings.id,
        marketplaceId: offerings.marketplaceId,
        status: offerings.status,
        rulesetVersion: offerings.rulesetVersion,
        pricePerTokenMinor: offerings.pricePerTokenMinor,
        currency: offerings.currency,
        // Carried for the chain raise below (C32/C7): a settlement moves tokens
        // of this asset, and the seam may not read `offerings` to find out which.
        assetId: offerings.assetId,
        // AND ITS ISSUING ENTITY — the settlement's SENDER (F2, ruling 13). The
        // service signs with the issuer's confidential account, which is anchored
        // to the entity (C16); resolving it by tenant alone picks an arbitrary
        // issuer where a tenant has several. Joined here because `offerings`
        // carries no entity of its own, and this is the one read that already
        // holds the offering under tenant context.
        legalEntityId: assets.legalEntityId,
        // AND ITS MEDIATOR REQUIREMENT (SPEC-0005 W1), under the same context.
        // Read with the rest because it cannot move: a live offering's
        // requirement is pinned (0058's trigger), so what this read says is what
        // the referral at acceptance below evaluates.
        mediatorRequired: offerings.mediatorRequired,
        mediatorRequirementReason: offerings.mediatorRequirementReason,
      })
      .from(offerings)
      .innerJoin(assets, eq(assets.id, offerings.assetId))
      .where(eq(offerings.id, input.offeringId))
      .limit(1);
    return rows[0];
  });

  if (!offering) throw new UnknownOfferingError(input.offeringId);
  // The visibility rule, re-applied. Reading under tenant context bypasses the
  // participant policy that governs the read path, so the conditions that
  // policy encodes are restated here rather than assumed to have been checked
  // by whoever rendered the page.
  if (
    offering.status !== "live" ||
    !offering.rulesetVersion ||
    offering.marketplaceId !== standing.marketplaceId
  ) {
    throw new OfferingNotOpenError(input.offeringId);
  }

  const unitPrice = moneyFromMinorUnits(offering.pricePerTokenMinor, offering.currency);
  // Refuses above the representable ceiling, typed, so the form can say so.
  // Evaluated here to reject an impossible amount before a row is written; a
  // resume recomputes it from the ROW's terms below.
  multiplyMoney(unitPrice, tokens);

  // 2 — the order exists before anything is decided about it (C4).
  const birth = await withTenant(standing.tenantId, async (tx) => {
    const inserted = await tx
      .insert(orders)
      .values({
        tenantId: standing.tenantId,
        participationId: standing.participationId,
        offeringId: offering.id,
        status: "submitted",
        tokens,
        pricePerTokenMinor: offering.pricePerTokenMinor,
        currency: offering.currency,
        clientRef: input.clientRef,
      })
      .onConflictDoNothing({
        target: [orders.tenantId, orders.participationId, orders.offeringId, orders.clientRef],
      })
      .returning({ id: orders.id });

    const fresh = inserted[0];
    if (fresh) return { id: fresh.id, existing: null as null | typeof existingRow };

    // B23: the same key twice returns the existing order and its outcome —
    // `redeemInvitation`'s shape, not an error. A double-tap on a slow form
    // must not buy twice, and telling the person "that failed" when it did not
    // is how they press it a third time.
    const rows = await tx
      // The RESUME reads the TERMS, not only the outcome. A retry runs the rest
      // of this function again, and running it on the REQUEST's numbers while the
      // row keeps what was agreed at birth is how the ledger comes to hold an
      // amount its own order contradicts: same form, first submit dies after the
      // verdict, the person edits the tokens field and taps again.
      .select({
        id: orders.id,
        status: orders.status,
        tokens: orders.tokens,
        pricePerTokenMinor: orders.pricePerTokenMinor,
        currency: orders.currency,
        verdictId: orders.verdictId,
      })
      .from(orders)
      .where(
        and(
          eq(orders.tenantId, standing.tenantId),
          eq(orders.participationId, standing.participationId),
          eq(orders.offeringId, offering.id),
          eq(orders.clientRef, input.clientRef),
        ),
      )
      .limit(1);
    const existingRow = rows[0];
    if (!existingRow) throw new InvalidRequestError("conflicting order could not be read back");
    return { id: existingRow.id, existing: existingRow };
  });

  // A KEY MEANS ONE SET OF TERMS. Reusing it with different ones is a misused
  // key, not a merge — there is no answer to "which tokens did they mean" that
  // is not a guess, and both guesses write a number nobody agreed to. Typed, so
  // the surface can say so rather than report a fault.
  if (birth.existing && birth.existing.tokens !== tokens) {
    throw new OrderTermsMismatchError(birth.id, birth.existing.tokens, tokens);
  }

  // FROM THE ROW ON A RESUME, NEVER THE OFFERING. The offering's price may have
  // moved since; the row exists precisely to record what was agreed, and a
  // resumed posting settles the original bargain rather than today's.
  const consideration = birth.existing
    ? multiplyMoney(
        moneyFromMinorUnits(birth.existing.pricePerTokenMinor, birth.existing.currency),
        tokens,
      )
    : multiplyMoney(unitPrice, tokens);

  // A RETURNED ORDER IS FINISHED, NOT UNFINISHED (addendum 4, #3): a repeated
  // key after a person's refusal returned it heals nothing, posts nothing and
  // records nothing — `recordDecided` knows no `returned`, and a lost decided
  // event would come back under the word for an outcome that never happened.
  if (birth.existing && birth.existing.status === "returned") {
    return { orderId: birth.id, status: "returned", reasons: [], deduplicated: true, chainRaise: null };
  }
  if (birth.existing && birth.existing.status !== "submitted") {
    /*
     * TERMINAL, AND POSSIBLY UNFINISHED — so this heals rather than merely
     * reporting (the #58 precedent).
     *
     * `post` and `recordEvent` come AFTER the transition, in their own
     * transactions, so a crash between any two of them leaves a decided order
     * whose money or whose audit line never landed. This function's docblock
     * promises that state is "completable by retry", and returning here without
     * re-firing them made that promise false: the double-tap that reaches this
     * branch IS the retry meant to complete it.
     *
     * Both are idempotent on their references, so the common case — everything
     * already landed — costs two no-op round trips and writes nothing.
     */
    // Accepted, refused or unfilled: `submitted` and `returned` are both decided above.
    const healed = birth.existing.status as Exclude<SubmitOrderResult["status"], "returned">;
    let healedRaise: ChainRaiseOutcome | null = null;
    if (healed === "accepted") {
      await postConsideration(standing, offering.id, birth.id, consideration);
      // THE RAISE JOINS THE HEAL SET (architect rider on #119).
      //
      // Same argument as the posting directly above, and it is the path's own
      // doctrine rather than an extra: `submitOrder` promises a decided order is
      // "completable by retry", and the chain work is part of what a crash can
      // leave undone. A first call that died between accepting and raising left
      // an accepted order with no job; the double-tap that reaches this branch
      // IS the retry meant to complete it.
      //
      // NOT THE AUTO-RAISE RULING 18 BARRED. That barred a TRIGGER firing off
      // tokenize-completion, with no client and no key. This is B23's
      // established heal on an idempotent key, fired by the same client retry
      // that re-fires the posting.
      //
      // Safe because both commands converge by construction — `provisionInvestorAccount`
      // on the participation, `settle` on the order reference (C7, C32) — which
      // is the same property that lets the posting above re-fire. The common
      // case, everything already landed, costs two no-op round trips.
      // THE ORDER'S OWN VERDICT RIDES THE RE-RAISE (chain chore 1, R-10), read
      // back from the row the order names — its letter included, never assumed
      // from the order's status. An accepted order always names one
      // (`orders_verdict_iff_decided`), so a missing one is a defect, and loud.
      const healedVerdict = birth.existing.verdictId
        ? await readVerdict(standing.tenantId, birth.existing.verdictId)
        : null;
      if (!healedVerdict) {
        throw new Error(`accepted order ${birth.id} names no readable verdict — the settle intent cannot carry one`);
      }
      // AND THE REFERRAL RIDES THE HEAL (SPEC-0005 W1): the row the first pass
      // wrote is read back — written now only if that pass died before it — so
      // a retry never hands the gateway the INVEST verdict a person was meant
      // to replace.
      const healedReferral = await referralFor(standing, offering, birth.id, healedVerdict.id, input.userId);
      healedRaise = await raiseChainWork(
        standing,
        offering.assetId,
        offering.legalEntityId,
        birth.id,
        tokens,
        healedReferral.outcome === "cleared" ? { verdictId: healedVerdict.id, allowed: healedVerdict.allowed } : null,
      );
    }
    await recordDecided({
      tenantId: standing.tenantId,
      orderId: birth.id,
      offeringId: offering.id,
      status: healed,
      tokens,
      consideration,
      verdictId: birth.existing.verdictId,
      actorUserId: input.userId,
      // NULL on a healed event, and honest rather than lossy: the verdict named
      // above is the authority on why, and re-deriving reasons here would mean
      // `platform` reading `compliance`'s table (iron rule 5).
      reasons: null,
    });
    // `null` only when the healed order is not accepted — there is no raise to
    // make for a refused or unfilled order, and saying `null` is honest where an
    // empty outcome would read as "raised, nothing happened".
    return {
      orderId: birth.id,
      status: healed,
      reasons: [],
      deduplicated: true,
      chainRaise: healedRaise,
    };
  }

  // 3 — evaluate. Pure, and given the pinned definition, never a live lookup.
  const definitions = await resolveDefinitions(standing.tenantId, [offering.rulesetVersion]);
  const definition = definitions.get(offering.rulesetVersion);
  if (!definition) throw new OfferingNotOpenError(offering.id);

  const outcome = evaluate({
    action: "INVEST",
    subject: {
      investorCategory: standing.investorCategory,
      jurisdiction: standing.jurisdiction,
      verifiedAt: standing.verifiedAt,
    },
    amount: consideration,
    definition,
    rulesetVersion: offering.rulesetVersion,
  });

  // 4 — the verdict, BEFORE any order state moves (B17). A crash here leaves a
  // judgment nobody acted on, which is inert; the reverse leaves an order
  // nobody can account for.
  //
  // A COUPLING TO NAME BEFORE IT CAN BITE. On a resume this call DEDUPES to the
  // original verdict, while `outcome` above was recomputed from scratch. Today
  // they cannot disagree: there is no decision-reversal mechanism, no
  // verification expiry, definitions are pinned and immutable (ADR-0016), and
  // the terms are now taken from the row rather than the request. Remove any one
  // of those and they can — and the transition would then stamp a verdict that
  // does not explain the outcome beside it, which is the one thing a verdict
  // exists to do. Whoever lands decision-reversal or verification lapse owns
  // this line; ADR-0009 carries the obligation so it is inherited rather than
  // rediscovered.
  const { verdictId } = await recordVerdict({
    tenantId: standing.tenantId,
    subjectId: input.userId,
    action: "INVEST",
    allowed: outcome.allowed,
    reasons: outcome.reasons,
    rulesetVersion: outcome.rulesetVersion,
    context: {
      offeringId: offering.id,
      tokens: tokens.toString(),
      amountMinor: consideration.amount.toString(),
      currency: consideration.currency,
      investorCategory: standing.investorCategory,
      jurisdiction: standing.jurisdiction,
      verifiedAt: standing.verifiedAt.toISOString(),
    },
    reference: `order.evaluated:${birth.id}`,
  });

  // 5 — the transition. The lock is the invariant; the arithmetic is only its
  // arithmetic (`publishOffering`'s words, one level down: that locks an asset
  // and sums offerings, this locks an offering and sums accepted orders).
  const status = await withTenant(standing.tenantId, async (tx) => {
    if (!outcome.allowed) {
      await tx
        .update(orders)
        .set({ status: "refused", verdictId, decidedAt: new Date() })
        .where(eq(orders.id, birth.id));
      return "refused" as const;
    }

    const locked = await tx
      .select({ tokensOffered: offerings.tokensOffered, status: offerings.status })
      .from(offerings)
      .where(eq(offerings.id, offering.id))
      .for("update")
      .limit(1);

    const current = locked[0];
    if (!current || current.status !== "live") throw new OfferingNotOpenError(offering.id);

    const takenRows = await tx
      .select({ total: sql<string>`coalesce(sum(${orders.tokens}), 0)` })
      .from(orders)
      .where(and(eq(orders.offeringId, offering.id), eq(orders.status, "accepted")));

    const taken = BigInt(takenRows[0]?.total ?? "0");
    const fits = taken + tokens <= current.tokensOffered;

    await tx
      .update(orders)
      .set({ status: fits ? "accepted" : "unfilled", verdictId, decidedAt: new Date() })
      .where(eq(orders.id, birth.id));

    return fits ? ("accepted" as const) : ("unfilled" as const);
  });

  // 6 — money moves only for an accepted order.
  let chainRaise: ChainRaiseOutcome | null = null;
  if (status === "accepted") {
    await postConsideration(standing, offering.id, birth.id, consideration);
    // THE REQUIREMENT SPEAKS (SPEC-0005 W1), after the acceptance and before
    // the raise: one referral row per evaluation, cleared or referred.
    const referral = await referralFor(standing, offering, birth.id, verdictId, input.userId);
    chainRaise = await raiseChainWork(
      standing,
      offering.assetId,
      offering.legalEntityId,
      birth.id,
      tokens,
      // CLEARED: the verdict just recorded rides, with the letter the engine
      // gave it (chain chore 1, R-10). REFERRED: none — the settlement is born
      // without one, and the first it carries is a person's.
      referral.outcome === "cleared" ? { verdictId, allowed: outcome.allowed } : null,
    );
  }

  // 7 — the event, last, and idempotent like everything else on this path.
  await recordDecided({
    tenantId: standing.tenantId,
    orderId: birth.id,
    offeringId: offering.id,
    status,
    tokens,
    consideration,
    verdictId,
    actorUserId: input.userId,
    reasons: outcome.reasons,
  });

  return { orderId: birth.id, status, reasons: outcome.reasons, deduplicated: false, chainRaise };
}

/* ------------------------------------------------------------------ */
/* SPEC-0003 step 6 — reads for the two audit surfaces                 */
/* ------------------------------------------------------------------ */

/**
 * THE SAMPLE'S PICK (SPEC-0005 R2a, stop 3; the reading's F8, addendum 1, E): an order is in a one-in-N sample when the
 * last eight hex digits of its id, read as an unsigned whole number, divide by N. Order ids are random v4 uuids
 * (`gen_random_uuid`), so the pick is even; it is a function of the id alone, so a heal picks as the first pass did,
 * and nothing reads it again — the report reads the row's grounds, never this.
 */
export function sampled(orderId: string, n: number): boolean {
  const tail = orderId.replaceAll("-", "").slice(-8);
  if (!/^[0-9a-f]{8}$/i.test(tail)) throw new Error(`sampled: ${orderId} is not an order's id`);
  if (!Number.isSafeInteger(n) || n < 2) throw new Error(`sampled: one in ${n} is not a sample`);
  return Number.parseInt(tail, 16) % n === 0;
}

/**
 * WHAT THE POLICY IN FORCE MAKES OF ONE ACCEPTED ORDER (R2a, stop 3) — pure, given the facts that held at acceptance:
 * *every* refers it (`every`); the *offering* decides by its own requirement (`offering`, or nothing); the policy's
 * grounds — and under the *agent*, level 3, the same grounds refer as at level 2 — refer it by every ticked ground that
 * held, in `REFERRAL_GROUNDS`' order: a first-time counterparty; more units than the threshold (equal is not above);
 * the sample's pick; an open finding on the asset. Nothing held is cleared. AT LEVEL 3 THE AGENT DECIDES WHAT THE
 * CONDITIONS REFER (R2b): first, by the rules' letter, and what it leaves goes to a mediator (`decideAsAgent`) — this
 * function says only what is referred, at either level, and nothing here changes with it.
 *
 * THE ISSUER'S REQUIREMENT IS A FLOOR AT EVERY LEVEL (the founder's ruling at R2a's walk, 8 November — addendum 2, A):
 * the issuer carries the responsibility (D-1), so an offering published with a mediator required refers every
 * subscription on it whatever the dial says. Under the grounds and the agent, such an order's causes are the floor
 * first — `offering`, in `CAUSE_ORDER`'s order — then every ticked ground that held; on an offering that requires none,
 * the grounds alone. The dial adds review; it never takes it away — so a case the floor referred, alone or beside a
 * condition, is a PERSON'S at every level, level 3 included: the agent leaves it (`floor`; R2b's addendum 3, A). The
 * floor refers here; who may decide what it referred is `decideAsAgent`'s to say.
 */
export function referralCauses(
  policy: AssetReferral,
  facts: { mediatorRequired: boolean; orderId: string; tokens: bigint; firstTime: boolean; openFinding: boolean },
): ReferralCause[] {
  if (policy.setting === "every") return ["every"];
  if (policy.setting === "offering") return facts.mediatorRequired ? ["offering"] : [];
  const held = policy.grounds.filter((ground) => {
    if (ground === "first-time") return facts.firstTime;
    if (ground === "threshold") return policy.threshold !== null && facts.tokens > policy.threshold;
    if (ground === "sample") return policy.sample !== null && sampled(facts.orderId, policy.sample);
    return facts.openFinding;
  });
  return facts.mediatorRequired ? ["offering", ...held] : held;
}

/** A row's grounds as the type knows them — the CHECK admits nothing else, so anything else is a broken row, and loud. */
function referralCausesOf(stored: readonly string[]): ReferralCause[] {
  const known: readonly string[] = ["every", "offering", ...REFERRAL_GROUNDS];
  for (const ground of stored) if (!known.includes(ground)) throw new Error(`a referral records a ground nobody declared: ${ground}`);
  return stored as ReferralCause[];
}

/**
 * WHAT REFERRED A CASE, AS ITS ROW RECORDS IT — one reading for the report and the agent (R2b's addendum 3, A): the
 * row's own grounds; a row from before R2a records none and names no version, so it reads as v1 says from its outcome —
 * the offering's requirement referred it, or nothing held.
 */
function causesOfRow(row: { policyVersion: number | null; outcome: string; grounds: readonly string[] }): ReferralCause[] {
  if (row.policyVersion === null) return row.outcome === "referred" ? ["offering"] : [];
  return referralCausesOf(row.grounds);
}

/**
 * THE REQUIREMENT AT ACCEPTANCE — SPEC-0005 W1 (the brief's decisions; §10 as amended by erratum 0.2.7) — AND SINCE
 * R2a THE ASSET'S REFERRAL POLICY (stop 3; addendum 1, B, E).
 *
 * The policy in force decides: *every* subscription to a person refers the order; *the offering decides* — W1's, every
 * asset's v1 — refers it when the offering it was placed under requires a mediator, and clears it otherwise (an
 * offering published before W1 states no requirement and clears); *the policy's grounds* refer it when any ticked
 * ground held — and, the issuer's requirement a floor at every level, whenever its offering requires a mediator
 * (`referralCauses`; addendum 2, A). The row records what held and the version — `policy_asset_id` the offering's own
 * asset, never another's (the reading's F9: the key proves the version exists, this proves whose it is). One row per
 * evaluation, keyed on the ORDER: the gateway births the settlement minutes after this speaks, so the row cannot name
 * it, and the queue resolves order → settlement as it already does.
 *
 * AS AT THE ORDER'S ACCEPTANCE (the reading's F5): the version in force is the highest recorded at or before the
 * order's `decided_at`; a finding is open by its latest row at or before it; an earlier order counts against
 * *first-time* only if it was decided by then. Each is asked in SQL against the order's own row, at the database's
 * precision, inside this one transaction — so a heal that writes the row late says what the first pass would have.
 * `decided_at` is the app's clock and a version's `created_at` the database's, as everywhere the house compares the
 * two: within their skew the edge is either side.
 *
 * IDEMPOTENT ON THE ORDER. The row that stands is the answer: the heal reads it back, and evaluates and writes only
 * where the first pass died before it did — so one order is evaluated once, whatever retries follow. What the row
 * says is the authority for the raise: cleared, the order's verdict rides; referred, none.
 *
 * A referral is recorded on the order's stream (`SettlementReferred`, with what held and the version), keyed so the
 * heal adds none. A cleared one is not an event: the order's own `OrderAccepted` already says everything a cleared
 * order did.
 */
async function referralFor(
  standing: ParticipantStanding,
  offering: { id: string; assetId: string; mediatorRequired: boolean; mediatorRequirementReason: string | null },
  orderId: string,
  verdictId: string,
  actorUserId: string,
): Promise<{ id: string; outcome: "cleared" | "referred" }> {
  const row = await withTenant(standing.tenantId, async (tx) => {
    const columns = { id: referrals.id, outcome: referrals.outcome, grounds: referrals.grounds, policyVersion: referrals.policyVersion };
    // ONE REFERRAL PER ORDER: the row that stands is the answer, never evaluated again.
    const [stood] = await tx.select(columns).from(referrals).where(eq(referrals.orderId, orderId)).limit(1);
    if (stood) return stood;

    // THE VERSION IN FORCE AT ACCEPTANCE — and before its first row was written, its first row: 0064 wrote v1 for
    // every asset that existed, after the orders those assets already held, and v1 is the policy an asset has had
    // since its first day (W4's addendum 1, A).
    const versions = await tx.execute(sql`
      select p.version, p.referral, p.referral_grounds, p.referral_threshold::text as threshold, p.referral_sample
        from asset_policies p, orders me
       where me.id = ${orderId}::uuid and p.asset_id = ${offering.assetId}::uuid
       order by (p.created_at <= me.decided_at) desc,
                case when p.created_at <= me.decided_at then p.version else -p.version end desc
       limit 1`);
    const inForce = versions.rows[0] as
      | { version: number; referral: ReferralSetting; referral_grounds: string[]; threshold: string | null; referral_sample: number | null }
      | undefined;
    if (!inForce) throw new AssetPolicyMissing(offering.assetId);
    const policy = referralOfRow({
      referral: inForce.referral,
      referralGrounds: inForce.referral_grounds,
      referralThreshold: inForce.threshold === null ? null : BigInt(inForce.threshold),
      referralSample: inForce.referral_sample,
    });

    const [order] = await tx.select({ tokens: orders.tokens, decidedAt: orders.decidedAt }).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order || order.decidedAt === null) throw new Error(`order ${orderId} is not decided — a referral is evaluated at acceptance`);

    // EACH FACT ASKED ONLY WHERE ITS GROUND IS TICKED — nothing is read on the order's path that the policy does not use.
    // FIRST-TIME: no other order by this participation on an offering of this asset, accepted or returned, created
    // before this one (then by id) and decided by the time this one was — a refused or unfilled one does not count.
    const firstTime = policy.grounds.includes("first-time")
      ? ((
          await tx.execute(sql`
            select not exists (
              select 1 from orders o join offerings f on f.id = o.offering_id, orders me
               where me.id = ${orderId}::uuid and f.asset_id = ${offering.assetId}::uuid
                 and o.participation_id = me.participation_id and o.id <> me.id
                 and o.status in ('accepted', 'returned') and o.decided_at <= me.decided_at
                 and (o.created_at, o.id) < (me.created_at, me.id)
            ) as first`)
        ).rows[0] as { first: boolean }).first
      : false;
    // AN OPEN FINDING (addendum 1, B): a finding an auditor recorded on the asset, its latest row at or before the
    // acceptance `open` — recorded and not explained or closed, or re-opened. The latest by clock, then id (`latestOf`).
    const openFinding = policy.grounds.includes("exception")
      ? ((
          await tx.execute(sql`
            select exists (
              select 1 from (
                select distinct on (x.key) x.status
                  from exceptions x, orders me
                 where me.id = ${orderId}::uuid and x.asset_id = ${offering.assetId}::uuid and x.kind = 'finding'
                   and x.created_at <= me.decided_at
                 order by x.key, x.created_at desc, x.id desc
              ) latest
               where latest.status = 'open'
            ) as open`)
        ).rows[0] as { open: boolean }).open
      : false;

    const grounds = referralCauses(policy, { mediatorRequired: offering.mediatorRequired, orderId, tokens: order.tokens, firstTime, openFinding });
    const [written] = await tx
      .insert(referrals)
      .values({
        tenantId: standing.tenantId,
        orderId,
        offeringId: offering.id,
        outcome: grounds.length > 0 ? "referred" : "cleared",
        // WHAT IT READ: the switch, the reason (null before W1) and the order's verdict — today's shape (stop 3).
        detail: {
          mediatorRequired: offering.mediatorRequired,
          mediatorRequirementReason: offering.mediatorRequirementReason,
          verdictId,
        },
        // R2a: WHAT HELD, AND THE VERSION — the offering's own asset's.
        grounds,
        policyAssetId: offering.assetId,
        policyVersion: inForce.version,
      })
      .onConflictDoNothing({ target: [referrals.tenantId, referrals.orderId] })
      .returning(columns);
    if (written) return written;
    // A RACE LOST TO THE OTHER PASS: its row is the answer.
    const [read] = await tx.select(columns).from(referrals).where(eq(referrals.orderId, orderId)).limit(1);
    if (!read) throw new Error(`order ${orderId}'s referral neither wrote nor reads back`);
    return read;
  });
  if (row.outcome === "referred") {
    await recordEvent({
      tenantId: standing.tenantId,
      stream: `order:${orderId}`,
      type: "SettlementReferred",
      payload: {
        orderId,
        offeringId: offering.id,
        referralId: row.id,
        reason: offering.mediatorRequirementReason,
        // R2a (stop 3): what held and the version it was judged under — empty and null for a row from before R2a.
        grounds: row.grounds,
        policyVersion: row.policyVersion,
      },
      actorUserId,
      reference: `order.referred:${orderId}`,
    });
  }
  return { id: row.id, outcome: row.outcome };
}

/**
 * THE CHAIN WORK AN ACCEPTED ORDER RAISES — SPEC-0004 C7 and C32.
 *
 * # The timing is the criterion
 *
 * C7 places the investor's confidential account at the FIRST ACCEPTED ORDER for
 * a participation — not at invitation, not at verification. Those two are
 * chain-silent by design, and the founder checkpoint checks subscan to prove it.
 * This is the earliest moment the account is actually needed, and provisioning
 * before it would put a key on chain for someone who may never buy.
 *
 * "First" needs no flag: `provisionInvestorAccount` is idempotent on the
 * participation, so every subsequent accepted order converges on the job the
 * first one raised.
 *
 * # Refusals here are not order failures
 *
 * The order is already accepted, the money already posted. A settlement that
 * cannot be raised yet — because the asset's chain half is not complete
 * (`AssetNotOnChain`) — leaves the order exactly as it is, and C32's idempotency
 * makes a later re-raise converge on one settlement rather than a second. So a
 * refusal is logged as a decision and not as a fault, which is `logRefusal`'s
 * whole reason to exist.
 *
 * A FAULT IS ALSO NOT AN ORDER FAILURE. If the seam throws — the database is
 * unreachable, say — this must not unwind an accepted order that has already
 * moved money. It is reported and swallowed, deliberately, because the chain
 * half is reconcilable afterwards and the ledger posting is not.
 *
 * # Known gap, recorded rather than papered over
 *
 * The enqueue is NOT in the same transaction as the acceptance — `submitOrder`
 * commits the transition, posts, and then raises, each in its own transaction.
 * A crash in between leaves an accepted order with no chain work queued.
 *
 * THE WINDOW IS CRASH-PLUS-NEVER-RETRIED, and no wider (architect rider on
 * #119). A client retry on the same idempotent key lands on the heal branch
 * above, which now re-raises exactly as it re-fires the posting — so any crash
 * followed by a retry closes itself. What remains is an order accepted once,
 * crashed on, and never submitted again.
 *
 * No auto-raise trigger is built for that remainder (ruling 18). The recovery
 * vehicle is an operator re-raise, and the trigger for building one is the first
 * accepted order observed without a settlement after its asset's burst
 * completed.
 */
async function raiseChainWork(
  standing: ParticipantStanding,
  assetId: string,
  legalEntityId: string,
  orderId: string,
  tokens: bigint,
  /**
   * The verdict that accepted the order — its id and its letter (chain chore 1,
   * R-10). It rides the settle intent to the gateway, which writes it on the
   * settlement as the row is born, FK-checked; the interpreter later raises the
   * mediator's affirmation against it once both parties have affirmed.
   *
   * NULL FOR A REFERRED ORDER (SPEC-0005 W1): the intent then carries no
   * verdict, and the settlement is born without one.
   *
   * ALWAYS ALLOWING WHERE IT RIDES: this runs for an accepted order alone, so
   * the letter mapped below is `approved`. The seam now refuses a `rejected`
   * one (`RefusingVerdict`, chain chore 4, R-14), and the gateway too — what a
   * caller might one day pass is refused at both doors, not trusted here.
   */
  verdict: { verdictId: string; allowed: boolean } | null,
): Promise<ChainRaiseOutcome> {
  const seam = new ChainSeam();
  try {
    const provisioned = await seam.provisionInvestorAccount({
      tenantId: standing.tenantId,
      participationId: standing.participationId,
    });
    const raised = await seam.settle(
      { tenantId: standing.tenantId, orderId },
      {
        assetId,
        legalEntityId,
        legs: [{ participationId: standing.participationId, tokens }],
        // NAMED, NEVER A BARE BOOLEAN (ruling 26): the letter the verdict holds.
        ...(verdict ? { verdict: { verdictId: verdict.verdictId, outcome: verdict.allowed ? "approved" : "rejected" } as const } : {}),
      },
    );
    return {
      investorAccount: isRefusal(provisioned) ? provisioned.code : "queued",
      settlement: isRefusal(raised) ? raised.code : "queued",
    };
  } catch (cause) {
    // The order is accepted and the money is posted. Neither is unwound for a
    // chain-side fault; the caller is told, and reconciliation deals with it.
    return {
      investorAccount: "fault",
      settlement: "fault",
      fault: cause instanceof Error ? cause.name : "unknown",
    };
  }
}

/**
 * How many rows either surface will show.
 *
 * The query asks for one MORE than this, so a truncated list can say so. A list
 * that quietly stops at fifty is a list that lies about what happened, and on an
 * audit surface that is the whole failure: the operator reads "these are the
 * orders" and it is not true.
 */
export const ORDER_PAGE_SIZE = 50;

/**
 * What an order came to, from what the order itself recorded.
 *
 * THROUGH `ledger`, LIKE EVERY OTHER AMOUNT, and this function exists because
 * the three readers below did it inline first — `row.tokens *
 * row.pricePerTokenMinor`, three times, in `platform`. Iron rule 1 puts money
 * arithmetic in `ledger`, and `multiplyMoney` was written for Q9's reason
 * specifically: so that a COMPUTED amount cannot route around
 * `assertRepresentable` the way one built by hand does. Three hand-built
 * products routed around it.
 *
 * THE CEILING IS TAMPER EVIDENCE HERE, NOT A GATE, and that distinction is why
 * re-asserting it on a read path is not redundant. These products were already
 * judged at submission, when the order was written — so on the way back out
 * there is nothing left to refuse a person for. What a failure means here is
 * that a stored row no longer multiplies to something this system can represent,
 * which is not a user error at all: it is a row that changed after it was
 * judged, or a column that changed underneath it.
 *
 * A row whose product cannot exist must refuse LOUDLY rather than render
 * politely. Formatting it anyway would put a number on an audit screen that the
 * same module would refuse to parse back — which is the one thing an audit
 * screen must never do.
 */
function considerationOf(row: {
  tokens: bigint;
  pricePerTokenMinor: bigint;
  currency: string;
}): bigint {
  return multiplyMoney(moneyFromMinorUnits(row.pricePerTokenMinor, row.currency), row.tokens)
    .amount;
}

export interface OwnOrder {
  id: string;
  status: "submitted" | "accepted" | "refused" | "unfilled" | "returned";
  tokens: bigint;
  amountMinor: bigint;
  currency: string;
  createdAt: Date;
}

export interface OrderPage<T> {
  rows: T[];
  /** True when more exist than were returned. The surface must say so. */
  truncated: boolean;
}

/**
 * An investor's own orders, at one venue (SPEC-0003 step 6, ruling 1).
 *
 * UNDER `withUser` ALONE, with no tenant context anywhere — `orders_participant_read`
 * is what admits these rows, and it reaches `participations` under the caller's
 * own RLS. Establishing tenant context here would WIDEN the read to the whole
 * tenant, because permissive policies OR (C1, founder ruling 1), and the widening
 * would be invisible: more rows come back and nothing errors.
 *
 * IT RETURNS NO REASON CODES, NO VERDICT AND NO RULESET, and that is the wall
 * this step is built around rather than an omission. What happened to their
 * order is theirs; WHY is the operator's evidence. The banner at submission
 * already told them the outcome — and grounds on this surface would let someone
 * infer why an offering they cannot see was withheld, which is ADR-0013 failing
 * from the inside out.
 *
 * The amount is computed from what the ORDER holds, never from the offering: the
 * offering may have repriced, and this is a record of what was agreed. It is
 * also why the offering's NAME is absent — `offerings_participant_read` requires
 * `status = 'live'`, so a paused offering would render a blank, and these four
 * fields are the four the row can always answer.
 */
export async function listOwnOrders(
  userId: string,
  marketplaceSlug: string,
): Promise<OrderPage<OwnOrder>> {
  const standing = await readParticipantStanding(userId, marketplaceSlug);
  if (!standing) return { rows: [], truncated: false };

  return withUser(userId, async (tx) => {
    const rows = await tx
      .select({
        id: orders.id,
        status: orders.status,
        tokens: orders.tokens,
        pricePerTokenMinor: orders.pricePerTokenMinor,
        currency: orders.currency,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(eq(orders.participationId, standing.participationId))
      .orderBy(desc(orders.createdAt))
      .limit(ORDER_PAGE_SIZE + 1);

    return {
      rows: rows.slice(0, ORDER_PAGE_SIZE).map((row) => ({
        id: row.id,
        status: row.status,
        tokens: row.tokens,
        amountMinor: considerationOf(row),
        currency: row.currency,
        createdAt: row.createdAt,
      })),
      truncated: rows.length > ORDER_PAGE_SIZE,
    };
  });
}

/**
 * ONE OF AN INVESTOR'S HOLDINGS, for the investor (PR 11, item 3; C52).
 *
 * The three facts the line needs and nothing of the chain's: no chain code, no
 * account key, no chain asset id — a server component's props are PUBLISHED
 * in the RSC payload whether or not anything renders them (rule 19), so what
 * is not here cannot cross.
 */
export interface OwnHolding {
  /** The asset's name, the investor's word for it. */
  assetName: string;
  /** The projection's sum — a token count, `bigint` to the page's edge (C26). */
  tokens: bigint;
  /** Rows summed: 0 tokens over some rows is "delivered and returned"; no rows is nothing. */
  eventCount: number;
}

/**
 * An investor's holdings at one venue — the projection's derived sum by the
 * asset's NAME (PR 11, item 3).
 *
 * COMPOSED HERE, WHERE BOTH HALVES ARE LEGAL — `listIngestedForRefusal`'s
 * shape. The sum is the chain seam's (`holdingsFor`, C19: derived, never
 * stored) and it carries the domain asset's id; the name is in `assets`,
 * this module's table, which the seam may not read (module rule 2). Keyed on
 * that id, never on the tenant: a tenant with two tokenized assets would
 * otherwise hand one asset the other's name (rule 16 — the test plants two).
 *
 * THE NAME IS READ UNDER TENANT CONTEXT, SCOPED TO THE IDS THE SEAM RETURNED
 * — the page's own precedent for `settlementStatesFor`: the ids come from
 * this participation's holdings, so the read cannot widen. `withUser` alone
 * would reach `assets` only through `assets_participant_read`, which admits
 * an asset while an offering references it — and a holding does not end when
 * its offering is paused.
 *
 * The chain code is deliberately not here: it is the operator's identifier
 * (the operator's On chain card names it) and the investor's page names the asset as
 * the offering did. Every name resolves — `chain_assets` carries a same-tenant
 * FK to `assets` — and a position without one is a halt, not a blank.
 */
export async function listOwnHoldings(
  userId: string,
  marketplaceSlug: string,
): Promise<readonly OwnHolding[]> {
  const standing = await readParticipantStanding(userId, marketplaceSlug);
  if (!standing) return [];

  const holdings = await new ChainSeam().holdingsFor({
    tenantId: standing.tenantId,
    participationId: standing.participationId,
  });
  if (holdings.positions.length === 0) return [];

  const ids = [...new Set(holdings.positions.map((p) => p.assetId))];
  const names = await withTenant(standing.tenantId, (tx) =>
    tx.select({ id: assets.id, name: assets.name }).from(assets).where(inArray(assets.id, ids)),
  );
  const nameOf = new Map(names.map((n) => [n.id, n.name] as const));

  return holdings.positions
    .map((p): OwnHolding => {
      const assetName = nameOf.get(p.assetId);
      if (assetName === undefined) {
        throw new Error(`holding in asset ${p.assetId} has no assets row in tenant ${standing.tenantId}`);
      }
      return { assetName, tokens: p.tokens, eventCount: p.eventCount };
    })
    .sort((a, b) => a.assetName.localeCompare(b.assetName));
}

export interface OperatorOrder extends OwnOrder {
  verdictId: string | null;
  decidedAt: Date | null;
  investorEmail: string;
}

/**
 * HOW MANY ORDERS AN ASSET HAS, across all its offerings (desk chore 5, §3.7):
 * the Orders tab's label. One `count(*)` over the asset's orders under the
 * tenant — not the list's cap: an asset with 73 orders says 73 while its list
 * shows each offering's first page and says it was cut.
 *
 * THE TENANT IS THE DESK'S, as `listOrdersForOffering`'s is: the caller
 * passes the tenant `resolveDesk` bound, never one a request carried. The
 * asset is the JOIN's condition, not a filter applied after: a sibling
 * asset's orders in the same tenant are rows under this context and must not
 * be counted, and another operator's are not rows here at all (the policy).
 * Every status counts — the tab lists every status.
 */
export async function countOrdersForAsset(tenantId: string, assetId: string): Promise<number> {
  const tenant = parse(z.string().uuid(), tenantId);
  const asset = parse(z.string().uuid(), assetId);
  const [row] = await withTenant(tenant, (tx) =>
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(orders)
      .innerJoin(offerings, and(eq(offerings.tenantId, orders.tenantId), eq(offerings.id, orders.offeringId)))
      .where(and(eq(orders.tenantId, tenant), eq(offerings.assetId, asset))),
  );
  return row?.n ?? 0;
}

/**
 * EVERY ORDER ID OF AN ASSET, across all its offerings (SPEC-0005 desk chore
 * 7; addendum 1, A7): what the On chain card and the evidence page hand the
 * chain seam for the asset's settlements — ids only, NEVER CUT. The chain
 * panel was fed the Orders tab's pages, each offering's newest fifty, so an
 * asset past fifty orders on an offering had its oldest settlements silently
 * missing from the panel; the card turns them into a count, which a page may
 * not shorten. The Orders tab keeps its page and says its cut.
 *
 * THE TENANT IS THE DESK'S, as `countOrdersForAsset`'s is, and the asset is
 * the JOIN's condition: a sibling asset's orders in the same tenant are rows
 * under this context and must not be read (the test plants one first); another
 * operator's are not rows here at all (the policy). Oldest first, then by id.
 */
export async function listOrderIdsForAsset(tenantId: string, assetId: string): Promise<string[]> {
  const tenant = parse(z.string().uuid(), tenantId);
  const asset = parse(z.string().uuid(), assetId);
  const rows = await withTenant(tenant, (tx) =>
    tx
      .select({ id: orders.id })
      .from(orders)
      .innerJoin(offerings, and(eq(offerings.tenantId, orders.tenantId), eq(offerings.id, orders.offeringId)))
      .where(and(eq(orders.tenantId, tenant), eq(offerings.assetId, asset)))
      .orderBy(asc(orders.createdAt), asc(orders.id)),
  );
  return rows.map((row) => row.id);
}

/**
 * One offering's orders, for its operator (SPEC-0003 step 6).
 *
 * THE TENANT IS THE DESK'S, PROVEN BEFORE THIS RUNS (desk chore 1). The caller
 * passes the tenant `resolveDesk` bound from the URL's slug against the
 * person's own standing, and admitted by `admitIssuerOrAdmin` — never a tenant
 * id the request carried. The offering id in the URL is a lookup key with no
 * authority: an id belonging to another tenant simply reads empty under
 * `orders_tenant_isolation`, and the caller has already refused it, because
 * `readOffering` under the same desk found nothing.
 */
export async function listOrdersForOffering(
  tenantId: string,
  offeringId: string,
): Promise<OrderPage<OperatorOrder>> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: orders.id,
        status: orders.status,
        tokens: orders.tokens,
        pricePerTokenMinor: orders.pricePerTokenMinor,
        currency: orders.currency,
        createdAt: orders.createdAt,
        verdictId: orders.verdictId,
        decidedAt: orders.decidedAt,
        investorEmail: users.email,
      })
      .from(orders)
      .innerJoin(participations, eq(participations.id, orders.participationId))
      .innerJoin(users, eq(users.id, participations.userId))
      .where(and(eq(orders.tenantId, tenantId), eq(orders.offeringId, offeringId)))
      .orderBy(desc(orders.createdAt))
      .limit(ORDER_PAGE_SIZE + 1);

    return {
      rows: rows.slice(0, ORDER_PAGE_SIZE).map((row) => ({
        id: row.id,
        status: row.status,
        tokens: row.tokens,
        amountMinor: considerationOf(row),
        currency: row.currency,
        createdAt: row.createdAt,
        verdictId: row.verdictId,
        decidedAt: row.decidedAt,
        investorEmail: row.investorEmail,
      })),
      truncated: rows.length > ORDER_PAGE_SIZE,
    };
  });
}

export interface OrderDetail extends OperatorOrder {
  offeringId: string;
  offeringName: string;
}

/**
 * One order and the offering it belongs to. Null when it is not this tenant's.
 * The tenant is the desk's, as `listOrdersForOffering`'s is (desk chore 1).
 */
export async function readOrderForOperator(
  tenantId: string,
  orderId: string,
): Promise<OrderDetail | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: orders.id,
        status: orders.status,
        tokens: orders.tokens,
        pricePerTokenMinor: orders.pricePerTokenMinor,
        currency: orders.currency,
        createdAt: orders.createdAt,
        verdictId: orders.verdictId,
        decidedAt: orders.decidedAt,
        investorEmail: users.email,
        offeringId: orders.offeringId,
        offeringName: offerings.name,
      })
      .from(orders)
      .innerJoin(participations, eq(participations.id, orders.participationId))
      .innerJoin(users, eq(users.id, participations.userId))
      .innerJoin(offerings, eq(offerings.id, orders.offeringId))
      .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      ...row,
      amountMinor: considerationOf(row),
    };
  });
}

/* ------------------------------------------------------------------ */
/* R2 — the settlement refusal                                         */
/* ------------------------------------------------------------------ */

/** What a caller learns about one refusal attempt. */
export interface SettlementRefusalResult {
  readonly settlementId: string;
  readonly verdictId: string;
  readonly jobId: string | null;
  /** Machine-readable reason codes, in the order they were determined. */
  readonly reasons: readonly string[];
  /**
   * True when this refusal converged on one already recorded — ruling 31.
   *
   * The queue does not empty when an operator clicks: the row leaves it only
   * when the runner writes `verdict_id`, on the chain's say-so, under ruling
   * 25's gate. The listing marks settlements whose refusal is already recorded
   * and withdraws their form, which closes most of that window — but a form
   * painted in another tab BEFORE the first click landed is stale and no mark
   * can reach it. This flag is what lets that one submission say "already
   * recorded" rather than repeat a success line.
   */
  readonly deduplicated: boolean;
}

/**
 * An ingested settlement with what WE have already decided about it.
 *
 * Two truths, each shown as itself: the chain's — no verdict linked, so it is
 * still awaiting one — and ours, that a refusal is recorded and waiting to be
 * signed. Neither is a status column and neither is invented; `refusalRecorded`
 * is derived from a verdict row that exists.
 */
export type { IngestDisposition } from "@/modules/chain";

export interface IngestedForRefusal {
  readonly settlement: IngestedSettlementView;
  readonly refusalRecorded: boolean;
}

/**
 * THE SETTLEMENT-TIME VERDICT — ADR-0020's second run, ruling 42(b).
 *
 * # Why this composition is `platform`'s and can be nowhere else
 *
 * It reads `chain` (which settlement, which order) and `compliance` (the
 * ruleset, the engine, the verdict) and joins them. Those two are siblings at
 * rank 2 and cannot import each other; `platform` is the only rank that may
 * read both. The sidecar could not do it if it wanted to — C21 gives the chain
 * role no grant on `verdicts` at all — which is what makes ADR-0020's
 * Decision §2 structural rather than a discipline.
 *
 * # The same engine, judged under the offering's pinned ruleset
 *
 * Not a second policy. `evaluate` is pure and is handed the pinned definition,
 * exactly as the order-time path hands it — so a settlement judged today and
 * the same settlement replayed in five years reach the same answer, which is
 * the whole point of pinning.
 *
 * # It writes whichever letter the rules give
 *
 * `allowed` comes back from the engine and goes into the verdict unchanged. A
 * path that only ever recorded approvals would be a rubber stamp with a rules
 * engine bolted to its side, and the composite FK would happily sign it.
 */
export interface SettlementJudgment {
  readonly verdictId: string;
  readonly settlementId: string;
  readonly allowed: boolean;
  readonly reasons: readonly string[];
  readonly rulesetVersion: string;
  readonly subjectId: string;
  readonly deduplicated: boolean;
}

/** The reference a settlement's judgment is recorded under — one per settlement. */
export function settlementJudgmentReference(settlementId: string): string {
  return `settlement.judged:${settlementId}`;
}

/**
 * Judges a platform settlement at settlement time and records the verdict; the
 * mediate raise is the caller's (the operator's recovery script; W1's referral).
 *
 * Reads under the tenant's own scope; the caller supplies the tenant because
 * establishing one is an authority question and this composition is not the
 * place that answers it (invariant 1).
 */
/**
 * How a settlement-time judgment may meet a settlement that already carries a verdict (chain chore 4).
 *
 * By default it may not: a verdict on the settlement is a judgment made, and the operator's recovery scripts and
 * the referred path both meet only settlements that carry none. `overBirthVerdict` is the cleared case's: born with
 * its order's own INVEST verdict (R-10), which is an order-time judgment, so when a person takes the case the
 * rules' second run is still to make — and the ratchet (I-14) needs it. Exactly the order's own verdict may stand
 * then; any other is a judgment made, and still refuses.
 */
export interface SettlementJudgmentOptions {
  /** The settlement may carry its order's own verdict — a cleared case's birth verdict. */
  readonly overBirthVerdict?: boolean;
}

/** The rules' answer for a platform settlement, unrecorded — what `judgeSettlement` records and the provisional reading prints. */
export interface SettlementEvaluation {
  settlementId: string;
  outcome: { allowed: boolean; reasons: readonly string[] };
  rulesetVersion: string;
  offeringId: string;
  tokens: bigint;
  subjectId: string;
}

/**
 * THE READING, EXTRACTED (R-21; W2 §4.11, addendum 1 ruling 9): the seam's
 * settlement, the two refusals, the order's facts, the pinned definition and
 * `compliance`'s pure `evaluate` — `judgeSettlement`'s reads, in its order,
 * and NOTHING recorded. `judgeSettlement` calls it and then records exactly
 * as before; the case file calls it for the provisional reading, which is
 * recomputed on every view and never a verdict row.
 */
async function evaluateSettlement(tenantId: string, orderId: string, options: SettlementJudgmentOptions = {}): Promise<SettlementEvaluation> {
  // THE SETTLEMENT THROUGH THE SEAM, never through its tables. Iron rule 5:
  // `platform` orchestrates and `chain` decides; a join across that line here
  // would be the boundary quietly gone. The seam answers by ORDER, which is
  // also the right way round — the platform judges an order's settlement, and
  // the order is the thing it owns.
  const settlement = await new ChainSeam().settlementFor({ tenantId, orderId });
  if (!settlement) {
    throw new Error(`order ${orderId} has raised no settlement yet — nothing to judge`);
  }
  if (settlement.origin !== "platform") {
    throw new Error(
      `settlement ${settlement.id} is origin='${settlement.origin}'. A settlement-time verdict ` +
        `names an investor as its subject, and a stranger's settlement has none of ours; it is ` +
        `judged through the operator's queue, where ruling 31 put that decision.`,
    );
  }
  const alreadyJudged = () =>
    new Error(
      `settlement ${settlement.id} already carries verdict ${settlement.verdictId} — a second ` +
        `judgment is not this act's to make`,
    );
  if (settlement.verdictId && !options.overBirthVerdict) throw alreadyJudged();

  // AND THE REST FROM `platform`'s OWN TABLES.
  const facts = await withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        participationId: orders.participationId,
        // THE ORDER'S OWN VERDICT — a cleared case's birth verdict, the one a settlement may carry here (chain chore 4).
        orderVerdictId: orders.verdictId,
        tokens: orders.tokens,
        offeringId: offerings.id,
        rulesetVersion: offerings.rulesetVersion,
        userId: participations.userId,
        investorCategory: participations.investorCategory,
        jurisdiction: participations.jurisdiction,
        // THE PARTICIPATION'S OWN SNAPSHOT, not `kyc_cases`. That table is
        // `compliance`'s and `module-boundaries` caught the reach — correctly.
        // `participations.verified_at` is written when a case is approved, so
        // the fact is already on this side of the line and needed no crossing.
        verifiedAt: participations.verifiedAt,
      })
      .from(orders)
      .innerJoin(
        offerings,
        and(eq(offerings.tenantId, orders.tenantId), eq(offerings.id, orders.offeringId)),
      )
      .innerJoin(
        participations,
        and(
          eq(participations.tenantId, orders.tenantId),
          eq(participations.id, orders.participationId),
        ),
      )
      .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
      .limit(1);
    return rows[0] ?? null;
  });
  if (!facts) throw new Error(`order ${orderId} is not in tenant ${tenantId}`);
  // OVER ITS BIRTH VERDICT ONLY (chain chore 4): the order-time verdict it was born with is no settlement-time
  // judgment, so the second run is still to make; any other verdict on it is one, and stands.
  if (settlement.verdictId && settlement.verdictId !== facts.orderVerdictId) throw alreadyJudged();
  const subjectId = facts.userId;
  if (!subjectId) throw new Error(`the order's participation names no user`);
  if (!facts.rulesetVersion) {
    throw new Error(
      `the offering behind order ${orderId} pins no ruleset version — a settlement-time ` +
        `verdict is ruleset-JUDGED, and 0043 refuses one without a version`,
    );
  }

  // THE PINNED DEFINITION, not a live lookup — the same discipline the
  // order-time path keeps, and the reason a verdict replays identically years
  // later (ADR-0016).
  const definitions = await resolveDefinitions(tenantId, [facts.rulesetVersion]);
  const definition = definitions.get(facts.rulesetVersion);
  if (!definition) {
    throw new Error(`ruleset ${facts.rulesetVersion} does not resolve in tenant ${tenantId}`);
  }

  const outcome = evaluate({
    action: "SETTLE",
    subject: {
      investorCategory: facts.investorCategory,
      jurisdiction: facts.jurisdiction,
      verifiedAt: facts.verifiedAt,
    },
    definition,
    rulesetVersion: facts.rulesetVersion,
  });

  return {
    settlementId: settlement.id,
    outcome,
    rulesetVersion: facts.rulesetVersion,
    offeringId: facts.offeringId,
    tokens: facts.tokens,
    subjectId,
  };
}

export async function judgeSettlement(
  tenantId: string,
  orderId: string,
  options: SettlementJudgmentOptions = {},
): Promise<SettlementJudgment> {
  // THE READING — `evaluateSettlement`, a pure extraction: the same reads in the same order (W2 §4.11).
  const { settlementId, outcome, rulesetVersion, offeringId, tokens, subjectId } = await evaluateSettlement(tenantId, orderId, options);

  const { verdictId, deduplicated } = await recordVerdict({
    tenantId,
    subjectId,
    action: "SETTLE",
    allowed: outcome.allowed,
    reasons: outcome.reasons,
    rulesetVersion,
    context: {
      settlementId,
      orderId,
      offeringId,
      tokens: tokens.toString(),
    },
    reference: settlementJudgmentReference(settlementId),
  });

  // THE ROW IT NAMES, NOT THE EVALUATION IT RAN (F1, the PR 9 review). On a
  // converged run the fresh outcome was never persisted — `recordVerdict`
  // dedups on the reference and compares no content — so the decision this
  // returns comes from V, the verdict every reader of this result acts on: the
  // mediate job it raises, the composite FK that signs against it, the
  // operator's `decision :` line. A second judgment is not this act's to make.
  let decision: { readonly allowed: boolean; readonly reasons: readonly string[] } = outcome;
  if (deduplicated) {
    const stored = await readVerdict(tenantId, verdictId);
    if (!stored) throw new Error(`verdict ${verdictId} converged on but could not be read back`);
    decision = stored;
  }

  return {
    verdictId,
    settlementId,
    allowed: decision.allowed,
    reasons: decision.reasons,
    // THE OFFERING'S PINNED VERSION, which the reading proved non-null.
    // `EvaluationResult.rulesetVersion` is nullable because a GRANT_ carries
    // none, and a settlement-time judgment is never one.
    rulesetVersion,
    subjectId,
    deduplicated,
  };
}

/* ------------------------------------------------------------------ */
/* SPEC-0005 W1 — the act: affirm, refuse, hold                         */
/* ------------------------------------------------------------------ */

/**
 * A hold's reasons — the desk's vocabulary, never the verdict's: a hold is not
 * a verdict (brief 4.1). `HOLD_OTHER` asks for a note.
 */
export const HOLD_REASON_CODES = ["HOLD_AWAITING_DOCUMENTS", "HOLD_AWAITING_COUNTERPARTY", "HOLD_ESCALATED", "HOLD_OTHER"] as const;
export type HoldReasonCode = (typeof HOLD_REASON_CODES)[number];

/**
 * The reasons each act of a PERSON takes: a decision's are `compliance`'s, a hold's the desk's. The agent's two codes
 * (`AGENT_REASON_CODES`) are in no list here (R2b): a person's form never offers them and `decide` refuses them.
 */
export const ACT_REASONS = { affirm: AFFIRM_REASON_CODES, refuse: REFUSE_REASON_CODES, hold: HOLD_REASON_CODES } as const;

/**
 * THE ONE AGENT THAT EXISTS (SPEC-0005 R2b, ruling 3.6) — the fixture's, by name and version, said once: a mirror of
 * the rules, run by a person on the host (`pnpm agent:decide`). It affirms a referred case the settlement-time run
 * allows, refuses one the run refuses, and leaves to a mediator any case a person has touched. The real agent is out of
 * M3 (the charter's §14).
 */
export const AGENT_NAME = "rules-mirror v1";

/**
 * WHO DECIDED (D-8; R2b): a person, by the seat they acted under and themselves, or an agent, by name and version —
 * the verdict's context carries it, and the decision's row and its event say the same.
 */
export type DecisionAuthor = { kind: "person"; seatId: string; userId: string } | { kind: "agent"; agent: string };

/** The reasons that ask for a note — "other", either way. */
const NOTE_REQUIRED: readonly string[] = ["DECISION_OTHER", "HOLD_OTHER"];

/** A hold's length in hours: a day when unsaid, five days at most (the brief's click 4). */
export const HOLD_HOURS = { default: 24, max: 120 } as const;

/**
 * EVERY REFUSAL OF THE ACT, keyed as the page's `?msg=` carries it, with the
 * sentence the page prints — one definition for the act and the page, so the
 * sentence a refusal carries and the one a person reads cannot drift apart.
 * The ratchet's refusal carries its codes; its banner prints this without them,
 * because the case file already shows the second run's codes.
 */
export const DECIDE_REFUSALS = {
  "no-seat": "no mediator seat on this asset",
  unknown: "no such settlement on this asset",
  external: "raised by others — the operator's to refuse",
  party: "you are a party to this settlement",
  decided: "decided already",
  // A CASE FROM BEFORE W1 IS NOT A PERSON'S (chain chore 4; addendum 2, B — R-50): it has no referral. One born
  // with its order's verdict (between chain chore 1 and W1) the engine affirms; one born with none is the
  // operator's recovery, `platform-affirm.mts`. One key, one sentence true of both.
  "before-w1": "before W1 — not a person's: the engine's where it carries a verdict, the operator's recovery where it carries none",
  "not-pending": "no longer pending — nothing is left to decide",
  "carries-verdict": "it carries a verdict already — the key has its answer",
  // A CLEARED CASE IS A PERSON'S TO TAKE (chain chore 4, ruling 9.4) — `cleared` retired — unless the engine's own
  // affirmation is already in flight: its `mediate` live, queued or done (addendum 1, I).
  "engine-mediating": "the engine's affirmation is in flight — too late to take it",
  // "COMPLETE THE DECISION" ON A CASE NOBODY DECIDED (addendum 3, #3).
  "not-decided": "no decision yet — there is nothing to complete",
  ratchet: "the settlement-time verdict refused — affirm is closed; refuse or hold",
  // R2b — THE AGENT'S FOUR (`decideAsAgent`): the dial, a case a person has, a case the rules already have, a case the
  // issuer's requirement referred. The order names the third `cleared`; chain chore 4 retired that key from this map (a
  // cleared case is a PERSON'S to take, ruling 9.4) and pins its absence, so the agent's is `not-referred` — the agent
  // decides referred cases only. The fourth is R2b's addendum 3, A — the founder's ruling at R2a's walk: the issuer has
  // the floor, and the dial adds review and never takes it away; an agent holds no seat, so it is no mediator.
  "not-at-agent": "this asset's referral policy is not at level 3 — no agent decides here",
  touched: "a person has it",
  "not-referred": "cleared by the rules — the engine's to affirm, not the agent's",
  floor: "the issuer requires a mediator on this offering — a person decides",
  reason: "choose a reason from this act's own list",
  note: "a note is required when the reason is other",
  hours: "a hold lasts between 1 and 120 hours",
} as const;
export type DecideRefusalKey = keyof typeof DECIDE_REFUSALS;

/**
 * The act refused, at one gate, in that gate's sentence. Nothing is written
 * before a refusal — save a decided case's own completion, which runs first
 * and whose faults ride here so the caller can say them (no module logs).
 */
export class DecideRefusal extends Error {
  readonly name = "DecideRefusal";
  readonly key: DecideRefusalKey;
  /** What completing a decided case could not do, as caught — empty for every other refusal. */
  readonly faults: readonly unknown[];
  constructor(key: DecideRefusalKey, sentence?: string, faults: readonly unknown[] = []) {
    super(sentence ?? DECIDE_REFUSALS[key]);
    this.key = key;
    this.faults = faults;
  }
}

/** A person's act, as the form posts it — the actor from the session, never the form. */
export interface DecideInput {
  /** The person acting — the session's, never the form's. */
  actorUserId: string;
  act: "affirm" | "refuse" | "hold";
  reasonCode: string;
  note: string;
  /** A hold's length in hours: 24 when absent, at most 120. */
  holdHours?: number;
}

const decideInputSchema = z.object({
  actorUserId: z.string().uuid(),
  act: z.enum(["affirm", "refuse", "hold"]),
  reasonCode: z.string().min(1).max(64),
  note: z.string().max(1000),
  holdHours: z.number().int().optional(),
});

/** What the act wrote: a hold's row, or a decision's verdict, row and mediate job — and what it still owes. */
export interface DecideResult {
  act: DecideInput["act"];
  /** The rules' second run, recorded once under `settlement.judged:<id>` — null for a hold, which judges nothing (addendum 3, #4). */
  settlementVerdictId: string | null;
  holdId: string | null;
  verdictId: string | null;
  decisionId: string | null;
  mediateJobId: string | null;
  /**
   * What the decision still owes, said rather than left to guess (addendum 2):
   * the raise that did not land, the money a refusal did not yet return.
   * "complete the decision" completes either (addendum 3, #3) — as any later
   * act on the case does first — and the case file says so meanwhile.
   */
  owed: { raise: boolean; money: boolean };
  /**
   * WHY, where a fault is the reason: each cause caught while completing the
   * decision, returned rather than swallowed so the caller can log it — no
   * module in this repo logs (`AppliedCaseOutcome.converged`'s rule).
   */
  faults: readonly unknown[];
}

/** A decision as its row records it — what completing it reads, and what its event says. */
interface DecisionRecord {
  id: string;
  verdictId: string;
  act: "affirm" | "refuse";
  reasonCode: string;
  seatId: string | null;
  userId: string | null;
  note: string | null;
  /** Its author's kind and, for an agent, its name (R2b) — what the event's `author` says. */
  authorKind: "person" | "rule_engine" | "agent";
  agent: string | null;
}

/** The columns a `DecisionRecord` is read from — one list, for every reader of a decided case. */
const DECISION_RECORD = {
  id: decisions.id, verdictId: decisions.verdictId, act: decisions.act, reasonCode: decisions.reasonCode,
  seatId: decisions.seatId, userId: decisions.userId, note: decisions.note, authorKind: decisions.authorKind, agent: decisions.agent,
};

/**
 * WHO DECIDED, FROM THE ROW (R2b): a person by their seat and themselves, an agent by its name. A rule engine's row is a
 * kind the table admits and nothing writes; it has no author to name, so it is null, never guessed.
 */
function authorOf(decision: DecisionRecord): DecisionAuthor | null {
  if (decision.authorKind === "agent" && decision.agent !== null) return { kind: "agent", agent: decision.agent };
  if (decision.authorKind === "person" && decision.seatId !== null && decision.userId !== null) {
    return { kind: "person", seatId: decision.seatId, userId: decision.userId };
  }
  return null;
}

/** The order behind a platform settlement, and the person who placed it. */
async function orderBehind(tenantId: string, orderId: string) {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: orders.id,
        offeringId: orders.offeringId,
        participationId: orders.participationId,
        tokens: orders.tokens,
        pricePerTokenMinor: orders.pricePerTokenMinor,
        currency: orders.currency,
        status: orders.status,
        investorUserId: participations.userId,
      })
      .from(orders)
      .innerJoin(participations, and(eq(participations.tenantId, orders.tenantId), eq(participations.id, orders.participationId)))
      .where(eq(orders.id, orderId))
      .limit(1),
  );
  if (!row) throw new Error(`the settlement's order ${orderId} is not in tenant ${tenantId}`);
  return row;
}

/**
 * A PERSON'S ACT ON A REFERRED SETTLEMENT — SPEC-0005 W1: affirm, refuse or
 * hold, under the mediator seat on its asset, with a reason code and a note —
 * and, since chain chore 4 (ruling 9.4), ON A CLEARED ONE: the engine's to
 * affirm unless a person takes it, which these three acts do.
 *
 * (1) THE GATES, each a `DecideRefusal` in the sentence the page prints, and
 * nothing written before one:
 *   - the mediator seat on this asset, read LIVE from `seats` — never trusted
 *     from the desk, which was resolved before this request and may hold a seat
 *     revoked since; its id is what the decision records;
 *   - the settlement found among this asset's own, and the platform's — one
 *     raised by others stays the operator's queue, refuse-only (D-3);
 *   - the person is not the investor behind the order (I-6), by user id;
 *   - no decision yet — and where there is one, whatever it still owes is
 *     completed first (`completeDecision`), so the next attempt is the heal;
 *   - a referral: a case born before W1 has none and no verdict to sign — the
 *     operator's recovery (`platform-affirm.mts`) is its path (R-16);
 *   - pending — a settled case says so before any verdict clause;
 *   - a referred case carrying no verdict; a cleared one whose engine is not
 *     already affirming it (`engineMediating`: its `mediate` live, queued or
 *     done — a failed one admits);
 *   - the act's own terms: a reason from its list, a note for "other", a
 *     hold's hours.
 * EVERY ACT LAYS ITS HAND (chain chore 4, rulings 9.2, 9.5): `ChainSeam.layHand`
 * in the act's own transaction, first, under the settlement's lock — the one
 * fact the engine reads, so it raises no `mediate` of its own once a person
 * has the case; refused `EngineMediating` while it already does, and that
 * refusal, thrown inside the transaction, takes the act's row back with it.
 * (2) A HOLD writes its hand and its row and raises nothing: a note for people
 * and a hand the engine yields to, never a lock on the chain's signature — and
 * it judges NOTHING (addendum 3, #4): no second run, so a hold, however old,
 * cannot stand in for the rules at the moment of decision. Its expiry and its
 * hand's `until` are one instant, computed once on the database's clock.
 * (3) THE RULES' SECOND RUN, AT THE DECISION — affirm or refuse —
 * `judgeSettlement`, recorded once under `settlement.judged:<id>`, made INSIDE
 * the deciding request; and THE RATCHET (I-14) judges the decision against it:
 * a second run that refuses closes affirm, refuse stays open. So the person
 * decides with the ORDER-TIME verdict in view, and sees the settlement-time
 * one on the case file only after their first decision attempt — an affirm
 * the ratchet refuses shows it; a recorded decision shows it (M-2 as erratum
 * 0.2.9 words it). NOTED, NOT BUILT (R-21): an attempt that dies after its
 * second run leaves that run for ANY later retry — unbounded, since nothing
 * re-runs a run an earlier attempt left; W2 restores "both in view" with a
 * provisional, unrecorded evaluation on the case file.
 * (4) AN AFFIRM OR A REFUSE mints its decision's id, then records
 * `DECIDE_SETTLEMENT` under THAT DECISION'S OWN REFERENCE —
 * `settlement.decided:<settlementId>:<decisionId>`, the id in the verdict's
 * context (addendum 3, #1) — then the decision row under the same id, carrying
 * the verdict's letter (#9), then what the decision owes (`completeDecision`):
 * its event, the mediate raise, and — for a refusal — the ledger's mirror of
 * the order's acceptance as posted (R-18), the order then `returned` (#5).
 * VERDICT, THEN ROW, THEN RAISE: `recordVerdict`'s safety order. A failure
 * after the verdict leaves a verdict nobody acted on — inert, and truly so: no
 * row names it, and the next attempt, by anyone and either way, records its
 * own. What is owed is returned as owed, with its cause among the faults,
 * never thrown: a refusal whose money did not post is loud, never a silent
 * debit.
 */
export async function decide(desk: Desk, assetId: string, settlementId: string, request: DecideInput): Promise<DecideResult> {
  const scope = parse(deskSchema, desk);
  const input = parse(decideInputSchema, request);
  const tenantId = scope.tenantId;
  const asset = z.string().uuid().safeParse(assetId);
  if (!asset.success) throw new DecideRefusal("no-seat");

  // THE FACTS THE GATES READ — the seat LIVE, the settlement among this
  // asset's own (through the seam, by the asset), the order and its investor,
  // the decision, the referral — then the gates, in one definition (`gateOf`).
  const [seat] = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: seats.id })
      .from(seats)
      .where(
        and(eq(seats.assetId, asset.data), eq(seats.userId, input.actorUserId), eq(seats.role, "mediator"), isNull(seats.revokedAt)),
      )
      .limit(1),
  );
  const wanted = z.string().uuid().safeParse(settlementId);
  const settlement =
    seat && wanted.success
      ? (await new ChainSeam().settlementsOfAsset({ tenantId, assetId: asset.data })).find((row) => row.id === wanted.data)
      : undefined;
  const order = settlement?.origin === "platform" && settlement.orderId ? await orderBehind(tenantId, settlement.orderId) : null;
  const [decided]: DecisionRecord[] = settlement
    ? await withTenant(tenantId, (tx) =>
        tx
          .select(DECISION_RECORD)
          .from(decisions)
          .where(eq(decisions.settlementId, settlement.id))
          .limit(1),
      )
    : [];
  const [referral] = order
    ? await withTenant(tenantId, (tx) =>
        tx.select({ id: referrals.id, outcome: referrals.outcome }).from(referrals).where(eq(referrals.orderId, order.id)).limit(1),
      )
    : [];
  const refusal = gateOf({
    seated: seat !== undefined,
    settlement: settlement ?? null,
    investorUserId: order?.investorUserId ?? null,
    actorUserId: input.actorUserId,
    decided: decided !== undefined,
    referral: referral?.outcome ?? null,
    // THE ENGINE'S FACT, read where the facts are read (chain chore 4): a cleared case's live `mediate`.
    engineMediating: settlement ? await engineMediating(tenantId, settlement, referral?.outcome ?? null) : false,
  });
  // A DECIDED CASE IS COMPLETED BEFORE IT IS REFUSED: whatever its decision
  // still owes — its event, the raise, a refusal's money — the next attempt
  // finishes, and what it could not do rides on the refusal.
  if (refusal === "decided" && settlement && decided && order) {
    const done = await completeDecision(tenantId, settlement, decided, order);
    throw new DecideRefusal("decided", undefined, done.faults);
  }
  if (refusal !== null) throw new DecideRefusal(refusal);
  if (!seat || !settlement || !order || !referral) throw new Error("the gates admitted an act whose facts are missing");

  // THE ACT'S OWN TERMS.
  if (!(ACT_REASONS[input.act] as readonly string[]).includes(input.reasonCode)) throw new DecideRefusal("reason");
  const note = input.note.trim();
  if (NOTE_REQUIRED.includes(input.reasonCode) && note === "") throw new DecideRefusal("note");
  const hours = input.holdHours ?? HOLD_HOURS.default;
  if (input.act === "hold" && (hours < 1 || hours > HOLD_HOURS.max)) throw new DecideRefusal("hours");

  // (2) A HOLD: its hand and its row, its event, and nothing raised — nor judged.
  if (input.act === "hold") {
    const hold = await withTenant(tenantId, async (tx) => {
      // ONE INSTANT, COMPUTED ONCE AND BOUND TWICE (chain chore 4): the hold's expiry and its hand's `until`, on
      // the database's clock — `created_at` is the same transaction's now().
      const clock = await tx.execute(sql`select now() + make_interval(hours => ${hours}::int) as until`);
      const [read] = clock.rows as Array<{ until: Date | string }>;
      if (!read) throw new Error("the database's clock answered nothing");
      const until = read.until instanceof Date ? read.until : new Date(read.until);
      // THE HAND FIRST, under the settlement's lock (rulings 9.2, 9.5): refused while the engine mediates, and the
      // throw takes this transaction back — no hold is written beside a refused hand.
      const laid = await new ChainSeam().layHand(tx, { tenantId, settlementId: settlement.id }, { kind: "hold", until, seatId: seat.id, userId: input.actorUserId });
      if (laid.outcome === "refused") throw new DecideRefusal(laid.code === "EngineMediating" ? "engine-mediating" : "unknown");
      const [row] = await tx
        .insert(holds)
        .values({
          tenantId,
          settlementId: settlement.id,
          seatId: seat.id,
          userId: input.actorUserId,
          reasonCode: input.reasonCode,
          note: note === "" ? null : note,
          expiresAt: until,
        })
        .returning({ id: holds.id, expiresAt: holds.expiresAt });
      return row;
    });
    if (!hold) throw new Error(`the hold on settlement ${settlement.id} wrote no row`);
    await recordEvent({
      tenantId,
      stream: `settlement:${settlement.id}`,
      type: "SettlementHeld",
      payload: { settlementId: settlement.id, holdId: hold.id, seatId: seat.id, reasonCode: input.reasonCode, note, expiresAt: hold.expiresAt.toISOString() },
      actorUserId: input.actorUserId,
      reference: `settlement.held:${hold.id}`,
    });
    return {
      act: "hold", settlementVerdictId: null, holdId: hold.id, verdictId: null, decisionId: null, mediateJobId: null,
      owed: { raise: false, money: false }, faults: [],
    };
  }

  // (3) THE RULES' SECOND RUN, once — at the decision — and THE RATCHET over it.
  // A CLEARED CASE CARRIES ITS BIRTH VERDICT, the order's own (chain chore 4): the second run is made over it.
  const judged = await judgeSettlement(tenantId, order.id, { overBirthVerdict: referral.outcome === "cleared" });
  if (input.act === "affirm" && !judged.allowed) {
    throw new DecideRefusal(
      "ratchet",
      `the settlement-time verdict refused (${judged.reasons.join(", ")}) — affirm is closed; refuse or hold`,
    );
  }

  // (4) AN AFFIRM OR A REFUSE: its decision's id first, then its verdict under
  // that decision's own reference.
  const act = input.act;
  const allowed = act === "affirm";
  const decisionId = randomUUID();
  const recorded = await recordVerdict({
    tenantId,
    subjectId: judged.subjectId,
    action: "DECIDE_SETTLEMENT",
    allowed,
    reasons: [input.reasonCode],
    // THE OFFERING'S PINNED VERSION — the rules the person decided under.
    rulesetVersion: judged.rulesetVersion,
    context: {
      settlementId: settlement.id,
      orderId: order.id,
      offeringId: order.offeringId,
      referralId: referral.id,
      decisionId,
      author: { kind: "person", seatId: seat.id, userId: input.actorUserId } satisfies DecisionAuthor,
      note,
    },
    reference: decidedReference(settlement.id, decisionId),
  });
  // A REFERENCE NOTHING ELSE CAN NAME: the decision's id was minted above, so a
  // verdict already under it is no earlier attempt's — it cannot exist.
  if (recorded.deduplicated) throw new Error(`decision ${decisionId}'s verdict converged on one recorded before it was minted`);

  // THEN THE HAND AND THE ROW, in one transaction, the row under the same id,
  // carrying its verdict's letter (#9). THE HAND FIRST, naming the verdict just
  // recorded, under the settlement's lock (chain chore 4, rulings 9.2, 9.5) —
  // refused while the engine mediates. One row per settlement, and the
  // constraint is the rule: a decision that lands between the gate above and
  // this insert wins, this attempt's verdict is left inert — no row names it —
  // and the refusal is thrown INSIDE the transaction, so the hand goes back
  // with it: no hand stands for a decision that is not this one.
  const row = await withTenant(tenantId, async (tx) => {
    const laid = await new ChainSeam().layHand(
      tx,
      { tenantId, settlementId: settlement.id },
      { kind: "decision", verdictId: recorded.verdictId, seatId: seat.id, userId: input.actorUserId },
    );
    if (laid.outcome === "refused") throw new DecideRefusal(laid.code === "EngineMediating" ? "engine-mediating" : "unknown");
    const [written] = await tx
      .insert(decisions)
      .values({
        id: decisionId,
        tenantId,
        settlementId: settlement.id,
        verdictId: recorded.verdictId,
        verdictAllowed: allowed,
        authorKind: "person",
        seatId: seat.id,
        userId: input.actorUserId,
        act,
        reasonCode: input.reasonCode,
        note: note === "" ? null : note,
      })
      .onConflictDoNothing({ target: [decisions.tenantId, decisions.settlementId] })
      .returning({ id: decisions.id });
    if (!written) throw new DecideRefusal("decided");
    return written;
  });

  // THEN WHAT THE DECISION OWES — its event, the raise, and for a refusal the money.
  const done = await completeDecision(
    tenantId,
    settlement,
    {
      id: row.id, verdictId: recorded.verdictId, act, reasonCode: input.reasonCode, seatId: seat.id, userId: input.actorUserId,
      note: note === "" ? null : note, authorKind: "person", agent: null,
    },
    order,
  );
  return {
    act, settlementVerdictId: judged.verdictId, holdId: null, verdictId: recorded.verdictId, decisionId: row.id,
    mediateJobId: done.jobId, owed: { raise: done.raiseOwed, money: done.moneyOwed }, faults: done.faults,
  };
}

/** What the agent did — or, on a dry run, would do: the run's letter, its codes, and what was written. */
export interface AgentDecideResult {
  act: "affirm" | "refuse";
  /** The rules' second run's codes — what a refusal's note carries; empty where the run allowed with none. */
  codes: readonly string[];
  /** True where nothing was written: the reading alone (`evaluateSettlement`), no verdict, no row, no hand, no job. */
  dryRun: boolean;
  settlementVerdictId: string | null;
  verdictId: string | null;
  decisionId: string | null;
  mediateJobId: string | null;
  owed: { raise: boolean; money: boolean };
  faults: readonly unknown[];
}

const agentRequestSchema = z.object({ agent: z.literal(AGENT_NAME), dryRun: z.boolean().optional() });

/** One case the agent is asked about: a settlement of an asset at level 3, and when our record of it was written. */
export interface AgentCase {
  assetId: string;
  settlementId: string;
  createdAt: Date;
}

/**
 * THE AGENT'S CASES IN ONE OPERATOR (R2b, stop 2; the reading's gap 11): every asset whose policy in force is at
 * level 3 — the dial read as `decideAsAgent` reads it — and every platform settlement of those assets that is
 * PENDING, REFERRED, UNDECIDED and carries NO VERDICT, oldest first by our record's clock. Read through the seam (the
 * settlements are `chain`'s) and this module's own tables. A case a person holds is listed, and so is a case the
 * issuer's requirement referred (R2b's addendum 3, A): the agent meets each and leaves it, and says so — the command's
 * line is where a person reads that the agent left it, and why.
 */
export async function agentCasesOf(tenantId: string): Promise<{ cases: AgentCase[]; assetsAtAgent: number }> {
  const tenant = parse(z.string().uuid(), tenantId);
  const owned = await withTenant(tenant, (tx) => tx.select({ id: assets.id }).from(assets).orderBy(asc(assets.createdAt), asc(assets.id)));
  const atAgent: string[] = [];
  for (const asset of owned) {
    if ((await referralSettingNow(tenant, asset.id)) === "agent") atAgent.push(asset.id);
  }
  const seam = new ChainSeam();
  const cases: AgentCase[] = [];
  for (const assetId of atAgent) {
    const waiting = (await seam.settlementsOfAsset({ tenantId: tenant, assetId })).filter(
      (row) => row.origin === "platform" && row.orderId !== null && row.domainState === "pending" && row.verdictId === null,
    );
    if (waiting.length === 0) continue;
    const orderIds = waiting.flatMap((row) => (row.orderId === null ? [] : [row.orderId]));
    const referred = new Set(
      (
        await withTenant(tenant, (tx) =>
          tx.select({ orderId: referrals.orderId }).from(referrals).where(and(inArray(referrals.orderId, orderIds), eq(referrals.outcome, "referred"))),
        )
      ).map((row) => row.orderId),
    );
    const decided = new Set(
      (
        await withTenant(tenant, (tx) =>
          tx.select({ settlementId: decisions.settlementId }).from(decisions).where(inArray(decisions.settlementId, waiting.map((row) => row.id))),
        )
      ).map((row) => row.settlementId),
    );
    for (const row of waiting) {
      if (row.orderId !== null && referred.has(row.orderId) && !decided.has(row.id)) cases.push({ assetId, settlementId: row.id, createdAt: row.createdAt });
    }
  }
  cases.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.settlementId.localeCompare(b.settlementId));
  return { cases, assetsAtAgent: atAgent.length };
}

/**
 * THE DIAL AS IT STANDS — the referral setting of the asset's highest policy version, read lean under its tenant: the
 * one fact the agent's *seated* is (R2b). An asset with no version is `AssetPolicyMissing`, never a quiet *offering*.
 */
async function referralSettingNow(tenantId: string, assetId: string): Promise<ReferralSetting> {
  const [current] = await withTenant(tenantId, (tx) =>
    tx
      .select({ referral: assetPolicies.referral })
      .from(assetPolicies)
      .where(eq(assetPolicies.assetId, assetId))
      .orderBy(desc(assetPolicies.version))
      .limit(1),
  );
  if (!current) throw new AssetPolicyMissing(assetId);
  return current.referral;
}

/** One touch on a case: a person's hold (its holder and its `until`) or a hand that is a decision. */
type Touch = { kind: "hold" | "decision"; userId: string | null; until: Date | null; at: Date };

/**
 * EVERY TOUCH ON A CASE (R2b) — the chain's hands (`ChainSeam.handsOn`, a hold lapsed or live, a decision) AND the
 * desk's own `holds` rows: a hold laid before chain chore 4 laid no hand (0063 created the table and back-filled none),
 * and it is a person's touch all the same. In the caller's transaction; with `lock`, the settlement's lock is taken first
 * (by the seam's read), so both are read under it — a hold and its hand land together under that lock since chain
 * chore 4. Oldest first.
 */
async function touchesOn(tx: TenantTx, ref: { tenantId: string; settlementId: string }, lock: boolean): Promise<Touch[]> {
  // A PERSON'S TOUCH ONLY (R2b's review, N2): an agent's hand comes with its decision row, which the gate and the unique
  // key answer as *decided* — never as *a person has it*, which a second run of the agent racing the first would say.
  const hands: readonly HandView[] = (await new ChainSeam().handsOn(tx, ref, { lock })).filter((hand) => hand.agent === null);
  const held = await tx
    .select({ userId: holds.userId, expiresAt: holds.expiresAt, createdAt: holds.createdAt })
    .from(holds)
    .where(eq(holds.settlementId, ref.settlementId));
  return [
    ...hands.map((hand): Touch => ({ kind: hand.kind, userId: hand.userId, until: hand.until, at: hand.laidAt })),
    ...held.map((hold): Touch => ({ kind: "hold", userId: hold.userId, until: hold.expiresAt, at: hold.createdAt })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * THE AGENT LEAVES A CASE A PERSON HAS TOUCHED (R2b), and the refusal says whose and until when, from the newest hold:
 * *a person has it (held by ⟨name⟩ until ⟨clock⟩)* — lapsed or live, a hold is a person's touch.
 */
async function touchedRefusal(touches: readonly Touch[]): Promise<DecideRefusal> {
  const newest = touches.filter((touch) => touch.kind === "hold").at(-1);
  if (!newest || newest.userId === null || newest.until === null) return new DecideRefusal("touched");
  const named = (await peopleOf([newest.userId])).get(newest.userId)?.name ?? "a person";
  const clock = `${newest.until.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  return new DecideRefusal("touched", `${DECIDE_REFUSALS.touched} (held by ${named} until ${clock})`);
}

/**
 * AN AGENT'S DECISION ON A REFERRED SETTLEMENT — SPEC-0005 R2b, ruling 3.5: an agent is an AUTHOR of decisions, never a
 * holder of seats or keys. It goes through `decide`'s own gates, `gateOf`, with three differences and no fourth:
 *
 *   - SEATED IS THE DIAL: the asset's policy in force has `referral.setting === "agent"` (level 3) — no seat row is
 *     read; where it is not, `gateOf`'s `no-seat` is refused under the agent's own key, `not-at-agent`;
 *   - THE ACTOR IS NOBODY: `actorUserId` is null, so I-6 — a party's rule — cannot hold; an agent is no party;
 *   - A CASE A PERSON HAS TOUCHED IS A PERSON'S: any hand on the settlement refuses `touched` — read before the rules'
 *     second run, so the agent never makes a settlement-time verdict on a person's case (it would stand as their
 *     second run, the reading's gap 3), and read again UNDER THE SETTLEMENT'S LOCK inside the deciding transaction,
 *     before the agent's own hand: the authority. A hold laid between the two is caught there; the run and the
 *     agent's verdict made before it stand inert (R-21's shape, said and not built past).
 *
 * And it decides REFERRED cases only: a cleared case is the engine's (`not-referred`); a case referred under a version
 * that was not at level 3 was sent to a person (`not-at-agent`, the review's D2); A CASE THE ISSUER'S REQUIREMENT
 * REFERRED — its row's causes include `offering`, alone or beside a condition — is a person's at every level (`floor`,
 * R2b's addendum 3, A: the dial adds review and never takes it away). Each refused before any touch is read and before
 * any run, the dry run too: nothing written. A case decided already is decided — refused plainly, never completed by
 * the agent, whose path completes no person's decision.
 *
 * THEN AS `decide`: the rules' second run over the referral (`judgeSettlement`, recorded once under
 * `settlement.judged:<id>`); THE ACT IS THE RUN'S LETTER — allowed, `affirm` with `DECISION_RULES_ALLOWED`; refused,
 * `refuse` with `DECISION_RULES_REFUSED`, the run's codes joined in the note — so the ratchet (I-14) can never close on
 * it, and it is never looser than the rules; the decision's id, then `DECIDE_SETTLEMENT` under the decision's own
 * reference, `author: { kind: "agent", agent }` in its context; then the hand and the row in one transaction, the
 * row `authorKind: "agent"` naming the agent and no seat or person; then `completeDecision` — the event in no person's
 * name with the agent as its author, the `mediate` raise as a person's, a refusal's money as a person's.
 *
 * A DRY RUN (`dryRun: true`) meets the same gates, then reads the rules with `evaluateSettlement` — the same reading,
 * recorded nowhere — and writes nothing at all: no verdict, no hand, no row, no job.
 *
 * ONE AGENT EXISTS: `agent` is `AGENT_NAME` or the request is not understood (`InvalidRequestError`) — a free-text
 * author would be a door.
 */
export async function decideAsAgent(
  tenantId: string,
  assetId: string,
  settlementId: string,
  request: { agent: string; dryRun?: boolean },
): Promise<AgentDecideResult> {
  const tenant = parse(z.string().uuid(), tenantId);
  const input = parse(agentRequestSchema, request);
  const asset = z.string().uuid().safeParse(assetId);
  if (!asset.success) throw new DecideRefusal("not-at-agent");
  const seam = new ChainSeam();

  // THE FACTS THE GATES READ — the dial, the settlement among this asset's own (through the seam), the order and its
  // investor, the decision, the referral, the engine's fact — then the gates, in their one definition.
  const atAgent = (await referralSettingNow(tenant, asset.data)) === "agent";
  const wanted = z.string().uuid().safeParse(settlementId);
  const settlement =
    atAgent && wanted.success ? (await seam.settlementsOfAsset({ tenantId: tenant, assetId: asset.data })).find((row) => row.id === wanted.data) : undefined;
  const order = settlement?.origin === "platform" && settlement.orderId ? await orderBehind(tenant, settlement.orderId) : null;
  const [decided]: DecisionRecord[] = settlement
    ? await withTenant(tenant, (tx) => tx.select(DECISION_RECORD).from(decisions).where(eq(decisions.settlementId, settlement.id)).limit(1))
    : [];
  const [referral] = order
    ? await withTenant(tenant, (tx) =>
        tx
          .select({
            id: referrals.id,
            outcome: referrals.outcome,
            grounds: referrals.grounds,
            policyVersion: referrals.policyVersion,
            policyAssetId: referrals.policyAssetId,
          })
          .from(referrals)
          .where(eq(referrals.orderId, order.id))
          .limit(1),
      )
    : [];
  const gate = gateOf({
    seated: atAgent,
    settlement: settlement ?? null,
    investorUserId: order?.investorUserId ?? null,
    actorUserId: null,
    decided: decided !== undefined,
    referral: referral?.outcome ?? null,
    engineMediating: settlement ? await engineMediating(tenant, settlement, referral?.outcome ?? null) : false,
  });
  if (gate === "no-seat") throw new DecideRefusal("not-at-agent");
  if (gate !== null) throw new DecideRefusal(gate);
  if (!settlement || !order || !referral) throw new Error("the gates admitted an agent's act whose facts are missing");
  // REFERRED CASES ONLY: a cleared case is the engine's.
  if (referral.outcome === "cleared") throw new DecideRefusal("not-referred");
  // AND REFERRED UNDER LEVEL 3 (R2b's review, D2): the version the case was referred under — the row's own, a row from
  // before R2a counting as v1, as the report counts it — was at level 3 too. A case referred while the dial said *every
  // subscription to a person*, or *the offering decides*, was sent to a person; the dial turning later does not make it
  // the agent's.
  const referredUnder = referral.policyVersion ?? 1;
  const [under] = await withTenant(tenant, (tx) =>
    tx
      .select({ referral: assetPolicies.referral })
      .from(assetPolicies)
      .where(and(eq(assetPolicies.assetId, referral.policyAssetId ?? asset.data), eq(assetPolicies.version, referredUnder)))
      .limit(1),
  );
  if (under?.referral !== "agent") {
    throw new DecideRefusal("not-at-agent", `referred under policy v${referredUnder}, which is not level 3 — the agent decides only what level 3 referred`);
  }
  // THE ISSUER'S FLOOR IS A PERSON'S (R2b's addendum 3, A — the founder's ruling at R2a's walk: the issuer has the floor,
  // and the dial adds review and never takes it away). A case whose causes include the offering's requirement — alone,
  // or beside a condition that held — is left: before any touch is read and before the rules' second run, so the agent
  // makes no settlement-time verdict on it either. An agent holds no seat; it is no mediator.
  if (causesOfRow(referral).includes("offering")) throw new DecideRefusal("floor");
  const ref = { tenantId: tenant, settlementId: settlement.id };

  // TOUCHED — THE FIRST LOOK, before the rules' second run.
  const seen = await withTenant(tenant, (tx) => touchesOn(tx, ref, false));
  if (seen.length > 0) throw await touchedRefusal(seen);

  // A DRY RUN: the letter the real run would take, recorded nowhere. THE STORED SECOND RUN FIRST (R2b's review, R1):
  // `judgeSettlement` converges on a run already recorded under `settlement.judged:<id>` — a person's attempt refused
  // by the ratchet leaves one — so the dry run reads that run where it exists, and evaluates afresh only where none is.
  if (input.dryRun) {
    const stored = (await readVerdictsByReference(tenant, [settlementJudgmentReference(settlement.id)])).get(settlementJudgmentReference(settlement.id));
    const reading = stored ? { allowed: stored.allowed, reasons: stored.reasons } : (await evaluateSettlement(tenant, order.id)).outcome;
    return {
      act: reading.allowed ? "affirm" : "refuse", codes: reading.reasons, dryRun: true,
      settlementVerdictId: null, verdictId: null, decisionId: null, mediateJobId: null, owed: { raise: false, money: false }, faults: [],
    };
  }

  // THE RULES' SECOND RUN, and THE ACT ITS LETTER.
  const judged = await judgeSettlement(tenant, order.id);
  const act: "affirm" | "refuse" = judged.allowed ? "affirm" : "refuse";
  const reasonCode: AgentReasonCode = judged.allowed ? "DECISION_RULES_ALLOWED" : "DECISION_RULES_REFUSED";
  const note = judged.reasons.length > 0 ? judged.reasons.join(", ") : null;
  const author = { kind: "agent", agent: input.agent } satisfies DecisionAuthor;

  // THE DECISION'S ID, then its verdict under that decision's own reference.
  const decisionId = randomUUID();
  const recorded = await recordVerdict({
    tenantId: tenant,
    subjectId: judged.subjectId,
    action: "DECIDE_SETTLEMENT",
    allowed: judged.allowed,
    reasons: [reasonCode],
    rulesetVersion: judged.rulesetVersion,
    // WHAT AUTHORISED IT (R2b's review, R4): the run it mirrors, the version that put the case at level 3, the run's codes.
    context: {
      settlementId: settlement.id, orderId: order.id, offeringId: order.offeringId, referralId: referral.id, decisionId, author, note: note ?? "",
      settlementVerdictId: judged.verdictId, policyVersion: referredUnder, codes: [...judged.reasons],
    },
    reference: decidedReference(settlement.id, decisionId),
  });
  if (recorded.deduplicated) throw new Error(`decision ${decisionId}'s verdict converged on one recorded before it was minted`);

  // THEN THE HAND AND THE ROW, in one transaction — TOUCHED READ AGAIN FIRST, under the settlement's lock: the
  // authority. A refusal thrown here takes the transaction back with it: no hand, no row.
  const row = await withTenant(tenant, async (tx) => {
    const standing = await touchesOn(tx, ref, true);
    if (standing.length > 0) throw await touchedRefusal(standing);
    const laid = await seam.layHand(tx, ref, { kind: "decision", verdictId: recorded.verdictId, agent: input.agent });
    if (laid.outcome === "refused") throw new DecideRefusal(laid.code === "EngineMediating" ? "engine-mediating" : "unknown");
    const [written] = await tx
      .insert(decisions)
      .values({
        id: decisionId,
        tenantId: tenant,
        settlementId: settlement.id,
        verdictId: recorded.verdictId,
        verdictAllowed: judged.allowed,
        authorKind: "agent",
        agent: input.agent,
        seatId: null,
        userId: null,
        act,
        reasonCode,
        note,
      })
      .onConflictDoNothing({ target: [decisions.tenantId, decisions.settlementId] })
      .returning({ id: decisions.id });
    if (!written) throw new DecideRefusal("decided");
    return written;
  });

  // THEN WHAT THE DECISION OWES — its event, the raise, and for a refusal the money — as a person's.
  const done = await completeDecision(
    tenant,
    settlement,
    { id: row.id, verdictId: recorded.verdictId, act, reasonCode, seatId: null, userId: null, note, authorKind: "agent", agent: input.agent },
    order,
  );
  return {
    act, codes: judged.reasons, dryRun: false, settlementVerdictId: judged.verdictId, verdictId: recorded.verdictId, decisionId: row.id,
    mediateJobId: done.jobId, owed: { raise: done.raiseOwed, money: done.moneyOwed }, faults: done.faults,
  };
}

/**
 * WHAT A DECISION OWES, COMPLETED — its event, the raise and, for a refusal,
 * the money (SPEC-0005 W1, addendum 2). Run in the act's own breath, and again
 * by every later attempt on a decided case, so a decision whose tail did not
 * land is finished by the next attempt rather than stranded. All three
 * converge:
 *
 *   THE EVENT, `SettlementDecided` on the settlement's stream in the decider's
 *   name, idempotent by its reference — so a decision whose event was lost is
 *   given it, once, by the next attempt (the W1 review's #6), and the act's
 *   failure sentence ("nothing was decided") stays true: nothing after the
 *   decision row throws.
 *
 *   THE RAISE, only while the settlement waits, and only where no row under
 *   the decision's reference exists at all (`mediateJobFor`). A LIVE job is
 *   under way; a FAILED one is the chain's answer, and raising it again is not
 *   this act's to decide (R-17's vehicle is chain chore 2).
 *
 *   THE MONEY, for a refusal: the ledger's mirror of the order's acceptance as
 *   posted (`postRefusal`), idempotent by its reference — posted once, however
 *   often this runs, and owed while there is nothing yet to mirror — and beside
 *   it the order `returned` (addendum 3, #5), so its tranche frees, with
 *   `OrderReturned` on the order's stream (addendum 4, #2).
 *
 * A failure in any is returned — as owed, its cause among the faults and WHY
 * in a line — never thrown: the decision stands.
 */
async function completeDecision(
  tenantId: string,
  settlement: AssetSettlementView,
  decision: DecisionRecord,
  order: { id: string },
): Promise<{ jobId: string | null; raiseOwed: boolean; moneyOwed: boolean; faults: unknown[]; why: string | null; wrote: DecisionEventType[] }> {
  const faults: unknown[] = [];
  // WHAT THIS ATTEMPT WROTE THAT WAS LOST (R-42, chain chore 3): each event `recordEvent` newly appended — never one it found.
  const wrote: DecisionEventType[] = [];
  let raiseWhy: string | null = null;
  let moneyWhy: string | null = null;
  try {
    const decided = await recordEvent({
      tenantId,
      stream: `settlement:${settlement.id}`,
      type: "SettlementDecided",
      payload: {
        settlementId: settlement.id, decisionId: decision.id, verdictId: decision.verdictId, act: decision.act,
        reasonCode: decision.reasonCode, seatId: decision.seatId, note: decision.note,
        // R2b: WHO DECIDED — a person by seat and self, an agent by name; the event's actor is the person, or nobody.
        author: authorOf(decision),
      },
      ...(decision.userId ? { actorUserId: decision.userId } : {}),
      reference: decidedEventReference(settlement.id),
    });
    if (!decided.deduplicated) wrote.push("SettlementDecided");
  } catch (cause) {
    faults.push(cause);
  }

  const seam = new ChainSeam();
  let jobId: string | null = null;
  let raiseOwed = false;
  if (settlement.domainState === "pending") {
    try {
      const read = await seam.mediateJobFor({ tenantId, settlementId: settlement.id }, { tenantId, verdictId: decision.verdictId });
      if (read.job) {
        jobId = read.job.id;
      } else if (read.history.length === 0) {
        const raised = await seam.mediate(
          { tenantId, settlementId: settlement.id },
          { tenantId, verdictId: decision.verdictId },
          decision.act === "affirm" ? "approved" : "rejected",
        );
        if (isAccepted(raised)) jobId = raised.job.id;
        else {
          raiseOwed = true;
          raiseWhy = `the mediate raise was refused: ${raised.code}`;
        }
      }
    } catch (cause) {
      raiseOwed = true;
      faults.push(cause);
      raiseWhy = firstLineOf(cause);
    }
  }
  let moneyOwed = false;
  if (decision.act === "refuse") {
    try {
      if (await postRefusal(tenantId, order.id)) await markReturned(tenantId, order.id);
      else {
        moneyOwed = true;
        moneyWhy = NOTHING_TO_RETURN;
      }
    } catch (cause) {
      moneyOwed = true;
      faults.push(cause);
      moneyWhy = firstLineOf(cause);
    }
    // AND SAID ON THE ORDER'S OWN STREAM (addendum 4, #2): `OrderReturned`, in
    // the decider's name, idempotent by its reference — so a lost one is
    // written by the next attempt, and the operator's evidence page lists it.
    // A fault here leaves the money returned: it is logged, never owed.
    if (!moneyOwed) {
      try {
        const returned = await recordEvent({
          tenantId,
          stream: `order:${order.id}`,
          type: "OrderReturned",
          payload: { orderId: order.id, settlementId: settlement.id, decisionId: decision.id, posting: orderRefusedReference(order.id) },
          ...(decision.userId ? { actorUserId: decision.userId } : {}),
          reference: returnedEventReference(order.id),
        });
        if (!returned.deduplicated) wrote.push("OrderReturned");
      } catch (cause) {
        faults.push(cause);
      }
    }
  }
  return { jobId, raiseOwed, moneyOwed, faults, why: raiseWhy ?? moneyWhy, wrote };
}

/** Why a refusal's money is still owed when no fault is the reason. */
const NOTHING_TO_RETURN = "the order's acceptance has not posted — there is nothing yet to return";

/** A cause's first line — a fault's message, never its stack, never its parameters (drizzle puts those on the second). */
function firstLineOf(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  return message.split(/\r?\n/, 1)[0] ?? "";
}

/**
 * A REFUSED ORDER, RETURNED beside its money (addendum 3, #5). `orders` is
 * `platform`'s own table, so the write is lawful; it moves an ACCEPTED order
 * only, so every later run writes nothing.
 */
async function markReturned(tenantId: string, orderId: string): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx.update(orders).set({ status: "returned" }).where(and(eq(orders.id, orderId), eq(orders.status, "accepted"))),
  );
}

/**
 * The reference a person's decision's verdict is recorded under — one per
 * attempt (addendum 3, #1); ONE definition, exported for the test world to
 * plant by (addendum 4, #10). The desk's fixture, plain `.mjs` outside
 * `typecheck`, carries the one literal with a rule-9 flag naming this source.
 */
export function decidedReference(settlementId: string, decisionId: string): string {
  return `settlement.decided:${settlementId}:${decisionId}`;
}

/**
 * WHAT A DECISION STILL OWES, READ RATHER THAN ATTEMPTED (addendum 3, #3) —
 * the case file's control and "complete the decision" ask the same question:
 * the RAISE, while the settlement waits and no row under the decision's
 * reference exists at all (a failed one is the chain's answer); the MONEY, for
 * a refusal, until its reversal is posted and its order reads `returned`.
 */
async function owedBy(
  tenantId: string,
  settlement: AssetSettlementView,
  decision: { verdictId: string; act: "affirm" | "refuse" },
  order: { id: string; status: string },
): Promise<{ raise: boolean; money: boolean; job: MediateJobRead }> {
  const job = await new ChainSeam().mediateJobFor({ tenantId, settlementId: settlement.id }, { tenantId, verdictId: decision.verdictId });
  const raise = settlement.domainState === "pending" && job.job === null && job.history.length === 0;
  const money =
    decision.act === "refuse" &&
    !(order.status === "returned" && (await readPostingGroup(tenantId, orderRefusedReference(order.id))).length > 0);
  return { raise, money, job };
}

/** The event a "complete the decision" records — the person's act, like a hold's. */
const COMPLETION_EVENT = "DecisionCompletionAttempted";

/** The latest "complete the decision" on a case, as its event recorded it (addendum 3, #3), and when one first owed nothing (addendum 4, #5). */
async function lastCompletion(tenantId: string, settlementId: string): Promise<CaseFile["completion"]> {
  const attempts = (await readStream(tenantId, `settlement:${settlementId}`)).filter((event) => event.type === COMPLETION_EVENT);
  const owedOf = (event: (typeof attempts)[number]) => {
    const owed = (event.payload.owed ?? {}) as { raise?: unknown; money?: unknown };
    return { raise: owed.raise === true, money: owed.money === true };
  };
  const last = attempts.at(-1);
  if (!last) return null;
  const done = attempts.find((event) => {
    const owed = owedOf(event);
    return !owed.raise && !owed.money;
  });
  return {
    at: last.createdAt,
    owed: owedOf(last),
    why: typeof last.payload.why === "string" ? last.payload.why : null,
    completedAt: done?.createdAt ?? null,
  };
}

/** What "complete the decision" answers (addendum 3, #3). */
export interface CompleteResult {
  /** The decision's act — which word the answer uses for its raise. */
  act: "affirm" | "refuse";
  /** What this attempt completed. */
  completed: { raise: boolean; money: boolean };
  /** What the decision still owes after it. */
  owed: { raise: boolean; money: boolean };
  /** Why something is still owed, in a line — a fault's first line, or the cause in words; null when nothing is. */
  why: string | null;
  /**
   * WHAT THIS ATTEMPT WROTE THAT WAS LOST (R-42; chain chore 3, addendum 1, G):
   * the decision's events newly recorded by it — `recordEvent`'s
   * `deduplicated: false` — in the order written. Empty when every event was
   * already there, which is the common case.
   */
  wrote: readonly DecisionEventType[];
  /** Each cause caught, returned for the caller to log — no module logs. */
  faults: readonly unknown[];
}

/** The two events a decision is owed on its streams — `SettlementDecided` on the settlement's, `OrderReturned` on a refused order's. */
export type DecisionEventType = "SettlementDecided" | "OrderReturned";

/** The gates a person meets before any decided case is completed — the act's first four, in its order. */
const COMPLETION_GATES: readonly DecideRefusalKey[] = ["no-seat", "unknown", "external", "party"];

/**
 * "COMPLETE THE DECISION" — SPEC-0005 W1, addendum 3 #3: what a decided case
 * still owes, completed on its own. `completeDecision` ALONE — no verdict, no
 * row, no second run — behind the gates a person's act meets first: the
 * mediator seat on this asset, read live; the settlement among the asset's
 * own, and the platform's; the person no party to it (I-6). Then a decision
 * must exist. The attempt is recorded as an event in the person's name — what
 * it completed, what is still owed and why — and that event is where the page
 * reads its answer: `?msg=` carries a key, never a fault's text.
 */
export async function completeDecided(
  desk: Desk,
  assetId: string,
  settlementId: string,
  request: { actorUserId: string },
): Promise<CompleteResult> {
  const scope = parse(deskSchema, desk);
  const actorUserId = parse(z.object({ actorUserId: z.string().uuid() }), request).actorUserId;
  const tenantId = scope.tenantId;
  const asset = z.string().uuid().safeParse(assetId);
  if (!asset.success) throw new DecideRefusal("no-seat");

  const [seat] = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: seats.id })
      .from(seats)
      .where(and(eq(seats.assetId, asset.data), eq(seats.userId, actorUserId), eq(seats.role, "mediator"), isNull(seats.revokedAt)))
      .limit(1),
  );
  const wanted = z.string().uuid().safeParse(settlementId);
  const settlement =
    seat && wanted.success
      ? (await new ChainSeam().settlementsOfAsset({ tenantId, assetId: asset.data })).find((row) => row.id === wanted.data)
      : undefined;
  const order = settlement?.origin === "platform" && settlement.orderId ? await orderBehind(tenantId, settlement.orderId) : null;
  const [decided]: DecisionRecord[] = settlement
    ? await withTenant(tenantId, (tx) =>
        tx
          .select(DECISION_RECORD)
          .from(decisions)
          .where(eq(decisions.settlementId, settlement.id))
          .limit(1),
      )
    : [];
  const refusal = gateOf({
    seated: seat !== undefined,
    settlement: settlement ?? null,
    investorUserId: order?.investorUserId ?? null,
    actorUserId,
    decided: decided !== undefined,
    referral: "referred",
    // ITS GATES CLOSE EARLIER (chain chore 4): completion reads only the seat, the case and the party.
    engineMediating: false,
  });
  if (refusal !== null && COMPLETION_GATES.includes(refusal)) throw new DecideRefusal(refusal);
  if (!settlement || !order || !decided) throw new DecideRefusal("not-decided");

  const before = await owedBy(tenantId, settlement, decided, order);
  const done = await completeDecision(tenantId, settlement, decided, order);
  const owed = { raise: done.raiseOwed, money: done.moneyOwed };
  const completed = { raise: before.raise && !owed.raise, money: before.money && !owed.money };
  const why = owed.raise || owed.money ? done.why : null;
  const faults = [...done.faults];
  try {
    await recordEvent({
      tenantId,
      stream: `settlement:${settlement.id}`,
      type: COMPLETION_EVENT,
      payload: { settlementId: settlement.id, decisionId: decided.id, completed, owed, why },
      actorUserId,
      reference: `settlement.completion:${settlement.id}:${randomUUID()}`,
    });
  } catch (cause) {
    faults.push(cause);
  }
  return { act: decided.act, completed, owed, why, wrote: done.wrote, faults };
}

/**
 * THE HAND'S REFUSAL (SPEC-0005 W1, addendum 3 #2): a settlement whose order
 * the offering's requirement referred to a person is the Mediate tab's to
 * decide, whatever has happened to it since.
 */
export const REFERRED_BY_HAND =
  "this settlement is referred to a person under its offering's requirement — the Mediate tab decides it (W1); the hand acts only on settlements born before W1 or raised by others";

/** Raised by `assertNotReferred`: the case is a person's, never the hand's. */
export class ReferredSettlementError extends Error {
  readonly name = "ReferredSettlementError";
  constructor() {
    super(REFERRED_BY_HAND);
  }
}

/**
 * THE HAND SCRIPTS' ONE GATE (addendum 3, #2): `platform-affirm.mts` and
 * `platform-reject.mts` ask it before anything is judged or raised. It lives
 * here because the scripts sit outside `typecheck` (R-12): the guard is proved
 * where the suite reaches it (`decide.test.ts`), and each script's call where
 * a process does (`hand-referred.test.mjs`). A settlement with no order —
 * raised by others — has no referral; one born before W1 has none either; one
 * the requirement cleared is the engine's. Only `referred` is refused.
 */
export async function assertNotReferred(tenantId: string, orderId: string | null): Promise<void> {
  const tenant = parse(z.string().uuid(), tenantId);
  if (orderId === null) return;
  const order = parse(z.string().uuid(), orderId);
  const [row] = await withTenant(tenant, (tx) =>
    tx.select({ outcome: referrals.outcome }).from(referrals).where(eq(referrals.orderId, order)).limit(1),
  );
  if (row?.outcome === "referred") throw new ReferredSettlementError();
}

/** The reference a refused order's reversal is posted under — one definition, writer and reader alike. */
export function orderRefusedReference(orderId: string): string {
  return `order.refused:${orderId}`;
}

/**
 * THE MIRROR OF `postConsideration` — a person's refusal returns the money
 * (SPEC-0005 W1, R-18): the legs of `order.accepted` AS POSTED, each reversed —
 * the participant's commitment credited, the offering's subscription debited.
 * READ FROM THE LEDGER, NEVER RECOMPUTED from the order's terms (the W1
 * review's #12): what goes back is exactly what was taken, and an acceptance
 * whose posting has not landed — `submitOrder`'s resume still owes it — has
 * nothing to mirror, so nothing goes back and the money stays owed until an
 * attempt finds the posting. Idempotent by its reference, so it is posted once
 * however many attempts reach it. The tokens come back by the chain's revert
 * (I-7); this is the money's half.
 *
 * @returns whether the money went back — false when there was nothing to mirror.
 */
async function postRefusal(tenantId: string, orderId: string): Promise<boolean> {
  const accepted = await readPostingGroup(tenantId, orderAcceptedReference(orderId));
  if (accepted.length === 0) return false;
  await post({
    tenantId,
    reference: orderRefusedReference(orderId),
    kind: "order.refused",
    legs: accepted.map((leg) => ({
      // `post` parses the kind against the ledger's own accounts; a stranger fails there, loudly.
      account: { kind: leg.accountKind as AccountRef["kind"], externalRef: leg.externalRef },
      direction: leg.direction === "debit" ? "credit" : "debit",
      money: leg.money,
    })),
  });
  return true;
}

/** The reference a settlement's refusal is recorded under. ONE definition,
 *  because the writer and the reader must agree and two copies would not. */
function refusalReference(settlementId: string): string {
  return `settlement.refused:${settlementId}`;
}

/**
 * THE OPERATOR'S QUEUE — ruling 31, composed where both halves are legal.
 *
 * `chain` reports which settlements await a verdict; `compliance` owns whether
 * we have already recorded a refusal. They are siblings at rank 2 and cannot
 * import each other, so this composition is `platform`'s and can be nowhere
 * else.
 */
export async function listIngestedForRefusal(
  tenantId: string,
): Promise<readonly IngestedForRefusal[]> {
  const settlements = await new ChainSeam().ingestedAwaitingVerdict(tenantId);
  const recorded = await verdictReferencesPresent(
    tenantId,
    settlements.map((s) => refusalReference(s.id)),
  );
  return settlements.map((settlement) => ({
    settlement,
    refusalRecorded: recorded.has(refusalReference(settlement.id)),
  }));
}

/**
 * A judged external settlement with what `compliance` recorded about it —
 * the operator's history line (PR 9a, item 1).
 *
 * `grounds` is the verdict's `reasons`, as recorded, or null when the verdict
 * row could not be read — unreachable under ruling 26's composite FK, and
 * kept as a branch because C48a asks a surface to say what it cannot show
 * rather than render a dash.
 */
export interface JudgedExternal {
  readonly settlement: JudgedExternalView;
  readonly grounds: readonly string[] | null;
}

/**
 * THE HISTORY BESIDE THE QUEUE — PR 9a, item 1, composed where both halves
 * are legal.
 *
 * `chain` reports which settlements have been judged and where our reject
 * landed; `compliance` owns the grounds. Siblings at rank 2, so the join is
 * `platform`'s — the same shape as `listIngestedForRefusal`, one door up.
 */
export async function listJudgedExternal(tenantId: string): Promise<readonly JudgedExternal[]> {
  const settlements = await new ChainSeam().judgedExternal(tenantId);
  return Promise.all(
    settlements.map(async (settlement) => {
      const verdict = await readVerdict(tenantId, settlement.verdictId);
      return { settlement, grounds: verdict ? verdict.reasons : null };
    }),
  );
}

/** Raised when the settlement named is not one this refusal can act on. */
export class SettlementNotRefusableError extends Error {
  constructor(settlementId: string, why: string) {
    super(`settlement ${settlementId} cannot be refused: ${why}`);
    this.name = "SettlementNotRefusableError";
  }
}

/**
 * REFUSES AN INGESTED SETTLEMENT — R2's default-refuse, ruling 31.
 *
 * A stranger raised a settlement in one of our assets. We hold a mediator seat
 * on it, so it cannot execute without our affirmation — and the ruled posture
 * is to withhold that affirmation unless every party resolves to someone we
 * know. THERE IS NO APPROVE PATH FOR EXTERNAL SETTLEMENTS IN THIS SLICE: this
 * function only ever refuses, which is what makes the default a POSTURE rather
 * than a timer waiting to expire.
 *
 * # Why this lives in `platform` and can live nowhere else
 *
 * The decision needs what `chain` knows (which parties resolve to accounts we
 * provisioned) AND what `compliance` owns (the verdict). Those are siblings at
 * rank 2 and cannot import each other, so only rank 3 may hold both. `chain`
 * reports facts and never authors a verdict (C28).
 *
 * # No evaluation happens here
 *
 * `evaluate()` is not called and `EvaluationContext` is untouched: there is no
 * ruleset that judges a stranger's settlement, so there is nothing to evaluate
 * against. This is the administrative authoring path the grants use — a
 * decision recorded, not a judgment computed. The reasons are determined facts,
 * not rule outputs.
 *
 * # Order is the safety property
 *
 * The verdict is persisted BEFORE the mediate job is raised, and that ordering
 * is not stylistic. Ruling 25 put the gate where the signature happens and made
 * `chain_settlements_tenant_verdict_fk` its oracle: the runner cannot record —
 * therefore cannot sign — an outcome no persisted verdict authorises. A crash
 * between the two leaves a verdict nobody acted on, which is inert and visible;
 * the reverse would be a signature reaching for a verdict that does not exist,
 * and the FK would refuse it anyway.
 *
 * # Under the asset the caller names (SPEC-0005 desk chore 8a, addendum 1 §0.7)
 *
 * The awaiting list is the TENANT's, so a settlement found by id alone may be
 * another asset's. The caller names the asset its page was about, and a
 * settlement of any other asset is not refusable there — desk chore 6's
 * withdraw and revoke, which read under this asset, the precedent.
 */
export async function refuseIngestedSettlement(input: {
  tenantId: string;
  assetId: string;
  settlementId: string;
}): Promise<SettlementRefusalResult> {
  const seam = new ChainSeam();

  // 1 — the facts, from the module that owns them. Reading the awaiting list
  // rather than the settlement by id is deliberate: the same read that offers
  // the refusal is the one that authorises it, so a settlement that has been
  // judged, or is ours, or belongs to another tenant, is simply not here.
  const awaiting = await seam.ingestedAwaitingVerdict(input.tenantId);
  const settlement = awaiting.find((s) => s.id === input.settlementId && s.assetId === input.assetId);
  if (!settlement) {
    throw new SettlementNotRefusableError(
      input.settlementId,
      "it is not an external settlement of this asset awaiting a verdict",
    );
  }

  // 2 — the grounds. Determined facts, in a fixed order so the same settlement
  // always yields the same row.
  const reasons: string[] = [];
  if (settlement.legs.length === 0) {
    // AWAITING ITS LEGS IS NOT THE SAME AS HAVING STRANGERS ON THEM, and the
    // record must not blur them: a settlement refused before its parties were
    // ever read was refused for THAT, and someone reading this row in a year
    // must be able to tell which of the two happened.
    reasons.push("LEGS_NOT_YET_INGESTED");
  } else if (!settlement.allPartiesKnown) {
    reasons.push("UNKNOWN_COUNTERPARTY");
  } else {
    // Every party resolves to an account we provisioned — and this slice STILL
    // refuses, because standing is `compliance`'s question and no approve path
    // is chartered. Recorded under its own code so the day an approve path
    // arrives, these rows are findable rather than indistinguishable from the
    // stranger refusals.
    reasons.push("NO_APPROVAL_PATH_FOR_EXTERNAL_SETTLEMENTS");
  }

  // 3 — the verdict. NO SUBJECT, NO VERSION, NEVER YES (ruling 31) — all three
  // enforced in DDL, so this call cannot drift from the letter's meaning.
  const { verdictId, deduplicated } = await recordVerdict({
    tenantId: input.tenantId,
    subjectId: null,
    action: "REFUSE_SETTLEMENT",
    allowed: false,
    reasons,
    rulesetVersion: null,
    // The whole settlement as it stood when refused, so the decision can be
    // read years later without reconstructing it from tables that have moved
    // on. The parties are recorded as PARTICIPATION IDS where they resolve —
    // the subject column names nobody, but the context may say who was on the
    // legs, because that is a fact about the settlement rather than an
    // accusation against a person.
    context: {
      settlementId: settlement.id,
      settlementRef: settlement.settlementRef,
      assetId: settlement.assetId,
      allPartiesKnown: settlement.allPartiesKnown,
      // EACH LEG'S PARTIES AS THE PAGE PRINTS THEM (R-48, chain chore 4): the seam's refs — an issuer by its entity,
      // an investor by participation, a stranger unknown — beside the participation ids, which name no issuer.
      legs: settlement.legs.map((l) => ({
        legId: l.legId,
        amount: l.amount.toString(),
        senderParticipationId: l.senderParticipationId,
        receiverParticipationId: l.receiverParticipationId,
        sender: l.sender,
        receiver: l.receiver,
      })),
    },
    reference: refusalReference(settlement.id),
  });

  // 4 — the signature's instruction. `rejected` BY NAME, never a bare boolean:
  // the runner derives `accept` from the outcome the FK already swore to.
  const raised = await seam.mediate(
    { tenantId: input.tenantId, settlementId: settlement.id },
    { tenantId: input.tenantId, verdictId },
    "rejected",
  );

  return {
    settlementId: settlement.id,
    verdictId,
    // A refused raise leaves the verdict standing, which is the survivable
    // half: the judgment is recorded and the job can be raised again.
    jobId: isRefusal(raised) ? null : raised.job.id,
    reasons,
    deduplicated,
  };
}

/* ------------------------------------------------------------------ */
/* SPEC-0005 W3 — seat invitations, and the Inbox                      */
/* ------------------------------------------------------------------ */

/*
 * Committed red behind throwing stubs (W3 commit 1), with their real
 * signatures; built in commits 2 to 5 — the count, the strip's three acts,
 * the redeem, the Inbox's reads — without an edit to the decoys.
 */

/**
 * What `platform` WRITES into a row, so its home is here and the strip reads
 * it from here: the note of a seat an invitation became (`accepted invitation
 * ⟨id⟩`, the order §2), and the reason the mint gives an expired pending row
 * it withdraws before reissuing (addendum 1, ruling 6).
 */
export const SEAT_ACCEPTED_NOTE = "accepted invitation";
export const SEAT_REISSUED_REASON = "expired — reissued";

/** A seat invitation's life (0060): pending until accepted or withdrawn; expiry is a reading of pending, stored nowhere. */
export type SeatInvitationState = "pending" | "accepted" | "withdrawn";

/** What minting a seat invitation returns: the row, the RAW token — once, never stored — and its expiry. */
export interface SeatInvitationMinted {
  invitationId: string;
  /** Secret: it goes into the link cookie and the link, and into no row, event, prop or log line. */
  token: string;
  expiresAt: Date;
}

/** Why the strip refused an act — each the key of its `?msg=` sentence (W3 §4.6). */
export type SeatActRefusalReason = "pending" | "held" | "reason" | "not-live" | "not-pending" | "duties";

/** The strip's refusal: typed, with its reason, so the action maps it to a sentence and never to a fault. */
export class SeatActRefusal extends Error {
  readonly name = "SeatActRefusal";
  constructor(readonly reason: SeatActRefusalReason) {
    super(`the seat act was refused: ${reason}`);
  }
}

/**
 * Why the redeem refused a seat invitation (addendum 1, ruling 4) — `unknown`
 * for a token that names no row, which the route answers as no invitation at
 * all, so a guessed token and a missing hop read the same.
 */
export type SeatRedeemRefusalReason = "address" | "accepted" | "withdrawn" | "expired" | "unknown" | "duties";

/** The redeem's refusal: one class, its reason a field; nothing is written behind it. */
export class SeatRedeemRefusal extends Error {
  readonly name = "SeatRedeemRefusal";
  constructor(readonly reason: SeatRedeemRefusalReason) {
    super(`the seat invitation was refused: ${reason}`);
  }
}

/** Where an accepted seat invitation lands: the asset's page, under its operator — and the seat it became. */
export interface SeatRedeemed {
  slug: string;
  assetId: string;
  seatId: string;
  /** False where a live seat of that role was already the person's: no second seat was written (§2). */
  created: boolean;
}

/** A seat invitation runs seven days (the brief); the marketplace's runs fourteen — `shared.ts`'s, where an operator invitation reads it too (R1c, ruling 3). */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * THE QUESTION BOTH THE INVITATION AND THE ACCEPTANCE ASK UNDER *FORBID* (W4,
 * ruling 6.3; stop 6), inside the caller's own transaction: for a seat of
 * `role` on this asset, who holds the COUNTERPART seat — the mediator's to an
 * issuer invited, the issuer's to a mediator — when the asset's policy in force
 * is *forbid*; an empty list otherwise. An auditor's seat has no counterpart:
 * it conflicts with nothing. An asset without a policy is a broken row.
 */
type TenantTx = Parameters<Parameters<typeof withTenant>[1]>[0];

async function counterpartHoldersUnderForbid(tx: TenantTx, assetId: string, role: SeatRole): Promise<string[]> {
  const counterpart = role === "issuer" ? "mediator" : role === "mediator" ? "issuer" : null;
  if (counterpart === null) return [];
  const [policy] = await tx
    .select({ duties: assetPolicies.duties })
    .from(assetPolicies)
    .where(eq(assetPolicies.assetId, assetId))
    .orderBy(desc(assetPolicies.version))
    .limit(1);
  if (!policy) throw new AssetPolicyMissing(assetId);
  if (policy.duties !== "forbid") return [];
  const holding = await tx
    .select({ userId: seats.userId })
    .from(seats)
    .where(and(eq(seats.assetId, assetId), eq(seats.role, counterpart), isNull(seats.revokedAt)));
  return holding.map((row) => row.userId);
}

/** The desk, for its owner or an admin — the strip's three acts are theirs (§2); anyone else is the one refusal. */
function ownerOrAdminTenant(desk: Desk): string {
  if (!ownsOrAdministers(desk)) throw new DeskRefusal();
  return parse(deskSchema, desk).tenantId;
}

const seatInviteSchema = z.object({
  actorUserId: z.string().uuid(),
  assetId: z.string().uuid(),
  email: z.string().email().max(320),
  role: z.enum(SEAT_ROLES),
});

/**
 * A REASON'S FLOOR, ONE RULE FOR THE THREE REASONS THE DESK'S ACTS RECORD (desk chore 10, stop 4; the founder's ruling
 * 3.4): the policy's, the revoke's and the withdraw's — at least ten characters after trimming, *to catch a slip of the
 * keyboard, not to judge*. The forms carry it as `minLength`, a courtesy; the platform is the gate. The desk's other
 * required texts — the requirement's reason at publication, the audit's notes, the case acts' notes — keep their floor
 * of one this chore (addendum 1, I). The text lives in `shared.ts` since R1c, so the console's seat acts ask the same
 * floor without importing this file (item 80: one floor for every reason a person records).
 */
export { REASON_FLOOR };

/** The reason trimmed, or null where it is under the floor — each act refuses in its own family. */
function pastTheFloor(reason: string): string | null {
  const trimmed = reason.trim();
  return trimmed.length >= REASON_FLOOR ? trimmed : null;
}

/** A reason is one sentence, required — at least `REASON_FLOOR` characters after trimming (§2; desk chore 10). */
const reasonOf = (reason: string): string => {
  const trimmed = pastTheFloor(reason);
  if (trimmed === null) throw new SeatActRefusal("reason");
  return trimmed;
};

/**
 * INVITES A PROFESSIONAL TO ONE SEAT ON ONE ASSET (SPEC-0005 W3 §2, §4.6) —
 * the owner's or an admin's, under the desk; another operator's asset is
 * nothing there, the one refusal.
 *
 * The token is minted once and only its hash stored; the row is pending for
 * seven days. In one transaction, in this order: the asset read under the
 * desk; a LIVE SEAT of that role on that asset for a person with that
 * address refused (`held`) — a race between this read and an acceptance is
 * harmless, because acceptance is idempotent against a live seat; an
 * EXPIRED pending row for the same address, role and asset WITHDRAWN by the
 * minter, *expired — reissued* (addendum 1, ruling 6: a partial index cannot
 * read the clock, so the mint ends the stale row before it begins a new
 * one); then the insert, where the partial index refuses a second pending
 * row (`pending`) — the database's answer, not a read-then-write.
 *
 * THE EVENTS BESIDE THE TRANSACTION, never inside (§2): `recordEvent`
 * commits on its own and `events` is `ledger`'s. The token is in no payload.
 */
export async function inviteToSeat(
  desk: Desk,
  request: { actorUserId: string; assetId: string; email: string; role: SeatRole },
): Promise<SeatInvitationMinted> {
  const tenantId = ownerOrAdminTenant(desk);
  const input = parse(seatInviteSchema, request);
  const email = input.email.toLowerCase();
  const { token, hash: tokenHash } = mintToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SEAT_INVITATION_TTL_DAYS * DAY_MS);
  const invitationId = randomUUID();

  const reissued = await withTenant(tenantId, async (tx) => {
    const [asset] = await tx.select({ id: assets.id }).from(assets).where(eq(assets.id, input.assetId)).limit(1);
    if (!asset) throw new DeskRefusal();

    const live = await tx
      .select({ userId: seats.userId })
      .from(seats)
      .where(and(eq(seats.assetId, input.assetId), eq(seats.role, input.role), isNull(seats.revokedAt)));
    if (live.length > 0) {
      const holders = await tx.select({ email: users.email }).from(users).where(inArray(users.id, live.map((row) => row.userId)));
      if (holders.some((holder) => holder.email.toLowerCase() === email)) throw new SeatActRefusal("held");
    }

    // W4 (ruling 6.3; stop 6): UNDER FORBID, NO INVITATION MAKES ONE PERSON ISSUER AND MEDIATOR — the address that
    // holds the counterpart seat here is refused by the policy's reason, looked up as `held` looks it up. The acceptance
    // asks again with the policy and the seats as they are then (`redeemSeatInvitation`).
    const counterparts = await counterpartHoldersUnderForbid(tx, input.assetId, input.role);
    if (counterparts.length > 0) {
      const holders = await tx.select({ email: users.email }).from(users).where(inArray(users.id, counterparts));
      if (holders.some((holder) => holder.email.toLowerCase() === email)) throw new SeatActRefusal("duties");
    }

    const stale = await tx
      .update(seatInvitations)
      .set({ state: "withdrawn", withdrawnBy: input.actorUserId, withdrawnAt: now, withdrawnReason: SEAT_REISSUED_REASON })
      .where(
        and(
          eq(seatInvitations.assetId, input.assetId),
          eq(seatInvitations.role, input.role),
          eq(seatInvitations.email, email),
          eq(seatInvitations.state, "pending"),
          lte(seatInvitations.expiresAt, now),
        ),
      )
      .returning({ id: seatInvitations.id });

    try {
      await tx.insert(seatInvitations).values({
        id: invitationId,
        tenantId,
        assetId: input.assetId,
        role: input.role,
        email,
        tokenHash,
        expiresAt,
        invitedBy: input.actorUserId,
        invitedAt: now,
      });
    } catch (cause) {
      if (isUniqueViolation(cause, "seat_invitations_one_pending")) throw new SeatActRefusal("pending");
      throw cause;
    }
    return stale.map((row) => row.id);
  });

  for (const staleId of reissued) {
    await recordEvent({
      tenantId,
      stream: `asset:${input.assetId}`,
      type: "SeatInvitationWithdrawn",
      payload: { invitationId: staleId, reason: SEAT_REISSUED_REASON },
      actorUserId: input.actorUserId,
      reference: `seat.invitation.withdrawn:${staleId}`,
    });
  }
  await recordEvent({
    tenantId,
    stream: `asset:${input.assetId}`,
    type: "SeatInvited",
    // THE TOKEN IS ABSENT, deliberately: `events` is append-only, and a
    // credential written there could never be removed.
    payload: { invitationId, assetId: input.assetId, role: input.role, email },
    actorUserId: input.actorUserId,
    reference: `seat.invited:${invitationId}`,
  });
  return { invitationId, token, expiresAt };
}

const seatEndSchema = z.object({ actorUserId: z.string().uuid(), reason: z.string().max(1000) });

/**
 * WITHDRAWS A PENDING SEAT INVITATION (W3 §2) — the owner's or an admin's, a
 * reason required: who, when, why on the row, and `SeatInvitationWithdrawn`
 * beside it. Pending only, in date or not: an accepted one is a seat now
 * (revoke the seat), a withdrawn one is withdrawn — and an id that names no
 * pending row of this operator's is the same answer (`not-pending`), naming
 * nothing.
 *
 * THE INVITATION IS THIS ASSET'S (desk chore 6, addendum 1 §5): the act is
 * posted from an asset's own withdraw page, so the row is ended only under
 * the asset the post names — one of another asset at the same operator is
 * nothing here, the same answer, as one of another operator's is.
 */
export async function withdrawSeatInvitation(
  desk: Desk,
  request: { actorUserId: string; assetId: string; invitationId: string; reason: string },
): Promise<void> {
  const tenantId = ownerOrAdminTenant(desk);
  const input = parse(seatEndSchema.extend({ assetId: z.string().uuid(), invitationId: z.string().uuid() }), request);
  const reason = reasonOf(input.reason);
  const [ended] = await withTenant(tenantId, (tx) =>
    tx
      .update(seatInvitations)
      .set({ state: "withdrawn", withdrawnBy: input.actorUserId, withdrawnAt: new Date(), withdrawnReason: reason })
      .where(and(eq(seatInvitations.id, input.invitationId), eq(seatInvitations.assetId, input.assetId), eq(seatInvitations.state, "pending")))
      .returning({ assetId: seatInvitations.assetId }),
  );
  if (!ended) throw new SeatActRefusal("not-pending");
  await recordEvent({
    tenantId,
    stream: `asset:${ended.assetId}`,
    type: "SeatInvitationWithdrawn",
    payload: { invitationId: input.invitationId, reason },
    actorUserId: input.actorUserId,
    reference: `seat.invitation.withdrawn:${input.invitationId}`,
  });
}

/**
 * REVOKES A LIVE SEAT (W3 §2) — the owner's or an admin's, a reason required:
 * `revoked_at`, `revoked_by` and the reason in `note`, the columns C1a laid
 * down; `SeatRevoked` beside it. From that commit `resolveDesk` never reads
 * the seat, so the card leaves the desk and every page refuses on the next
 * request. A seat no longer live, and a seat of another operator's, are the
 * same answer (`not-live`). An owner may revoke their own seat: seats and
 * memberships are different nouns, and the membership is untouched.
 *
 * THE SEAT IS THIS ASSET'S (desk chore 6, addendum 1 §5): posted from an
 * asset's own revoke page, the seat is ended only under the asset the post
 * names — a live seat of another asset at the same operator is not live
 * here, the same answer (`not-live`), as another operator's is.
 */
export async function revokeSeat(desk: Desk, request: { actorUserId: string; assetId: string; seatId: string; reason: string }): Promise<void> {
  const tenantId = ownerOrAdminTenant(desk);
  const input = parse(seatEndSchema.extend({ assetId: z.string().uuid(), seatId: z.string().uuid() }), request);
  const reason = reasonOf(input.reason);
  const [ended] = await withTenant(tenantId, (tx) =>
    tx
      .update(seats)
      .set({ revokedAt: new Date(), revokedBy: input.actorUserId, note: reason })
      .where(and(eq(seats.id, input.seatId), eq(seats.assetId, input.assetId), isNull(seats.revokedAt)))
      .returning({ assetId: seats.assetId }),
  );
  if (!ended) throw new SeatActRefusal("not-live");
  await recordEvent({
    tenantId,
    stream: `asset:${ended.assetId}`,
    type: "SeatRevoked",
    payload: { seatId: input.seatId, reason },
    actorUserId: input.actorUserId,
    reference: `seat.revoked:${input.seatId}`,
  });
}

/** A live seat on the strip, as the owner or an admin reads it — with its own id, for its revoke form. */
export interface StripSeat {
  seatId: string;
  name: string;
  /** The person's address, as `users` has it — beside the name on the seats page (desk chore 6, §3.4). */
  email: string;
  role: SeatRole;
  grantedBy: string;
  grantedAt: Date;
  /** An invitation became it (its note names one). */
  onAcceptance: boolean;
}

/** A seat invitation on the strip, in its state — `expired` a reading of pending past its time, stored nowhere. */
export interface StripInvitation {
  invitationId: string;
  email: string;
  role: SeatRole;
  state: "pending" | "expired" | "accepted" | "withdrawn";
  invitedBy: string;
  invitedAt: Date;
  expiresAt: Date;
  acceptedBy: string | null;
  acceptedAt: Date | null;
  withdrawnBy: string | null;
  withdrawnAt: Date | null;
  withdrawnReason: string | null;
}

/** A revoked seat, the strip's history. */
export interface StripRevoked {
  seatId: string;
  name: string;
  /** The person's address, as `users` has it — beside the name under Revoked seats (desk chore 6, §3.4). */
  email: string;
  role: SeatRole;
  revokedBy: string;
  revokedAt: Date;
  /** The reason the revoke recorded; null for a seat revoked before W3 wrote one. */
  reason: string | null;
}

/** The strip's administration (W3 §4.6): the live seats one by one, the invitations, the history. */
export interface SeatStrip {
  live: StripSeat[];
  invitations: StripInvitation[];
  revoked: StripRevoked[];
}

/**
 * THE STRIP'S RECORDS (W3 §4.6), for an asset of the desk's — its live seats
 * one by one, oldest grant first; its invitations, oldest first, in their
 * states; its revoked seats, oldest revoke first. Nothing is hidden: the page
 * shows the records to anyone it admits, and the acts to the owner or an
 * admin. People are named as the house names them (`peopleOf`): the
 * display name, else the address — an invitee who has never signed in is
 * their address on the row already. Since desk chore 6 (§3.4) the seats
 * page's records — a live seat's and a revoked one's — carry the person's
 * address beside the name, from the same read.
 */
export async function readSeatStrip(desk: Desk, assetId: string, now: Date = new Date()): Promise<SeatStrip> {
  const input = parse(deskSchema, desk);
  const id = parse(z.string().uuid(), assetId);
  const read = await withTenant(input.tenantId, async (tx) => ({
    seats: await tx
      .select({
        id: seats.id, userId: seats.userId, role: seats.role, grantedBy: seats.grantedBy, grantedAt: seats.grantedAt,
        revokedAt: seats.revokedAt, revokedBy: seats.revokedBy, note: seats.note,
      })
      .from(seats)
      .where(eq(seats.assetId, id)),
    invitations: await tx
      .select({
        id: seatInvitations.id, email: seatInvitations.email, role: seatInvitations.role, state: seatInvitations.state,
        invitedBy: seatInvitations.invitedBy, invitedAt: seatInvitations.invitedAt, expiresAt: seatInvitations.expiresAt,
        acceptedBy: seatInvitations.acceptedBy, acceptedAt: seatInvitations.acceptedAt,
        withdrawnBy: seatInvitations.withdrawnBy, withdrawnAt: seatInvitations.withdrawnAt, withdrawnReason: seatInvitations.withdrawnReason,
      })
      .from(seatInvitations)
      .where(eq(seatInvitations.assetId, id))
      .orderBy(asc(seatInvitations.invitedAt), asc(seatInvitations.id)),
  }));
  const people = await peopleOf([
    ...read.seats.flatMap((row) => [row.userId, row.grantedBy, ...(row.revokedBy ? [row.revokedBy] : [])]),
    ...read.invitations.flatMap((row) => [row.invitedBy, ...(row.acceptedBy ? [row.acceptedBy] : []), ...(row.withdrawnBy ? [row.withdrawnBy] : [])]),
  ]);
  const person = (userId: string): { name: string; email: string } => {
    const found = people.get(userId);
    // Unreachable while every column here keeps its FK to `users`: loud, never blank.
    if (found === undefined) throw new Error("a seat or a seat invitation names a person the identity table does not hold");
    return found;
  };
  const named = (userId: string): string => person(userId).name;
  const byClock = <T extends { at: Date; id: string }>(a: T, b: T) => a.at.getTime() - b.at.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {
    live: read.seats
      .filter((row) => row.revokedAt === null)
      .map((row) => ({ at: row.grantedAt, id: row.id, row }))
      .sort(byClock)
      .map(({ row }) => ({
        seatId: row.id,
        name: named(row.userId),
        // THE ADDRESS BESIDE THE NAME (desk chore 6, §3.4): the seats page shows both.
        email: person(row.userId).email,
        role: row.role,
        grantedBy: named(row.grantedBy),
        grantedAt: row.grantedAt,
        onAcceptance: row.note?.startsWith(`${SEAT_ACCEPTED_NOTE} `) ?? false,
      })),
    invitations: read.invitations.map((row) => ({
      invitationId: row.id,
      email: row.email,
      role: row.role,
      state: row.state === "pending" && judgeExpiry(row.expiresAt, now) === "expired" ? "expired" : row.state,
      invitedBy: named(row.invitedBy),
      invitedAt: row.invitedAt,
      expiresAt: row.expiresAt,
      acceptedBy: row.acceptedBy ? named(row.acceptedBy) : null,
      acceptedAt: row.acceptedAt,
      withdrawnBy: row.withdrawnBy ? named(row.withdrawnBy) : null,
      withdrawnAt: row.withdrawnAt,
      withdrawnReason: row.withdrawnReason,
    })),
    revoked: read.seats
      .flatMap((row) => (row.revokedAt === null ? [] : [{ at: row.revokedAt, id: row.id, row }]))
      .sort(byClock)
      .map(({ row }) => ({
        seatId: row.id,
        name: named(row.userId),
        // THE ADDRESS BESIDE THE NAME (desk chore 6, §3.4): the seats page shows both.
        email: person(row.userId).email,
        role: row.role,
        // A seat revoked before W3 may name nobody as its revoker: the address of nobody is said as such.
        revokedBy: row.revokedBy ? named(row.revokedBy) : "—",
        revokedAt: row.revokedAt as Date,
        reason: row.note,
      })),
  };
}

/**
 * THE SEAT LINK'S INVITATION, UNDER THE DESK (W3 §4.7; addendum 1, ruling
 * 15): the link cookie names an invitation by id, and the asset page shows
 * its mask only when that invitation is this asset's under this desk — so a
 * cookie minted at another operator, or for another asset, shows nothing
 * here (R-26's rule, by construction). The address and the asset; never the
 * token.
 */
export async function readSeatLinkInvitation(desk: Desk, invitationId: string): Promise<{ assetId: string; email: string } | null> {
  const input = parse(deskSchema, desk);
  const id = z.string().uuid().safeParse(invitationId);
  if (!id.success) return null;
  const [row] = await withTenant(input.tenantId, (tx) =>
    tx
      .select({ assetId: seatInvitations.assetId, email: seatInvitations.email })
      .from(seatInvitations)
      .where(eq(seatInvitations.id, id.data))
      .limit(1),
  );
  return row ?? null;
}

/** A seat invitation as its token names it — read before any tenant is bound, by the hash alone (0060's token policy). */
export interface SeatInvitationByToken {
  id: string;
  tenantId: string;
  assetId: string;
  role: SeatRole;
  email: string;
  state: SeatInvitationState;
  expiresAt: Date;
  invitedBy: string;
}

/**
 * The one seat invitation a token names, for someone with no tenant context
 * (W3 §4.7) — through `withInvitationToken` and 0060's token-keyed SELECT
 * policy, as `readInvitationByToken` reads the marketplace's. Holding a token
 * authorises READING the invitation, not accepting it: the redeem applies the
 * address on top, and the seat-link route confirms the cookie's id against
 * it.
 */
export async function readSeatInvitationByToken(token: string): Promise<SeatInvitationByToken | null> {
  if (typeof token !== "string" || token.length === 0 || token.length > 200) return null;
  const rows = await withInvitationToken(hashToken(token), (tx) =>
    tx
      .select({
        id: seatInvitations.id,
        tenantId: seatInvitations.tenantId,
        assetId: seatInvitations.assetId,
        role: seatInvitations.role,
        email: seatInvitations.email,
        state: seatInvitations.state,
        expiresAt: seatInvitations.expiresAt,
        invitedBy: seatInvitations.invitedBy,
      })
      .from(seatInvitations)
      .limit(1),
  );
  return rows[0] ?? null;
}

const seatRedeemSchema = z.object({
  token: z.string().min(1).max(200),
  userId: z.string().uuid(),
  /** The address the session is signed in as — from the session, never a form. */
  email: z.string().email(),
});

/**
 * THE ONE PLACE A SEAT INVITATION IS DECIDED (W3 §2, §4.7) — the redeem route
 * calls it, for a person who signed in a moment ago and for one who was
 * signed in already.
 *
 * THE ORDER IS THE DESIGN, as `redeemInvitation`'s is: the row read by the
 * token's hash, before any tenant is bound — only the token can say which
 * tenant this concerns — and then `withTenant` from the row, never from
 * anything the caller asserts. Judged: accepted or withdrawn by its state,
 * expiry at this instant, and the session's address against the row's — the
 * address decides, not the session. Any of them refuses with its reason, and
 * nothing is written.
 *
 * ACCEPTANCE IS ONE TRANSACTION: the row re-read FOR UPDATE under its tenant
 * (two redeems of one link serialise on it), then the asset's row FOR UPDATE
 * (two acceptances on one asset serialise on it — W4's review), the seat (`granted_by` the
 * inviter, `note` naming the invitation) — or, where a live seat of that role
 * is already the person's, THAT seat and no second (idempotent against a live
 * seat; the race the mint's read leaves open is harmless) — and the
 * invitation accepted with its seat and its person. `SeatAccepted` beside it,
 * never inside. NO TENANT and NO VERDICT: a seat is not an investor-facing
 * gate (the order §2), and a refusal writes nothing.
 */
export async function redeemSeatInvitation(request: { token: string; userId: string; email: string }): Promise<SeatRedeemed> {
  const input = parse(seatRedeemSchema, request);
  const invitation = await readSeatInvitationByToken(input.token);
  if (!invitation) throw new SeatRedeemRefusal("unknown");
  if (invitation.state === "accepted") throw new SeatRedeemRefusal("accepted");
  if (invitation.state === "withdrawn") throw new SeatRedeemRefusal("withdrawn");
  const now = new Date();
  if (judgeExpiry(invitation.expiresAt, now) === "expired") throw new SeatRedeemRefusal("expired");
  if (invitation.email !== input.email.toLowerCase()) throw new SeatRedeemRefusal("address");

  const accepted = await withTenant(invitation.tenantId, async (tx) => {
    const [row] = await tx
      .select({ state: seatInvitations.state, expiresAt: seatInvitations.expiresAt })
      .from(seatInvitations)
      .where(eq(seatInvitations.id, invitation.id))
      .for("update");
    if (!row || row.state === "accepted") throw new SeatRedeemRefusal("accepted");
    if (row.state === "withdrawn") throw new SeatRedeemRefusal("withdrawn");
    if (judgeExpiry(row.expiresAt, now) === "expired") throw new SeatRedeemRefusal("expired");

    // ONE ACCEPTANCE AT A TIME ON THIS ASSET (W4's review): its row FOR UPDATE, as `publishOffering` takes it. Two
    // invitations of one person — the issuer's and the mediator's — accepted at once would otherwise both read no
    // counterpart and both write, the overlap `forbid` refuses. The second waits here, then reads the first's seat.
    await tx.select({ id: assets.id }).from(assets).where(eq(assets.id, invitation.assetId)).for("update");

    const [live] = await tx
      .select({ id: seats.id })
      .from(seats)
      .where(
        and(
          eq(seats.assetId, invitation.assetId),
          eq(seats.userId, input.userId),
          eq(seats.role, invitation.role),
          isNull(seats.revokedAt),
        ),
      )
      .limit(1);
    const seatId = live?.id ?? randomUUID();
    if (!live) {
      // W4 (ruling 6.3; stop 6): THE SAME QUESTION AT ACCEPTANCE, with the policy and the seats as they are NOW — the
      // policy may have changed since the mint, the person may have gained the other seat meanwhile. Asked only where a
      // seat would be written: an acceptance idempotent against a live seat makes no overlap. Thrown inside the
      // transaction, so nothing is written and the invitation stays pending for the owner to withdraw or to expire.
      if ((await counterpartHoldersUnderForbid(tx, invitation.assetId, invitation.role)).includes(input.userId)) {
        throw new SeatRedeemRefusal("duties");
      }
      await tx.insert(seats).values({
        id: seatId,
        tenantId: invitation.tenantId,
        assetId: invitation.assetId,
        userId: input.userId,
        role: invitation.role,
        grantedBy: invitation.invitedBy,
        grantedAt: now,
        note: `${SEAT_ACCEPTED_NOTE} ${invitation.id}`,
      });
    }
    await tx
      .update(seatInvitations)
      .set({ state: "accepted", acceptedAt: now, acceptedBy: input.userId, seatId })
      .where(eq(seatInvitations.id, invitation.id));
    const [operator] = await tx.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, invitation.tenantId));
    // Unreachable while `tenant_id` keeps its FK: the row's tenant exists, and is readable under its own context.
    if (!operator) throw new Error("a seat invitation names a tenant that is not readable under its own context");
    return { seatId, created: !live, slug: operator.slug };
  });

  await recordEvent({
    tenantId: invitation.tenantId,
    stream: `asset:${invitation.assetId}`,
    type: "SeatAccepted",
    payload: { invitationId: invitation.id, seatId: accepted.seatId, userId: input.userId },
    actorUserId: input.userId,
    reference: `seat.accepted:${invitation.id}`,
  });
  return { slug: accepted.slug, assetId: invitation.assetId, seatId: accepted.seatId, created: accepted.created };
}

/* ------------------------------------------------------------------ */
/* SPEC-0005 W4 — the asset's duties policy                             */
/* ------------------------------------------------------------------ */

/**
 * THE ONE KEY'S TWO WORDS (rulings 6.1, 6.3): `permit` — with warning — or
 * `forbid`. The database's CHECK says the same (`asset_policies_duties_check`).
 */
export const DUTIES = ["permit", "forbid"] as const;
export type Duties = (typeof DUTIES)[number];

/**
 * THE SECOND KEY'S FOUR SETTINGS (SPEC-0005 R2a, ruling 3.2) — who decides a subscription: *every* one to a person
 * (level 0); the *offering* decides by its own requirement (level 1, W1's, the default); the policy's *grounds*; an
 * *agent* decides first what the grounds refer (level 3, R2b — *rules-mirror v1*, `decideAsAgent`) — never what the
 * issuer's requirement referred, which is a person's at every level (R2b's addendum 3, A).
 * `asset_policies_referral_check` says the same of the four.
 */
export const REFERRAL_SETTINGS = ["every", "offering", "grounds", "agent"] as const;
export type ReferralSetting = (typeof REFERRAL_SETTINGS)[number];

/**
 * THE POLICY'S FOUR GROUNDS, IN THEIR ORDER (ruling 3.2) — the order a referral row records the ones that held in.
 * `exception` is an open finding on the asset: one an auditor recorded, or re-opened, and has not explained or closed
 * (the reading's F2). `asset_policies_referral_grounds_known` says the same.
 */
export const REFERRAL_GROUNDS = ["first-time", "threshold", "sample", "exception"] as const;
export type ReferralGround = (typeof REFERRAL_GROUNDS)[number];

/**
 * THE SECOND KEY, AS ONE VERSION HOLDS IT: the setting; the grounds ticked, in `REFERRAL_GROUNDS`' order; the
 * threshold in the asset's minor units (I-13) where its ground is ticked; the sample's N where its ground is.
 */
export interface AssetReferral {
  setting: ReferralSetting;
  grounds: readonly ReferralGround[];
  threshold: bigint | null;
  sample: number | null;
}

/** One version of an asset's policy — both keys — as the desk reads it. */
export interface AssetPolicy {
  version: number;
  duties: Duties;
  /** The first version of the run the current word belongs to — *forbids it since v2* stays v2 after a v3 that forbids again. */
  since: number;
  /** The second key (R2a). */
  referral: AssetReferral;
  /** The first version of the run the current referral belongs to — the duties' `since`, for the second key. */
  referralSince: number;
  /** Who recorded it, by display name else address; null is the platform (the migration's v1, a fixture's). */
  author: string | null;
  reason: string;
  recordedAt: Date;
}

/** Whether two versions carry the same referral — the setting, the grounds, the threshold and the sample, all four. */
function sameReferral(a: AssetReferral, b: AssetReferral): boolean {
  return a.setting === b.setting && a.grounds.join() === b.grounds.join() && a.threshold === b.threshold && a.sample === b.sample;
}

/** A version's referral from its row: the grounds in `REFERRAL_GROUNDS`' order, whatever order the array holds. */
function referralOfRow(row: { referral: ReferralSetting; referralGrounds: string[]; referralThreshold: bigint | null; referralSample: number | null }): AssetReferral {
  return {
    setting: row.referral,
    grounds: REFERRAL_GROUNDS.filter((ground) => row.referralGrounds.includes(ground)),
    threshold: row.referralThreshold,
    sample: row.referralSample,
  };
}

/**
 * AN ASSET WITHOUT A POLICY IS A BROKEN ROW (addendum 1, A) — a fault, never a
 * refusal: no page catches it, so a page that meets one fails loudly. 0064
 * wrote v1 for every asset that existed, `createAsset` writes v1 for every new
 * one, and every planter writes its v1 beside its asset.
 */
export class AssetPolicyMissing extends Error {
  readonly name = "AssetPolicyMissing";
  constructor(readonly assetId: string) {
    super(`asset ${assetId} carries no duties policy — every asset has a v1 from its first day (0064)`);
  }
}

/**
 * Why the policy page's act refused (W4) — each the key of its `?msg=` sentence. R2a: `referral`, the second key not
 * understood — no ground under *grounds* or *agent*, a ground under another setting, a threshold or a sample missing,
 * out of range or given where its ground is not ticked. (R2a's `agent` — the setting refused until R2b — is gone with
 * the refusal: R2b records level 3.)
 */
export type PolicyActRefusalReason = "reason" | "version" | "referral";

/** The policy act's refusal: typed, with its reason, so the action maps it to a sentence and never to a fault. */
export class PolicyActRefusal extends Error {
  readonly name = "PolicyActRefusal";
  constructor(readonly reason: PolicyActRefusalReason) {
    super(`the policy act was refused: ${reason}`);
  }
}

/** One person who holds the issuer and the mediator seats on one asset — the overlap the warning names. */
export interface DutiesOverlap {
  userId: string;
  name: string;
  /** The reader is this person: *you hold …*. */
  you: boolean;
}

/** The warning, where there is one: the policy's word and the version it has held since, and each person in the overlap. */
export interface DutiesWarning {
  duties: Duties;
  since: number;
  people: DutiesOverlap[];
}

/** `createAsset`'s v1 reason: the recorder's default, in the words the Duties card reads (W4, stop 1). */
export const ASSET_POLICY_DEFAULT_REASON = "the default";

/**
 * EVERY VERSION OF AN ASSET'S POLICY, NEWEST FIRST (W4, stop 2) — read under
 * the asset's tenant, the recorder named as the desk names people (the display
 * name, else the address; null is the platform). `since` is the first version
 * of the run the row's word belongs to, so a second *forbid* still forbids
 * since the first. An asset with no row reads as none here; `policyOf` is the
 * read that refuses one.
 */
export async function policyHistory(tenantId: string, assetId: string): Promise<AssetPolicy[]> {
  const tenant = parse(z.string().uuid(), tenantId);
  const wanted = z.string().uuid().safeParse(assetId);
  if (!wanted.success) return [];
  const rows = await withTenant(tenant, (tx) =>
    tx
      .select({
        version: assetPolicies.version,
        duties: assetPolicies.duties,
        referral: assetPolicies.referral,
        referralGrounds: assetPolicies.referralGrounds,
        referralThreshold: assetPolicies.referralThreshold,
        referralSample: assetPolicies.referralSample,
        authorUserId: assetPolicies.authorUserId,
        reason: assetPolicies.reason,
        recordedAt: assetPolicies.createdAt,
      })
      .from(assetPolicies)
      .where(eq(assetPolicies.assetId, wanted.data))
      .orderBy(asc(assetPolicies.version)),
  );
  const named = await peopleOf(rows.flatMap((row) => (row.authorUserId === null ? [] : [row.authorUserId])));
  const read: AssetPolicy[] = [];
  for (const row of rows) {
    const previous = read.at(-1);
    const referral = referralOfRow(row);
    read.push({
      version: row.version,
      duties: row.duties,
      since: previous && previous.duties === row.duties ? previous.since : row.version,
      referral,
      referralSince: previous && sameReferral(previous.referral, referral) ? previous.referralSince : row.version,
      author: row.authorUserId === null ? null : (named.get(row.authorUserId)?.name ?? null),
      reason: row.reason,
      recordedAt: row.recordedAt,
    });
  }
  return read.reverse();
}

/**
 * THE CURRENT POLICY OF AN ASSET: ITS HIGHEST VERSION (W4, stop 2), under the
 * asset's tenant. An asset with no row is `AssetPolicyMissing` — a broken row,
 * never a quiet *permit* (addendum 1, A).
 */
export async function policyOf(tenantId: string, assetId: string): Promise<AssetPolicy> {
  const [current] = await policyHistory(tenantId, assetId);
  if (!current) throw new AssetPolicyMissing(assetId);
  return current;
}

/**
 * THE ASSET'S TOKEN EXPONENT (R2a, the reading's F7): its chain row's `decimals`, read through `chain`'s seam (iron
 * rule 5 — the row is `chain`'s), and 0 where the asset has no chain row. The policy's threshold is stored in the
 * minor units `orders.tokens` counts in, so the page parses a typed threshold with it and prints a stored one with it.
 */
export async function tokenExponentOf(tenantId: string, assetId: string): Promise<number> {
  const row = await new ChainSeam().chainAssetFor({ tenantId: parse(z.string().uuid(), tenantId), assetId: parse(z.string().uuid(), assetId) });
  return row?.decimals ?? 0;
}

/* ------------------------------------------------------------------ */
/* SPEC-0005 R2a — the policy report (stop 5; M-8)                       */
/* ------------------------------------------------------------------ */

/** The report's period (stop 5; the reading's §3): a calendar month in UTC — its first instant to the next month's, the last second within — or all. */
export type ReportPeriod = { kind: "month"; year: number; month: number } | { kind: "all" };

/**
 * How a case on the report closed: a person's decision, an agent's (R2b — none yet), the rules' (a cleared case nobody
 * took, the engine's affirmation landed), the chain's (a case a person had, whose settlement left `pending` with no
 * decision of ours — any party may reject an instruction, and the gateway records it; R2a's review, 3), or not yet.
 */
export type ReportClosed =
  | { by: "person"; act: "affirm" | "refuse"; name: string; at: Date }
  // R2b: THE AGENT BY NAME AND VERSION, from its row — what the Closed cell and the file say.
  | { by: "agent"; act: "affirm" | "refuse"; agent: string; at: Date }
  | { by: "rules" }
  | { by: "chain"; state: Exclude<SettlementState, "pending"> }
  | null;

/** One hold on a case, as the report counts it — the case file's derivation (W2 §4.12): its span held, and whether it lapsed unrenewed. */
export interface ReportHold {
  by: string;
  from: Date;
  heldMs: number;
  inForce: boolean;
  expiredUnrenewed: boolean;
}

/**
 * ONE CASE ON THE REPORT (stop 5 (a)): a referral row — its order, its clock, what held and the version it was judged
 * under (a row from before R2a counts under v1, the offering's requirement, which judged it: referred by
 * `offering`, cleared by nothing) — the settlement it became, how it closed, whether a person took it, its holds.
 */
export interface PolicyReportCase {
  orderId: string;
  settlementId: string | null;
  referredAt: Date;
  outcome: "referred" | "cleared";
  record: ReferralRecord;
  closed: ReportClosed;
  /** A person held it or decided it — for a cleared case, the hand that took it from the engine (addendum 1, D). */
  taken: boolean;
  holds: readonly ReportHold[];
}

/** THE REPORT'S READ (stop 5 (a)): the asset's versions, newest first, with what each set; the filter as read; the cases, newest first. */
export interface PolicyReport {
  versions: readonly { version: number; recordedAt: Date; referral: AssetReferral }[];
  version: number | null;
  period: ReportPeriod;
  exponent: number;
  cases: readonly PolicyReportCase[];
  /** The viewer's own cases were left out — a party reads no grounds of their own (rule 19; R2a's review, 1). */
  ownLeftOut: boolean;
}

/** A period's two instants, in UTC: from its first, to the next month's first — null for all. */
function periodBounds(period: ReportPeriod): { from: Date; to: Date } | null {
  if (period.kind === "all") return null;
  return { from: new Date(Date.UTC(period.year, period.month - 1, 1)), to: new Date(Date.UTC(period.year, period.month, 1)) };
}

/** The years a period may name — the read's bounds, and the address's (`reportQueryOf`), from this one place (R2a's review, 2). */
export const REPORT_YEARS = { from: 2000, to: 9999 } as const;

const reportRequestSchema = z.object({
  version: z.number().int().min(1).nullable(),
  period: z.union([
    z.object({ kind: z.literal("month"), year: z.number().int().min(REPORT_YEARS.from).max(REPORT_YEARS.to), month: z.number().int().min(1).max(12) }),
    z.object({ kind: z.literal("all") }),
  ]),
});

/**
 * THE POLICY REPORT (SPEC-0005 R2a, stop 5; M-8; drawing 5; addendum 1, D) — for the Settlements tab's three readers
 * (`settlementsReaderOn`: the owner or an admin, the mediator seat, the auditor seat) and nobody else: a party sees
 * nothing new, for this is no investor's page. Under the asset's tenant: the referral rows of the asset's offerings
 * under the version asked (every version for null) and within the period (a UTC calendar month, or all), newest
 * first; the settlement each became, through `chain`'s seam by the asset; its decision (`decisions`, by its author's
 * kind), or the engine's affirmation for a cleared case nobody took (`mediationsLanded`, one read); its holds, each as
 * the case file derives it. NOTHING IS STORED: every figure is `policyReportFigures` over these rows, at read time.
 *
 * NONE OF THE VIEWER'S OWN CASES (rule 19; R2a's review, 1): a mediator or an auditor may be the investor behind a
 * case — the queue's own comparison, the order's user, or the viewer's account on its legs — and a case's grounds are
 * about its investor. So their own are left out of the rows, the figures and the file alike, as the tab's exception
 * count leaves them out (W2's addendum 1, ruling 13): the numbers are true for their reader and say nothing about
 * their own case; the page says that some were left out.
 */
export async function policyReport(
  desk: Desk,
  assetId: string,
  /** The person viewing. REQUIRED, as the queue's is — null names nobody, said on purpose. */
  viewerUserId: string | null,
  request: { version: number | null; period: ReportPeriod },
  now = new Date(),
): Promise<PolicyReport> {
  const scope = settlementsReaderOn(desk, assetId);
  const asked = parse(reportRequestSchema, request);
  const bounds = periodBounds(asked.period);
  const read = await withTenant(scope.tenantId, async (tx) => {
    const versions = await tx
      .select({
        version: assetPolicies.version,
        recordedAt: assetPolicies.createdAt,
        referral: assetPolicies.referral,
        referralGrounds: assetPolicies.referralGrounds,
        referralThreshold: assetPolicies.referralThreshold,
        referralSample: assetPolicies.referralSample,
      })
      .from(assetPolicies)
      .where(eq(assetPolicies.assetId, scope.assetId))
      .orderBy(desc(assetPolicies.version));
    const conditions = [eq(offerings.assetId, scope.assetId)];
    // A ROW FROM BEFORE R2a COUNTS UNDER v1 — the offering's requirement judged it.
    if (asked.version !== null) conditions.push(sql`coalesce(${referrals.policyVersion}, 1) = ${asked.version}`);
    if (bounds) conditions.push(sql`${referrals.createdAt} >= ${bounds.from.toISOString()}::timestamptz and ${referrals.createdAt} < ${bounds.to.toISOString()}::timestamptz`);
    const rows = await tx
      .select({
        orderId: referrals.orderId,
        outcome: referrals.outcome,
        grounds: referrals.grounds,
        policyVersion: referrals.policyVersion,
        referredAt: referrals.createdAt,
        id: referrals.id,
        investorUserId: participations.userId,
      })
      .from(referrals)
      .innerJoin(offerings, and(eq(offerings.tenantId, referrals.tenantId), eq(offerings.id, referrals.offeringId)))
      .innerJoin(orders, and(eq(orders.tenantId, referrals.tenantId), eq(orders.id, referrals.orderId)))
      .innerJoin(participations, and(eq(participations.tenantId, orders.tenantId), eq(participations.id, orders.participationId)))
      .where(and(...conditions))
      .orderBy(desc(referrals.createdAt), desc(referrals.id));
    return { versions, rows };
  });

  const [exponent, mine] = await Promise.all([tokenExponentOf(scope.tenantId, scope.assetId), viewerParticipations(scope.tenantId, viewerUserId)]);
  const versionsRead = read.versions.map((row) => ({ version: row.version, recordedAt: row.recordedAt, referral: referralOfRow(row) }));
  const referralOfVersion = new Map(versionsRead.map((row) => [row.version, row.referral]));

  // THE SETTLEMENT EACH BECAME, by its order — through `chain`'s seam, by the asset (iron rule 5).
  const settlements = await new ChainSeam().settlementsOfAsset(scope);
  const settlementOf = new Map(settlements.flatMap((settlement) => (settlement.orderId ? [[settlement.orderId, settlement] as const] : [])));
  // THE VIEWER'S OWN, LEFT OUT (rule 19): the queue's comparison — the investor behind the order, or their account on its legs.
  const ownCase = (row: { orderId: string; investorUserId: string }): boolean => {
    if (viewerUserId === null) return false;
    const settlement = settlementOf.get(row.orderId);
    return row.investorUserId === viewerUserId || (settlement !== undefined && onTheirLegs(settlement, mine));
  };
  const kept = read.rows.filter((row) => !ownCase(row));
  const ids = kept.flatMap((row) => {
    const settlement = settlementOf.get(row.orderId);
    return settlement ? [settlement.id] : [];
  });
  const facts = await withTenant(scope.tenantId, async (tx) => ({
    decisions:
      ids.length === 0
        ? []
        : await tx
            .select({
              settlementId: decisions.settlementId, authorKind: decisions.authorKind, agent: decisions.agent, userId: decisions.userId, act: decisions.act,
              decidedAt: decisions.decidedAt,
            })
            .from(decisions)
            .where(inArray(decisions.settlementId, ids)),
    holds:
      ids.length === 0
        ? []
        : await tx
            .select({ id: holds.id, settlementId: holds.settlementId, userId: holds.userId, createdAt: holds.createdAt, expiresAt: holds.expiresAt })
            .from(holds)
            .where(inArray(holds.settlementId, ids))
            .orderBy(desc(holds.createdAt), desc(holds.id)),
  }));
  const names = await peopleNamed([...facts.decisions.flatMap((row) => (row.userId ? [row.userId] : [])), ...facts.holds.map((row) => row.userId)]);
  const named = (userId: string | null): string => (userId ? (names.get(userId) ?? userId) : "");
  const decisionOf = new Map(facts.decisions.map((row) => [row.settlementId, row]));
  // THE ENGINE'S LANDINGS, ONE READ (F11): every cleared case's birth verdict.
  const landed = await new ChainSeam().mediationsLanded(
    scope.tenantId,
    kept.flatMap((row) => {
      const settlement = settlementOf.get(row.orderId);
      return row.outcome === "cleared" && settlement?.verdictId ? [{ settlementId: settlement.id, verdictId: settlement.verdictId }] : [];
    }),
  );

  const cases = kept.map((row): PolicyReportCase => {
    const settlement = settlementOf.get(row.orderId) ?? null;
    const version = row.policyVersion ?? 1;
    const referral = referralOfVersion.get(version);
    if (!referral) throw new AssetPolicyMissing(scope.assetId);
    // A ROW FROM BEFORE R2a: the offering's requirement referred it, or nothing held — as v1 says, from the row's outcome.
    const grounds = causesOfRow(row);
    const record: ReferralRecord = { setting: row.policyVersion === null ? "offering" : referral.setting, grounds, version, threshold: referral.threshold, sample: referral.sample, exponent };
    const decided = settlement ? decisionOf.get(settlement.id) : undefined;
    const holdRows = settlement ? facts.holds.filter((hold) => hold.settlementId === settlement.id) : [];
    // EACH HOLD AS THE CASE FILE JUDGES IT — the one derivation, `holdStanding` (W2 §4.12) — and the span it held.
    const caseHolds = holdRows.map((hold, i): ReportHold => {
      const standing = holdStanding(hold, i > 0 ? holdRows[i - 1] : undefined, decided?.decidedAt ?? null, now);
      return {
        by: named(hold.userId),
        from: hold.createdAt,
        heldMs: Math.max(0, standing.end.getTime() - hold.createdAt.getTime()),
        inForce: standing.status === "in force",
        expiredUnrenewed: standing.status === "expired",
      };
    });
    const taken = decided !== undefined || holdRows.length > 0;
    const closed: ReportClosed = decided
      ? decidedBy(decided, named)
      : row.outcome === "cleared" && !taken && settlement !== null && landed.has(settlement.id)
        ? { by: "rules" }
        : // A CASE A PERSON HAD — referred, or cleared and taken — whose settlement the chain ended with none of ours.
          // A cleared case nobody took stays the engine's: it is in no queue and on no count of what is still open.
          (row.outcome === "referred" || taken) && settlement !== null && settlement.domainState !== "pending"
          ? { by: "chain", state: settlement.domainState }
          : null;
    return { orderId: row.orderId, settlementId: settlement?.id ?? null, referredAt: row.referredAt, outcome: row.outcome, record, closed, taken, holds: caseHolds };
  });
  return { versions: versionsRead, version: asked.version, period: asked.period, exponent, cases, ownLeftOut: kept.length < read.rows.length };
}

/**
 * A DECISION ROW ON THE REPORT, BY ITS AUTHOR'S KIND — exhaustive (R2a's review): a person's, an agent's. The rule
 * engine's is a kind the table allows and nothing writes; the report has no words for it, so it throws rather than
 * reading as a person with no name — the slice that first writes one words it.
 */
function decidedBy(
  decided: { authorKind: "person" | "rule_engine" | "agent"; agent: string | null; act: "affirm" | "refuse"; userId: string | null; decidedAt: Date },
  named: (userId: string | null) => string,
): Exclude<ReportClosed, null> {
  switch (decided.authorKind) {
    case "person":
      return { by: "person", act: decided.act, name: named(decided.userId), at: decided.decidedAt };
    case "agent":
      if (decided.agent === null) throw new Error("an agent's decision row names no agent — decisions_agent_names_itself should have refused it");
      return { by: "agent", act: decided.act, agent: decided.agent, at: decided.decidedAt };
    case "rule_engine":
      throw new Error("a decision row by the rule engine, which nothing writes and the report cannot word");
  }
}

/** THE REPORT'S FIGURES (stop 5 (a); addendum 1, D) — derived from the cases, never stored. */
export interface PolicyReportFigures {
  subscriptions: number;
  cleared: { all: number; byRules: number; taken: number };
  /** `ended`: the chain ended it with no decision of ours — neither still open nor decided (R2a's review, 3). */
  referred: { all: number; affirmed: number; refused: number; byAgent: number; ended: number; open: number };
  /** How the cases a person had — referred, or cleared and taken — closed (addendum 1, D). */
  closed: { affirmed: number; refused: number; byAgent: number; ended: number; open: number };
  /** Referrals by ground: a case counts once per ground it holds, in the causes' order — the grounds that appear. */
  byGround: readonly { cause: ReferralCause; count: number }[];
  /** Time in queue over the closed ones — from the referral's clock to the decision — or null where none closed. */
  queue: { medianMs: number; longest: { ms: number; settlementId: string | null }; withinADay: number; closed: number } | null;
  holds: { count: number; cases: number; heldMs: number; expiredUnrenewed: number };
}

const CAUSE_ORDER: readonly ReferralCause[] = ["every", "offering", ...REFERRAL_GROUNDS];

/**
 * THE FIGURES (stop 5 (a)): how many subscriptions; the cleared — by the rules, or taken by a person (addendum 1, D)
 * — and the referred, by how they closed; how every case a person had closed; the referrals by ground; the time in
 * queue over the closed ones — the median (the two middles' mean, floored, for an even count), the longest and its
 * settlement, how many within a day; the holds — how many, on how many cases, the time held in all, how many lapsed
 * unrenewed. Pure: the page's sentence, its cards and its tests read the same numbers.
 */
export function policyReportFigures(cases: readonly PolicyReportCase[]): PolicyReportFigures {
  const referred = cases.filter((c) => c.outcome === "referred");
  const cleared = cases.filter((c) => c.outcome === "cleared");
  const personal = cases.filter((c) => c.outcome === "referred" || c.taken);
  const tally = (list: readonly PolicyReportCase[]) => ({
    affirmed: list.filter((c) => c.closed?.by === "person" && c.closed.act === "affirm").length,
    refused: list.filter((c) => c.closed?.by === "person" && c.closed.act === "refuse").length,
    byAgent: list.filter((c) => c.closed?.by === "agent").length,
    ended: list.filter((c) => c.closed?.by === "chain").length,
    open: list.filter((c) => c.closed === null).length,
  });
  const byGround = CAUSE_ORDER.map((cause) => ({ cause, count: referred.filter((c) => c.record.grounds.includes(cause)).length })).filter((g) => g.count > 0);
  const spans = personal.flatMap((c) =>
    c.closed !== null && (c.closed.by === "person" || c.closed.by === "agent") ? [{ ms: c.closed.at.getTime() - c.referredAt.getTime(), settlementId: c.settlementId }] : [],
  );
  const sorted = [...spans].sort((a, b) => a.ms - b.ms);
  const middle = Math.floor(sorted.length / 2);
  const queue =
    sorted.length === 0
      ? null
      : {
          medianMs: sorted.length % 2 === 1 ? (sorted[middle]?.ms ?? 0) : Math.floor(((sorted[middle - 1]?.ms ?? 0) + (sorted[middle]?.ms ?? 0)) / 2),
          longest: sorted[sorted.length - 1] ?? { ms: 0, settlementId: null },
          withinADay: sorted.filter((span) => span.ms <= DAY_MS).length,
          closed: sorted.length,
        };
  const allHolds = cases.flatMap((c) => c.holds);
  return {
    subscriptions: cases.length,
    cleared: { all: cleared.length, byRules: cleared.filter((c) => !c.taken).length, taken: cleared.filter((c) => c.taken).length },
    referred: { all: referred.length, ...tally(referred) },
    closed: tally(personal),
    byGround,
    queue,
    holds: {
      count: allHolds.length,
      cases: cases.filter((c) => c.holds.length > 0).length,
      heldMs: allHolds.reduce((sum, hold) => sum + hold.heldMs, 0),
      expiredUnrenewed: allHolds.filter((hold) => hold.expiredUnrenewed).length,
    },
  };
}

const policyRecordSchema = z.object({
  duties: z.enum(DUTIES),
  /** The second key as posted — its setting a known word; its grounds, threshold and sample judged by `validReferral`. */
  referral: z.object({
    setting: z.enum(REFERRAL_SETTINGS),
    grounds: z.array(z.string()).max(REFERRAL_GROUNDS.length * 2),
    threshold: z.bigint().nullable(),
    sample: z.number().int().nullable(),
  }),
  reason: z.string().max(1000),
  actorUserId: z.string().uuid(),
  /** The version the form showed — a version is never below 1. */
  basedOn: z.number().int().min(1),
});

/** The sample's ceiling — `referral_sample` is an `integer`; one in two thousand million is past any use. */
export const REFERRAL_SAMPLE_MAX = 2_147_483_647;

/**
 * THE SECOND KEY, JUDGED BEFORE ANYTHING IS WRITTEN (R2a, stop 2 (a)) — the database's CHECKs say the same, so a
 * refusal here is the first word and a refusal there a fault. Every ground a known one, at most once, kept in
 * `REFERRAL_GROUNDS`' order; at least one under *grounds* and under *agent* (R2b: the agent decides what they refer),
 * none under *every* or *offering*; a threshold — the asset's minor units, I-13 — exactly when its ground is ticked, and then
 * above zero; a sample exactly when its ground is ticked, and then a whole number of two or more.
 */
function validReferral(posted: { setting: ReferralSetting; grounds: readonly string[]; threshold: bigint | null; sample: number | null }): AssetReferral {
  const known = new Set<string>(REFERRAL_GROUNDS);
  if (posted.grounds.some((ground) => !known.has(ground)) || new Set(posted.grounds).size !== posted.grounds.length) throw new PolicyActRefusal("referral");
  const grounds = REFERRAL_GROUNDS.filter((ground) => posted.grounds.includes(ground));
  // CONDITIONS UNDER LEVEL 2 AND LEVEL 3 ALIKE (R2b): the agent decides what the conditions refer, so it has some.
  if ((posted.setting === "grounds" || posted.setting === "agent") !== grounds.length > 0) throw new PolicyActRefusal("referral");
  const ticked = (ground: ReferralGround) => grounds.includes(ground);
  // THE COLUMN'S BOUND HERE TOO, not only in the page's parser (R2a's review): a direct caller is judged the same.
  if (ticked("threshold") !== (posted.threshold !== null) || (posted.threshold !== null && (posted.threshold <= 0n || posted.threshold > TOKEN_AMOUNT_MAX))) {
    throw new PolicyActRefusal("referral");
  }
  if (ticked("sample") !== (posted.sample !== null) || (posted.sample !== null && (posted.sample < 2 || posted.sample > REFERRAL_SAMPLE_MAX))) {
    throw new PolicyActRefusal("referral");
  }
  return { setting: posted.setting, grounds, threshold: posted.threshold, sample: posted.sample };
}

/**
 * RECORDS THE NEXT VERSION OF AN ASSET'S POLICY (W4, stop 2; ruling 6.1) — the
 * owner's or an admin's, under the desk; another operator's asset, nobody's or
 * an id that is not one is the one refusal. The reason trimmed and refused
 * blank, as a revoke's is.
 *
 * THE VERSION'S KEY IS THE REFEREE: the next version is the highest plus one,
 * read and written in one transaction, and two people recording at once both
 * read the same highest — the database's unique key lets the first in and
 * refuses the second by name (`PolicyActRefusal("version")`), never a silent
 * overwrite and never a lock the desk holds.
 *
 * AND THE FORM SAYS WHAT IT WAS BASED ON (W4's review): `basedOn`, the version
 * the page showed. A page opened before someone else recorded is refused by the
 * same name rather than recording over a policy its reader never saw — the key
 * referees the moment, `basedOn` the minutes before it.
 *
 * THE EVENT AFTER THE TRANSACTION, as the seats' acts write theirs
 * (`recordEvent` commits on its own; addendum 1, J): `AssetPolicyRecorded` on
 * `asset:<id>`, carrying the version, the word, the referral (R2a), the author
 * and the reason.
 *
 * BOTH KEYS, ONE VERSION (R2a, ruling 3.1): the duties and the referral are
 * recorded together, whatever changed — one page, one reason, one version.
 * The referral is judged before anything is written (`validReferral`).
 */
export async function recordPolicy(
  desk: Desk,
  assetId: string,
  request: { duties: Duties; referral: { setting: ReferralSetting; grounds: readonly string[]; threshold: bigint | null; sample: number | null }; reason: string; actorUserId: string; basedOn: number },
): Promise<{ version: number; duties: Duties; referral: AssetReferral }> {
  const tenantId = ownerOrAdminTenant(desk);
  const wanted = z.string().uuid().safeParse(assetId);
  if (!wanted.success) throw new DeskRefusal();
  const input = parse(policyRecordSchema, { ...request, referral: { ...request.referral, grounds: [...request.referral.grounds] } });
  const referral = validReferral(input.referral);
  // THE REASON'S FLOOR (desk chore 10, ruling 3.4): ten characters after trimming, as the seats' acts.
  const reason = pastTheFloor(input.reason);
  if (reason === null) throw new PolicyActRefusal("reason");

  let version: number;
  try {
    version = await withTenant(tenantId, async (tx) => {
      const [asset] = await tx.select({ id: assets.id }).from(assets).where(eq(assets.id, wanted.data)).limit(1);
      if (!asset) throw new DeskRefusal();
      const [current] = await tx
        .select({ version: assetPolicies.version })
        .from(assetPolicies)
        .where(eq(assetPolicies.assetId, wanted.data))
        .orderBy(desc(assetPolicies.version))
        .limit(1);
      if (!current) throw new AssetPolicyMissing(wanted.data);
      // A STALE PAGE IS REFUSED, NOT OBEYED: someone recorded since this form was drawn.
      if (current.version !== input.basedOn) throw new PolicyActRefusal("version");
      const next = current.version + 1;
      await tx.insert(assetPolicies).values({
        tenantId,
        assetId: wanted.data,
        version: next,
        duties: input.duties,
        referral: referral.setting,
        referralGrounds: [...referral.grounds],
        referralThreshold: referral.threshold,
        referralSample: referral.sample,
        authorUserId: input.actorUserId,
        reason,
      });
      return next;
    });
  } catch (cause) {
    if (isUniqueViolation(cause, "asset_policies_version_key")) throw new PolicyActRefusal("version");
    throw cause;
  }

  await recordEvent({
    tenantId,
    stream: `asset:${wanted.data}`,
    type: "AssetPolicyRecorded",
    payload: {
      version,
      duties: input.duties,
      // THE THRESHOLD AS ITS DIGITS: a count in minor units is a bigint, and JSON has none.
      referral: { setting: referral.setting, grounds: referral.grounds, threshold: referral.threshold?.toString() ?? null, sample: referral.sample },
      authorUserId: input.actorUserId,
      reason,
    },
    actorUserId: input.actorUserId,
    reference: `asset.policy.recorded:${wanted.data}:${version}`,
  });
  return { version, duties: input.duties, referral };
}

/**
 * THE WARNING'S ONE FUNCTION (W4, stop 5; rulings 6.2, 6.6): who holds the
 * issuer seat AND the mediator seat on this asset, under its policy — one entry
 * per person, in the seats' own order (oldest grant first, `listAssetSeats`),
 * the reader marked so the words can say *you* — or null where nobody does,
 * so a page with no overlap reads exactly as it did before W4. An auditor's
 * seat conflicts with nothing. The three surfaces — the seats page, the
 * Overview's Seats card, the case page's decision card — draw from this one
 * answer; the words are `words.ts`'s.
 */
export function dutiesWarning(policy: AssetPolicy, liveSeats: readonly AssetSeat[], readerUserId: string): DutiesWarning | null {
  const people = liveSeats
    .filter((seat) => seat.roles.includes("issuer") && seat.roles.includes("mediator"))
    .map((seat) => ({ userId: seat.userId, name: seat.name, you: seat.userId === readerUserId }));
  return people.length === 0 ? null : { duties: policy.duties, since: policy.since, people };
}

/** One row of the Inbox: the Mediate tab's row, with the asset it belongs to (W3 §4.9). */
export interface InboxRow extends MediationRow {
  assetId: string;
  assetName: string;
}

/** One pending, in-date seat invitation as the owner's Inbox lists it (W3 §2). */
export interface InboxInvitation {
  invitationId: string;
  assetId: string;
  assetName: string;
  email: string;
  role: SeatRole;
  /** The inviter by display name, else address. */
  invitedBy: string;
  invitedAt: Date;
}

/**
 * A SETTLEMENT RAISED BY OTHERS AWAITING THE OPERATOR'S VERDICT, as the Desk
 * lists it for the owner or an admin (desk chore 8c, §0.6; addendum 1, A2):
 * the act's own set — external, no verdict linked, no refusal recorded — with
 * its asset named and its clock as the queue reads it.
 */
export interface InboxStranger {
  kind: "stranger";
  assetId: string;
  assetName: string;
  settlementId: string;
  raisedAt: Date;
  clock: RaisedClock;
}

/**
 * THE DESK'S ONE LIST (desk chore 8c, §0.6): the mediator's cases and the
 * strangers awaiting the operator's verdict, in the queue's order across both
 * kinds — a hold expired at the top, then oldest first.
 */
export function awaitingInOrder(inbox: Inbox): (InboxRow | InboxStranger)[] {
  return expiredFirst<InboxRow | InboxStranger>([...inbox.rows, ...(inbox.strangers ?? [])], (row) => row.kind !== "stranger" && row.holder.kind === "hold-expired");
}

/**
 * THE STRANGERS AWAITING THE OPERATOR'S VERDICT — the act's own set (desk chore
 * 8c, §0.6; addendum 1, A2): external, no verdict linked (`verdict_id is null`,
 * the seam's *awaiting*), no refusal recorded under its reference. ONE MAKER,
 * which the Desk's rows and the shell's count both call (A2's condition), so
 * the two cannot drift. The operator's own read, `listIngestedForRefusal`.
 */
async function strangersAwaiting(tenantId: string): Promise<IngestedSettlementView[]> {
  return (await listIngestedForRefusal(tenantId)).filter((row) => !row.refusalRecorded).map((row) => row.settlement);
}

/** A person's Inbox at one operator (W3 §2, §4.9). */
export interface Inbox {
  /** The settlements awaiting a decision on the assets the person mediates, oldest first — a hold expired at the top. */
  rows: InboxRow[];
  /** For the owner or an admin: the operator's pending, in-date seat invitations, oldest first; null for anyone else. */
  invitations: InboxInvitation[] | null;
  /** For the owner or an admin: the settlements raised by others awaiting the operator's verdict, as rows (desk chore 8c); null for anyone else. */
  strangers: InboxStranger[] | null;
}

/**
 * WHAT AWAITS A PERSON ACROSS A SET OF THE DESK'S MEDIATED ASSETS (W3 §4.9) —
 * the Mediate tab's own row-building (`queueRowsOf`) over each asset's
 * settlements, through the seam, filtered to the acts that are open as
 * `gateOf` says (`openActs`; addendum 1, ruling 8): referred and undecided,
 * pending, no verdict carried — or cleared and held by a person (chain chore
 * 4), the hold in force or lapsed. Held and hold-expired rows are open rows with
 * their marker; the viewer's own case is listed without its grounds, as the
 * tab lists it. In the tab's order across the set — a hold expired at the top,
 * then oldest first — each with its asset named.
 *
 * FOR THE MEDIATOR SEAT ON EACH ASSET (`mediatedAsset`): a set naming an asset
 * the desk does not mediate is the one refusal.
 */
export async function listAwaiting(desk: Desk, assetIds: readonly string[], viewerUserId: string | null): Promise<InboxRow[]> {
  const scopes = [...new Set(assetIds)].map((assetId) => mediatedAsset(desk, assetId));
  if (scopes.length === 0) return [];
  const tenantId = scopes[0]!.tenantId;
  const named = await withTenant(tenantId, (tx) =>
    tx.select({ id: assets.id, name: assets.name }).from(assets).where(inArray(assets.id, scopes.map((scope) => scope.assetId))),
  );
  const nameOf = new Map(named.map((row) => [row.id, row.name]));
  const seam = new ChainSeam();
  const perAsset = await Promise.all(
    scopes.map(async (scope) => {
      const open = await openActs(scope.tenantId, await seam.settlementsOfAsset(scope));
      const { rows } = await queueRowsOf(scope, open, viewerUserId);
      const assetName = nameOf.get(scope.assetId);
      // Unreachable while a seat keeps its same-tenant key to its asset: loud, never blank.
      if (assetName === undefined) throw new Error("a mediated asset is not readable under its own tenant");
      return rows.map((row): InboxRow => ({ ...row, assetId: scope.assetId, assetName }));
    }),
  );
  return queueOrder(perAsset.flat());
}

/**
 * A PERSON'S INBOX AT THE DESK'S OPERATOR (W3 §2, §4.9): the rows awaiting
 * them across the assets they hold a live mediator seat on — the desk's
 * seats, live by construction (ruling 19); and for the owner or an admin, the
 * operator's pending, in-date seat invitations across its assets, oldest
 * first, and the settlements raised by others awaiting the operator's verdict
 * AS ROWS (desk chore 8c, §0.6) — each its asset, its settlement and its
 * clock, oldest first, from the one maker the shell's count calls
 * (`strangersAwaiting`). Anyone else: null for both, and the page says
 * nothing of them.
 */
export async function inboxFor(desk: Desk, viewerUserId: string): Promise<Inbox> {
  const { tenantId, assetIds } = mediatedAssetsOf(desk);
  const rows = await listAwaiting(desk, assetIds, viewerUserId);
  if (!ownsOrAdministers(desk)) return { rows, invitations: null, strangers: null };

  const now = new Date();
  const pending = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: seatInvitations.id, assetId: seatInvitations.assetId, assetName: assets.name, email: seatInvitations.email,
        role: seatInvitations.role, invitedBy: seatInvitations.invitedBy, invitedAt: seatInvitations.invitedAt, expiresAt: seatInvitations.expiresAt,
      })
      .from(seatInvitations)
      .innerJoin(assets, eq(assets.id, seatInvitations.assetId))
      .where(eq(seatInvitations.state, "pending"))
      .orderBy(asc(seatInvitations.invitedAt), asc(seatInvitations.id)),
  );
  const inDate = pending.filter((row) => judgeExpiry(row.expiresAt, now) === "in date");
  const names = await peopleNamed(inDate.map((row) => row.invitedBy));
  // THE STRANGERS, AS ROWS (desk chore 8c, §0.6): each named by its asset — a same-tenant read of platform's own table.
  const awaiting = await strangersAwaiting(tenantId);
  const named = awaiting.length === 0
    ? []
    : await withTenant(tenantId, (tx) =>
        tx.select({ id: assets.id, name: assets.name }).from(assets).where(inArray(assets.id, [...new Set(awaiting.map((s) => s.assetId))])),
      );
  const assetName = new Map(named.map((row) => [row.id, row.name]));
  const strangers = oldestFirst(
    awaiting.map((s): InboxStranger => {
      const name = assetName.get(s.assetId);
      // Unreachable while a chain asset keeps its same-tenant key to its asset: loud, never blank.
      if (name === undefined) throw new Error("a settlement's asset is not readable under its own tenant");
      const { at, clock } = raisedClock(s.raisedAt, s.createdAt);
      return { kind: "stranger", assetId: s.assetId, assetName: name, settlementId: s.id, raisedAt: at, clock };
    }),
  );
  return {
    rows,
    invitations: inDate.map((row) => ({
      invitationId: row.id,
      assetId: row.assetId,
      assetName: row.assetName,
      email: row.email,
      role: row.role,
      invitedBy: names.get(row.invitedBy) ?? row.invitedBy,
      invitedAt: row.invitedAt,
    })),
    strangers,
  };
}

/**
 * THE ACT IS OPEN, AS `gateOf` SAYS IT (W3; addendum 1, ruling 8): a
 * settlement of ours with an order behind it, its domain state `pending`, no
 * decision made, and either its referral `referred` with no verdict carried
 * (R-16), or cleared and held by a person (chain chore 4). Read from
 * `platform`'s own rows — the referrals by order, the decisions and the holds
 * by settlement — and nothing else: no verdicts, no names. A party's own case
 * is still open (it is listed without its grounds; I-6 keeps the act from them
 * in the case file), and a held one is open with its marker. The Inbox's rows
 * and the shell's count both ask this, so they cannot disagree.
 *
 * A CLEARED CASE A PERSON HAS HELD IS THEIRS TO FINISH (chain chore 4;
 * addendum 1, C). A cleared case is the engine's until a person takes it, and
 * a laid hand is final (ruling 9.3) — so a held cleared case, its hold in force
 * or lapsed, is in nobody's queue unless it is here. The hold is the desk's own
 * row, read here; the hand beside it is the engine's, read there. A lapsed one
 * comes to the top as `queueOrder` orders every expired hold.
 */
async function openActs(tenantId: string, settlements: readonly AssetSettlementView[]): Promise<AssetSettlementView[]> {
  const ours = settlements.filter((s) => s.origin === "platform" && s.orderId !== null && s.domainState === "pending");
  if (ours.length === 0) return [];
  const read = await withTenant(tenantId, async (tx) => ({
    referrals: await tx
      .select({ orderId: referrals.orderId, outcome: referrals.outcome })
      .from(referrals)
      .where(inArray(referrals.orderId, ours.map((s) => s.orderId as string))),
    decided: await tx
      .select({ settlementId: decisions.settlementId })
      .from(decisions)
      .where(inArray(decisions.settlementId, ours.map((s) => s.id))),
    held: await tx
      .selectDistinct({ settlementId: holds.settlementId })
      .from(holds)
      .where(inArray(holds.settlementId, ours.map((s) => s.id))),
  }));
  const outcomeOf = new Map(read.referrals.map((row) => [row.orderId, row.outcome]));
  const decided = new Set(read.decided.map((row) => row.settlementId));
  const held = new Set(read.held.map((row) => row.settlementId));
  return ours.filter((s) => {
    if (decided.has(s.id)) return false;
    const outcome = outcomeOf.get(s.orderId as string);
    if (outcome === "referred") return s.verdictId === null;
    return outcome === "cleared" && held.has(s.id);
  });
}

/** The assets the desk's person mediates at its operator — `resolveDesk` reads live seats only, so these are live by construction (ruling 19). */
function mediatedAssetsOf(desk: Desk): { tenantId: string; assetIds: string[] } {
  const input = parse(deskSchema, desk);
  return { tenantId: input.tenantId, assetIds: [...new Set(input.seats.filter((seat) => seat.role === "mediator").map((seat) => seat.assetId))] };
}

/**
 * THE SHELL'S COUNT (W3 §2, §4.9): the settlement rows the Inbox would list
 * for this desk's person — a narrow read of its own, run on every page under
 * the slug, so it reads the settlements through `chain`'s seam (`platform`
 * may not read `chain_settlements`) and `openActs`' two tables, and nothing
 * the rows carry: no case names, no verdicts, no people. Invitations do not
 * count — they wait on someone else. FOR THE OWNER OR AN ADMIN, the strangers
 * awaiting their verdict count too (desk chore 8c; addendum 1, A2): they are
 * rows under *Awaiting you*, from the one maker `inboxFor` calls — so the menu
 * reads *Desk · 3* over *Awaiting you · 3*, never a number apart. Pinned
 * equal to `inboxFor`'s rows and strangers by test.
 */
export async function countAwaiting(desk: Desk): Promise<number> {
  const { tenantId, assetIds } = mediatedAssetsOf(desk);
  const seam = new ChainSeam();
  const settlements = (await Promise.all(assetIds.map((assetId) => seam.settlementsOfAsset({ tenantId, assetId })))).flat();
  const strangers = ownsOrAdministers(desk) ? (await strangersAwaiting(tenantId)).length : 0;
  return (await openActs(tenantId, settlements)).length + strangers;
}
