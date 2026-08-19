import { cookies } from "next/headers";
import { hardenedCookie } from "@/auth/cookie";

/**
 * Carries a freshly minted provider reference across one redirect — a STUB
 * AFFORDANCE, and nothing else.
 *
 * Only a hash of the reference is stored, so the moment `startVerification`
 * returns is the only moment it exists. With a real provider that is exactly
 * right: the vendor keeps its own reference and the platform never needs it
 * again. With the stub, WE are the provider, so the simulated webhook has to be
 * driven by something — and demo beat 4 is "show the kyc_case moving to approved
 * via webhook", which nobody can do holding nothing.
 *
 * A COOKIE RATHER THAN A QUERY PARAMETER, for the invitation token's reason: a
 * reference in the URL lands in history, access logs and `Referer`. It is
 * HttpOnly and `__Host-`-prefixed over https like every other cookie here —
 * `hardenedCookie` owns that decision, so this inherited the production refusal
 * rather than copying it.
 *
 * IT EXPIRES RATHER THAN BEING CLEARED ON READ. The page that displays it is a
 * Server Component, and a render may not write cookies — the same rule that put
 * redemption in a route handler. Adding a third handler to clear a stub
 * affordance would cost more than the five-minute TTL it would save, so the TTL
 * is the mechanism and this comment is the honest description of it.
 */
const REF_COOKIE_TTL_SECONDS = 5 * 60;

export function verificationRefCookie(): { name: string; options: Record<string, unknown> } {
  const { name, options } = hardenedCookie(
    "fiamora_kyc_ref",
    "a verification reference cookie",
    "It carries a provider reference minted for the simulated webhook.",
  );
  return { name, options: { ...options, maxAge: REF_COOKIE_TTL_SECONDS } };
}

export async function setVerificationRef(ref: string): Promise<void> {
  const cookie = verificationRefCookie();
  const store = await cookies();
  store.set(cookie.name, ref, cookie.options);
}

/** Reads it, if it has not yet expired. */
export async function readVerificationRef(): Promise<string | null> {
  const store = await cookies();
  return store.get(verificationRefCookie().name)?.value ?? null;
}
