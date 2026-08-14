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

/**
 * Provider configuration, required only when that provider is selected.
 *
 * Kept as a second parse rather than optional fields on the schema above, so a
 * `cognito` deployment missing one of these fails at startup with the field
 * name — rather than at the first sign-in attempt, with an SDK error.
 */
const cognitoEnvSchema = z.object({
  // Pinned, not merely required. UK residency of identity data is the whole
  // reason ADR-0008 chose Cognito, and setup.sh refuses to create a pool
  // elsewhere — but the RUNTIME never runs setup.sh, so without this a .env
  // pointing at us-east-1 starts cleanly and processes UK identity data there.
  AWS_REGION: z.literal("eu-west-2"),
  // Pool ids are region-prefixed, so this also catches a pool/region mismatch
  // from copying one value and not the other.
  COGNITO_USER_POOL_ID: z.string().regex(/^eu-west-2_/),
  COGNITO_CLIENT_ID: z.string().min(1),
  COGNITO_CLIENT_SECRET: z.string().min(1),
});

export type CognitoEnv = z.infer<typeof cognitoEnvSchema>;

export function cognitoEnv(): CognitoEnv {
  const parsed = cognitoEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(
      `AUTH_PROVIDER=cognito but its configuration is incomplete — ${issues}. ` +
        "Run infra/cognito/setup.sh and copy the values it prints into .env.",
    );
  }
  return parsed.data;
}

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
