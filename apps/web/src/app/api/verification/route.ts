import { type NextRequest, NextResponse } from "next/server";
import { logDriverError } from "@/app/_lib/log";
import { assertVerificationProviderUsable, verificationEnv } from "@/modules/compliance";
import { UnknownVerificationCaseError, applyCaseOutcome } from "@/modules/platform";

/**
 * The simulated verification webhook (SPEC-0003 B7).
 *
 * SHAPED AS OUR CONTRACT, NOT A VENDOR'S: `{ providerRef, outcome, jurisdiction }`.
 * A real adapter maps whatever a provider posts onto this, which is what makes
 * swapping one a provider change and never an interface change (invariant 8).
 * Nothing here parses a vendor's envelope, verifies a vendor's signature scheme,
 * or knows a vendor's event names.
 *
 * IT CARRIES NO TENANT, and there is deliberately no field for one. A webhook
 * body is the least trustworthy input in the system — anyone can POST one — so a
 * `tenant_id` in it would be a forgery surface. The provider reference resolves
 * exactly one case under a FOR SELECT policy with no tenant context, that row
 * names its tenant, and only then is tenant context opened to write. The order
 * is the safety property, and it is migration 0016's choreography exactly.
 *
 * REFUSED IN PRODUCTION by construction. A stub that grants verification
 * standing on an unauthenticated request is an open "approve this person"
 * endpoint, so `assertVerificationProviderUsable` throws rather than trusting a
 * deployment to have set the variable correctly.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertVerificationProviderUsable();
  } catch (cause) {
    logDriverError("compliance", "verification.webhook", cause);
    return NextResponse.json({ error: "verification_provider_unavailable" }, { status: 503 });
  }

  const secret = verificationEnv().KYC_WEBHOOK_SECRET;
  if (secret && request.headers.get("x-kyc-signature") !== secret) {
    // A flat 401 that says nothing else: a webhook endpoint that distinguishes
    // "wrong secret" from "unknown case" tells an unauthenticated caller which
    // of the two they got right.
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  try {
    const result = await applyCaseOutcome(body);

    if (result.converged) {
      // A delivery that contradicted the settled case. Worth saying out loud —
      // it means a provider sent us two different answers, which is either a
      // replay of a stale event or a decision being changed, and the second is
      // out of contract for this step.
      //
      // NOT `logDriverError`: that narrows a driver error's shape to keep bound
      // values out of logs, and there is no error here to narrow. This carries
      // no ids and no reference — the two statuses are the whole diagnosis.
      console.warn("[platform] applyCaseOutcome converged on the settled outcome", {
        delivered: (body as { outcome?: unknown })?.outcome,
      });
    }

    // Deliberately thin. The caller is a machine; a verbose body would be one
    // more place a provider reference could end up in someone's log.
    return NextResponse.json({ ok: true, stamped: result.stamped }, { status: 200 });
  } catch (cause) {
    if (cause instanceof UnknownVerificationCaseError) {
      // 404 for an unknown reference, and no detail. Distinguishing "no such
      // case" from "malformed" any further would make this an oracle for
      // guessing references.
      return NextResponse.json({ error: "unknown_case" }, { status: 404 });
    }
    logDriverError("platform", "applyCaseOutcome", cause);
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
}
