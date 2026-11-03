import { NO_PLATFORM_SEAT } from "@/modules/platform";

/**
 * The console's one refusal (SPEC-0005 R1a, stop 5) — the desk's shape
 * (`o/[slug]/desk/not-found.tsx`): one sentence, the same words and the same
 * status whoever asks — an operator's owner, a revoked seat, a stranger. It
 * says nothing about why and links nowhere.
 */
export default function ConsoleNotFound() {
  return (
    <main>
      <p>{NO_PLATFORM_SEAT}</p>
    </main>
  );
}
