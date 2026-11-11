import { redirect } from "next/navigation";
import { type AssetTabId, type Desk, DeskRefusal, type ExceptionStatus, admitIssuerOrAdmin, ownerOrAdminDesk, resolveDesk } from "@/modules/platform";

/**
 * THE OPERATOR A POSTED FORM NAMES, AND WHERE ITS PAGES LIVE (desk chore 1;
 * desk chore 4).
 *
 * A server action that read a page's `slug` from a render's closure would
 * BIND — Next then drops the `$ACTION_ID_…` field, and the smoke selects forms
 * by it (Framework traps; rule 9 fired long ago). So the slug travels in the
 * form, as every desk form carries it, and is read back here and nowhere
 * else: never trusted, but proven — `ownerOrAdminDesk` resolves it against
 * the person's own standing and asks for the owner's or an admin's
 * membership there. A forged slug resolves only to a desk the person could
 * have acted at anyway (the order §2).
 *
 * THE ADDRESSES ARE WRITTEN ONCE (addendum 1, item 17): the helpers below own
 * the base and the encoding, and each redirect writes its code as a literal
 * after them — `banner-codes.test.ts` reads codes only as literal
 * `?msg=`/`?error=` text, so a helper that took the code would blind it. The
 * issuance page's `issuanceAt` and `issuanceRefused` retired with the page
 * (desk chore 4): its address answers a redirect that spells its own target.
 */

/**
 * THE TREE'S ADDRESSES (desk chore 4): where an operator's pages sit, each
 * segment spelled once, here — the menu builds its words and its marks from
 * them, and the pages and their actions their links and their redirects.
 * Named `…Path`, not `…At`: `entitiesAt` and `assetsAt` are the reads.
 */
export function operatorPath(slug: string): string {
  return `/o/${encodeURIComponent(slug)}`;
}

/** The legal entities list. */
export const entitiesPath = (slug: string): string => `${operatorPath(slug)}/entities`;

/** An entity's page. */
export const entityPath = (slug: string, entityId: string): string => `${entitiesPath(slug)}/${entityId}`;

/** The legal entity's form page. */
export const newEntityPath = (slug: string): string => `${entitiesPath(slug)}/new`;

/** An asset's form page, its issuer the entity in the address. */
export const newAssetPath = (slug: string, entityId: string): string => `${entityPath(slug, entityId)}/assets/new`;

/** Where every asset's page sits — the prefix *Legal entities* stays bold beneath. */
export const assetsPrefix = (slug: string): string => `${operatorPath(slug)}/assets/`;

/** An asset's page — on a tab, when one is named. */
export const assetPath = (slug: string, assetId: string, tab?: AssetTabId): string =>
  `${assetsPrefix(slug)}${assetId}${tab === undefined ? "" : `?tab=${tab}`}`;

/** An offering's form page, its asset the one in the address. */
export const newOfferingPath = (slug: string, assetId: string): string => `${assetPath(slug, assetId)}/offerings/new`;

/** An offering's orders, beneath its asset (desk chore 4, §2.5). */
export const offeringPath = (slug: string, assetId: string, offeringId: string): string =>
  `${assetPath(slug, assetId)}/offerings/${offeringId}`;

/** An order's evidence, beneath its asset. */
export const orderPath = (slug: string, assetId: string, orderId: string): string => `${assetPath(slug, assetId)}/orders/${orderId}`;

/**
 * A DRAFT'S PUBLISH FORM, a page of its own beneath its offering (desk chore 5,
 * §3.5; the charter's §2a rule 2): an act is never inline on a reading page.
 */
export const publishPath = (slug: string, assetId: string, offeringId: string): string =>
  `${offeringPath(slug, assetId, offeringId)}/publish`;

/**
 * AN ASSET'S SEATS PAGE (desk chore 6, §3.3, §3.8), beneath its asset: three
 * tables and the invite form — where seats are administered.
 */
export const seatsPath = (slug: string, assetId: string): string => `${assetPath(slug, assetId)}/seats`;

/**
 * AN ASSET'S EVIDENCE (desk chore 7, §3.2), beneath its asset: what the chain
 * recorded for it, with full precision — the page the On chain card links to,
 * where the asset is on chain.
 */
export const evidencePath = (slug: string, assetId: string): string => `${assetPath(slug, assetId)}/evidence`;

/**
 * AN ASSET'S TOKENIZE PAGE (desk chore 7, §3.4), beneath its asset: the act on
 * a page of its own (the charter's §2a rule 2), linked from the On chain card
 * for a holder of the operator while the asset has no chain row.
 */
export const tokenizePath = (slug: string, assetId: string): string => `${assetPath(slug, assetId)}/tokenize`;

/**
 * THE CASE'S ACTS, A CLOSED LIST (desk chore 8a, §3.2; the order §0.2): the
 * act in an act page's address is one of these four or the route's 404,
 * parsed before anything is read.
 */
export const CASE_ACTS = ["affirm", "refuse", "hold", "complete"] as const;
export type CaseActName = (typeof CASE_ACTS)[number];

/** An address's act as one of the four, or null — a member of the list by value, never a name the prototype lends. */
export function caseActOf(value: string): CaseActName | null {
  return (CASE_ACTS as readonly string[]).includes(value) ? (value as CaseActName) : null;
}

/**
 * A CASE, A PAGE OF ITS OWN (desk chore 8a, §3.2), beneath its asset: the case
 * file as four cards, the acts the gates admit as links in its decision card.
 * The Mediate table's Settlement cell and the Desk's awaiting rows link here.
 */
export const casePath = (slug: string, assetId: string, settlementId: string): string => `${assetPath(slug, assetId)}/cases/${settlementId}`;

/** AN ACT ON A CASE, A PAGE OF ITS OWN (§3.2): beneath the case, the act in the address — one of `CASE_ACTS`. */
export const caseActPath = (slug: string, assetId: string, settlementId: string, act: CaseActName): string =>
  `${casePath(slug, assetId, settlementId)}/${act}`;

/** REFUSING A SETTLEMENT RAISED BY OTHERS, A PAGE OF ITS OWN (§3.3), beneath the asset: the Settlements tab's *Refuse* links here. */
export const refuseSettlementPath = (slug: string, assetId: string, settlementId: string): string =>
  `${assetPath(slug, assetId)}/settlements/${settlementId}/refuse`;

/**
 * THE AUDITOR'S THREE ACTS ON AN EXCEPTION (desk chore 8b, §3.5; the order
 * §0.5): the closed list an exception's act page parses its address against
 * before anything is read — `ACTS_BY_STATUS` in `words.ts` names, of these,
 * the ones each status admits.
 */
export const EXCEPTION_ACTS = ["explain", "close", "reopen"] as const;
export type ExceptionActName = (typeof EXCEPTION_ACTS)[number];

/**
 * THE STATUS EACH ACT SETS — the one map from the auditor's act to the
 * platform's status (R-45, chain chore 3): the action posts by it, and
 * `ACTS_BY_STATUS` reads it backwards over the platform's table of admitted
 * changes.
 */
export const STATUS_OF_ACT = { explain: "explained", close: "closed", reopen: "open" } as const satisfies Record<ExceptionActName, ExceptionStatus>;

/** The act that sets `status` — `STATUS_OF_ACT` read backwards. */
export function actSetting(status: ExceptionStatus): ExceptionActName {
  const act = EXCEPTION_ACTS.find((name) => STATUS_OF_ACT[name] === status);
  if (act === undefined) throw new Error(`no act sets the status ${status}`);
  return act;
}

/** An address's act as one of the three, or null — a member of the list by value, never a name the prototype lends. */
export function auditActOf(value: string): ExceptionActName | null {
  return (EXCEPTION_ACTS as readonly string[]).includes(value) ? (value as ExceptionActName) : null;
}

/**
 * AN EXCEPTION'S ACT, A PAGE OF ITS OWN (desk chore 8b, §3.5; the order
 * §10.2): beneath its asset, the key encoded once — `exceptionKey`'s colons
 * travel as `%3A` — and the act in the address.
 */
export const exceptionActPath = (slug: string, assetId: string, key: string, act: ExceptionActName): string =>
  `${assetPath(slug, assetId)}/exceptions/${encodeURIComponent(key)}/${act}`;

/** RECORDING AN EXCEPTION, A PAGE OF ITS OWN (§3.5): beside the exceptions' dynamic segment, as `offerings/new` sits. */
export const recordExceptionPath = (slug: string, assetId: string): string => `${assetPath(slug, assetId)}/exceptions/new`;

/** ATTESTING, A PAGE OF ITS OWN (§3.5): beside the attestations' files. */
export const attestPath = (slug: string, assetId: string): string => `${assetPath(slug, assetId)}/attestations/new`;

/** A LIVE SEAT'S REVOKE PAGE (§3.5), beneath its asset's seats page: an act on a page of its own. */
export const revokeSeatPath = (slug: string, assetId: string, seatId: string): string => `${seatsPath(slug, assetId)}/${seatId}/revoke`;

/** A PENDING OR EXPIRED INVITATION'S WITHDRAW PAGE (§3.6), beneath its asset's seats page. */
export const withdrawInvitationPath = (slug: string, assetId: string, invitationId: string): string =>
  `${seatsPath(slug, assetId)}/invitations/${invitationId}/withdraw`;

/** THE POLICY'S FORM (SPEC-0005 W4, ruling 6.4; R2a, both keys), a page of its own beneath its asset's seats page. */
export const policyPath = (slug: string, assetId: string): string => `${seatsPath(slug, assetId)}/policy`;

/** THE POLICY REPORT (SPEC-0005 R2a, stop 5), a page beneath the policy's — and its file beside it. */
export const policyReportPath = (slug: string, assetId: string): string => `${policyPath(slug, assetId)}/report`;
export const policyReportCsvPath = (slug: string, assetId: string): string => `${policyPath(slug, assetId)}/report.csv`;

/**
 * A GROUND'S CHECKBOX, BY ITS OWN NAME (R2a, stop 2 (b)) — `ground-first-time`, `ground-threshold`, … — the page draws
 * one per ground and the act asks for each by name, so a form posts every ground it ticks as a field of its own.
 */
export const groundField = (ground: string): string => `ground-${ground}`;

/** The ruleset library. */
export const rulesetsPath = (slug: string): string => `${operatorPath(slug)}/rulesets`;

/** The compiler's form page. */
export const newRulesetPath = (slug: string): string => `${rulesetsPath(slug)}/new`;

/** The operator's marketplaces. */
export const marketplacesPath = (slug: string): string => `${operatorPath(slug)}/marketplaces`;

/** The marketplace's form page. */
export const newMarketplacePath = (slug: string): string => `${marketplacesPath(slug)}/new`;

/** The operator's investor invitations. */
export const invitationsPath = (slug: string): string => `${operatorPath(slug)}/invitations`;

/** The investor invitation's form page. */
export const newInvitationPath = (slug: string): string => `${invitationsPath(slug)}/new`;

/**
 * The desk the posted form names, for its owner or an admin — or a redirect
 * to `refused(slug, formData)`, the page that form belongs to, whose own gate
 * then answers with the one refusal. The form rides along (W3, addendum 1
 * ruling 14) so a refusal on an asset's page can name the asset; the issuance
 * and marketplaces pages' refusals ignore it. DECIDED OUTSIDE ANY `try` the
 * caller holds: `redirect()` works by throwing (Framework traps).
 */
export async function operatorFrom(
  formData: FormData,
  userId: string,
  refused: (slug: string, formData: FormData) => string,
): Promise<{ desk: Desk; slug: string }> {
  const slug = String(formData.get("slug") ?? "");
  // A POST THAT NAMES NO OPERATOR has nowhere to be answered: it is nobody's form.
  if (slug === "") redirect("/");
  let desk: Desk | null = null;
  try {
    desk = await ownerOrAdminDesk(userId, slug);
  } catch (cause) {
    if (!(cause instanceof DeskRefusal)) throw cause;
  }
  if (desk === null) redirect(refused(slug, formData));
  return { desk, slug };
}

/**
 * THE ISSUER SEAT'S OWN WRITES (SPEC-0005 W4, ruling 6.5) — the desk the posted
 * form names, for its owner or an admin OR A LIVE ISSUER SEAT ON THE ASSET the
 * form's hidden field names: `resolveDesk`, then `admitIssuerOrAdmin` — the
 * Offerings and Orders tabs' own gate — on that asset. A seat on another asset,
 * a mediator's or an auditor's seat on this one, a plain member and a stranger
 * are redirected to `refused(slug, formData)`, the page the form belongs to,
 * whose own gate then answers. Three acts take it — a new offering, publishing
 * a draft, tokenising; every other act on the asset stays `operatorFrom`'s.
 * DECIDED OUTSIDE ANY `try` the caller holds: `redirect()` works by throwing.
 */
export async function issuerOrAdminFrom(
  formData: FormData,
  userId: string,
  assetId: string,
  refused: (slug: string, formData: FormData) => string,
): Promise<{ desk: Desk; slug: string }> {
  const slug = String(formData.get("slug") ?? "");
  // A POST THAT NAMES NO OPERATOR has nowhere to be answered: it is nobody's form.
  if (slug === "") redirect("/");
  let desk: Desk | null = null;
  try {
    const resolved = await resolveDesk(userId, slug);
    admitIssuerOrAdmin(resolved, assetId);
    desk = resolved;
  } catch (cause) {
    if (!(cause instanceof DeskRefusal)) throw cause;
  }
  if (desk === null) redirect(refused(slug, formData));
  return { desk, slug };
}

/**
 * Is this desk admitted to an offering's orders and an order's evidence — the
 * owner, an admin, or the issuer seat on `assetId` (addendum 1, item 7)?
 * `admitIssuerOrAdmin`'s refusal answers false, so the page can decide its
 * `notFound()` outside any `try`; any other fault is thrown.
 */
export function admitted(desk: Desk, assetId: string): boolean {
  try {
    admitIssuerOrAdmin(desk, assetId);
    return true;
  } catch (cause) {
    if (cause instanceof DeskRefusal) return false;
    throw cause;
  }
}
