import { z } from "zod";

/**
 * Auth configuration, validated at the boundary (house rule: zod at every
 * boundary — API input, env, webhooks).
 */
const authEnvSchema = z.object({
  /**
   * Which identity provider backs the seam. `stub` is local-only and is
   * refused in production by `createIdentityProvider`.
   */
  AUTH_PROVIDER: z.enum(["stub", "cognito"]).default("stub"),

  /**
   * Session encryption secret. 32 characters minimum — the key is derived by
   * SHA-256 so any length technically works, but a short secret is a short
   * secret regardless of how it is stretched.
   */
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),

  /**
   * Absolute origin of the app. Decides whether session and pending cookies
   * are issued `Secure` and `__Host-` prefixed — it no longer builds sign-in
   * links, because there are none: sign-in is a code typed into our own form.
   */
  AUTH_URL: z.string().url().default("http://localhost:3000"),
});

export type AuthEnv = z.infer<typeof authEnvSchema>;

let cached: AuthEnv | undefined;

/**
 * Reads and validates auth env once. Throws with the field names on failure —
 * a misconfigured auth layer must stop the process, not degrade into an
 * unauthenticated one.
 */
export function authEnv(): AuthEnv {
  if (cached) return cached;

  const parsed = authEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid auth configuration — ${issues}`);
  }

  cached = parsed.data;
  return cached;
}

/** Test seam: clears the memoised env so a test can vary configuration. */
export function resetAuthEnvForTests(): void {
  cached = undefined;
}
