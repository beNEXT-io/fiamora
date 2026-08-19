import { z } from "zod";

/**
 * Verification provider configuration, validated at the boundary.
 *
 * MIRRORS `AUTH_PROVIDER` DELIBERATELY (ADR-0008's precedent). The stub is a
 * local-only affordance, and the danger it carries is specific: a simulated
 * webhook is an unauthenticated "approve this person" endpoint, so shipping it
 * enabled would let anyone on the internet grant verification standing.
 *
 * The refusal is therefore fail-closed and structural, not a config convention:
 * `assertVerificationProviderUsable` throws under NODE_ENV=production, so the
 * route cannot serve even if someone sets the variable wrongly.
 *
 * It replaces two orphan keys — an app token and a secret key — that named one
 * specific candidate's credential model and were read by no code at all. A
 * vendor's credential vocabulary sitting in `.env.example` is a shortlist
 * decision recorded by accident; the seam's own vocabulary is `KYC_PROVIDER`.
 */
const verificationEnvSchema = z.object({
  KYC_PROVIDER: z.enum(["stub"]).default("stub"),
  /**
   * Shared secret the simulated webhook must present. Optional, because the
   * stub is usable without one locally — and when it IS set, the route requires
   * it, so a deployment can lock the endpoint down without a code change.
   *
   * EMPTY IS ABSENT. `.env.example` documents keys with empty values (iron rule
   * 6), so a developer copying it has `KYC_WEBHOOK_SECRET=` — which reaches
   * `process.env` as `""`, not as undefined, and `.optional()` does not save a
   * present-but-empty value. Treating "" as absent is what makes the documented
   * file usable as-is; the alternative is a startup failure whose message names
   * a variable the developer did set.
   */
  KYC_WEBHOOK_SECRET: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().min(1).optional(),
  ),
});

export type VerificationEnv = z.infer<typeof verificationEnvSchema>;

let cached: VerificationEnv | null = null;

export function verificationEnv(): VerificationEnv {
  if (cached) return cached;
  const parsed = verificationEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Invalid verification configuration: ${parsed.error.issues
        .map((i) => `${i.path.join(".")} ${i.message}`)
        .join("; ")}`,
    );
  }
  cached = parsed.data;
  return cached;
}

/** Test seam, mirroring `resetAuthEnvForTests`. */
export function resetVerificationEnvForTests(): void {
  cached = null;
}

/**
 * Refuses the stub outside development.
 *
 * The check is here, not at the route, so every future entry point inherits it:
 * a second caller that forgot would otherwise reopen the hole this closes.
 */
export function assertVerificationProviderUsable(): void {
  if (verificationEnv().KYC_PROVIDER === "stub" && process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to run the stub verification provider in production: it exposes an " +
        "unauthenticated endpoint that grants verification standing. Set KYC_PROVIDER " +
        "to a real provider.",
    );
  }
}
