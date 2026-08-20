import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { assertCurrency, formatMoney } from "@/modules/ledger";
import { getTenantForUser, listOrdersForOffering } from "@/modules/platform";

/**
 * An offering's orders, for its operator (SPEC-0003 step 6).
 *
 * THE TENANT COMES FROM THE SESSION, NEVER FROM THE PATH, exactly as
 * `/signed-in/issuance` derives it. The `offeringId` in the URL is a lookup key
 * with no authority attached: an id belonging to another tenant reads empty
 * under `orders_tenant_isolation` and lands on `notFound()`. There is no extra
 * check to write here because there is no way to express the attack — the policy
 * answered it before this file ran.
 *
 * A route rather than a section on the issuance page: this is a list per
 * offering, and the issuance page is already five sections about creating
 * things. Reading what happened is a different job from making more of it.
 */
export default async function OfferingOrdersPage({
  params,
}: {
  params: Promise<{ offeringId: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const tenant = await getTenantForUser(session.userId);
  if (!tenant) redirect("/signed-in?error=no_tenant");

  const { offeringId } = await params;
  const page = await listOrdersForOffering(tenant.id, offeringId);
  if (page.rows.length === 0) notFound();

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-4 p-8">
      <Link href="/signed-in/issuance" className="text-sm underline underline-offset-4">
        ← Issuance
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Orders</h1>

      <ul className="flex flex-col gap-2 text-sm">
        {page.rows.map((order) => (
          <li
            key={order.id}
            className="flex flex-wrap items-baseline justify-between gap-3 rounded border border-neutral-300 p-3"
          >
            <span className="font-medium">{order.status}</span>
            <span className="text-neutral-600">{order.investorEmail}</span>
            <span className="text-neutral-600">
              {order.tokens.toString()} ·{" "}
              {formatMoney({
                amount: order.amountMinor,
                currency: assertCurrency(order.currency),
              })}
            </span>
            <Link
              href={`/signed-in/orders/detail/${order.id}`}
              className="underline underline-offset-4"
            >
              Evidence
            </Link>
          </li>
        ))}
      </ul>

      {/* NO SILENT CAPS — see `ORDER_PAGE_SIZE`. On an audit surface a list that
          quietly stops is the whole failure: the operator reads "these are the
          orders" and it is not true. */}
      {page.truncated ? (
        <p className="text-xs text-neutral-500">
          Showing the {page.rows.length} most recent orders for this offering.
        </p>
      ) : null}
    </main>
  );
}
