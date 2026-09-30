import { NO_SEAT_HERE } from "@/modules/platform";

/**
 * The desk's one refusal (SPEC-0005 C1a).
 *
 * The same words and the same status whether the operator is somebody else's
 * or nobody's. It says nothing about why, links nowhere and names nothing —
 * slugs are one global namespace, and this page must not become a way to
 * probe which of them exist (`/m/[slug]/not-found.tsx`, for the same reason).
 */
export default function DeskNotFound() {
  return (
    <main>
      <p>{NO_SEAT_HERE}</p>
    </main>
  );
}
