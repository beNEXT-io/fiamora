/**
 * THE ASSET PAGE — a throwing stub (SPEC-0005 C1c, commit 3).
 *
 * The route exists so that `app/o/__tests__/asset-page.test.tsx` imports a
 * module with the page's real signature and `typecheck` stays green; the body
 * throws, so every test that renders it is red. Commit 5 replaces this file.
 */
export const dynamic = "force-dynamic";

export interface AssetPageProps {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AssetPage(props: AssetPageProps): Promise<never> {
  throw new Error(`C1c: not built — the asset page/${Object.keys(props).length}`);
}
