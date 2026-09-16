# PR 10 — the decrypt curve: the recorded outcome

The page the founder reads at PR 10's checkpoint (`docs/specs/SPEC-0004-chain-slice.md:1276–1282`), beside the spike's table (`docs/spikes/SPIKE-0001-confidential-assets.md:513–534`). It carries the Q6 re-measure on the pinned revision — ADR-0009 item 8 in the spine's register (`docs/specs/SPEC-0004-chain-slice-spine.md:254`) — as `bench-decrypt` printed it at G0 (15 September 2026, pasted whole in G0's report and accepted by the G0 rulings), and the baby-steps table's cost as the boot warm-up printed it at G2 (16 September). Nothing here is retyped from memory: the two tables are the bench's own rows; the edge is computed by the rule the r1 ruling set. It is a page, not a second record.

## What was measured, and on what

| what | value |
|---|---|
| the decrypt path | ours — `try_decrypt_with_key` as `try_open_leg` calls it (the mediator, seat 0), and `decrypt` as sender and as receiver; a leg encrypted as the settle runner encrypts one (`LegBuilder`'s `Leg::encrypt`), asset id revealed (ruling 22) |
| the bench | `chain-gateway bench-decrypt` (`services/chain/gateway/src/bench.rs`, G0 commit `c0e5aff`): `std::time::Instant`, no Criterion, no new dependency; n = 20 per amount in the flat zone, 3 past 10⁹, 1 past 2⁴⁰; the median and the max; self-stop when the mediator's median passes 4 s, as the spike's did |
| the revision | polymesh-dart `bbfb31e3b1edacb860ba87d5862437b67aac391a` (branch `dart-v0.1.0`; the runtime's `c9dc01d` plus one manifest-only commit — the pairing the README states) |
| the features | the gateway names `std`, `backend_bp`, `serde` and inherits the crate's defaults, so `large_baby_steps`, `parallel` and `asm` are ON (`gateway/Cargo.toml:31–35`; the crate's `[features] default` at bbfb31e) — the memory-for-speed trade the spike named is in force |
| the profiles | cargo's defaults, nothing overridden anywhere in the workspace: **release** (opt-level 3, no LTO) and **debug** (dev, opt-level 0). The spike's numbers were `cargo bench` under a release profile with `lto = "fat"` and Criterion; that profile exists in no manifest of this tree, so the two tables are comparable in shape and within the tolerance the rule below sets, not byte for byte |
| the machine | Apple M1 Pro, 10 cores, 32 GiB, macOS 27.0; rustc 1.97.1 (8bab26f4f 2026-07-14) |
| quiet | `stray check (before): no stray processes` — `stray check (after): no stray processes` (the prologue's `pgrep`, pasted in G0's report; F-9a-F1-2's condition) |
| when | release 13:35:14 BST, debug 13:37:04 BST, 15 September 2026, on `c0e5aff`; the whole run 13:35:13 → 13:39:02 |

## The release table

| amount | tokens | n | mediator med | mediator max | sender med | receiver med |
|---|---|---|---|---|---|---|
| 10^2 | 100 | 20 | 0.718 ms | 0.832 ms | 0.710 ms | 0.683 ms |
| 10^3 | 1000 | 20 | 0.692 ms | 0.835 ms | 0.730 ms | 0.681 ms |
| 10^4 | 10000 | 20 | 0.698 ms | 0.832 ms | 0.698 ms | 0.663 ms |
| 10^5 | 100000 | 20 | 0.731 ms | 0.951 ms | 0.745 ms | 0.678 ms |
| 10^6 | 1000000 | 20 | 0.704 ms | 0.778 ms | 0.712 ms | 0.693 ms |
| 10^7 | 10000000 | 20 | 0.747 ms | 0.897 ms | 0.727 ms | 0.698 ms |
| 10^8 | 100000000 | 20 | 0.918 ms | 1.044 ms | 0.902 ms | 0.861 ms |
| 2·10^8 | 200000000 | 20 | 1.031 ms | 1.145 ms | 1.001 ms | 1.065 ms |
| 5·10^8 | 500000000 | 20 | 1.497 ms | 1.652 ms | 1.510 ms | 1.462 ms |
| 10^9 | 1000000000 | 3 | 2.304 ms | 2.328 ms | 2.310 ms | 2.228 ms |
| 10^10 | 10000000000 | 3 | 18.508 ms | 18.700 ms | 18.435 ms | 18.522 ms |
| 10^11 | 100000000000 | 3 | 31.403 ms | 31.758 ms | 29.418 ms | 29.766 ms |
| 10^12 | 1000000000000 | 3 | 206.812 ms | 209.345 ms | 209.005 ms | 207.689 ms |
| 2^40 | 1099511627776 | 3 | 220.130 ms | 224.146 ms | 228.125 ms | 231.798 ms |
| 2^41 | 2199023255552 | 3 | 427.757 ms | 432.322 ms | 428.303 ms | 435.007 ms |
| 2^42 | 4398046511104 | 3 | 862.354 ms | 877.440 ms | 1004.229 ms | 900.204 ms |
| 2^43 | 8796093022208 | 1 | 1753.872 ms | 1753.872 ms | 1728.018 ms | 1739.131 ms |
| 10^13 | 10000000000000 | 1 | 1984.561 ms | 1984.561 ms | 1975.878 ms | 2040.966 ms |
| 2^44 | 17592186044416 | 1 | 3375.511 ms | 3375.511 ms | 3365.850 ms | 3569.177 ms |
| 2^45 | 35184372088832 | 1 | 7009.318 ms | 7009.318 ms | 7332.314 ms | 7006.197 ms |

`stopped: the mediator's median at 2^45 (35184372088832) exceeds the threshold of 4 s`

## The spike's table beside it

Measured at `main @ 175cbcfce1c4` before the re-pin, Criterion, release with `lto = "fat"` (SPIKE-0001:515–531):

| amount (minor units) | decrypt time |
|---|---|
| 0 – 100,000,000 (10⁸) | **0.001 s** (flat) |
| 10⁹ | 0.002 s |
| 10¹⁰ | 0.019 s |
| 10¹¹ | 0.032 s |
| 10¹² | 0.218 s |
| 10¹³ | **1.942 s** |
| 2⁴⁰ | 0.226 s |
| 2⁴¹ | 0.434 s |
| 2⁴² | 0.849 s |
| 2⁴³ | 1.750 s |
| 2⁴⁴ | 3.436 s |
| 2⁴⁵ | **6.800 s** — the bench stops itself here |

Row for row, the pinned revision under cargo's plain release profile is within about five per cent of the spike's fat-LTO Criterion figures: 0.918 ms at 10⁸ against 1 ms, 2.30 ms at 10⁹ against 2 ms, 207 ms at 10¹² against 218 ms, 1,985 ms at 10¹³ against 1,942 ms, 7,009 ms at 2⁴⁵ against 6,800 ms. The shape is the same shape; the re-pin moved nothing that matters.

## The debug table

| amount | tokens | n | mediator med | mediator max | sender med | receiver med |
|---|---|---|---|---|---|---|
| 10^2 | 100 | 20 | 7.269 ms | 7.417 ms | 7.305 ms | 6.936 ms |
| 10^3 | 1000 | 20 | 7.152 ms | 7.333 ms | 7.436 ms | 7.113 ms |
| 10^4 | 10000 | 20 | 7.000 ms | 7.368 ms | 7.213 ms | 6.805 ms |
| 10^5 | 100000 | 20 | 6.984 ms | 7.188 ms | 7.014 ms | 6.706 ms |
| 10^6 | 1000000 | 20 | 6.994 ms | 7.195 ms | 7.095 ms | 6.684 ms |
| 10^7 | 10000000 | 20 | 7.442 ms | 8.013 ms | 7.632 ms | 7.591 ms |
| 10^8 | 100000000 | 20 | 11.370 ms | 11.973 ms | 11.430 ms | 10.854 ms |
| 2·10^8 | 200000000 | 20 | 15.224 ms | 16.071 ms | 15.132 ms | 14.804 ms |
| 5·10^8 | 500000000 | 20 | 26.559 ms | 27.556 ms | 26.764 ms | 26.306 ms |
| 10^9 | 1000000000 | 3 | 45.574 ms | 45.578 ms | 45.706 ms | 46.173 ms |
| 10^10 | 10000000000 | 3 | 388.616 ms | 417.331 ms | 404.177 ms | 403.358 ms |
| 10^11 | 100000000000 | 3 | 831.856 ms | 833.024 ms | 829.737 ms | 811.978 ms |
| 10^12 | 1000000000000 | 3 | 5300.953 ms | 5307.764 ms | 5441.134 ms | 5551.601 ms |

`stopped: the mediator's median at 10^12 (1000000000000) exceeds the threshold of 4 s`

About ten times the release figures throughout, and the self-stop comes at 10¹² instead of 2⁴⁵. Every sitting so far has run the debug profile, and Sitting Seven does too (the G2 audit's ruling); the runtime line now names the profile (`profile : debug`), so a figure on a record carries its unit.

## The edge, by the rule

**The rule (the r1 ruling on item 2):** the flat median is the median at 10²; the edge is the largest measured amount whose median is within 2× of it. If the edge is below 10⁸, the ceiling returns to the founder; it is not adjusted by anyone else.

- **Release:** the flat median is 0.718 ms (mediator, 10²); 2× is 1.436 ms. 10⁸ is 0.918 ms, 2·10⁸ is 1.031 ms, 5·10⁸ is 1.497 ms. **The edge is 2·10⁸.**
- **Debug:** the flat median is 7.269 ms; 2× is 14.54 ms. 10⁸ is 11.37 ms, 2·10⁸ is 15.22 ms. **The edge is 10⁸.**
- **The spike's edge by the same rule is 10⁸** (1 ms → 2 ms at 10⁹).

Both edges sit at or above the spike's. **The ceiling of 100,000,000 tokens per asset stands** (`SPEC-0004-chain-slice.md:79–107`, the ceiling's only home) — ruled at G0 on 15 September 2026: every possible leg of an asset at the ceiling is inside the flat zone under both profiles, and the boundary is located, not assumed: it is the 2·10⁸ and 5·10⁸ points, measured for this purpose, that place it.

## The baby-steps table — the cost the curve does not show

The table above is warm: the bench opens each leg once, untimed, before it times it, and the first decryption of a process builds polymesh-dart's baby-steps table for the encryption generator (`large_baby_steps`). G0 found that build behind the external cycle's +23–43 s (F-10-G0-1); G2 measured it on the built binary through the boot warm-up (`baby-steps table: <ms>`, once per process, only for a command that can decrypt):

| profile | the build, once per process (two processes each) | then 10² |
|---|---|---|
| release | 1,158 ms · 1,154 ms | 0.728 ms |
| debug | 26,334 ms · 26,271 ms | 6.980 ms |

Measured 16 September 2026 (release 09:00–09:08 BST, debug 09:00 BST) on `1c1a6a9`. A leg with its asset id revealed builds nothing of the kind (3 ms release, 36 ms debug — the first draft of the warm-up, 996fb27); the table is the asset-id base's, built when a leg whose asset id is hidden is opened — every stranger's leg, no bench leg — and, as the vantage command's tests found, when a party opens its own leg through `decrypt`. The debug figure is G0's +23–43 s: the watch loop at G0 ran the debug binary. `config-check`, which cannot decrypt, prints no line and builds nothing.

## What this page discharges, and what it does not

- ADR-0009 item 8 in the spine's register (`SPEC-0004-chain-slice-spine.md:254`): done at PR 10, this file.
- The spec's M2 re-measure rider (`SPEC-0004-chain-slice.md:103–107`): re-measured, the edge stated, the ceiling standing by ruling.
- The spike's *measured-at-main* mark (`SPIKE-0001:285–290`): the numbers are now measured on the pinned rev; the spike's rows stay as the shape's first measurement.
- Not this page's: the vantage table (C53, A2's discharge), which waits for Sitting Seven's record; and any optimisation of tier 2, which the G0 ruling closed with the numbers.
