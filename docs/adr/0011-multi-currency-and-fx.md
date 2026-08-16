# ADR-0011 — Multi-currency by construction; GBP as operating default; FX deferred

**Status**: accepted · 2026-08-14 · amends ADR-0005
**Related**: ADR-0005 (money/events/verdicts), ADR-0006 (on-chain assets are not currencies), ADR-0009 (deferred register), the licensing roadmap (jurisdiction reach). Asset denomination extends the single-currency invariant up the chain — see ADR-0012, amendment 2026-08-16.

## Context

Fiamora launches in the UK with GBP, but the venture is global by ambition and
the platform must support other currencies long term. The data model is
already multi-currency: every amount is a `bigint` minor-units column paired
with an ISO 4217 code (ADR-0005). The real risk is *code* quietly assuming
GBP's shape — hardcoded ×100 / two-decimal parsing, amounts summed across
currencies, the currency column treated as decoration. Currency-correctness is
cheap to build in now and data surgery to retrofit once real amounts exist
(the same argument as the events idempotency key).

Two facts make "assume 2dp" a latent corruption bug, not a style issue:
ISO 4217 exponents vary — JPY has 0 minor-unit digits (¥100 = 100 minor
units), KWD/BHD/TND have 3 (1.000 KWD = 1000 fils) — and double-entry balance
is only meaningful within a single currency.

## Decision

1. **GBP is the MVP operating default, never a code assumption.** Seeded
   defaults and the demo run in GBP; no literal `×100`, `/100`, or "two
   decimal places" exists anywhere outside the currency registry.
2. **A currency registry is the single source of currency semantics**: ISO
   4217 code → minor-unit exponent (and formatting hints). All parsing and
   formatting of money passes through it — parse at the edge, once
   (ADR-0005). Amount validators derive scale from the registry, not from a
   hardcoded 2.
3. **Single-currency transactions.** Every ledger entry group balances in
   exactly one currency; the debits = credits invariant is per-currency and
   the ledger rejects mixed-currency groups. A cross-currency movement is two
   single-currency legs joined by an explicit FX conversion record (rate,
   source, timestamp captured; spread and rounding posted to an FX gain/loss
   account). Implicit conversion exists nowhere.
4. **The registry is fiat-only.** On-chain assets — security tokens, USDC —
   are chain-module assets (ADR-0006), never ISO currencies; token quantities
   are asset units, not money.
5. **Tests exercise non-2dp currencies now.** Money-path tests include a 0-dp
   (JPY) and a 3-dp (KWD) fixture even while only GBP is sellable, so
   currency-correctness is enforced by CI rather than asserted in prose.

## Deferred, with triggers (ADR-0009 style — deferred, not rejected)

- **FX subsystem** (rate source, per-conversion capture, spread policy,
  conversion rounding) → first cross-currency flow or first non-GBP offering.
- **Per-currency client-money accounts, CASS reconciliation per currency, and
  GBP-base regulatory reporting** → phase 2, when the platform holds client
  money.
- **Currency allow-list expansion process** → first customer demand for
  non-GBP settlement. Supporting a currency is an operational commitment — a
  bank account that holds it, FX liquidity, recon — not a dropdown entry.

## Out of scope of this ADR

Currency support is not jurisdiction reach. Enabling USD amounts does not
authorise onboarding US investors; market expansion is a licensing and
compliance decision on a separate axis (see the licensing roadmap). The two
must not be conflated in product planning.

## Consequences

- **Easier**: adding a currency later is additive (registry entry + banking/
  ops), JPY/KWD-class currencies cannot be silently corrupted, the ledger
  invariant is well-defined from day one, and the global ambition is a
  recorded direction rather than tribal knowledge.
- **Harder**: a small registry to build and maintain now, and money
  validators/formatters must be registry-driven from the start.
- Existing `default("GBP")` columns stay (operating default); any new
  money-handling code takes its currency from data, never from a constant.
