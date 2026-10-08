/**
 * AN ATTESTATION'S FILE (SPEC-0005 W2 §4.8, addendum 1 ruling 4) — the stored
 * document's bytes, for the auditor seat on this asset, through a platform
 * read; this route reaches no table.
 *
 * COMMITTED RED (W2 commit 1): answers 501 until W2 commit 6 builds it.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string; assetId: string; attestationId: string }> },
): Promise<Response> {
  void request;
  void context;
  return new Response("the attestation's file is not built yet — W2 commit 6", { status: 501 });
}
