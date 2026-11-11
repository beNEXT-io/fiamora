import { getSession } from "@/auth";
import { DeskRefusal, policyOf, policyReport, resolveAsset, resolveDesk } from "@/modules/platform";
import { reportCsvFilename, reportCsvOf, reportQueryOf } from "../../../../../../_components/policy-report";

/**
 * THE POLICY REPORT AS A FILE (SPEC-0005 R2a, stop 5 (c)) — the report's cases, every one, unpaged:
 * the same read (`policyReport`) under the same readers and the same `?version=` and `?period=`, through the same
 * parse (`reportQueryOf`); the cases table's five columns, every clock ISO, the grounds `·`-joined.
 *
 * IN THE HOLDERS FILE'S SHAPE: this route reaches no table — the desk, the asset and the read are `platform`'s, each
 * behind its gate. A file request is answered, never redirected: no session is a 401; any refusal — no seat or
 * membership here, an issuer seat, another operator's asset, an id that is not one — is one answer, a 404 that says
 * nothing about which.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ slug: string; assetId: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const { slug, assetId } = await context.params;
  const notFound = () => new Response("Not Found", { status: 404 });
  const search = new URL(request.url).searchParams;
  try {
    const desk = await resolveDesk(session.userId, slug);
    const asset = await resolveAsset(desk, assetId);
    const now = new Date();
    const current = await policyOf(desk.tenantId, asset.assetId);
    const query = reportQueryOf({ version: search.get("version") ?? undefined, period: search.get("period") ?? undefined }, now, current.version);
    // THE VIEWER NAMED (rule 19): the file leaves out their own cases, as the page does.
    const report = await policyReport(desk, asset.assetId, session.userId, { version: query.version, period: query.period }, now);
    return new Response(reportCsvOf(report.cases, now), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${reportCsvFilename(asset.name, report.period)}"`,
        "Cache-Control": "private, no-store",
        // THE FILE SERVED AS THE TYPE IT IS — never sniffed into another (the holders file's rule).
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (cause) {
    if (cause instanceof DeskRefusal) return notFound();
    throw cause;
  }
}
