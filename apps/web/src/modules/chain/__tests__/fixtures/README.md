# The row is the contract — C55, re-aimed 25 Aug 2026 (issue #105)

C55 asks that the seam's shapes be pinned **in both directions**, so one side
cannot drift into agreeing with itself.

## What this replaced, and why

Until now the fixtures pinned `Sidecar.submit` — a wire protocol between
`apps/web` and `services/chain` that **nothing ever called**. The outbox
replaced it: the app writes intent to `chain_jobs` in its own transaction and the
service drains it.

That was not merely wasted. PR 4b's checkpoint found `enqueue` **dropping the
operator's supply**, and every check stayed green because the only contract test
for `params` pointed at the dead channel. **The fixtures guarded a surface
nothing used while the surface carrying the work had none.**

## What is pinned now

`job-row.json` — the shape of a `chain_jobs` row as `tokenize` produces it. One
committed file, two witnesses:

- **The producer**, in TypeScript: `seam.test.ts` calls `ChainSeam.tokenize` for
  real and asserts the row it wrote matches this file.
- **The consumer**, in Rust: `jobs::supply_from`'s tests read this same file and
  assert the worker can parse what the producer writes.

One fact, one file, both sides. That is the same anti-mirror shape the sentinel
uses in `server-error.json` — and it is exactly what was missing when the two
sides disagreed about whether `supply` was a string or a number, which they did,
in two separate defects one layer apart.

`supply` is a **string**: amounts cross a boundary as integers or strings, never
floats (iron rule 1, C26), and `JSON.stringify` throws on a `bigint` — so the
alternative was never a number, it was a lossy `Number()` above 2^53.

## Regenerating

Do not hand-edit. The row shape is what `enqueue` writes; if it changes, change
`enqueue` and let both sides' tests fail until they agree.
