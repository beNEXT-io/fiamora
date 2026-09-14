# PR 9a — the external probe: the recorded outcome

The page the founder reads at PR 9a's checkpoint. It points into the Sitting
Five gate record — `docs/gates/pr-9-sitting-5-record.md`, frozen at 440,145
bytes, sha256 `abe33a24…ed13` — by line; nothing here is retyped from
memory, and where two witnesses disagree by a second the page says which is
which. It is a page, not a second record.

## The spec's two shapes, and which one was measured

SPEC-0004's PR 9a paragraph (`docs/specs/SPEC-0004-chain-slice.md:1259–1269`)
allows two results: the attempt is **constructed and we reject it explicitly
on chain**, the panel showing "unauthorized settlement attempted — refused"
with a subscan link to our reject; or the protocol makes the attempt
**unconstructible**, the closed-holder invariant's best evidence.

**The first shape is the measured one.** The probe was run twice at Sitting
Five, Part 4, on 12 September 2026, on `d141212` (now `main` at 883845c),
under runtime 8001010. Two fresh identities minted and onboarded on testnet
with unregistered confidential accounts each raised a settlement in asset 38
through the harness's `stranger-raise`, and the chain accepted both:

> `✓ THE CHAIN ACCEPTED IT — D3's answer is YES` ·
> `create_settlement accepts a sender whose confidential account is unregistered.`
> — record line 583 (paste 88, stranger A) and line 588 (paste 93, stranger B).

So D3 — *does `create_settlement` admit a sender whose confidential account is
unregistered?* — is answered YES, on 8001010 as it was on 8001000 (Sitting
Four, 6 September; record line 583).

## What that does to the closed-holder invariant

It locates it rather than weakening it (C36a, `SPEC-0004-chain-slice.md:470–510`).
A stranger can *raise* in our asset because the asset's registered keys are
public and a leg in the asset must encrypt to our seat — which is exactly why
tier 2 recognises it by trial decryption (`external 1`, record lines 583 and
589). A stranger cannot *execute*: nothing we hold is on their leg, and the
settlement cannot proceed without our mediator's affirmation. Our prompt
reject is what frees their own lock (C36a's last paragraph). The recorded
outcome is therefore: **constructible, recognised, refused, rejected** — with
the cost noted below.

## The two strangers

Both settlements are asset 38's (`SY24S7D22F`, on-chain 38); both were
refused on a persisted verdict and rejected on chain by our mediator; neither
raised a revert of ours (P53: `rejection at B:I raises no revert — no
affirmed leg of this settlement is on a side we custody`, record lines 585
and 591 — a stranger's revert is their own, Q1's ruling). The platform
signer's nonce ran 184 → 185 → 186 (record line 685: `186 (N+21)`); the
strangers rode their own nonces, 0 → 1 each (lines 583, 588).

| | stranger A — `sitting5a` | stranger B — `sitting5b` |
|---|---|---|
| settlement (`chain_settlements.id`) | `a56256cc-d5cc-4fe3-814c-f957d6ce3d54` | `f1dd7592-b2a2-4245-ae3d-64e15e7b6163` |
| reference | `0xea2601eb548f39a96ce3395bbbaefe2ab70909f159449daaf243e6bfcecce673` | `0x0dab77b64d7063c99343d2f9b2a10eeebe0400617b2998e16d380008774dc113` |
| amount | 7 tokens | 11 tokens |
| raise — block, block clock (UTC) | 25832749, 17:31:30 (line 583; acts table line 306 — the harvest's `block_time` is `17:31:30.001Z`, which the table rounds) | 25833256, 18:23:30 (line 588; acts table line 308) |
| raise — block hash | `0xb46f65abf9251b422688340c21a16263fd74461b8d29e23f716613e0feefe012` (line 583) | `0xb4938a1b215c98dd8cc530574f4492cd36dbd9771c174d14f43b7ff5c77a4d1a` (line 588) |
| raise — extrinsic | `0x391ef5e73f15ab5f63e99a29c24965931b3e38453e3e77fa9fadea55d477185e` (line 583) | `0xda762d7ccbfc24c762474c9c1164aafc47ee688b8a306b953b1ac6449e981826` (line 588) |
| order of events | ingested FIRST, refused after | refused FIRST, ingested after |
| ingest job, disposition | `586ef736-4800-4bc3-8780-43b951252248` → **`unindexed`** after three answers from the chain, `absent_reads` = `deferrals` (2/2) (line 584, paste 89) | `ee09f319-5d35-4b85-bb76-be443e899b6d` → **`cleared`**, one drain, no deferral (line 592, paste 97) |
| verdict — id, reasons | `9611c282-7d92-4e5e-a8c5-45822a0c7aeb` · `REFUSE_SETTLEMENT` · allowed `false` · `[UNKNOWN_COUNTERPARTY]` (line 585, paste 90) | `854e55ee-9ea8-40ee-9300-f452d228869d` · `REFUSE_SETTLEMENT` · allowed `false` · `[LEGS_NOT_YET_INGESTED]` (line 592, paste 97) |
| mediate job | `ec5e5474-45ed-4ba8-80cb-40babd895ef4` (line 585) | `071fec87-c38e-45a9-ab6e-16633ae26a12` (line 591, paste 96) |
| our reject — nonce, block, block clock (UTC) | 184, 25833034, 18:01:06 (lines 585, 587; acts table line 307) | 185, 25833460, 18:44:24.001 (line 591; acts table line 309) |
| our reject — block hash | `0x8267fc5d3b152d84a891ae7c0ab21d6f8b89d050c0eeb8b7dafb73d0ab37d884` (line 585) | stored by the runner: `0xeb2290995047c0983fd13c807904e16330d7f0d6f43ca4607af91473c43b531a` (line 591) — the inclusion block's; the finalized block at 25833460 is `0xb1cebe4906ecbc7b1848bdb6247dfd8e265703de695befcca83b773f7be9ece7` (F-S6-1, below) |
| our reject — extrinsic | `0x9ee7bbaf55df743cec32811dfe036997e2f1e061c3659f5a79a4ed39e6ca7275` (line 585) | `0x71cb7af0c682ab335cc228e0b6b0314d053f4ba181cacf4dd31aa4d6d6b02901` (line 591) |
| the chain's events at the reject | `SettlementStatusUpdated` (`03`) then `MediatorRejected` (line 585) | `SettlementStatusUpdated` (`03`) then `MediatorRejected` (line 591) |
| the record's state after the harvest | `rejected`, `rejected_at` = the block's clock, `reverted_at` null, disposition `unindexed` (line 587, paste 92) | `rejected`, `rejected_at` = the block's clock, disposition `cleared` (line 592) |
| leg 0 statuses (sender / receiver / mediator) | `pending / pending / rejected` (the 7.1 read, line 592) | `pending / pending / pending` — **F-S5C-1**, below |

**Subscan.** The reject blocks, in the gateway's own link form — line A from
the hash the runner stored (`chain_evidence.block_hash`, the record's line
585), `https://polymesh-testnet.subscan.io/block/0x8267fc5d3b152d84a891ae7c0ab21d6f8b89d050c0eeb8b7dafb73d0ab37d884`;
line B from the FINALIZED block's hash,
`https://polymesh-testnet.subscan.io/block/0xb1cebe4906ecbc7b1848bdb6247dfd8e265703de695befcca83b773f7be9ece7`,
beside which the runner stored `0xeb2290995047c0983fd13c807904e16330d7f0d6f43ca4607af91473c43b531a`
(the record's line 591) — **F-S6-1**, found at Sitting Six (14 September
2026): `confirm()` in `burst.rs` stores the inclusion block's hash, and for
stranger B's reject that block was abandoned by a fork at 25833460, our
extrinsic `0x71cb7af0…2901` sitting at index 1 of the finalized block instead,
so the harvest's clock is right, the evidence row's hash is stale, the
panel's link built from it as ruled is dead, and the fix is PR 10's (the
runner records the finalized hash; a sweep of every evidence row against the
canonical hash at its number; a ruling on linking by number). The raise
blocks likewise from the hashes at lines 583 and 588. The
gateway's own `subscan :` lines for the extrinsics were recorded abbreviated
once (line 585, `…/block/0x8267fc5d…d884`) and not at all on the other three
pastes, so no extrinsic link is composed here: the extrinsic hashes above are
the witness, and the block link opens the block that contains them.

**Two witnesses, two clocks.** The harvest's `rejected_at` — the interpreter's
write from the block's own timestamp — reads `18:01:06Z` and `18:44:24.001Z`.
Our evidence's `observed_at` — the runner's clock when it recorded the
extrinsic's inclusion — reads `18:01:07.218827Z` and `18:44:24.635359Z`. The
first is the chain's word; the second is ours; the second is later by about a
second on each, as it should be, and the two are never one figure.

## The three refusal codes

The refusal writes one of three exclusive codes (B-10; `platform/index.ts`):
**`UNKNOWN_COUNTERPARTY`** — legs read back and not every party known —
measured on stranger A; **`LEGS_NOT_YET_INGESTED`** — no legs at refusal time
— measured on stranger B; **`NO_APPROVAL_PATH_FOR_EXTERNAL_SETTLEMENTS`** —
every party ours — **not measured**: no settlement between two of our own
investors was raised by a stranger at any sitting.

## The cost, with a caveat

The two external-harvest cycles of the day read `50911 ms, 10182 ms/block`
and `47726 ms, 11931 ms/block` against 3–8 s for every `ours` cycle with the
same 15–17 node reads and a normal connect (record line 589, paste 94; the
close, line 314). **Caveat (F-9a-F1-2):** those durations — and possibly Part
5's P30 retry census — were measured on a machine sharing its cores with a
runaway `cargo test` binary from the 12 September 00:19 gate, alive from
23:19 BST on the 11th until it was found and killed on the 14th; the
record's *values* (blocks, nonces, states, stamps) are the chain's and stand,
its *durations* are suspect, and PR 10 re-measures the cost on a quiet
machine before anything is designed against the figure.

## F-S5C-1, beside stranger B

On the refuse-first path the mediator's rejection never reaches the leg row:
the interpreter's leg write ran before the ingest had created the leg
(`applied 0 rows for ConfidentialAssets.MediatorRejected at 25833460:3 —
nothing matched`, line 591) and was not revisited; the ingest's `cleared` arm
then wrote leg 0 with default statuses. Stranger A — ingested first —
reads `pending / pending / rejected`; stranger B — refused first — reads
`pending / pending / pending` for the same event and the same code; the
order alone decides whether the record learns it (record line 318; the 7.1
contrast at line 592). The settlement-level state is right on both. **Its fix
is PR 10's** — "early rather than wrong", the interpreter treating a leg
write with no leg row as early and replaying it once the ingest has run —
and does not block 9b or 9a.

## What 9a adds to what was measured

- **The operator's view.** At the sitting a judged stranger's settlement was
  listed nowhere: the queue is keyed on "no verdict yet" and emptied the
  moment the runner linked one (B-11 falsified — line 585, paste 90; captures
  s5c-21/22/25 read "None awaiting a verdict."). PR 9a's `Refused` block
  beside the queue shows each with the spec's phrase, the grounds, and the
  reject's block on subscan — the two rows above are its first two lines.
- **The spec's sentence** at C36a now says where the foreign vantage was
  witnessed, and PR 9a's paragraph is marked discharged.
- **The live-arm regression test** (`classify_by_key` with `api: Some`) is
  registered in ADR-0009 with its stand-in named and its vehicle, PR 10.

## The evidence on disk

The sitting's two dumps hold both ends — sealed on 11 September and closed on
12 September, checksums at record line 323 — and are restored only on the
architect's ruling. The database `fiamora` as it stands is Sitting Six's
fixture; the two rows above are what the panel reads there.
