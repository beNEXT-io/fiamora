import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readVerdict } from "@/modules/compliance";
import { assertCurrency, formatMoney, readPostingGroup, readStream } from "@/modules/ledger";
import { getTenantForUser, orderAcceptedReference, orderRefusedReference, readOrderForOperator } from "@/modules/platform";

/**
 * THE EVIDENCE CHAIN, on one screen (SPEC-0003 step 6).
 *
 * This is demo beat 5's regulator slide: an order, the verdict that decided it
 * with its grounds and the ruleset version it was judged against, the balanced
 * ledger group it produced, and the events it appended — end to end, from one
 * row, with nothing inferred.
 *
 * IT COMPOSES THREE MODULES DIRECTLY rather than routing through one. The order
 * is `platform`'s, the verdict is `compliance`'s, and the group and the stream
 * are both `ledger`'s — `events` belongs to `ledger` in the ownership map, so a
 * "just put the events reader in platform" shortcut would have been platform
 * reading a table it does not own (iron rule 5). A page is allowed to call three
 * modules; a module is not allowed to read another's tables.
 *
 * Tenant from the session, never from the path: a foreign `orderId` reads empty
 * under tenant isolation and lands on `notFound()`.
 *
 * A RETURNED ORDER SHOWS BOTH GROUPS (SPEC-0005 W1, addendum 4 #2): a person's
 * refusal after acceptance posts the acceptance's mirror under
 * `order.refused:<id>`, and the page reads it beside `order.accepted:<id>` —
 * the reversal under its own heading, its legs as the ledger holds them. The
 * references are `platform`'s, one definition each, never respelled here.
 */
type Legs = Awaited<ReturnType<typeof readPostingGroup>>;

/** A posting group's legs as the ledger holds them — account, then the debit or the credit. */
function LegsTable({ legs }: { legs: Legs }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-xs text-neutral-500">
        <tr>
          <th className="py-1">Account</th>
          <th className="py-1">Debit</th>
          <th className="py-1">Credit</th>
        </tr>
      </thead>
      <tbody>
        {legs.map((leg) => (
          <tr key={`${leg.direction}-${leg.externalRef}`} className="border-t border-neutral-200">
            <td className="py-1">{leg.accountKind}</td>
            <td className="py-1 font-mono">{leg.direction === "debit" ? formatMoney(leg.money) : ""}</td>
            <td className="py-1 font-mono">{leg.direction === "credit" ? formatMoney(leg.money) : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function OrderEvidencePage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const tenant = await getTenantForUser(session.userId);
  if (!tenant) redirect("/signed-in?error=no_tenant");

  const { orderId } = await params;
  const order = await readOrderForOperator(tenant.id, orderId);
  if (!order) notFound();

  // Each of these is keyed on something the ORDER holds, so nothing here has to
  // be guessed from the URL.
  const verdict = order.verdictId ? await readVerdict(tenant.id, order.verdictId) : null;
  const legs = await readPostingGroup(tenant.id, orderAcceptedReference(order.id));
  const reversal = await readPostingGroup(tenant.id, orderRefusedReference(order.id));
  const stream = await readStream(tenant.id, `order:${order.id}`);

  const money = (amount: bigint) =>
    formatMoney({ amount, currency: assertCurrency(order.currency) });

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-8">
      <Link
        href={`/signed-in/orders/${order.offeringId}`}
        className="text-sm underline underline-offset-4"
      >
        ← Orders
      </Link>

      <section className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{order.status}</h1>
        <p className="text-sm text-neutral-600">
          {order.offeringName} · {order.investorEmail}
        </p>
        <p className="text-sm">
          {order.tokens.toString()} tokens · {money(order.amountMinor)}
        </p>
        <p className="font-mono text-xs text-neutral-500">
          placed {order.createdAt.toISOString()}
          {order.decidedAt ? ` · decided ${order.decidedAt.toISOString()}` : null}
        </p>
      </section>

      <section className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Verdict</h2>
        {verdict ? (
          <div className="rounded border border-neutral-300 p-3 text-sm">
            <p className="font-medium">{verdict.allowed ? "Allowed" : "Refused"}</p>
            {/* THE GROUNDS, in the operator's own vocabulary and nowhere else.
                This is the half the investor never sees — reason codes are
                evidence, not a notification, and rendering them to the person
                they are about would let them infer why an offering they cannot
                see was withheld. */}
            <ul className="mt-1 flex flex-col gap-0.5 font-mono text-xs text-neutral-600">
              {verdict.reasons.length > 0 ? (
                verdict.reasons.map((reason) => <li key={reason}>{reason}</li>)
              ) : (
                <li>no grounds withheld it</li>
              )}
            </ul>
            <p className="mt-2 font-mono text-xs text-neutral-500">
              ruleset {verdict.rulesetVersion ?? "—"} · {verdict.reference ?? "no reference"} ·{" "}
              {verdict.createdAt.toISOString()}
            </p>
          </div>
        ) : (
          <p className="text-sm text-neutral-600">
            No verdict — this order has not been decided yet.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Ledger</h2>
        {legs.length > 0 ? (
          <LegsTable legs={legs} />
        ) : (
          /* Refused and unfilled orders move no money, and saying so is better
             than an empty table that reads like a missing posting. */
          <p className="text-sm text-neutral-600">No money moved for this order.</p>
        )}
        {reversal.length > 0 ? (
          <>
            <h3 className="mt-3 text-sm font-semibold">returned — the acceptance reversed as posted</h3>
            <LegsTable legs={reversal} />
          </>
        ) : null}
      </section>

      <section className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Events</h2>
        {/* THE RAW STREAM, oldest first. A curated timeline is a second telling
            of the truth that has to be maintained beside the first, and this
            stream is one row. It becomes a timeline when it needs to be one. */}
        <ul className="flex flex-col gap-1 font-mono text-xs">
          {stream.map((event) => (
            <li key={event.id} className="rounded border border-neutral-200 p-2">
              {event.createdAt.toISOString()} · {event.type}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
