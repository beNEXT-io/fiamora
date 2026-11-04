import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readOperator } from "@/modules/platform";
import { Card, RecordList } from "@/app/o/_components/shared";
import { Table } from "@/app/o/_components/table";
import { consoleAt } from "../../_components/console-reads";
import { JobsTable } from "../../_components/jobs-table";
import { operatorPageView } from "../../_components/views";
import { OPERATOR_PAGE_WORDS } from "../../_components/words";

/**
 * AN OPERATOR'S OWN PAGE IN THE CONSOLE (SPEC-0005 R1b, stop 5; ruling 5;
 * addendum 1, I; P-4) — read-only, in the console's shell: the register's row
 * as a key table, then the operator's assets with their supply, denomination
 * and chain half — its chain id, its code and its tokenisation, a column each
 * (the founder at the walk) — its marketplaces, its people with their roles
 * and seats, and its jobs. NO LINK INTO `/o/[slug]`: the console reads an
 * operator, it never enters one.
 *
 * THE ISSUERS' GAP, SAID: an asset's issuer has no console read until R1c's
 * 0066, so the Assets card carries one muted line saying so — *issuers not
 * shown yet* — never an issuer's name.
 *
 * A slug nobody holds — or no live platform seat — is the 404, whose own
 * not-found says which sentence to whom.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ConsoleOperatorPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const page = await readOperator(session.userId, (await params).slug);
  if (page === null) notFound();
  const view = operatorPageView(page);

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{view.title}</h1>
      <RecordList rows={view.keys} />
      <Card title={OPERATOR_PAGE_WORDS.assets}>
        {"empty" in view.assets ? (
          <p className="text-neutral-600">{view.assets.empty}</p>
        ) : (
          <Table
            cols={OPERATOR_PAGE_WORDS.assetColumns.map((label, i) => ({ label, ...(i === 1 ? { numeric: true } : {}) }))}
            rows={view.assets.rows.map((row) => ({ key: row.key, cells: row.cells }))}
          />
        )}
        <p className="text-sm text-neutral-600">{OPERATOR_PAGE_WORDS.issuersGap}</p>
      </Card>
      <Card title={OPERATOR_PAGE_WORDS.marketplaces}>
        {"empty" in view.marketplaces ? (
          <p className="text-neutral-600">{view.marketplaces.empty}</p>
        ) : (
          <Table cols={OPERATOR_PAGE_WORDS.marketplaceColumns.map((label) => ({ label }))} rows={view.marketplaces.rows.map((row) => ({ key: row.key, cells: row.cells }))} />
        )}
      </Card>
      <Card title={OPERATOR_PAGE_WORDS.people}>
        {"empty" in view.people ? (
          <p className="text-neutral-600">{view.people.empty}</p>
        ) : (
          <Table
            cols={OPERATOR_PAGE_WORDS.peopleColumns.map((label) => ({ label }))}
            rows={view.people.rows.map((row) => ({
              key: row.key,
              cells: [
                row.cells[0],
                row.cells[1],
                <span key="seats" className="flex flex-col">
                  {row.cells[2].map((seat) => (
                    <span key={seat}>{seat}</span>
                  ))}
                </span>,
              ],
            }))}
          />
        )}
      </Card>
      <Card title={OPERATOR_PAGE_WORDS.jobs}>
        {"empty" in view.jobs ? (
          <p className="text-neutral-600">{view.jobs.empty}</p>
        ) : (
          <>
            <JobsTable rows={view.jobs.rows} withOperator={false} />
            {view.jobs.more ? (
              <p className="flex gap-3 text-sm text-neutral-600">
                <span>{view.jobs.more.line}</span>
                <a href={view.jobs.more.href} className="text-neutral-900 underline underline-offset-4">
                  {OPERATOR_PAGE_WORDS.allJobs}
                </a>
              </p>
            ) : null}
          </>
        )}
      </Card>
    </main>
  );
}
