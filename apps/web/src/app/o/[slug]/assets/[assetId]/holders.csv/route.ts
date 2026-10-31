/**
 * THE REGISTER AS A FILE (SPEC-0005 desk chore 9, the order §0.6; ruling 9.4).
 *
 * DESK CHORE 9, COMMIT 0 — answers 501 until commit 3 builds it.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ slug: string; assetId: string }> }): Promise<Response> {
  void request;
  void context;
  return new Response("Not Implemented", { status: 501 });
}
