//! THE VANTAGE TABLE, READ — C53, A2's discharge (PR 10, item 1).
//!
//! What each key we hold can decrypt of a settlement's leg at each of the
//! chain's states, measured rather than read from the protocol's documents.
//! The command `vantage-read <settlement-id>` (`chain::vantage_read`) reads a
//! settlement of ours at the finalized head — the state, the ciphertext — and
//! attempts the decryption three times with three keys we hold: the sender's
//! account key, the receiver's, and the platform seat (mediator and auditor);
//! then a fourth time with a key we do not hold, the control. One line per
//! key, in words. No write of any kind.
//!
//! This module is the pure half: the answers, the words, the state's name.
//! The command is the reads and the rows.

use std::time::Duration;

/// How long one trial decryption may take before the line says so. A key of
/// ours opens its leg in about a millisecond under release and ten under
/// debug; a key that is not a recipient's gets no answer within the bound —
/// so the bound is the only answer the control can get. That is measured,
/// not explained: G3's ten-minute non-party read is real, and Sitting
/// Seven's three controls each read `no answer within 10 s` (record 2.4a,
/// 2.12a, 2.16.5, `docs/gates/pr-10-sitting-7-record.md`). The mechanism
/// this comment once gave — "the key-distribution recovery runs to 2^48 per
/// chunk, six chunks" — is WITHDRAWN on the DART team's word of 16 September
/// 2026 (Robert G. / Lovesh, `polymesh-privacy`): leg decryption does not
/// use that code path, a non-party key "shouldn't be that slow", and
/// `try_decrypt` in v0.1.0 is under their review (the discrete-log
/// improvements are unreleased). The measurement stands; the mechanism does
/// not. The is-party check on the public crate's API is PR 11's (record 7.2)
/// — and since 5(c) it is the door every line goes through first
/// (`party_door`, `seat_door`): a key that is not a party's is told so in
/// milliseconds, and this bound is THE BACKSTOP behind it, kept for a trial
/// that passed the door and still ran long (a leg of ours past the amount
/// bound's table, a pool that did not start). Spent, it still reads
/// `no answer within 10 s`.
pub const TRIAL_LIMIT: Duration = Duration::from_secs(10);

/// What one key made of the ciphertext.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Answer {
    /// The key opened it: the role it opened as, and what it read.
    Decrypts {
        /// `sender`, `receiver`, `mediator N` or `auditor N` — the vantage.
        role: String,
        /// The leg's amount, in tokens.
        amount: u64,
        /// The leg's asset id.
        asset: u32,
    },
    /// The key did not open it and the crate said so.
    DoesNotDecrypt,
    /// The key did not open it within the bound — the crate was still
    /// searching. Since 5(c) a key that is not a party's does not get here
    /// (`NotAParty` answers first); this is the backstop's own answer.
    NoAnswerWithin(Duration),
    /// The key is not a party to this leg — `is_party` decrypted the sender's
    /// and receiver's elements with the key's inverse and compared (a party's
    /// door), or ran the auditor's bounded search (the seat's) — and it took
    /// this many milliseconds. Milliseconds by construction (PR 11, 5(c);
    /// R26): Sitting Seven's ten-second control against this line is the
    /// sitting's re-measure.
    NotAParty {
        /// How long the door took to answer.
        ms: u64,
    },
    /// No key of ours for this party: nothing was attempted.
    NotHeld,
    /// The ciphertext could not be read — which read, in words (C48a).
    Unreadable(String),
}

/// Where the ciphertext came from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Source {
    /// `SettlementLegs` storage at the finalized head.
    Storage {
        /// The finalized head's number.
        block: u32,
    },
    /// The storage is cleared (Finalized prunes it); the harvested
    /// `SettlementCreated` still carries the creation's ciphertext.
    Harvest {
        /// The harvested event's block.
        block: i64,
        /// And its index in the block.
        index: i32,
    },
}

/// The chain's state word from `SettlementState`'s byte, or the harvest's.
pub fn state_word(byte: Option<u8>) -> String {
    use crate::reads::settlement;
    match byte {
        Some(settlement::PENDING) => "Pending".into(),
        Some(settlement::EXECUTED) => "Executed".into(),
        Some(settlement::REJECTED) => "Rejected".into(),
        Some(settlement::FINALIZED) => "Finalized".into(),
        Some(other) => format!("unknown ({other:02})"),
        None => "unknown — no status on chain or in the harvest".into(),
    }
}

/// The source, in words.
pub fn source_words(source: &Source) -> String {
    match source {
        Source::Storage { block } => format!("storage SettlementLegs at block {block}"),
        Source::Harvest { block, index } => {
            format!("storage cleared · from the harvested SettlementCreated at {block}:{index}")
        }
    }
}

fn role_words(role: polymesh_dart::LegRole) -> String {
    use polymesh_dart::LegRoleKind;
    match (role.kind, role.index) {
        (LegRoleKind::Sender, _) => "sender".into(),
        (LegRoleKind::Receiver, _) => "receiver".into(),
        (LegRoleKind::Mediator, Some(i)) => format!("mediator {i}"),
        (LegRoleKind::Mediator, None) => "mediator".into(),
        (LegRoleKind::Auditor, Some(i)) => format!("auditor {i}"),
        (LegRoleKind::Auditor, None) => "auditor".into(),
    }
}

fn opened(role: polymesh_dart::LegRole, leg: polymesh_dart::Leg) -> Answer {
    Answer::Decrypts {
        role: role_words(role),
        amount: leg.amount,
        asset: leg.asset_id,
    }
}

/// ONE TRIAL, BOUNDED, IN A POOL OF ITS OWN. The decryption runs on its own
/// thread inside a two-thread rayon pool; the caller waits `limit` for its
/// answer and otherwise reports the bound. A trial that outlives the bound is
/// abandoned, not killed — its pool runs on until the process ends, which for
/// the command is the next few lines and for a test is its own binary's exit.
///
/// THE POOL IS THE POINT. The crate's search is parallel on rayon's GLOBAL
/// pool; an abandoned search there starved every later legitimate decryption
/// in the same process — measured: the sender opening its own leg got no
/// answer in 3 s while two abandoned trials ran beside it. Installed in a
/// pool of its own, an abandoned trial costs two busy threads and nothing
/// else's answer.
pub(crate) fn bounded<T: Send + 'static>(
    limit: Duration,
    trial: impl FnOnce() -> T + Send + 'static,
) -> Bounded<T> {
    // THE GATE, AT THIS DOOR: every trial decrypts, and the parameters are
    // initialised once, outside rayon, before any thread of ours reaches them.
    crate::warm_dart_parameters();
    let (tx, rx) = std::sync::mpsc::channel();
    let _ = std::thread::Builder::new()
        .name("vantage-trial".into())
        .spawn(move || {
            // A PANIC IN THE TRIAL IS CAUGHT HERE, on this thread, and the
            // sender is dropped without an answer — `Died` below. Left to
            // unwind, a job's panic crossed rayon's machinery into the
            // process's other searches (measured: the lib suite wedged at
            // 587% CPU for twelve minutes on one panicking trial).
            let answer = std::panic::catch_unwind(std::panic::AssertUnwindSafe(move || {
                match rayon::ThreadPoolBuilder::new().num_threads(2).build() {
                    Ok(pool) => pool.install(trial),
                    // No pool: the trial still runs, on the global one.
                    Err(_) => trial(),
                }
            }));
            if let Ok(answer) = answer {
                let _ = tx.send(answer);
            }
        });
    // TWO SILENCES, TOLD APART (the G3 day-two review): the bound elapsing is
    // one answer; the trial's thread ending without a result — its spawn
    // refused by the OS, or the trial panicking so `tx` is dropped — is
    // another, and it arrives in microseconds. Folding both into "no answer
    // within the bound" named a ten-second search that never happened.
    match rx.recv_timeout(limit) {
        Ok(answer) => Bounded::Answered(answer),
        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => Bounded::Spent,
        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => Bounded::Died,
    }
}

/// What a bounded trial came back with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Bounded<T> {
    /// An answer, inside the bound.
    Answered(T),
    /// The bound elapsed; the trial runs on, abandoned on its own pool.
    Spent,
    /// The trial's thread ended without an answer — a refused spawn or a
    /// panic. Not the bound: no search was waited for.
    Died,
}

/// The words for a trial whose thread died — one text for both doors.
pub(crate) fn trial_died() -> String {
    "the trial's thread ended without an answer — a refused spawn or a panic, not the bound"
        .to_string()
}

/// THE INVESTOR'S DOOR (PR 11, item 5(c); R26): `is_party` asked as an
/// investor. At v0.1.0 the call took the key's ENCRYPTION public key as an
/// account to compare against; at v1.0.0 it takes `is_investor: true` and
/// settles the role itself from the key pair — `identify_role`, two scalar
/// multiplications, no search (`polymesh-dart@406b834` `src/bp/leg.rs`
/// 1688–1705). `Some(role)` for a party, `None` for anyone else, in
/// milliseconds. `max_asset_id` and `auditor_check` are `None`, as the crate
/// says an investor's call is; the closure type is named because a bare
/// `None` cannot infer it.
pub fn party_door(
    leg: &polymesh_dart::LegEncrypted,
    keys: &crate::keys::ConfidentialKeys,
) -> anyhow::Result<Option<polymesh_dart::LegRole>> {
    leg.is_party(
        &keys.inner().enc,
        true,
        None,
        None::<fn(&u32) -> Option<u64>>,
    )
    .map_err(|e| anyhow::anyhow!("is_party: {e:?}"))
}

/// THE SEAT'S DOOR (5(c)): the same pre-filter the watcher's tier 2 applies
/// (`watcher::prefilter` — a revealed asset id we do not serve is not ours at
/// the decode), then `is_party`'s auditor door with the catalogue's closure:
/// a revealed id of ours runs the amount search bounded by that asset's
/// supply, a hidden id the asset-id search bounded by the catalogue — each
/// milliseconds for a key that is not a seat's. `Some(auditor N)` names the
/// key index that answered; the seat's LINE still opens the leg with
/// `try_decrypt_with_key` for the role and the amount, because `is_party`
/// never names the mediator (R26).
pub fn seat_door(
    leg: &polymesh_dart::LegEncrypted,
    seat: &crate::keys::ConfidentialKeys,
    catalogue: &crate::watcher::SeatCatalogue,
) -> anyhow::Result<Option<polymesh_dart::LegRole>> {
    match crate::watcher::prefilter(catalogue, leg) {
        Ok(crate::watcher::Prefilter::ForeignAsset(_)) => return Ok(None),
        Ok(crate::watcher::Prefilter::Try { .. }) => {}
        Err(e) => anyhow::bail!("the leg's asset id did not decode: {e:?}"),
    }
    let supplies = catalogue.supplies.clone();
    leg.is_party(
        &seat.inner().enc,
        false,
        catalogue.max_asset_id,
        Some(move |id: &u32| supplies.get(id).copied()),
    )
    .map_err(|e| anyhow::anyhow!("is_party (the auditor's door): {e:?}"))
}

/// A party's vantage: the door first (`party_door`, milliseconds), then the
/// leg decrypted in the named role with that party's account keys —
/// `LegEncrypted::decrypt`, the sender's and receiver's own reading, under
/// the backstop bound. Only ever called with a key resolved from the
/// settlement's own row, so the role is the key's by construction. A leg of
/// the previous format is read through first (`watcher::read_through`), as
/// every opener reads it; the line's source says so (`with_previous_format`).
pub fn open_as_party(
    leg: &polymesh_dart::LegEncrypted,
    role: polymesh_dart::LegRole,
    keys: &crate::keys::ConfidentialKeys,
    limit: Duration,
) -> Answer {
    let converted = crate::watcher::read_through(leg);
    let leg = converted.as_ref().unwrap_or(leg);
    let started = std::time::Instant::now();
    match party_door(leg, keys) {
        Ok(Some(_)) => {}
        Ok(None) => {
            return Answer::NotAParty {
                ms: started.elapsed().as_millis() as u64,
            }
        }
        Err(e) => return Answer::Unreadable(format!("{e:#}")),
    }
    let (leg, keys) = (leg.clone(), keys.inner().clone());
    match bounded(limit, move || leg.decrypt(role, &keys).ok()) {
        Bounded::Answered(Some(opened_leg)) => opened(role, opened_leg),
        Bounded::Answered(None) => Answer::DoesNotDecrypt,
        Bounded::Spent => Answer::NoAnswerWithin(limit),
        Bounded::Died => Answer::Unreadable(trial_died()),
    }
}

/// The seat's vantage: the door first (`seat_door`, milliseconds), then
/// `try_decrypt_with_key` at each seat index we occupy, bounded by the
/// catalogue's highest asset and the asset's supply — exactly as the
/// watcher's tier 2 opens a leg (`try_open_leg`), with the role it opened as
/// kept, under the backstop bound. A leg of the previous format is read
/// through first, as `open_as_party` reads it.
pub fn open_as_seat(
    leg: &polymesh_dart::LegEncrypted,
    seat: &crate::keys::ConfidentialKeys,
    catalogue: &crate::watcher::SeatCatalogue,
    limit: Duration,
) -> Answer {
    let converted = crate::watcher::read_through(leg);
    let leg = converted.as_ref().unwrap_or(leg);
    let started = std::time::Instant::now();
    match seat_door(leg, seat, catalogue) {
        Ok(Some(_)) => {}
        Ok(None) => {
            return Answer::NotAParty {
                ms: started.elapsed().as_millis() as u64,
            }
        }
        Err(e) => return Answer::Unreadable(format!("{e:#}")),
    }
    let max_amount = match crate::watcher::prefilter(catalogue, leg) {
        Ok(crate::watcher::Prefilter::Try { max_amount }) => max_amount,
        _ => None,
    };
    let (leg, enc, indices, max, mediators, affirmation) = (
        leg.clone(),
        seat.inner().enc.clone(),
        catalogue.key_indices.clone(),
        catalogue.max_asset_id,
        catalogue.mediator_indices.clone(),
        seat.inner().public_keys().acct,
    );
    match bounded(limit, move || {
        // THE ROLE, AS TODAY'S LINE NAMES IT (chain chore 7, G5a). The seat's
        // account key lets the crate find a hidden leg's mediator entry. A leg
        // that REVEALS its asset id — every leg we make, ruling 22 — has none
        // at v1.0.0, so the crate can only answer `auditor n` for it; the role
        // there is the one our registration gives that index
        // (`chain_asset_seats.is_mediator`, read into the catalogue).
        let revealed = matches!(leg.asset_id(), Ok(Some(_)));
        for index in indices {
            if let Ok((opened, role)) =
                leg.try_decrypt_with_key(&enc, Some(index), Some(&affirmation), max, max_amount)
            {
                let role = match (role.kind, role.index) {
                    (polymesh_dart::LegRoleKind::Auditor, Some(i))
                        if revealed && mediators.contains(&usize::from(i)) =>
                    {
                        polymesh_dart::LegRole::mediator(i)
                    }
                    _ => role,
                };
                return Some((opened, role));
            }
        }
        None
    }) {
        Bounded::Answered(Some((opened_leg, role))) => opened(role, opened_leg),
        Bounded::Answered(None) => Answer::DoesNotDecrypt,
        Bounded::Spent => Answer::NoAnswerWithin(limit),
        Bounded::Died => Answer::Unreadable(trial_died()),
    }
}

/// The control: a key nobody holds — fresh, from this process's entropy —
/// tried through the seat's door at the seat's index and bound. Since 5(c)
/// it reads `not a party to this leg (<ms> ms)` at every state, the door's
/// own answer (R26); the backstop bound behind it is what PR 10's control
/// spent. The door is real: the seat's own key through the same call answers
/// `Some` (tests/vantage.rs).
pub fn open_as_control(
    leg: &polymesh_dart::LegEncrypted,
    catalogue: &crate::watcher::SeatCatalogue,
    limit: Duration,
) -> Answer {
    use crate::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
    use rand::RngCore as _;
    let mut entropy = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut entropy);
    let throwaway = EnvMasterSeed::new(hex::encode(entropy));
    let keys = match throwaway.confidential(&DerivationLabel::investor("vantage-control")) {
        Ok(k) => k,
        Err(e) => return Answer::Unreadable(format!("the control key did not derive: {e:#}")),
    };
    open_as_seat(leg, &keys, catalogue, limit)
}

/// One line of the table, in words: the key, the state read, the source, the answer.
pub fn vantage_line(who: &str, key: &str, state: &str, source: &str, answer: &Answer) -> String {
    let answer = match answer {
        Answer::Decrypts {
            role,
            amount,
            asset,
        } => format!("decrypts as {role} · amount {amount} · asset {asset}"),
        Answer::DoesNotDecrypt => "does not decrypt".into(),
        // THE BACKSTOP'S WORDS NAME NO REVISION (chain chore 7): they used to
        // say 76f766f's decrypt had no bounded refusal, a claim about one pin.
        // What holds on any build is that a spent bound is not a verdict and
        // that a key which is not a party's is turned away at the door first.
        Answer::NoAnswerWithin(limit) => format!(
            "does not decrypt (no answer within {} s — the backstop's bound, not a verdict; a key \
             that is not a party's is turned away at the door first, and the seat's own key \
             answers in ms)",
            limit.as_secs()
        ),
        Answer::NotAParty { ms } => format!("not a party to this leg ({ms} ms)"),
        Answer::NotHeld => "not attempted — no key of ours".into(),
        Answer::Unreadable(which) => format!("unreadable — {which}"),
    };
    format!(
        "{who:<10} {:<30} · state {state} · {source} · {answer}",
        format!("({key})")
    )
}

/// THE SOURCE, SAYING WHEN THE LEG WAS READ THROUGH (chain chore 7): a leg of
/// the previous format opens as every opener opens it, and its lines say so
/// in the watcher's words, so a reader of the table knows the answer came
/// through `from_v0` and not from this build's own layout.
pub fn with_previous_format(source: String, leg: &polymesh_dart::LegEncrypted) -> String {
    if crate::watcher::is_previous_format(leg) {
        format!("{source} · {}", crate::watcher::PREVIOUS_FORMAT)
    } else {
        source
    }
}

/// A read that failed, as a line's source AND its answer: C48a's words.
pub fn unreadable(which: &str) -> (String, Answer) {
    (
        format!("unreadable — {which}"),
        Answer::Unreadable(which.to_string()),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    /// THE FOUR LINES' WORDS, and the state's name from its byte — the pair
    /// that diverges most: Finalized is `03`, and `storage cleared · from the
    /// harvested SettlementCreated at N:I` is the source that only Finalized
    /// produces. The decryptions themselves are measured in `tests/vantage.rs`,
    /// a binary of their own, because a trial a non-recipient's key starts is
    /// abandoned at the bound and must die with its process.
    #[test]
    fn the_lines_read_in_words() {
        assert_eq!(state_word(Some(0)), "Pending");
        assert_eq!(state_word(Some(1)), "Executed");
        assert_eq!(state_word(Some(2)), "Rejected");
        assert_eq!(state_word(Some(3)), "Finalized");
        assert_eq!(state_word(Some(9)), "unknown (09)");
        assert_eq!(
            state_word(None),
            "unknown — no status on chain or in the harvest"
        );
        assert_eq!(
            source_words(&Source::Storage { block: 25_901_234 }),
            "storage SettlementLegs at block 25901234"
        );
        assert_eq!(
            source_words(&Source::Harvest {
                block: 25_803_994,
                index: 2
            }),
            "storage cleared · from the harvested SettlementCreated at 25803994:2"
        );
        let decrypts = Answer::Decrypts {
            role: "mediator 0".into(),
            amount: 100,
            asset: 39,
        };
        assert_eq!(
            vantage_line("seat", "platform tier-0, index 0", "Executed", "storage SettlementLegs at block 25901234", &decrypts),
            "seat       (platform tier-0, index 0)     · state Executed · storage SettlementLegs at block 25901234 · decrypts as mediator 0 · amount 100 · asset 39"
        );
        // THE CONTROL'S LINE SINCE 5(c): the door's answer, in milliseconds.
        assert_eq!(
            vantage_line("control", "a key we do not hold", "Finalized", "storage cleared · from the harvested SettlementCreated at 25803994:2", &Answer::NotAParty { ms: 7 }),
            "control    (a key we do not hold)         · state Finalized · storage cleared · from the harvested SettlementCreated at 25803994:2 · not a party to this leg (7 ms)"
        );
        // A LEG OF THE PREVIOUS FORMAT (chain chore 7, stop 2 (b)): read
        // through, and the source says so in the watcher's own words.
        assert_eq!(
            vantage_line("control", "a key we do not hold", "Finalized", &format!("storage cleared · from the harvested SettlementCreated at 25803994:2 · {}", crate::watcher::PREVIOUS_FORMAT), &Answer::NotAParty { ms: 3 }),
            "control    (a key we do not hold)         · state Finalized · storage cleared · from the harvested SettlementCreated at 25803994:2 · a leg of the previous format (DART v0.1.0), read through `from_v0` · not a party to this leg (3 ms)"
        );
        // THE BACKSTOP'S LINE, kept: what PR 10's control spent.
        assert_eq!(
            vantage_line("control", "a key we do not hold", "Finalized", "storage cleared · from the harvested SettlementCreated at 25803994:2", &Answer::NoAnswerWithin(Duration::from_secs(10))),
            "control    (a key we do not hold)         · state Finalized · storage cleared · from the harvested SettlementCreated at 25803994:2 · does not decrypt (no answer within 10 s — the backstop's bound, not a verdict; a key that is not a party's is turned away at the door first, and the seat's own key answers in ms)"
        );
        assert_eq!(
            vantage_line("sender", "not a key we hold", "Pending", "storage SettlementLegs at block 1", &Answer::NotHeld),
            "sender     (not a key we hold)            · state Pending · storage SettlementLegs at block 1 · not attempted — no key of ours"
        );
        assert_eq!(
            vantage_line("receiver", "investor 8c1d", "Pending", "unreadable — SettlementLegs leg 0", &Answer::Unreadable("SettlementLegs leg 0".into())),
            "receiver   (investor 8c1d)                · state Pending · unreadable — SettlementLegs leg 0 · unreadable — SettlementLegs leg 0"
        );
        assert_eq!(
            vantage_line("seat", "platform tier-0, index 0", "Pending", "storage SettlementLegs at block 1", &Answer::DoesNotDecrypt),
            "seat       (platform tier-0, index 0)     · state Pending · storage SettlementLegs at block 1 · does not decrypt"
        );
    }
}
