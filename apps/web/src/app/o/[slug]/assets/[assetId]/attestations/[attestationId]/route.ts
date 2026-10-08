import { getSession } from "@/auth";
import { DeskRefusal, readAttestationFile, resolveAsset, resolveDesk } from "@/modules/platform";

/**
 * AN ATTESTATION'S FILE (SPEC-0005 W2 §4.8, addendum 1 rulings 4 and 10) —
 * the stored document's bytes, verbatim, for the auditor seat on this asset.
 * The bytes are the row's, never a fresh rendering, so the sum the Audit tab
 * prints beside the link is the sum of what this serves, and `shasum -a 256`
 * on the download proves it.
 *
 * THIS ROUTE REACHES NO TABLE: the desk, the asset and the file are
 * `platform`'s reads, each behind its gate. A file request is answered, never
 * redirected: no session is a 401; any refusal — no seat on this operator, no
 * auditor seat on this asset, another asset's attestation, an id that is not
 * one — is the page's one answer, a 404 that says nothing about which.
 */
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string; assetId: string; attestationId: string }> },
): Promise<Response> {
  void request;
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const { slug, assetId, attestationId } = await context.params;
  const notFound = () => new Response("Not Found", { status: 404 });
  try {
    const desk = await resolveDesk(session.userId, slug);
    await resolveAsset(desk, assetId);
    const file = await readAttestationFile(desk, assetId, attestationId);
    if (!file) return notFound();
    return new Response(file.document, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "private, no-store",
        // THE AUDITOR'S WORDS, SERVED AS THE TYPE THEY ARE (W2 addendum 2, nit d) — never sniffed into another.
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (cause) {
    if (cause instanceof DeskRefusal) return notFound();
    throw cause;
  }
}
