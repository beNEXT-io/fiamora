import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { readInviteToken } from "@/app/_lib/invite-cookie";
import { humanise } from "@/app/_lib/humanise";
import { readVerificationRef, setVerificationRef } from "@/app/_lib/verification-ref-cookie";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { INVESTOR_CATEGORIES, verificationEnv } from "@/modules/compliance";
import { InvalidAmountError, assertCurrency, formatMoney } from "@/modules/ledger";
import {
  type VisibleOffering,
  declareCategorisation,
  getPublicMarketplace,
  type OrderPage,
  type OwnOrder,
  listEligibleOfferings,
  listOwnOrders,
  submitOrder,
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
 * WHAT THIS PAGE CAN SAY, and the tone it says it in — one declaration, because
 * they were three and they disagreed.
 *
 * `declaration_failed` was in the message map and NOT in the zod enum. The enum
 * rejects the whole object on one bad member, so a failed categorisation parsed
 * to `{}`, `msg` came out `undefined`, and the banner rendered nothing at all:
 * the investor's write failed and the screen said so in no way whatsoever. Two
 * lists, hand-maintained twelve lines apart, and the twelfth entry is the one
 * that drifted (CLAUDE.md rule 15).
 *
 * THE ENUM IS NOW DERIVED FROM THE MAP, so they cannot disagree again — not
 * detected disagreeing, unable to. The enum still exists and must: indexing a
 * plain object with an unvalidated key reaches `Object.prototype`, which is how
 * `?error=__proto__` once made a sibling page return 500.
 *
 * TONE TRAVELS WITH THE MESSAGE rather than in a set beside it. `order_accepted`
 * — "Your investment was accepted" — was delivered in the red error box,
 * because one style was applied to every code. The obvious fix is a `GOOD` set
 * listing the happy codes, which is the same two-lists shape that produced the
 * bug above: it is right until the twelfth code, and nothing makes anyone touch
 * it. A tone on the entry cannot be forgotten, because there is nowhere to put
 * a message that does not have one.
 */
const MESSAGES = {
  invite_unknown: { tone: "refusal", text: "That invitation link is not valid." },
  invite_used: { tone: "refusal", text: "That invitation has already been used." },
  invite_expired: {
    tone: "refusal",
    text: "That invitation has expired. Ask the operator for a new one.",
  },
  invite_wrong_email: {
    tone: "refusal",
    text: "That invitation was sent to a different address. Sign in as the invited address.",
  },
  invite_wrong_venue: { tone: "refusal", text: "That invitation is for a different marketplace." },
  verification_failed: {
    tone: "refusal",
    text: "Verification could not be started. Please try again.",
  },
  declaration_failed: {
    tone: "refusal",
    text: "That declaration could not be recorded. Please try again.",
  },
  order_accepted: { tone: "plain", text: "Your investment was accepted." },
  // Says WHAT happened, never WHY. The reason codes live on the verdict row,
  // and step 6's audit surface is where they are shown to someone entitled to
  // read them. A refusal that explains itself on the investor's own screen is a
  // disclosure about the person standing in front of it.
  order_refused: { tone: "refusal", text: "You are not eligible for that offering." },
  // PLAIN, not a refusal, and the tone is the whole distinction `unfilled`
  // exists to preserve. Nothing here is the investor's fault and nothing about
  // them was judged — the offering simply filled first. Red says otherwise, and
  // to the one person who would read it as a verdict about themselves.
  order_unfilled: {
    tone: "plain",
    text: "That offering was fully subscribed before your order was placed.",
  },
  order_amount: {
    tone: "refusal",
    text: "That amount is too large to process. Try a smaller number of tokens.",
  },
  order_failed: { tone: "refusal", text: "That order could not be placed. Please try again." },
} as const;

type MessageCode = keyof typeof MESSAGES;

const searchParamsSchema = z.object({
  msg: z.enum(Object.keys(MESSAGES) as [MessageCode, ...MessageCode[]]).optional(),
});

/**
 * One banner, one place the tone is applied.
 *
 * Exported so `smoke` has a stable thing to assert against and so the styling
 * cannot be hand-copied to a second site with the branch left out — which is
 * exactly how the three `__Host-` cookie derivations drifted (rule 9).
 */
export function InvestorBanner({ code }: { code: MessageCode | undefined }) {
  if (!code) return null;
  const { tone, text } = MESSAGES[code];
  return (
    <p
      className={
        tone === "plain"
          ? "rounded border border-neutral-300 p-3 text-sm"
          : "rounded border border-red-300 p-3 text-sm text-red-700"
      }
    >
      {text}
    </p>
  );
}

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
const ORDER_WORDS: Record<string, string> = {
  submitted: "Processing",
  accepted: "Accepted",
  refused: "Not eligible",
  unfilled: "Fully subscribed",
};

function OwnOrders({ page }: { page: OrderPage<OwnOrder> }) {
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
            <span className="font-medium">{ORDER_WORDS[order.status] ?? order.status}</span>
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
          <OwnOrders page={ownOrders} />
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
