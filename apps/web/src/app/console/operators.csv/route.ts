import { getSession } from "@/auth";
import { listOperators } from "@/modules/platform";
import { consoleAt } from "../_components/console-reads";
import { operatorsCsv, operatorsCsvFilename, operatorsListing, operatorsStateOf } from "../_components/operators";

/**
 * THE OPERATORS REGISTER AS A FILE (SPEC-0005 R1b, stop 4; addendum 1, M) —
 * the register's view, every row of it unpaged, as CSV: the same read
 * (`listOperators`) through the same search, filter and sort
 * (`operatorsListing`), skipping only the cut, so the file and the table
 * agree row for row; the full facts, the owners' addresses, who created each
 * in the file's four forms, no totals row.
 *
 * IN THE HOLDERS FILE'S SHAPE: a file request is answered, never redirected —
 * no session is a 401; no live platform seat is a 404 that says nothing about
 * why. `?q=`, `?show=`, `?sort=` and `?dir=` the view's, each parsed by the
 * register's own function. The file is named by the day it was read.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  if (!(await consoleAt(session.userId))) return new Response("Not Found", { status: 404 });
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const rows = operatorsListing(await listOperators(session.userId), operatorsStateOf(query));
  return new Response(operatorsCsv(rows), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${operatorsCsvFilename(new Date())}"`,
      "Cache-Control": "private, no-store",
      // THE REGISTER SERVED AS THE TYPE IT IS — never sniffed into another (the attestation file's rule).
      "X-Content-Type-Options": "nosniff",
    },
  });
}
