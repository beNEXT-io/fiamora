/** NEW OPERATOR (SPEC-0005 R1a) — R1a, COMMIT 0. */
export const dynamic = "force-dynamic";

export default async function NewOperatorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  void searchParams;
  return (
    <main>
      <p>R1a, COMMIT 0</p>
    </main>
  );
}
