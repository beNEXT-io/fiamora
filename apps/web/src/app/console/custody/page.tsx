import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readCustody } from "@/modules/platform";
import { Card } from "@/app/o/_components/shared";
import { Table } from "@/app/o/_components/table";
import { consoleAt } from "../_components/console-reads";
import { type KeyCell, type RegisteredCell, custodyView } from "../_components/views";
import { CUSTODY_WORDS } from "../_components/words";

/**
 * CUSTODY IN THE CONSOLE (SPEC-0005 R1c, stop 2; the brief's 2.3) — what the
 * platform holds, as rows, read-only: above it all the tier-0 label and the
 * one sentence — the keys are derived from one seed the gateway holds and the
 * app never sees; `key-of` names a public key by label, from the host. Then,
 * per operator, its issuer accounts and its investor accounts, registered and
 * not, and the assets under the platform's seat. A key in the Holders
 * register's form: short, the whole on hover — public keys, so the hover is
 * no leak. No CSV: the whole key is in no file here.
 *
 * NO LINK INTO `/o/[slug]`: an operator's name opens its page in the console
 * (P-4). A person with no live platform seat reads the one sentence
 * (`console/not-found.tsx`).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const key = (cell: KeyCell): ReactNode => (
  <span key="key" title={cell.title} className="whitespace-nowrap">
    {cell.text}
  </span>
);
const registered = (cell: RegisteredCell) => ("muted" in cell ? { muted: cell.muted } : cell.text);

export default async function ConsoleCustodyPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const view = custodyView(await readCustody(session.userId));

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{CUSTODY_WORDS.title}</h1>
      <p className="text-sm">
        {view.tier0.line} <code>{view.tier0.label}</code>
      </p>
      <p className="text-sm text-neutral-600">{view.sentence}</p>
      {"empty" in view.operators ? (
        <p className="text-neutral-600">{view.operators.empty}</p>
      ) : (
        view.operators.map((operator) => (
          <Card
            key={operator.key}
            title={operator.name}
            aside={
              <a href={operator.href} className="text-sm underline underline-offset-4">
                {operator.slug}
              </a>
            }
          >
            <h3 className="text-sm font-semibold">{CUSTODY_WORDS.issuers}</h3>
            {"empty" in operator.issuers ? (
              <p className="text-sm text-neutral-600">{operator.issuers.empty}</p>
            ) : (
              <>
                <p className="text-sm text-neutral-600">{operator.issuers.count}</p>
                <Table
                  cols={CUSTODY_WORDS.issuerColumns.map((label) => ({ label }))}
                  rows={operator.issuers.rows.map((row) => ({ key: row.key, cells: [row.entity, key(row.account), row.label, registered(row.registered)] }))}
                />
              </>
            )}
            <h3 className="text-sm font-semibold">{CUSTODY_WORDS.investors}</h3>
            {"empty" in operator.investors ? (
              <p className="text-sm text-neutral-600">{operator.investors.empty}</p>
            ) : (
              <>
                <p className="text-sm text-neutral-600">{operator.investors.count}</p>
                <Table
                  cols={CUSTODY_WORDS.investorColumns.map((label) => ({ label }))}
                  rows={operator.investors.rows.map((row) => ({ key: row.key, cells: [key(row.account), row.label, registered(row.registered)] }))}
                />
              </>
            )}
            <h3 className="text-sm font-semibold">{CUSTODY_WORDS.platformSeats}</h3>
            {"empty" in operator.seats ? (
              <p className="text-sm text-neutral-600">{operator.seats.empty}</p>
            ) : (
              <Table
                cols={CUSTODY_WORDS.seatColumns.map((label) => ({ label }))}
                rows={operator.seats.rows.map((row) => ({ key: row.key, cells: [row.asset, row.chainId, row.roles, key(row.seatKey)] }))}
              />
            )}
          </Card>
        ))
      )}
    </main>
  );
}
