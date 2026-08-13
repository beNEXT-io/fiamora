/**
 * Next.js runs `register()` once when a server instance boots — the only hook
 * that runs before the app serves traffic, which is what A16 needs.
 *
 * The `NEXT_RUNTIME === "nodejs"` check must be written in exactly this shape.
 * Next compiles instrumentation for the edge runtime as well as Node, and it
 * substitutes NEXT_RUNTIME at build time so webpack can eliminate the branch it
 * does not need. An inverted early return (`!== "nodejs"` then `return`) is not
 * eliminated, so the edge build still follows the import into `pg` and fails to
 * resolve "fs" — which breaks `pnpm dev` while leaving `pnpm build` green.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // `next build` has no database, and CI builds without one. The role check
    // belongs to running servers, not to compilation.
    if (process.env.NEXT_PHASE === "phase-production-build") return;

    const { assertRuntimeRole } = await import("./db");
    await assertRuntimeRole();
  }
}
