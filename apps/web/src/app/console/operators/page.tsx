import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listOperators } from "@/modules/platform";
import { StatusLine } from "@/app/o/_components/shared";
import { Table } from "@/app/o/_components/table";
import { num } from "@/app/o/_components/words";
import { consoleAt } from "../_components/console-reads";
import { CONSOLE_WORDS, OPERATOR_COLUMNS, assetsCell, madeCell, operatorMadeBanner, personWords } from "../_components/words";

/**
 * THE CONSOLE'S OPERATORS (SPEC-0005 R1a, stop 5; the charter's P-1, P-3,
 * P-4): every operator, oldest first — its name and slug, its owners, who
 * made it and when (*before the console* where no `TenantCreated` names
 * anyone), its assets and how many are on chain, its marketplaces, its
 * people, its open jobs — and *New operator* for every seated reader.
 *
 * NO ROW OPENS A DESK: the console reads an operator, it never enters one
 * (P-4, the old R-2). The name is text, not a link.
 *
 * AFTER A MAKE, `?made=<slug>` names the operator just made, and the banner
 * says its owner's address — read from the row this request read, never from
 * the query: a slug nobody made says nothing.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ConsoleOperatorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();

  const [rows, { made }] = await Promise.all([listOperators(session.userId), searchParams]);
  const madeRow = typeof made === "string" ? rows.find((row) => row.slug === made) : undefined;
  const madeOwner = madeRow?.owners[0];

  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{CONSOLE_WORDS.operators}</h1>
        <a href="/console/operators/new" className="rounded bg-neutral-900 px-3 py-1 text-sm text-white">
          {CONSOLE_WORDS.newOperator}
        </a>
      </div>
      {madeRow && madeOwner ? <StatusLine>{operatorMadeBanner(madeRow.name, madeOwner.email)}</StatusLine> : null}
      <Table
        cols={OPERATOR_COLUMNS.map((label) => ({ label }))}
        rows={rows.map((row) => ({
          key: row.tenantId,
          cells: [
            <span key="name" className="flex flex-col">
              <span>{row.name}</span>
              <span className="text-neutral-600">{row.slug}</span>
            </span>,
            row.owners.map(personWords).join(", "),
            madeCell(row),
            assetsCell(row),
            num(row.marketplaces),
            num(row.people),
            num(row.openJobs),
          ],
        }))}
      />
    </main>
  );
}
