/**
 * THE OPERATORS REGISTER AS A FILE (SPEC-0005 R1b, stop 4; addendum 1, M) —
 * R1b, COMMIT 0: the file is commit 2's.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  void request;
  throw new Error("R1b, COMMIT 0: the operators CSV is commit 2's");
}
