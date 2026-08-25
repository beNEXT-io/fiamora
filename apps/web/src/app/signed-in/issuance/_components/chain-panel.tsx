import type { ChainPanelView } from "@/modules/chain";

/**
 * THE CHAIN PANEL — SPEC-0004 C48, operator-only (rule 12).
 *
 * # An audit that happens to be a page
 *
 * Every demo doubles as an audit, so the panel's job is to make the comparison
 * against an independent witness **effortless**: each extrinsic carries its
 * subscan link, and the operator is meant to open one. What the panel says and
 * what the chain says should agree, and the panel is arranged so that checking
 * takes a click rather than a query.
 *
 * # Postgres only (C48)
 *
 * It never dials the service. That is the criterion, and it is also what makes
 * the panel useful at the moment it matters most: a stopped worker is exactly
 * when an operator opens this, and a page that reached for the process would
 * fail to render precisely then.
 *
 * # Absent, not greyed
 *
 * Where a fact has no home in the schema yet (issue #108), the panel says **not
 * recorded** and says why. It does not show a zero, a dash, or a hopeful tick.
 * A blank that looks like data is worse than a sentence admitting a gap —
 * especially on a surface whose whole purpose is to be believed.
 */
export function ChainPanel({ panel }: { panel: ChainPanelView }) {
  const { identity, evidence, issuerKeys, health } = panel;

  return (
    <div className="mt-2 flex flex-col gap-4 rounded border border-neutral-300 bg-neutral-50 p-4">
      <Block title="Identity">
        <Field label="Chain asset id" value={identity.onChainAssetId?.toString() ?? "not yet assigned"} mono />
        <Field label="Code" value={identity.code} mono />
        <Field label="Decimals" value={identity.decimals.toString()} mono />
        <Field label="Burst" value={identity.burstState} />
        {/* THE VERSION PAIR has no home (#108) — the service knows the runtime
            specVersion and the pinned DART rev and cannot write either down.
            Named rather than omitted, so a reader learns the pair is expected
            here rather than wondering whether it exists. */}
        <NotRecorded
          label="Version pair"
          why="the service knows the runtime specVersion and the pinned DART rev; nothing stores them (#108)"
        />
      </Block>

      <Block title="Supply, twice">
        <Field label="Domain" value={`${panel.domainSupply.toLocaleString("en-GB")} tokens`} mono />
        {/* THE COMPARISON THAT CANNOT YET BE MADE, and saying so is the honest
            move. `chain_assets.supply` is the figure the operator REQUESTED, so
            rendering it here would produce an agreement indicator that agrees
            with itself — an audit that cannot fail. */}
        <NotRecorded
          label="Chain-reported"
          why="chain_assets.supply is the requested figure, not a chain read — comparing it to the domain's would agree with itself (#108)"
        />
      </Block>

      <Block title="The burst, as evidence">
        {evidence.length === 0 ? (
          <p className="text-xs text-neutral-600">
            No extrinsics recorded yet. Rows appear as each confirms.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {evidence.map((row) => (
              <li key={`${row.step}-${row.blockNumber}`} className="flex flex-col gap-0.5">
                <span className="text-xs font-medium">{row.step}</span>
                <span className="font-mono text-xs text-neutral-600">
                  {`block ${row.blockNumber.toString()} · ${row.observedAt.toISOString()}`}
                </span>
                <span className="font-mono text-xs text-neutral-500">
                  {row.extrinsicHash ? `extrinsic ${truncate(row.extrinsicHash)}` : "extrinsic hash not recorded"}
                </span>
                <span className="text-xs text-neutral-500">{row.events}</span>
                {/* THE INDEPENDENT WITNESS. Built from the block hash the
                    watcher stored, so the link resolves to the block the
                    evidence names — not to a search. */}
                <a
                  href={`https://polymesh-testnet.subscan.io/block/${row.blockHash}`}
                  className="text-xs underline"
                  rel="noreferrer noopener"
                  target="_blank"
                >
                  open on subscan
                </a>
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Block title="Keys and seats">
        {issuerKeys ? (
          <>
            <Field label="Issuer account" value={truncate(issuerKeys.accountKey)} mono />
            <Field label="Issuer encryption" value={truncate(issuerKeys.encryptionKey)} mono />
          </>
        ) : (
          <p className="text-xs text-neutral-600">No confidential account registered yet.</p>
        )}
        {/* The platform's Tier-0 key is named as mediator AND auditor at
            key_index 0 — publicly, on chain — and is stored nowhere here, so
            neither seat nor the free second one can be shown (#108). */}
        <NotRecorded
          label="Mediator / auditor seats"
          why="the platform's Tier-0 key is on chain at key_index 0 and is not stored here, so the reserved second seat cannot be shown free (#108)"
        />
      </Block>

      <Block title="Service health">
        <Field label="Queued" value={health.queued.toString()} mono />
        <Field label="Failing" value={health.failed.toString()} mono />
        <Field
          label="Oldest queued"
          value={
            health.oldestQueuedAgeSeconds === null
              ? "nothing queued"
              : `${health.oldestQueuedAgeSeconds}s`
          }
          mono
        />
        {/* THE FACT THAT DISTINGUISHES "IDLE" FROM "STOPPED". An empty queue
            with a live worker and an empty queue with a dead one look identical
            without a heartbeat, and the second is why an operator is here. */}
        <NotRecorded
          label="Watcher heartbeat"
          why="nothing records whether the worker is alive — an empty queue and a stopped worker look identical without it (#108)"
        />
        <NotRecorded
          label="Replica honesty"
          why="last synced block, root-match and both root ages are computed by the service and written nowhere (#108)"
        />
      </Block>

      {/* PER-SETTLEMENT IS M2, and its absence is stated rather than greyed. A
          disabled-looking block invites a click that will never work; a sentence
          says what will fill it and when. */}
      <Block title="Settlements">
        <p className="text-xs text-neutral-600">
          None. Settlement blocks arrive with M2 — this asset has been tokenized,
          not traded.
        </p>
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{title}</h4>
      {children}
    </section>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="w-40 shrink-0 text-xs text-neutral-500">{label}</span>
      <span className={mono ? "font-mono text-xs" : "text-xs"}>{value}</span>
    </div>
  );
}

/**
 * A fact the panel is supposed to show and cannot.
 *
 * Rendered as a sentence rather than a blank, because the reader of an audit
 * surface has to be able to tell "the system says zero" from "the system does
 * not know" — and a dash reads as the first.
 */
function NotRecorded({ label, why }: { label: string; why: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="w-40 shrink-0 text-xs text-neutral-500">{label}</span>
      <span className="text-xs text-neutral-500">
        <span className="font-medium">not recorded</span>
        {` — ${why}`}
      </span>
    </div>
  );
}

/** `0xabcd…1234`. Keys and hashes are pseudonymous; full length is noise. */
function truncate(hex: string): string {
  return hex.length <= 18 ? hex : `${hex.slice(0, 10)}…${hex.slice(-6)}`;
}
