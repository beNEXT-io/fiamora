# Seam contract fixtures — SPEC-0004 C55

C55: *"Command and response shapes are asserted against the mock **and** against
fixtures captured from the real sidecar, so the mock cannot drift into agreeing
with itself — the mirror failure iron rule 15 exists to prevent."*

## The half that is discharged, and the half that is not

**Discharged in PR 2.** Every fixture in this directory was **captured from the
mock**, by `capture.ts`, by running the mock and writing down what it produced.
The contract test parses each capture against the seam's declared shape, so the
mock cannot silently change what it emits.

**NOT discharged in PR 2, and this is the point of the file.** Every capture
here carries `"provenance": "mock"`. C55's reason for existing — *so the mock
cannot drift into agreeing with itself* — is **not yet satisfied**, because the
only witness so far is the mock. There is no real sidecar until PR 3; there is
nothing to capture from.

This is a **named deferral, not a green check**. The parity assertion arrives
with PR 3, when the same capture script is pointed at the real process and
writes `"provenance": "sidecar"` files beside these.

## The forcing function

`contract.test.ts` contains a test that asserts **the current provenance census
exactly**: all mock, zero sidecar. The day a sidecar capture lands, that test
goes red — and the only way to make it green is to write the parity assertion
that compares the two.

That is deliberate. A deferral recorded only in prose is a deferral that gets
forgotten; this one cannot be, because the next PR to touch these files trips
over it. It fails **when the deferral becomes dischargeable**, which is the one
moment somebody is in a position to discharge it.

## Regenerating

```
pnpm chain:capture          # rewrites the mock captures
```

Never hand-edit a capture. A hand-written file called a capture is precisely the
mirror C55 exists to prevent, and it would be worse than the honest gap above.
