import type { ChainPanelView, ServiceObservation } from "@/modules/chain";
import { ChainStatus, truncate } from "./shared";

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
  const { identity, evidence, settlements, issuerKeys, seats, maxSeats, health } = panel;
  const observed = health.observed;

  return (
    <div className="mt-2 flex flex-col gap-4 rounded border border-neutral-300 bg-neutral-50 p-4">
      <Block title="Identity">
        <Field label="Chain asset id" value={identity.onChainAssetId?.toString() ?? "not yet assigned"} mono />
        <Field label="Code" value={identity.code} mono />
        <Field label="Decimals" value={identity.decimals.toString()} mono />
        <Field label="Burst" value={identity.burstState} />
        {/* THE VERSION PAIR (C59/C60), from the service's own self-report. Both
            halves or neither: a runtime without the revision it was proved
            against answers half the question a mismatch asks. */}
        {observed?.runtimeSpecVersion != null && observed.dartRev ? (
          <Field label="Version pair" value={versionPairLine(observed)} mono />
        ) : (
          <NotRecorded label="Version pair" why="the service has not reported one yet" />
        )}
      </Block>

      <Block title="Supply, twice">
        <Field label="Domain" value={`${panel.domainSupply.toLocaleString("en-GB")} tokens`} mono />
        {/* THE SECOND SOURCE — read back from the chain, never derived from what
            was requested. That is what lets the comparison below FAIL, which is
            the only thing that makes it worth showing. */}
        {panel.chainReportedSupply === null ? (
          <NotRecorded
            label="Chain-reported"
            why="not yet read back from the chain — the mint may not have been observed"
          />
        ) : (
          <>
            <Field
              label="Chain-reported"
              value={`${panel.chainReportedSupply.toLocaleString("en-GB")} tokens`}
              mono
            />
            {/* A FINDING, NOT A STYLE. The panel is an audit, so disagreement is
                the outcome it exists to surface — stated in words, because a red
                dot is something a reader can talk themselves out of. */}
            {panel.chainReportedSupply === panel.domainSupply ? (
              <Field label="Agreement" value="the domain and the chain agree" />
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="w-40 shrink-0 text-xs text-neutral-500">Agreement</span>
                <span className="text-xs font-semibold text-red-700">
                  DISAGREEMENT — the chain reports a different supply from the domain. This is a
                  finding: investigate before relying on either number.
                </span>
              </div>
            )}
          </>
        )}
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
                {/* THE ACT FIRST, THE CORRECTION SECOND (PR 11, 9(a)). The
                    leading clock is the step's earliest observation — seconds
                    after the block; the table holds no block time, so the
                    line says "first observed" and no more. A correction's
                    clock follows, labelled, only when a row was superseded:
                    led by it, asset 38 read as created on the 18th (6.10). */}
                <span className="font-mono text-xs text-neutral-600">
                  {`block ${row.blockNumber.toString()} · first observed ${clock(row.firstObservedAt)}${
                    row.superseded > 0 ? ` · corrected ${clock(row.observedAt)}` : ""
                  }`}
                </span>
                <span className="font-mono text-xs text-neutral-500">
                  {row.extrinsicHash ? `extrinsic ${truncate(row.extrinsicHash)}` : "extrinsic hash not recorded"}
                </span>
                <span className="text-xs text-neutral-500">{row.events}</span>
                {/* A CORRECTION IS A SECOND ROW (PR 10, 3(b)): the latest per
                    step is shown, and the count it supersedes is said, so the
                    reader knows a row replaced one. */}
                {row.superseded > 0 ? (
                  <span className="text-xs text-neutral-500">
                    {`${row.superseded} earlier row${row.superseded === 1 ? "" : "s"} superseded`}
                  </span>
                ) : null}
                {/* THE INDEPENDENT WITNESS, BY BLOCK NUMBER (PR 10, 3(c)). A
                    number resolves on the explorer once finality has passed,
                    always; a hash we stored at inclusion named a block the
                    chain abandoned (F-S6-1) and the link built from it was
                    dead. The stored hash is our claim, shown beside the link
                    so a reader can compare the two. */}
                <span className="font-mono text-xs text-neutral-500">
                  {`block hash ${truncate(row.blockHash)}`}
                </span>
                <a
                  href={`https://polymesh-testnet.subscan.io/block/${row.blockNumber.toString()}`}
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
          /* TOMBSTONE — two sentences retired here, in order (#111).
           *
           * FIRST: "No confidential account registered yet", rendered above a
           * Seat 0 and a completed mint. An absence the rest of the panel
           * disproved — the account WAS registered, `register_accounts` having
           * succeeded or nothing after it could have.
           *
           * SECOND: "registered on chain — the mint proves it — but not
           * recorded here". True when written, and the honest thing to say
           * while `chain_issuer_accounts` had no writer: C16 anchors the row to
           * the legal entity, and the service could not learn which entity an
           * asset belonged to, because C21 grants the chain role nothing on
           * `assets`.
           *
           * The outbox now carries the entity, so the service derives the
           * issuer account from it and records the row. Both sentences describe
           * a system that no longer exists, and what remains is an ordinary
           * absence: provisioning has not run yet. */
          <NotRecorded label="Issuer account" why="provisioning has not run for this asset yet" />
        )}
        {/* THE SEATS THE CHAIN ENFORCES, read back rather than copied from what
            we submitted — so a disagreement between what we asked for and what
            the ledger holds would be visible here. */}
        {seats.length === 0 ? (
          <NotRecorded label="Seats" why="not yet read back from the chain" />
        ) : (
          <>
            {seats.map((seat) => (
              <Field
                key={seat.seatIndex}
                label={`Seat ${seat.seatIndex}`}
                value={`${roleOf(seat)} · ${truncate(seat.encryptionKey)}`}
                mono
              />
            ))}
            {/* FREE SEATS ARE A COUNT, not a belief. `maxSeats` is what the chain
                permits; one key commonly holds both roles at index 0, costing one
                slot rather than two, which is why this subtracts occupied SLOTS
                and not roles. */}
            <Field
              label="Free seats"
              value={
                maxSeats === null
                  ? "unknown — the chain's limit has not been read"
                  : `${maxSeats - seats.length} of ${maxSeats} free (bring-your-own auditor or regulator)`
              }
            />
          </>
        )}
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
        {/* THREE STATES, DISTINCTLY — C48a's rule carried over: staleness is
            stated, never dressed as health. Fresh, stale ("last seen Ns ago"),
            and none are different facts, and the middle one is the one an
            operator is usually here to find. */}
        <Heartbeat at={observed?.heartbeatAt ?? null} />

        {observed?.rootMatches === null || observed === null ? (
          <NotRecorded label="Replica" why="the service has not reported on its replica yet" />
        ) : (
          <>
            <Field
              label="Replica root"
              value={
                observed.rootMatches
                  ? "matches the chain's published root"
                  : "DOES NOT MATCH — the service refuses to prove (C44)"
              }
            />
            <Field
              label="Last synced block"
              value={observed.lastSyncedBlock?.toString() ?? "not reported"}
              mono
            />
            <RootAge
              label="Account root age"
              seconds={observed.accountRootAgeSeconds}
              windowSeconds={48 * 3600}
              heartbeatAt={observed.heartbeatAt}
            />
            <RootAge
              label="Asset root age"
              seconds={observed.assetRootAgeSeconds}
              windowSeconds={24 * 3600}
              heartbeatAt={observed.heartbeatAt}
            />
          </>
        )}
      </Block>

      {/* M2 OPENS HERE (PR 7b). Pending only, deliberately: mediation, execution
          and the claim are PR 8's, and a column for a state nothing can yet
          produce would be a promise the system cannot keep. */}
      <Block title="Settlements">
        {settlements.length === 0 ? (
          <p className="text-xs text-neutral-600">
            None. An accepted order raises one — this asset has been tokenized, not
            yet traded.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {settlements.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {/* THE STATE FIRST, because it is the question an operator is
                    asking. `pending` is the honest word for it: the settlement
                    EXISTS on chain and the investor holds nothing yet. */}
                <span className="rounded bg-neutral-200 px-2 py-0.5 text-xs font-medium text-neutral-800">
                  {s.domainState}
                </span>
                {/* AND THE CHAIN'S OWN STATE BESIDE IT — ruling 48. Founder
                    decision 1 is about OUR settlements: the operator window
                    gains its quiet cleared mark when 03 lands after the claim,
                    and this row showed `domainState` alone. Same component as
                    the strangers' section — one home, not a copy. */}
                <span className="text-xs text-neutral-600">
                  <ChainStatus status={s.chainStatus} />
                </span>
                <span className="text-xs text-neutral-500">order</span>
                <span className="font-mono text-xs text-neutral-700">
                  {s.orderId.slice(0, 8)}
                </span>
                {s.settlementRef ? (
                  <span className="font-mono text-xs text-neutral-600">
                    {truncate(s.settlementRef)}
                  </span>
                ) : (
                  /* A settlement row with no reference is one whose proof has not
                     been built yet — the row is created BEFORE the extrinsic so a
                     crash leaves something saying where it got to. */
                  <span className="text-xs text-neutral-600">reference not yet issued</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  );
}

/**
 * The worker's pulse, in the three states it can be in.
 *
 * STALENESS IS THE SIGNAL. The heartbeat is rewritten every five seconds by
 * the worker's own pulse, whatever its lap is doing (chain chore 1, R-9), so a
 * stopped worker does not remove the row — it stops advancing it. That is
 * deliberate: an absent row and a stale one mean different things (never
 * started; stopped), and collapsing them would hide the one that happens in
 * production.
 *
 * The threshold is generous relative to the 5s cycle. A worker mid-burst can be
 * busy for a minute without being unhealthy, and an alarm that cries wolf during
 * normal work is an alarm people learn to ignore.
 */
function Heartbeat({ at }: { at: Date | null }) {
  // THE EPOCH IS "NEVER" (PR 10, item 10). The version-pair writer inserts the
  // status row with `to_timestamp(0)` for a heartbeat no worker has beaten,
  // and the fact is the same as an absent row's — so the words are the same.
  // Counting seconds since 1970 read as a worker that had stopped, which no
  // worker had.
  if (!at || at.getTime() === 0) {
    return (
      <NotRecorded label="Worker heartbeat" why="no worker has ever reported — is `chain-gateway serve` running?" />
    );
  }
  const ageSeconds = Math.max(0, Math.floor((Date.now() - at.getTime()) / 1000));
  const stale = ageSeconds > 120;
  return (
    <div className="flex items-baseline gap-2">
      <span className="w-40 shrink-0 text-xs text-neutral-500">Worker heartbeat</span>
      <span className={stale ? "text-xs font-semibold text-red-700" : "text-xs"}>
        {stale
          ? // WHAT THE PANEL KNOWS, and no more (R-9): no pulse has come. That
            // the worker is not draining was an inference, and it cried wolf
            // while a long lap starved the old once-per-lap heartbeat.
            `STALE — last seen ${ageSeconds}s ago. No pulse from the worker — is \`chain-gateway serve\` running?`
          : `alive — last seen ${ageSeconds}s ago`}
      </span>
    </div>
  );
}

/**
 * A curve-tree root's age against its perishability window (C31) — AS OF NOW.
 *
 * `seconds` is what the gateway computed when it last looked, and it stops
 * advancing the moment the worker does. Rendered raw beside a heartbeat that
 * counts from `Date.now()`, the row carried two clocks and said which was
 * which nowhere: a root 30s inside its window at the last heartbeat read as
 * "inside" an hour later. So the stored age is advanced by the heartbeat's own
 * age, expiry is judged on that, and both numbers are shown — the reader can
 * check the arithmetic, and a stale heartbeat makes the adjustment visibly
 * large rather than silently wrong (§6a).
 */
function RootAge({
  label,
  seconds,
  windowSeconds,
  heartbeatAt,
}: {
  label: string;
  seconds: number | null;
  windowSeconds: number;
  /** When `seconds` was true. Always present when an observation is. */
  heartbeatAt: Date;
}) {
  if (seconds === null) return <NotRecorded label={label} why="not reported" />;
  const sinceHeartbeat = Math.max(0, Math.floor((Date.now() - heartbeatAt.getTime()) / 1000));
  const ageNow = seconds + sinceHeartbeat;
  const expired = ageNow > windowSeconds;
  const provenance = `${seconds}s at the last heartbeat, ${sinceHeartbeat}s ago`;
  return (
    <div className="flex items-baseline gap-2">
      <span className="w-40 shrink-0 text-xs text-neutral-500">{label}</span>
      <span className={expired ? "font-mono text-xs font-semibold text-red-700" : "font-mono text-xs"}>
        {expired
          ? `${ageNow}s — EXPIRED, past its ${windowSeconds}s window (${provenance})`
          : `${ageNow}s of ${windowSeconds}s (${provenance})`}
      </span>
    </div>
  );
}

/** What a seat does. One key commonly does both. */
function roleOf(seat: { isMediator: boolean; isAuditor: boolean }): string {
  if (seat.isMediator && seat.isAuditor) return "mediator + auditor";
  return seat.isMediator ? "mediator" : "auditor";
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{title}</h4>
      {children}
    </section>
  );
}

/**
 * THE PAIR, IN WORDS (PR 9b, the architect's §3):
 *
 *     spec 8001010 · vendored 8001010 · dart bbfb31e3 — by watch-once at 2026-09-11T20:20:00Z
 *
 * and, when the node's spec and the vendored spec differ, the same line
 * prefixed `MISMATCH:` — a word an operator cannot read past. Sitting Five
 * ran a whole day with the boundary invisible here; every node-dialling
 * command now writes the pair on boot, before the P29 refusal decides, and
 * this line is where the operator sees it. A row written before the vendored
 * half existed says so rather than guessing.
 */
export function versionPairLine(o: ServiceObservation): string {
  const spec = o.runtimeSpecVersion;
  const vendored = o.vendoredSpecVersion;
  const mismatch = vendored != null && spec != null && vendored !== spec;
  const head = `spec ${spec} · vendored ${vendored ?? "(not recorded)"} · dart ${(o.dartRev ?? "").slice(0, 8)}`;
  const tail = o.versionPairBy && o.versionPairAt ? ` — by ${o.versionPairBy} at ${clock(o.versionPairAt)}` : "";
  return `${mismatch ? "MISMATCH: " : ""}${head}${tail}`;
}

/** UTC to the second, `2026-09-10T14:05:06Z` — the panel's one clock format. */
function clock(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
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

