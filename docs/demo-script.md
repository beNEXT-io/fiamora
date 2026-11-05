# The Fiamora demo — north star for phase 0a

Eight beats, one continuous story. Every slice advances a numbered step;
the MVP is done when the whole script runs live without hand-waving.

- [x] **1. Issuer signs in** — emailed one-time code (passkey to follow) via
      the managed IdP. Lands on an empty tenant.
      *(SPEC-0001, PRs #11–#13, #19. A code rather than a magic link: Cognito
      supports email OTP natively, while magic links need three custom-auth
      Lambdas — the work ADR-0008's tripwire exists to avoid. Runs on the local
      stub today; the Cognito provider goes behind the same seam next.)*
- [x] **2. Creates a branded marketplace** — name, slug, logo, colours.
      Opens the investor portal on its own URL and it *looks like theirs*.
      *(SPEC-0001, PRs #16–#17. `pnpm smoke` drives beats 1 and 2 end to end,
      including the anonymous fetch of `/m/<slug>` — in CI on every push, on the
      16 GB runner since gate chore 5 (gate chore 4 had moved it out, R-61), and
      on the walked head.)*
- [x] **3. Builds an offering** — registers the issuing legal entity and the
      asset it has issued, then offers part of that asset: name, tokens
      offered from the asset's supply, price (entered in pounds, stored in
      pence), eligibility choices compiled into the ruleset library;
      publishing selects and pins one.
      *(SPEC-0002, PRs #26–#36. ADR-0012 makes an offering the junction of
      asset × marketplace × terms, so the token count is an allocation from a
      supply rather than a number invented per offering. `pnpm smoke` drives
      beats 1–3 end to end — entity, asset, ruleset, offering, publish — and
      asserts the public page shows none of it (ADR-0013); in CI on every push,
      on the 16 GB runner since gate chore 5 (gate chore 4 had moved it out,
      R-61), and on the walked head.)*
      *(**Optional flourish**, recorded for the demo and not required for the
      beat: publish a second offering of the SAME asset under a different
      ruleset. Two tranches, two investor classes, one screen — the clearest
      regulation-as-configuration moment in the script, and it leaves beat 5
      with two rulesets already in play. ADR-0016 is why this is expressible;
      `pnpm smoke` drives it.)*
- [x] **4. Investor onboards** — arrives on an **invitation**, completes sandbox
      KYC. Show the kyc_case moving to approved via webhook.
      *(SPEC-0003 steps 2–3, PRs #52, #58, #69. The beat as first written said
      "signs up on the marketplace", and that describes a door this platform
      deliberately does not have: ADR-0013 makes invitation plus certification
      the lawful route to showing a deal, so onboarding is invitation-based and
      there is no open sign-up to demonstrate. The operator creates the
      invitation on the issuance page; the link carries the invitee through
      sign-in and redemption to the venue's gated surface.)*
- [x] **5. The rules decide** — eligible investor is admitted; then the same
      investor asks for an amount **outside the ruleset's band** and is refused,
      *with reason codes and a verdict row* on the operator's evidence screen.
      **This is the regulator slide.**
      *(SPEC-0003 steps 1, 4–6, PRs #50, #63, #71. "Flip a ruleset value live"
      cannot be shown as written: ADR-0016 makes a published ruleset immutable
      and pins it per offering, precisely so a verdict can be replayed years
      later — a live edit would destroy the property the slide exists to
      demonstrate.*
      *Nor can a category or jurisdiction refusal be produced through the UI:
      `evaluate` judges those for `VIEW_OFFERING`, so an ineligible offering is
      never rendered and there is no button to press. That is ADR-0013 working,
      and it means the reachable refusal is the AMOUNT — the band is judged only
      when an amount is supplied, which happens at submission. The offering is
      visible, the order is placed, and the refusal is real, typed and recorded.)*
- [~] **6. Investor invests** — **done**: order created with its verdict linked,
      ledger posts the balanced entries, debits = credits visible on the
      operator's evidence screen. **Deferred**: test-mode card payment.
      *(SPEC-0003 step 5, PR #71. Split rather than left unticked, because the
      two halves have different owners: the order → verdict → ledger chain is
      built and demonstrable today, while payments are D2 — no client money in
      phase 0a — so the card half arrives with the payments slice and not
      before. A single checkbox would have to be false, which would understate
      what the demo can actually show.)*
- [ ] **7. Settlement on-chain** — token minted/moved on Polymesh testnet;
      chain_transactions row links tx hash ↔ ledger entry ↔ order. Open the
      testnet explorer for the wow moment.
- [ ] **8. The audit trail** — portfolio shows the holding; the event stream
      for the order replays the entire story end to end.
      *(HALF LANDED, and deliberately still unticked. Step 6's evidence screen
      renders one order's raw event stream beside its verdict and its ledger
      group, which is the replay half — it came free with the chain that screen
      had to show anyway. The portfolio holding is a position view, a different
      query aggregating across orders, and the investor surface it belongs on is
      today one section of `/m/<slug>/invest`. Ticking this now would claim a
      portfolio that does not exist.)*

Audiences: issuer prospects (2→3→6), investors/funders (whole arc),
regulators/advisers (5 and 8).
