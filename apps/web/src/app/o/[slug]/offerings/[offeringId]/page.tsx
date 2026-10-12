import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { assertCurrency, formatMoney } from "@/modules/ledger";
import { listOrdersForOffering } from "@/modules/platform";
import { DeskHeader } from "../../../_components/desk-header";
import { OfferingCrumbs, deskAt, offeringAt } from "../../../_components/offering-desk";
import { issuanceAt } from "../../../_components/operator-form";
import { ISSUER_WORDS } from "../../../_components/words";

/**
 * An offering's orders, for its operator (SPEC-0003 step 6).
 *
 * THE TENANT IS THE DESK'S (desk chore 1): `deskAt` binds the operator the URL
 * names against the person's own standing, and `offeringAt` reads the offering
 * under it and admits the owner, an admin, or the issuer seat on its asset.
 * The `offeringId` in the URL is a lookup key
 * with no authority attached: an id belonging to another tenant reads nothing
 * under the desk and lands on `notFound()`, as every refusal does. An admitted
 * reader's offering with no orders is a page that says so (addendum 1, item 8).
 *
 * A route rather than a section on the issuance page: this is a list per
 * offering, and the issuance page is already five sections about creating
 * things. Reading what happened is a different job from making more of it.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OfferingOrdersPage({
  params,
}: {
  params: Promise<{ slug: string; offeringId: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug, offeringId } = await params;
  const desk = await deskAt(session.userId, slug);
  const at = desk ? await offeringAt(desk, session.userId, offeringId) : null;
  if (!at) notFound();
  const page = await listOrdersForOffering(at.desk.tenantId, offeringId);

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-4 p-8">
      <DeskHeader title={at.operator.name} person={at.displayName ?? session.email} />
      <OfferingCrumbs at={at} offeringId={offeringId} />
      {at.holdsOperator ? (
        <Link href={issuanceAt(at.operator.slug)} className="text-sm underline underline-offset-4">
          ← Issuance
        </Link>
      ) : null}
      <h1 className="text-2xl font-semibold tracking-tight">Orders</h1>
      {page.rows.length === 0 ? <p className="text-sm text-neutral-600">{ISSUER_WORDS.noOrders}</p> : null}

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
              href={`${at.operatorAt}/orders/${order.id}`}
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
