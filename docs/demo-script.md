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
      *(SPEC-0001, PRs #16–#17. `pnpm smoke` drives beats 1 and 2 end to end in
      CI on every push, including the anonymous fetch of `/m/<slug>`.)*
- [x] **3. Builds an offering** — registers the issuing legal entity and the
      asset it has issued, then offers part of that asset: name, tokens
      offered from the asset's supply, price (entered in pounds, stored in
      pence), eligibility choices compiled into the ruleset library;
      publishing selects and pins one.
      *(SPEC-0002, PRs #26–#36. ADR-0012 makes an offering the junction of
      asset × marketplace × terms, so the token count is an allocation from a
      supply rather than a number invented per offering. `pnpm smoke` drives
      beats 1–3 end to end on every push — entity, asset, ruleset, offering,
      publish — and asserts the public page shows none of it (ADR-0013).)*
      *(**Optional flourish**, recorded for the demo and not required for the
      beat: publish a second offering of the SAME asset under a different
      ruleset. Two tranches, two investor classes, one screen — the clearest
      regulation-as-configuration moment in the script, and it leaves beat 5
      with two rulesets already in play. ADR-0016 is why this is expressible;
      `pnpm smoke` drives it.)*
- [ ] **4. Investor onboards** — signs up on the marketplace, completes
      sandbox KYC. Show the kyc_case moving to approved via webhook.
- [ ] **5. The rules decide** — eligible investor is admitted; then flip a
      ruleset value live (e.g. block their jurisdiction) and show the refusal
      *with reason codes and a verdict row*. **This is the regulator slide.**
- [ ] **6. Investor invests** — order created (verdict linked), test-mode
      card payment, ledger posts the balanced entries. Show debits = credits.
- [ ] **7. Settlement on-chain** — token minted/moved on Polymesh testnet;
      chain_transactions row links tx hash ↔ ledger entry ↔ order. Open the
      testnet explorer for the wow moment.
- [ ] **8. The audit trail** — portfolio shows the holding; the event stream
      for the order replays the entire story end to end.

Audiences: issuer prospects (2→3→6), investors/funders (whole arc),
regulators/advisers (5 and 8).
