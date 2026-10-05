import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { InvestorBanner, searchParamsSchema } from "./_components/messages";
import { readInviteToken } from "@/app/_lib/invite-cookie";
import { humanise } from "@/app/_lib/humanise";
import { readVerificationRef, setVerificationRef } from "@/app/_lib/verification-ref-cookie";
import { logDriverError } from "@/app/_lib/log";
import { logRefusal } from "@/log";
import { getSession } from "@/auth";
import { INVESTOR_CATEGORIES, verificationEnv } from "@/modules/compliance";
import { ChainSeam } from "@/modules/chain";
import type { SettlementState } from "@/modules/chain";
import { HOLDINGS_WORDS, holdingLine } from "./_words";
import { InvalidAmountError, assertCurrency, formatMoney } from "@/modules/ledger";
import {
  type VisibleOffering,
  declareCategorisation,
  getPublicMarketplace,
  type OrderPage,
  type OwnOrder,
  listEligibleOfferings,
  listOwnHoldings,
  listOwnOrders,
  NoStandingError,
  OfferingNotOpenError,
  OrderTermsMismatchError,
  submitOrder,
  UnknownOfferingError,
  readParticipantStanding,
  startVerificationForParticipant,
} from "@/modules/platform";

/**
 * The investor's gated surface — a SEPARATE route from `/m/<slug>` on purpose
 * (SPEC-0003).
 *
 * Construction over behaviour, for a regulatory invariant. The public page keeps
 * no code path to offering data at all, so ADR-0013's "no offering reaches an
 * anonymous reader" is a property of the routing rather than of a condition
 * somebody has to keep getting right. It also lets the two pages disagree about
 * caching: the brand page may be cached freely, while this one must never be —
 * a cached verified render served to the next visitor is a leak RLS cannot stop.
 *
 * This step brings the door and the pending state. Step 4 gives it offerings.
 */
export const dynamic = "force-dynamic";

/**
 * Derived from `compliance`'s vocabulary, never restated — the compile form's
 * precedent exactly. Labels are GENERATED rather than mapped, because a label
 * map holds the values as keys and would defeat `investor-categories.test.ts`
 * while looking like it had solved the problem.
 */
const CATEGORIES = INVESTOR_CATEGORIES.map((value) => ({ value, label: humanise(value) }));

/**
 * FOUR WORDS, and no fifth thing (SPEC-0003 step 6, founder ruling 1).
 *
 * An investor learns WHAT happened to their own order. WHY is the operator's
 * evidence, and it stays there: no reason codes, no ruleset version, no verdict.
 * The banner at submission already told them the outcome, and grounds on this
 * surface would let someone infer why an offering they cannot see was withheld —
 * ADR-0013's default-deny failing from the inside out.
 *
 * "Processing" exists because the policy has no status filter. A `submitted` row
 * IS visible to its owner by design: a decision that has not landed is still
 * their order, and an owner who sees nothing where they just pressed a button
 * presses it again. The happy path never leaves one for more than a moment,
 * which is exactly why smoke plants one rather than waiting for one.
 */
const ORDER_WORDS: Record<OwnOrder["status"], string> = {
  submitted: "Processing",
  accepted: "Accepted",
  refused: "Not eligible",
  unfilled: "Fully subscribed",
  // A PERSON'S REFUSAL AFTER ACCEPTANCE (SPEC-0005 W1, addendum 3 #5): the
  // investor's words are unchanged — the order WAS accepted, and the settlement
  // line beside it says "Returned" (I-8). Typed over every status, so a sixth
  // cannot reach this page as its raw word.
  returned: "Accepted",
};

/**
 * C52 — SETTLEMENT IN PLAIN WORDS, and only plain words.
 *
 * The same discipline as `ORDER_WORDS` one level down: an investor learns WHAT
 * is happening to their order, never WHY or by what mechanism. No settlement
 * reference, no extrinsic hash, no verdict, no subscan link — those are the
 * operator's evidence and they stay on the operator's screen.
 *
 * "Settling" carries chain `Pending` AND chain `Executed`, which is C38's
 * collapse showing through: `Executed` means every affirmation is in, NOT that
 * the asset moved, so telling an investor it had settled would be the one lie
 * this whole state machine exists to prevent.
 *
 * `reverted` reads as "Returned" rather than "Reverted": the word an investor
 * needs is what happened to their money, not the name of the mechanism that
 * did it.
 */
const SETTLEMENT_WORDS: Record<SettlementState, string> = {
  pending: "Settling",
  settled: "Settled",
  rejected: "Not completed",
  reverted: "Returned",
};

/**
 * THE INVESTOR'S HOLDINGS (PR 11, item 3; C52) — one sentence per asset held,
 * or the one sentence for none. FINISHED SENTENCES ONLY: the projection's
 * sum, the asset's name and the row count are translated in the page, on the
 * server, and this component is handed strings — the RSC payload carries
 * exactly what renders and nothing of the chain's (rule 19; the smoke sweeps
 * the reassembled payload for the column names, the account key and the
 * chain code with holdings planted).
 */
function Holdings({ lines }: { lines: readonly string[] }) {
  return (
    <section className="mt-6 flex flex-col gap-2">
      <h2 className="text-lg font-semibold tracking-tight">Your holdings</h2>
      {/* KEYED BY POSITION, not by the sentence: two issuers of one tenant may
          each name an asset alike (`assets_tenant_entity_name_key` is per
          entity), and two equal sentences would be two equal keys. The list
          is static, so the position is the identity. */}
      <ul data-holdings className="flex flex-col gap-1 text-sm">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

function OwnOrders({
  page,
  settlementWords,
}: {
  page: OrderPage<OwnOrder>;
  /**
   * ALREADY IN PLAIN WORDS, mapped on the server before it ever gets here.
   *
   * Passing the domain state and mapping it in the component would put
   * "reverted" into the RSC payload Next serialises into the page — invisible
   * to a reader, present in the source, and exactly the vocabulary this surface
   * is supposed not to carry. Smoke asserts the word's absence, which is how
   * that was found rather than reasoned about.
   */
  settlementWords: Map<string, string>;
}) {
  if (page.rows.length === 0) return null;

  return (
    <section className="mt-6 flex flex-col gap-2">
      <h2 className="text-lg font-semibold tracking-tight">Your orders</h2>
      <ul className="flex flex-col gap-2 text-sm">
        {page.rows.map((order) => (
          <li
            key={order.id}
            className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-neutral-300 p-3"
          >
            <span className="font-medium">{ORDER_WORDS[order.status]}</span>
            {/* ABSENT, NOT BLANK. An order with no settlement yet shows nothing
                here rather than a hopeful word — an accepted order whose chain
                work has not been raised has genuinely not begun settling, and
                saying "Settling" would be describing a state that does not
                exist. */}
            {settlementWords.has(order.id) ? (
              <span className="text-neutral-600">{settlementWords.get(order.id)}</span>
            ) : null}
            <span className="text-neutral-600">
              {order.tokens.toString()} tokens ·{" "}
              {/* Through the registry, like every other amount on this page. */}
              {formatMoney({
                amount: order.amountMinor,
                currency: assertCurrency(order.currency),
              })}
            </span>
            <time dateTime={order.createdAt.toISOString()} className="font-mono text-xs text-neutral-500">
              {order.createdAt.toISOString().slice(0, 10)}
            </time>
          </li>
        ))}
      </ul>
      {/* NO SILENT CAPS. A list that quietly stops is a list that lies about what
          happened, and on a record of someone's own money that is the whole
          failure. */}
      {page.truncated ? (
        <p className="text-xs text-neutral-500">
          Showing your {page.rows.length} most recent orders.
        </p>
      ) : null}
    </section>
  );
}

/**
 * What an eligible participant sees.
 *
 * AN INELIGIBLE OFFERING IS ABSENT, NOT DISABLED (founder ruling). There is no
 * "2 offerings you cannot see", no greyed card and no count of the filtered
 * list — because a greyed card is still a financial promotion made to someone
 * the operator never assessed for it, and s21 does not care that the button was
 * disabled. The filtering happened before this component was handed anything.
 *
 * The empty state says nothing about WHY. "No offerings available to you" is
 * true whether the venue has none, or has some this participant's ruleset
 * excludes — and distinguishing those would leak the existence of a deal to
 * someone not admitted to it.
 */
function OfferingList({
  offerings,
  slug,
  action,
}: {
  offerings: VisibleOffering[];
  slug: string;
  action: (formData: FormData) => Promise<void>;
}) {
  if (offerings.length === 0) {
    return (
      <p className="text-sm text-neutral-600">
        There are no offerings available to you at this venue right now.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {offerings.map((offering) => (
        <li key={offering.id} className="rounded border border-neutral-300 p-4">
          <h2 className="font-semibold tracking-tight">{offering.name}</h2>
          <p className="mt-1 text-sm text-neutral-600">{offering.assetName}</p>
          <p className="mt-2 text-sm">
            {/* Through the registry, not straight from the column: the database
                constrains the SHAPE of a currency code, the registry decides
                which ones this platform knows how to format (ADR-0011). A code
                that passed the CHECK and is unknown here should throw rather
                than render with a guessed exponent. */}
            {formatMoney({
              amount: offering.pricePerTokenMinor,
              currency: assertCurrency(offering.currency),
            })}{" "}
            per token · {offering.tokensOffered.toString()} offered
          </p>

          {/* The venue and the offering travel in the FORM, not the closure.
              See `placeOrder` — this file would otherwise be paying for the
              same binding mistake a fifth time.

              `clientRef` is the idempotency key (B23), minted per RENDER. A
              double-tap on a slow connection resubmits the same hidden value
              and buys once; reloading the page mints a fresh one, which is a
              new intent and legitimately a second order. It cannot be derived
              inside the action — an action that invents a key on every call
              has no way to recognise its own retry. */}
          <form action={action} className="mt-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="offeringId" value={offering.id} />
            <input type="hidden" name="clientRef" value={randomUUID()} />
            <label htmlFor={`tokens-${offering.id}`} className="text-sm text-neutral-600">
              Tokens
              <input
                id={`tokens-${offering.id}`}
                name="tokens"
                required
                inputMode="numeric"
                pattern="[1-9][0-9]*"
                className="ml-2 w-28 rounded border border-neutral-300 p-2"
              />
            </label>
            <button type="submit" className="rounded bg-neutral-900 p-2 text-sm text-white">
              Invest
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export default async function InvestPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const parsed = searchParamsSchema.safeParse(await searchParams);
  const { msg } = parsed.success ? parsed.data : {};

  const marketplace = await getPublicMarketplace(slug);
  if (!marketplace) redirect("/");

  const session = await getSession();
  if (!session) {
    // `flow=invite` is a non-secret marker. It is what lets sign-in tell "this
    // person is joining a venue" from "this person is an operator" — and, when
    // the cookie is missing, tell BOTH from an ambiguous case it must refuse
    // rather than guess. Without it a lost cookie would silently provision a
    // tenant, which is invariant 1 failing quietly.
    redirect((await readInviteToken()) ? "/sign-in?flow=invite" : "/sign-in");
  }

  // Holding a token? Spend it in the route handler next door, not here.
  //
  // Redemption's last act is clearing the cookie, and a Server Component may not
  // modify a cookie during render — this page tried to, and returned 500 to any
  // invitee who actually arrived holding one. Reading a cookie here is fine;
  // writing one is not, so the write lives where writes are allowed.
  if (await readInviteToken()) redirect(`/m/${slug}/invest/redeem`);

  const standing = await readParticipantStanding(session.userId, slug);
  if (!standing) {
    /*
     * A REFUSED INVITATION IS THE ONE THING WORTH SAYING HERE, and this gate
     * threw all five of them away.
     *
     * `redeem/route.ts` types five refusals — used, expired, wrong email, wrong
     * venue, unknown — and redirects here carrying the code. Every one of them
     * fails BEFORE the participation is inserted, so `standing` is null and the
     * next line sent the person to `/` and, from there, to the issuer's surface
     * reading "This account does not operate a marketplace". Nothing about the
     * invitation. And redemption has already spent the cookie, so the link they
     * were holding is gone too: five carefully typed refusals, delivered as a
     * shrug about something else.
     *
     * INSIDE THE BRANCH, NOT ABOVE IT. Hoisting the message above the gate
     * looks tidier and breaks the case that works today — an EXISTING
     * participant arriving with a bad second invitation has standing, and must
     * still see their offerings and order history with the refusal on top,
     * rather than being diverted to a bare notice.
     *
     * DISCLOSES NOTHING NEW. Every code here is a fact about the invitation the
     * holder presented, which they already have; none of them says whether this
     * venue exists, who is in it, or what it contains. ADR-0013's default-deny
     * is the routing below, and it is untouched.
     */
    if (msg?.startsWith("invite_")) {
      return (
        <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-8">
          <h1 className="text-2xl font-semibold tracking-tight">{marketplace.name}</h1>
          <InvestorBanner code={msg} />
          <p className="text-sm text-neutral-600">
            Ask the operator for a new invitation, then open the link they send you.
          </p>
        </main>
      );
    }

    // Signed in, at a real venue, but with no participation here and nothing to
    // explain: this person was never invited to it. Nothing about the venue's
    // contents is disclosed — ADR-0013's default-deny is the routing, not a
    // condition.
    redirect("/");
  }

  /**
   * SUBJECT-INITIATED (founder ruling). A plain form posting a server action, so
   * it works with scripting off like every other form in this app.
   *
   * It reads `participationId` from the FORM rather than closing over
   * `standing` — closing over a render value binds the action, and Next then
   * omits the `$ACTION_ID_…` hidden field that `pnpm smoke` selects forms by.
   * Invisible in a browser, fatal to the harness; it has cost three debugging
   * rounds in this repo (CLAUDE.md, Framework traps).
   */
  async function startVerification(formData: FormData): Promise<void> {
    "use server";
    const active = await getSession();
    if (!active) redirect("/sign-in");

    const participationId = String(formData.get("participationId") ?? "");
    // The venue comes from the FORM too, for the same reason the participation
    // does. Closing over `slug` — a render value — is what BINDS the action, and
    // Next then encodes it without the `$ACTION_ID_…` hidden field. It is the
    // fourth time this repo has paid for that; CLAUDE.md's Framework traps
    // section says to read what the closure captures before writing
    // `"use server"`, which is advice worth taking.
    const venue = String(formData.get("slug") ?? "");
    const current = await readParticipantStanding(active.userId, venue);
    // Re-read rather than trusted: the form field names a participation, and the
    // only acceptable one is the one this session already holds at this venue.
    if (!current || current.participationId !== participationId) redirect("/");

    try {
      const started = await startVerificationForParticipant({
        participationId: current.participationId,
        userId: active.userId,
        tenantId: current.tenantId,
      });
      // Stub only, and shown once. See verification-ref-cookie.ts for why this
      // exists at all: with a real provider the reference belongs to the vendor
      // and never comes back here.
      if (started.providerRef) await setVerificationRef(started.providerRef);
    } catch (cause) {
      logDriverError("platform", "startVerificationForParticipant", cause);
      redirect(`/m/${venue}/invest?msg=verification_failed`);
    }
    redirect(`/m/${venue}/invest`);
  }

  /**
   * The investor states what they are (B5a's first non-test caller).
   *
   * Same shape as `startVerification` above, for the same hard-won reason:
   * every value comes from the FORM, never from the closure. Closing over a
   * render value binds the action and Next omits the `$ACTION_ID_…` field —
   * four rounds of debugging, and #62's sweep now fails smoke on it.
   */
  async function declare(formData: FormData): Promise<void> {
    "use server";
    const active = await getSession();
    if (!active) redirect("/sign-in");

    const participationId = String(formData.get("participationId") ?? "");
    const venue = String(formData.get("slug") ?? "");
    const category = String(formData.get("investorCategory") ?? "");

    const current = await readParticipantStanding(active.userId, venue);
    if (!current || current.participationId !== participationId) redirect("/");

    try {
      await declareCategorisation({
        participationId: current.participationId,
        userId: active.userId,
        tenantId: current.tenantId,
        investorCategory: category,
      });
    } catch (cause) {
      logDriverError("platform", "declareCategorisation", cause);
      redirect(`/m/${venue}/invest?msg=declaration_failed`);
    }
    redirect(`/m/${venue}/invest`);
  }

  /**
   * The investor commits (SPEC-0003 step 5).
   *
   * EVERY VALUE FROM THE FORM, for the fifth time in this file's history and the
   * same hard-won reason: closing over a render value BINDS the action, Next
   * then omits the `$ACTION_ID_…` hidden field, and `pnpm smoke` — which selects
   * forms by exactly that field — stops seeing the form. The offering id is in
   * the form for this reason and no other; it is re-validated inside
   * `submitOrder` against the participation's own venue, so a forged one buys
   * nothing.
   *
   * THE REFUSAL DECISION HAPPENS BEFORE THE `try`. `redirect()` works by
   * throwing, so a redirect raised inside a try block is caught by its own catch
   * and rewritten into whatever generic message that catch reports — a designed
   * refusal turned into a shrug, which is exactly what happened to the
   * invite-lost path in #52.
   */
  async function placeOrder(formData: FormData): Promise<void> {
    "use server";
    const active = await getSession();
    if (!active) redirect("/sign-in");

    const venue = String(formData.get("slug") ?? "");
    const offeringId = String(formData.get("offeringId") ?? "");
    const tokens = String(formData.get("tokens") ?? "");
    const clientRef = String(formData.get("clientRef") ?? "");

    let outcome: Awaited<ReturnType<typeof submitOrder>>;
    try {
      outcome = await submitOrder({
        userId: active.userId,
        marketplaceSlug: venue,
        offeringId,
        tokens,
        clientRef,
      });
    } catch (cause) {
      // The one refusal a person can act on: an amount past what this system can
      // represent. Typed, so it can be told apart from a fault and shown as
      // advice rather than as "something went wrong" (founder ruling, Q9).
      if (cause instanceof InvalidAmountError) {
        redirect(`/m/${venue}/invest?msg=order_amount`);
      }
      // THE TYPED REFUSALS, ENUMERATED (issue #92, defect 2). Every one of these
      // is `submitOrder` DECIDING no — no verified standing at this venue, no
      // such offering, the offering is not open, the same client reference
      // already carries different terms. None is a system failure, so none is
      // logged through the sentinel and none renders in fault tone.
      //
      // Enumerated rather than caught as a base class, because `platform`'s
      // errors have no common refusal ancestor to catch — and inventing one
      // across twenty exported types is a refactor this fix does not need.
      if (
        cause instanceof NoStandingError ||
        cause instanceof UnknownOfferingError ||
        cause instanceof OfferingNotOpenError ||
        cause instanceof OrderTermsMismatchError
      ) {
        logRefusal("platform", "submitOrder refused", {
          name: cause instanceof Error ? cause.name : "unknown",
        });
        redirect(`/m/${venue}/invest?msg=order_not_submitted`);
      }
      // WHAT IS DELIBERATELY NOT IN THAT LIST: `InvalidRequestError`. It carries
      // BOTH classes inside `platform` — a malformed `tokens` value is a
      // refusal, and "conflicting order could not be read back" is a genuine
      // fault raised under the same type. Routing it to the refusal arm would
      // sort a dead read into refusal copy, so it stays here, classified as it
      // is today. Splitting that type is issue #98, not this diff.
      logDriverError("platform", "submitOrder", cause);
      redirect(`/m/${venue}/invest?msg=order_failed`);
    }

    redirect(`/m/${venue}/invest?msg=order_${outcome.status}`);
  }


  // READ, NOT CLEARED — a page render may not write cookies, which is the same
  // rule that moved redemption into a route handler next door. So this expires
  // on its short TTL rather than on being read, and the docblock on the cookie
  // says so rather than claiming a "shown once" this cannot deliver.
  // Only when there is something to judge against. An undeclared subject would
  // be refused by `evaluate` on every offering anyway, so asking is wasted work
  // and the gate below is the honest answer.
  const offerings =
    standing.verifiedAt && standing.investorCategory
      ? await listEligibleOfferings(session.userId, slug)
      : [];

  // Their own orders, and only ever their own — `orders_participant_read` is
  // what admits these rows, under `withUser` with no tenant context anywhere.
  // Asked only once there is a declared, verified participation, because that is
  // the only state in which an order can exist.
  const ownOrders =
    standing.verifiedAt && standing.investorCategory
      ? await listOwnOrders(session.userId, slug)
      : { rows: [], truncated: false };

  // C52 — what the chain has done with their own orders, in plain words.
  // Scoped by ids they already hold: `listOwnOrders` admitted these under
  // `orders_participant_read` with no tenant context, so this asks only about
  // rows the caller could already name.
  const settlementStates =
    ownOrders.rows.length > 0
      ? await new ChainSeam().settlementStatesFor(
          standing.tenantId,
          ownOrders.rows.map((o) => o.id),
        )
      : new Map<string, SettlementState>();
  // TRANSLATED HERE, not in the component. What crosses into the rendered tree
  // is the plain word and nothing else, so the domain vocabulary never reaches
  // the page — not in its markup and not in its serialised props.
  const settlementWords = new Map(
    [...settlementStates].map(([orderId, state]) => [orderId, SETTLEMENT_WORDS[state]] as const),
  );

  // THE HOLDINGS, TRANSLATED HERE TOO (item 3): `platform` composes the
  // projection's sum with the asset's name; this page turns each into its
  // sentence, and only sentences reach the tree. The empty case has its own
  // sentence — nothing delivered yet is a fact, not a blank.
  const holdings =
    standing.verifiedAt && standing.investorCategory ? await listOwnHoldings(session.userId, slug) : [];
  const holdingLines = holdings.length > 0 ? holdings.map(holdingLine) : [HOLDINGS_WORDS.none];

  const isStub = verificationEnv().KYC_PROVIDER === "stub";
  const simulationRef = isStub ? await readVerificationRef() : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">{marketplace.name}</h1>
      <InvestorBanner code={msg} />
      {/* THREE STATES, each read off real data rather than assumed (B11).
          Step 4 replaces the verified branch with the offering list.

          "Not started" is the ABSENCE of a case, not a status value — which is
          what makes the start button honest: it is offered exactly when there is
          nothing to show progress on. */}
      {standing.verifiedAt && standing.investorCategory ? (
        <>
          <OfferingList offerings={offerings} slug={slug} action={placeOrder} />
          <Holdings lines={holdingLines} />
          <OwnOrders page={ownOrders} settlementWords={settlementWords} />
        </>
      ) : standing.verifiedAt ? (
        /* THE DECLARATION GATE. Verified, but we do not yet know what they are —
           and `evaluate` cannot judge an undeclared subject, so there is nothing
           honest to show. The gate is between verification and the list rather
           than beside it: a category is an assertion the investor makes, and
           asking for it after showing the deals would be asking after the
           promotion had already happened. */
        <form action={declare} className="flex flex-col items-start gap-3">
          <input type="hidden" name="participationId" value={standing.participationId} />
          <input type="hidden" name="slug" value={slug} />
          <p className="text-sm text-neutral-600">
            Verification cleared. Before we can show you anything, tell us which kind of
            investor you are — it decides what you are eligible to see.
          </p>
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Investor category</legend>
            {/* NOTHING IS PRE-SELECTED, and that is the point.

                `participations.investor_category` says why, about this exact
                column: "Not defaulted, because a categorisation is an
                assertion the investor makes — defaulting it would put words in
                their mouth on the most consequential field they supply."

                A pre-ticked radio does at the UI layer precisely what the
                schema refuses at the data layer, and it is worse than a
                display default: it is an ANSWER SUBMITTED ON THE INVESTOR'S
                BEHALF, on the field that decides what they may be shown.

                It shipped pre-ticked because the operator's compile form was
                copied wholesale, default included. That form's
                `DEFAULT_INVESTOR_CATEGORY` is an operating convenience about
                which categories a RULESET admits — the operator's own policy
                choice, which they are entitled to have pre-filled. It is not
                the investor's regulated self-assertion, and importing it here
                confused the two.

                `required` rather than an empty option, because a radio group
                has no empty member to select. The browser demanding a choice
                is this form's version of "a default is only honest when
                exactly one valid value exists" — and here there are five. */}
            {CATEGORIES.map((c) => (
              <label key={c.value} className="flex items-center gap-2 text-sm">
                <input type="radio" name="investorCategory" value={c.value} required />
                {c.label}
              </label>
            ))}
          </fieldset>
          <button
            type="submit"
            className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          >
            Declare
          </button>
        </form>
      ) : standing.caseStatus === "open" ? (
        <>
          <p className="text-sm text-neutral-600">
            Verification is in progress. Once it clears, this venue&rsquo;s offerings appear here.
          </p>
          {simulationRef ? (
            <p className="rounded border border-amber-300 bg-amber-50 p-3 font-mono text-xs">
              Simulation only — reference <strong>{simulationRef}</strong>. POST it to
              /api/verification to move this case on. Expires in minutes.
            </p>
          ) : null}
        </>
      ) : (
        <form action={startVerification} className="flex flex-col items-start gap-3">
          <input type="hidden" name="participationId" value={standing.participationId} />
          <input type="hidden" name="slug" value={slug} />
          <p className="text-sm text-neutral-600">
            {standing.caseStatus === "rejected"
              ? "Verification was not completed. You can start again."
              : "Before you can see this venue’s offerings, we need to verify your identity."}
          </p>
          <button
            type="submit"
            className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          >
            Start verification
          </button>
        </form>
      )}
    </main>
  );
}
