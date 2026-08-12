# ADR-0008 — Managed OIDC identity from day one
**Status**: accepted · 2026-08-12

Auth is a managed OIDC provider (magic links + passkeys for end users) even
in the MVP, because auth retrofits are miserable and the reference platform's
hand-rolled NextAuth-adapter-service is the cautionary tale. The app
integrates via a standard OIDC client; provider choice (Cognito eu-west-2 /
Auth0 / Ory) is made in the tracer slice based on magic-link + passkey
support and UK data residency. Sessions are short-lived; the session, never
user input, is the source of tenant context (iron rule #2).
