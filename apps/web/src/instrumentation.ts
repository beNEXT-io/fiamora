/**
 * Next.js runs `register()` once when a server instance boots — the only hook
 * that runs before the app serves traffic, which is what A16 needs.
 *
 * Guarded on the build phase: `next build` has no database, and CI builds
 * without one. The check belongs to running servers, not to compilation.
 */
export async function register() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { assertRuntimeRole } = await import("./db");
  await assertRuntimeRole();
}
