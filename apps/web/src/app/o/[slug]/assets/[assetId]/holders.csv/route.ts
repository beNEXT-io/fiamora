import { getSession } from "@/auth";
import { DeskRefusal, readHolders, resolveAsset, resolveDesk } from "@/modules/platform";
import { csvFilename, csvOf, directionOf, holdersListing, queryOf, sortOf } from "../../../../_components/holders";

/**
 * THE REGISTER AS A FILE (SPEC-0005 desk chore 9, the order §0.6; ruling 9.4;
 * addendum 1, A, H) — the Holders tab's view, every row of it unpaged, as CSV:
 * the same read (`readHolders`) through the same filter and the same sort
 * (`holdersListing`), skipping only the cut, so the file and the table agree
 * row for row; the full key, the figures unformatted, no totals row.
 *
 * IN THE ATTESTATION FILE'S SHAPE: this route reaches no table — the desk,
 * the asset and the read are `platform`'s, each behind its gate. A file
 * request is answered, never redirected: no session is a 401; any refusal —
 * no seat or membership here, the mediator alone, another operator's asset,
 * an id that is not one — and a register there is none of (a block above the
 * cursor, no cursor, an asset not on chain) is one answer, a 404 that says
 * nothing about which.
 *
 * `?block=` the block the page read at, as the tab's link carries it; `?q=`,
 * `?sort=` and `?dir=` the view's, each parsed by the tab's own function. The
 * file is named by the asset and the block it was read at.
 */
export const dynamic = "force-dynamic";

/** `?block=` as a block, or null — the page's own rule (`blockOf`). */
const blockOf = (value: string | null): bigint | null => (value && /^\d{1,19}$/.test(value) ? BigInt(value) : null);

export async function GET(request: Request, context: { params: Promise<{ slug: string; assetId: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const { slug, assetId } = await context.params;
  const notFound = () => new Response("Not Found", { status: 404 });
  const query = new URL(request.url).searchParams;
  try {
    const desk = await resolveDesk(session.userId, slug);
    await resolveAsset(desk, assetId);
    const view = await readHolders(desk, assetId, { block: blockOf(query.get("block")) });
    if (!view.tokenised || view.register.kind !== "read") return notFound();
    const sort = sortOf(query.get("sort") ?? undefined);
    const listing = holdersListing(view.register.holders, {
      q: queryOf(query.get("q") ?? undefined),
      sort,
      dir: directionOf(query.get("dir") ?? undefined, sort),
    });
    return new Response(csvOf(listing, view.register.issued, view.decimals), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${csvFilename(view.assetName, view.register.block)}"`,
        "Cache-Control": "private, no-store",
        // THE REGISTER SERVED AS THE TYPE IT IS — never sniffed into another (the attestation file's rule).
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (cause) {
    if (cause instanceof DeskRefusal) return notFound();
    throw cause;
  }
}
