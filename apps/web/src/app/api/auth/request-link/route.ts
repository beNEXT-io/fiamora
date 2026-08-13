import { NextResponse } from "next/server";
import { z } from "zod";
import { identityProvider } from "@/auth";

/**
 * BFF: start sign-in. The Next.js server layer is the BFF boundary for phase 0a
 * (SPEC-0001) — provider specifics never travel past `src/auth`.
 */

const bodySchema = z.object({
  email: z.string().email().max(320),
});

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));

  // A malformed body is a client bug, not an auth outcome, so it is the one
  // case that answers differently. It reveals nothing about any account.
  if (!parsed.success) {
    return NextResponse.json({ error: "A valid email address is required." }, { status: 400 });
  }

  try {
    await identityProvider().requestSignInLink({ email: parsed.data.email });
  } catch (error) {
    // Deliberately swallowed. Whether delivery succeeded is not the caller's
    // business: distinguishing outcomes here is how sign-in forms become
    // account-enumeration oracles.
    console.error("[auth] requestSignInLink failed", error);
  }

  // Always the same answer, whether or not that address exists.
  return NextResponse.json({ ok: true });
}
