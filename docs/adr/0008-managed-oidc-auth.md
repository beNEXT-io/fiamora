# ADR-0008 — Managed OIDC identity: Amazon Cognito (eu-west-2)

**Status**: accepted · 2026-08-12 · supersedes the placeholder ADR-0008 (provider now decided)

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
