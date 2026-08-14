# ADR-0008 — Managed OIDC identity: Amazon Cognito (eu-west-2)

**Status**: accepted · 2026-08-12 · **amended 2026-08-14** (magic link → native email OTP; see *Amendment* below) · supersedes the placeholder ADR-0008 (provider now decided)

## Amendment (2026-08-14) — email one-time code, not magic link

The decision below stands: **Amazon Cognito, eu-west-2**. What changes is *how*
passwordless is done, and it makes the ADR cheaper rather than more expensive.

This ADR assumed magic link required **custom-auth Lambda triggers**, and named
that as the risk the ~2-day tripwire was there to catch. That was true when it
was written. Since **November 2024 Cognito supports passwordless sign-in
natively** — `InitiateAuth` with `AuthFlow: USER_AUTH` and
`PREFERRED_CHALLENGE: EMAIL_OTP` — with no Lambda triggers, no KMS key and no
SES wiring. Magic *links* are still not native and still need all three.

**We take the native path.** Everything that actually drove this ADR is
unaffected: London residency, cost, single-cloud IAM, our own white-label UI,
and passkeys (also native, and the intended fast-follow).

What is given up:

- **The UX is a six-digit code, not a clickable link.** For a demo this is
  arguably easier to show than an email round-trip.
- **Sign-in is no longer cross-browser.** The code must be typed into the
  browser that asked for it, because the provider's session is held there. A
  magic link works from any device; a code does not.

**The tripwire was never spent.** No custom-auth Lambda work was attempted, so
the ~2-day budget for switching to Auth0 EU remains fully available if the
Cognito integration turns out worse than expected.

**Consequence for the seam.** `InitiateAuth` returns a `Session` string that
must be replayed to `RespondToAuthChallenge`, which the original
`requestSignInLink` / `redeemSignInLink` pair could not express. The seam is now
`startSignIn` → `{ continuation }` → `completeSignIn`, where the continuation is
opaque to every caller. No provider type crosses the boundary, so the fallback
this ADR protects is intact.

**Magic links are deferred, not dropped** — recorded in ADR-0009's register.
The trigger to revive them is a real need for cross-browser or cross-device
sign-in, at which point the three-Lambda cost is bought deliberately.

**Not yet resolved, and flagged.** Enrolling a person on first sign-in needs
`AdminCreateUser` **and** `AdminSetUserPassword` — the second because
`AdminCreateUser` alone leaves the account in `FORCE_CHANGE_PASSWORD`, which
blocks the passwordless flow. So the runtime holds administrative Cognito
permissions on an unauthenticated path. Two consequences worth stating plainly:

- Cognito **refuses to create a pool** unless `PASSWORD` is among the allowed
  first-auth factors, and `ALLOW_USER_AUTH` on its own permits password and SRP
  sign-in as well as passwordless — AWS documents it as covering all of them
  "without other `ExplicitAuthFlows` permitting them". The only thing actually
  preventing password sign-in is that the passwords are random and never
  revealed. A leaked runtime credential could set a known one and use it.
- Without enrolment in the request path, this provider would need **no AWS
  credentials at all**: `InitiateAuth` and `RespondToAuthChallenge` are
  unauthenticated APIs.

Acceptable for a phase-0a dev pool with no real users. **Before production,
enrolment moves out of the request path** — an invite flow or self-service
sign-up — at which point the runtime's Cognito permissions drop to none.

**This already cost a debugging session.** A dev server started without
`AWS_PROFILE` behaved perfectly for every address already in the pool, because
`InitiateAuth` is unauthenticated, and silently failed for every new one,
because enrolment is not. The symptom — "only one address ever receives a code"
— points squarely at email deliverability, and was diagnosed as that. The
give-away was that the pool contained a single user: enrolment precedes the
send, so no user row means no send was ever attempted.

Two guards now exist. `assertReady` calls `DescribeUserPool` at boot, so a
runtime that cannot enrol refuses to start rather than half working; and a
credentials failure during sign-in is surfaced rather than swallowed, because
no choice of address can provoke one, so it leaks nothing about who has an
account. Both become unnecessary the day enrolment leaves the request path.

## Context

We use a managed OIDC provider rather than hand-rolling auth (the reference platform's bespoke NextAuth-adapter service is the cautionary tale — ADR-0002/0008 rationale). This ADR resolves *which* provider. Fiamora's requirements are specific:

- **Two user populations.** Issuers/staff (B2B, org-scoped) and investors (consumer-ish, one per white-labelled marketplace).
- **Passkeys + email magic-link** as the auth UX.
- **UK/EU data residency for PII** — a first-order requirement for a UK FCA-facing firm and its DPIA. This is the sharpest filter.
- **AWS-native / Lambda-first**, eu-west-2, near-zero cost at MVP scale, no per-MAU bill that balloons.
- **White-label**: each marketplace is separately branded on its own domain, so **we build the auth UI ourselves** — a vendor's hosted login page is *not* the value we're buying.
- **Swappable**: the provider sits behind our own OIDC/BFF session layer, so the app depends on standard OIDC, not a vendor SDK.

## Options considered

| Provider | UK/EU residency | Passkeys | Magic link | AWS fit | Cost @ MVP | DX | Verdict |
|---|---|---|---|---|---|---|---|
| **Amazon Cognito** | ✅ London (eu-west-2) | ✅ native | ⚠️ custom-auth Lambda (AWS sample exists) | ✅ native/IAM | ✅ lowest, no per-MAU balloon | ⚠️ fiddly | **Chosen** |
| Auth0 (Okta) | ✅ EU region (EEA) | ✅ native | ✅ native | neutral | ⚠️ per-MAU, grows | ✅ excellent | **Runner-up / fallback** |
| Ory (self-host) | ✅ self-host in-region (full control) | ✅ | ✅ | neutral | infra + ops | ⚠️ you run it | Own-it alternative |
| WorkOS | EU (enterprise) | ✅ | ✅ | neutral | B2B-priced | ✅ | Later: issuer/enterprise SSO |
| Clerk | ❌ **US-only** | ✅ | ✅ | neutral | free tier | ✅ best | **Out** (residency + hosted-UI model) |

## Decision

Use **Amazon Cognito user pools in eu-west-2 (London)** as the OIDC identity backend. Passkeys (FIDO2/WebAuthn) are native; email magic-link via Cognito **custom-auth Lambda triggers**, built on the AWS-maintained [`amazon-cognito-passwordless-auth`](https://github.com/aws-samples/amazon-cognito-passwordless-auth) sample (does FIDO2/passkeys + magic link + SMS OTP as a CDK construct). We build our own auth UI (required for white-label) and consume Cognito purely as an OIDC IdP behind the BFF session layer.

Why Cognito wins for *this* venture:

- **Residency is the whole point.** London-resident identity data is the strongest FCA/DPIA story; it's where we'd land eventually anyway.
- **Provider migration is not actually cheap for auth.** Passkeys are bound to the relying party and do not transfer between providers, and user-store migration is real work — so "pick the endpoint now" beats "move fast then migrate" for the one component you least want to redo.
- **White-label nullifies the competitors' main edge.** Since we build our own per-marketplace auth screens regardless, Clerk/Auth0's drop-in hosted UI isn't value we can use on the investor side.
- **Cost and cloud fit**: cheapest at MVP and at scale (no per-MAU curve), native IAM, one cloud, Lambda-first.

## Consequences

- **Easier**: data residency + DPIA narrative; cost; single-cloud IAM integration; no vendor lock-in beyond standard OIDC.
- **Harder**: Cognito's DX is the weakest of the shortlist, and **magic-link is the fiddly bit** (custom-auth Lambda), not a config toggle.
- **Mitigations**: the AWS sample is a deployable construct, not from-scratch; we own the UI anyway; and the OIDC-behind-the-BFF abstraction keeps the door open (iron rule: nothing past the BFF knows it's Cognito).

## Fallback trigger (write it down so it's not a debate later)

If the magic-link custom-auth work threatens the ~2–3 week demo timeline — call it **>~2 days of the tracer slice** — start SPEC-0001 on **Auth0 EU** instead (EU-resident, near-drop-in passwordless, standard OIDC) and migrate to Cognito before real PII arrives. It's cheap to switch this early (a handful of test users, no enrolled passkeys yet), and Auth0 is the clean migration target precisely because it's standard OIDC + EU-resident.

## Not chosen

- **Clerk** — [US-only data residency](https://clerk.com/legal/gdpr); out for UK PII, and its hosted-UI model doesn't fit white-label.
- **WorkOS** — B2B/enterprise-SSO oriented (SAML/SCIM); revisit for *issuer/institutional* SSO in a later phase, complementary to Cognito, not the primary consumer IdP.
- **Ory (self-host)** — strongest own-your-data/residency control and no third party, but adds identity infrastructure to run; hold as the alternative if we later want zero third-party identity.

## Implications for SPEC-0001

Issuer **magic-link login first** (demo beat 1); passkeys as a fast-follow. Cognito sits behind an OIDC client in the BFF; the session exchanges for short-lived signed service tokens (iron rule #6 / target-architecture). Do not leak Cognito specifics past the BFF — that's what preserves the fallback and the long-term swap.
