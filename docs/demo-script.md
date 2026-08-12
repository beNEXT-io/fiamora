# The Fiamora demo — north star for phase 0a

Eight beats, one continuous story. Every slice advances a numbered step;
the MVP is done when the whole script runs live without hand-waving.

- [ ] **1. Issuer signs in** — magic link / passkey via the managed IdP.
      Lands on an empty tenant.
- [ ] **2. Creates a branded marketplace** — name, slug, logo, colours.
      Opens the investor portal on its own URL and it *looks like theirs*.
- [ ] **3. Builds an offering** — name, token count, price (entered in
      pounds, stored in pence), eligibility choices compiled to a versioned
      ruleset.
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
