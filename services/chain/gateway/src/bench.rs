//! `bench-decrypt` — the Q6 curve on OUR decrypt path (PR 10, item 2; ADR-0009
//! item 8; the spec's supply-ceiling rider).
//!
//! # Why this exists
//!
//! The supply ceiling of 100,000,000 tokens rests on one measured curve: leg
//! decryption is flat at ~1 ms up to 10⁸ and then doubles with every bit of the
//! amount, because recovering the scalar is a discrete-log search. The spike
//! measured that curve on the `main` rev before the re-pin, on a bench that
//! died with the spike (`services/chain-spike/`). This is the re-measure the
//! rider promised — on the pinned rev, on the path the gateway actually runs.
//!
//! # What it measures
//!
//! A leg built as the settle runner builds one — `Leg::new` → `Leg::encrypt`
//! with the asset's encryption and mediator keys and the runner's revealed
//! asset id (ruling 22) — decrypted three ways: as the MEDIATOR through
//! `try_decrypt_with_key` exactly as `try_open_leg` calls it, and as the
//! SENDER and the RECEIVER through `decrypt` with the known role. The
//! mediator's cost is the one the ceiling is about: Fiamora decrypts every leg
//! as auditor and mediator, forever.
//!
//! # What it deliberately is not
//!
//! Not Criterion, not a new dependency: `std::time::Instant` over N
//! decryptions per amount, the median and the max. Not a proof: nothing is
//! submitted and no chain is dialled — the boot table lists it `Offline`. Not
//! a claim about the machine either: the run's output carries the rev, and the
//! file it feeds (`docs/gates/pr-10-decrypt-curve.md`) names the machine, the
//! chip and the crate's feature set beside it.
//!
//! # It stops itself
//!
//! Past a median of four seconds the run ends, as the spike's bench did
//! ("exceeded threshold of 4.0 secs") — the point past the edge is already
//! made, and the next amount would double it.

use anyhow::{Context, Result};
use std::time::{Duration, Instant};

/// The amounts: the spike's list plus the edge, ascending.
///
/// 10² … 10⁸ for the flat zone; 2·10⁸ and 5·10⁸ to locate its boundary;
/// 10⁹ … 10¹³ and 2⁴⁰ … 2⁴⁵ for the climb.
pub const AMOUNTS: &[u64] = &[
    100,
    1_000,
    10_000,
    100_000,
    1_000_000,
    10_000_000,
    100_000_000,
    // THE EDGE, LOCATED NOT ASSUMED: nothing in the spike's list sits between
    // 10⁸ and 10⁹, so "flat to 10⁸" was the last point measured, not the
    // boundary found. Two points between them make it a measurement.
    200_000_000,
    500_000_000,
    1_000_000_000,
    10_000_000_000,
    100_000_000_000,
    1_000_000_000_000,
    // ASCENDING BY AMOUNT, so the table reads as one curve: 2⁴⁰ … 2⁴³ sit
    // below 10¹³ and 2⁴⁴ … 2⁴⁵ above it, whatever order the spike listed.
    1 << 40,
    1 << 41,
    1 << 42,
    1 << 43,
    10_000_000_000_000,
    1 << 44,
    1 << 45,
];

/// A median past this ends the run — the spike's own threshold.
pub const SELF_STOP: Duration = Duration::from_secs(4);

/// The asset id the bench's leg names. Any id serves: the search the curve
/// measures is over the AMOUNT, and the asset id is revealed as the runner
/// reveals it.
pub const BENCH_ASSET_ID: u32 = 39;

/// Iterations per amount: many where a decryption costs milliseconds, few
/// where it costs seconds — the median is what is reported either way.
///
/// ZONED BY AMOUNT, not by the list's order: the cost is √n in the amount,
/// so 2⁴⁰ (≈1.1·10¹²) is cheaper than 10¹³ although the spike's table lists
/// it later.
pub fn iterations_for(amount: u64) -> usize {
    if amount <= 500_000_000 {
        20
    } else if amount <= 1 << 42 {
        3
    } else {
        1
    }
}

/// Whether a measured median ends the run.
pub fn should_stop(median: Duration) -> bool {
    median > SELF_STOP
}

/// The median of a sample — the middle value of the sorted durations.
pub fn median(samples: &[Duration]) -> Duration {
    let mut sorted = samples.to_vec();
    sorted.sort();
    sorted[sorted.len() / 2]
}

/// `10^8`, `2·10^8`, `2^40` — the amount as the spike's table names it, so the
/// two tables read side by side.
pub fn label(amount: u64) -> String {
    if amount.is_power_of_two() && amount >= 1 << 40 {
        return format!("2^{}", amount.trailing_zeros());
    }
    let mut n = amount;
    let mut exp = 0u32;
    while n.is_multiple_of(10) && n > 1 {
        n /= 10;
        exp += 1;
    }
    match n {
        1 => format!("10^{exp}"),
        _ => format!("{n}·10^{exp}"),
    }
}

/// One amount's measurement, three vantages.
#[derive(Debug)]
pub struct Row {
    /// The amount decrypted.
    pub amount: u64,
    /// Decryptions per vantage.
    pub n: usize,
    /// The mediator's median and max — the ceiling's figure.
    pub mediator: (Duration, Duration),
    /// The sender's median.
    pub sender: Duration,
    /// The receiver's median.
    pub receiver: Duration,
}

fn ms(d: Duration) -> String {
    format!("{:.3}", d.as_secs_f64() * 1000.0)
}

/// Runs `f` `n` times and returns every duration.
fn time<T>(n: usize, mut f: impl FnMut() -> T) -> Vec<Duration> {
    (0..n)
        .map(|_| {
            let start = Instant::now();
            let _ = f();
            start.elapsed()
        })
        .collect()
}

/// One leg as the settle runner encrypts one — the bench's and the warm-up's
/// shared build (PR 10, item 11): a throwaway seed's issuer, investor and
/// platform seat, the asset with the seat at index 0, the asset id revealed.
pub struct BenchLeg {
    /// The ciphertext.
    pub encrypted: polymesh_dart::LegEncrypted,
    /// The platform seat (mediator and auditor, index 0).
    pub seat: crate::keys::ConfidentialKeys,
    /// The sender's keys.
    pub sender: crate::keys::ConfidentialKeys,
    /// The receiver's keys.
    pub receiver: crate::keys::ConfidentialKeys,
}

/// Builds and encrypts a leg of `amount` tokens under the bench's keys —
/// the asset id revealed (`reveal`, ruling 22's shape, the settle runner's)
/// or hidden, as a stranger's leg is.
pub fn bench_leg(amount: u64, reveal: bool) -> Result<BenchLeg> {
    use crate::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
    use polymesh_dart::{AssetState, Leg, LegConfig, PolymeshLimits};
    // THE ONE GATE (see `warm_dart_parameters`) — the decrypt path needs the
    // DART parameters like every proof path does.
    crate::warm_dart_parameters();

    // 32 bytes of nothing: the keys only have to be well-formed, exactly as the
    // offline tests derive theirs. Not a secret, and no chain ever sees them.
    const BENCH_SEED: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    let source = EnvMasterSeed::new(BENCH_SEED.into());
    let sender = source.confidential(&DerivationLabel::issuer("bench-issuer"))?;
    let receiver = source.confidential(&DerivationLabel::investor("bench-investor"))?;
    let seat = source.confidential(&DerivationLabel::platform_tier0())?;

    // The asset's seats as `create_asset` registers them: one platform key
    // holding both the mediator and the auditor role, at index 0.
    let p = seat.inner().public_keys();
    let asset = AssetState::new::<PolymeshLimits>(BENCH_ASSET_ID, &[(p.acct, p.enc)], &[p.enc])
        .map_err(|e| anyhow::anyhow!("asset state for the bench: {e:?}"))?;
    let (enc_keys, med_keys) = asset
        .get_encryption_and_mediator_keys()
        .map_err(|e| anyhow::anyhow!("the seat's keys: {e:?}"))?;
    // RULING 22 — the shape the runner builds: the asset id revealed.
    let config = LegConfig {
        reveal_asset_id: reveal,
        ..Default::default()
    };
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    let leg = Leg::new(
        sender.inner().public_keys().enc,
        receiver.inner().public_keys().enc,
        BENCH_ASSET_ID,
        amount,
    )
    .map_err(|e| anyhow::anyhow!("a leg of {amount}: {e:?}"))?;
    let (_, encrypted, _) = leg
        .encrypt(&mut rng, config.into(), enc_keys, med_keys, Vec::new())
        .map_err(|e| anyhow::anyhow!("encrypt a leg of {amount}: {e:?}"))?;
    Ok(BenchLeg {
        encrypted,
        seat,
        sender,
        receiver,
    })
}

/// THE WARM-UP: one decryption, as the mediator, of a one-token leg — the
/// first decryption of a process is what builds `BabyStepsTable` for the
/// encryption generator (F-10-G0-1: 23–43 s, paid by whichever act came
/// first; the external cycle wore it). Called once per process by the boot
/// prologue for a command that can decrypt, on its own printed line.
pub fn warm_up() -> Result<()> {
    // THE ASSET ID HIDDEN, as a stranger's leg is: opening it is what builds
    // the asset-id base's table — the one the external cycle paid for.
    let leg = bench_leg(1, false)?;
    let (opened, _) = leg
        .encrypted
        .try_decrypt_with_key(
            &leg.seat.inner().enc,
            Some(0),
            None,
            Some(BENCH_ASSET_ID),
            None,
        )
        .map_err(|e| anyhow::anyhow!("the warm-up decryption failed: {e:?}"))?;
    anyhow::ensure!(
        opened.amount == 1,
        "the warm-up read {} for 1",
        opened.amount
    );
    Ok(())
}

/// The bench itself — the command's body.
pub fn run() -> Result<()> {
    use polymesh_dart::LegRole;
    crate::warm_dart_parameters();

    println!("bench-decrypt — polymesh-dart {}", crate::version::DART_REV);
    println!(
        "  a leg encrypted as the settle runner encrypts one (asset {BENCH_ASSET_ID}, asset id revealed), \
         decrypted as the mediator (try_decrypt_with_key, seat 0), the sender and the receiver (decrypt, known role)"
    );
    println!(
        "  self-stop: a mediator median past {} s ends the run",
        SELF_STOP.as_secs()
    );
    println!(
        "{:>10} {:>18} {:>3} {:>14} {:>14} {:>12} {:>14}",
        "amount", "(tokens)", "n", "mediator med", "mediator max", "sender med", "receiver med"
    );
    for &amount in AMOUNTS {
        let BenchLeg {
            encrypted,
            seat,
            sender,
            receiver,
        } = bench_leg(amount, true)?;

        // EACH VANTAGE MUST OPEN THE LEG TO THE AMOUNT before its time counts:
        // a timing of a failed decryption is a timing of nothing.
        let (opened, _) = encrypted
            .try_decrypt_with_key(&seat.inner().enc, Some(0), None, Some(BENCH_ASSET_ID), None)
            .map_err(|e| anyhow::anyhow!("the mediator cannot open a leg of {amount}: {e:?}"))?;
        anyhow::ensure!(
            opened.amount == amount,
            "the mediator read {} for {amount}",
            opened.amount
        );
        let as_sender = encrypted
            .decrypt(LegRole::sender(), sender.inner())
            .map_err(|e| anyhow::anyhow!("the sender cannot open a leg of {amount}: {e:?}"))?;
        anyhow::ensure!(
            as_sender.amount == amount,
            "the sender read {} for {amount}",
            as_sender.amount
        );
        let as_receiver = encrypted
            .decrypt(LegRole::receiver(), receiver.inner())
            .map_err(|e| anyhow::anyhow!("the receiver cannot open a leg of {amount}: {e:?}"))?;
        anyhow::ensure!(
            as_receiver.amount == amount,
            "the receiver read {} for {amount}",
            as_receiver.amount
        );

        let n = iterations_for(amount);
        let mediator = time(n, || {
            encrypted.try_decrypt_with_key(
                &seat.inner().enc,
                Some(0),
                None,
                Some(BENCH_ASSET_ID),
                None,
            )
        });
        let sender_t = time(n, || encrypted.decrypt(LegRole::sender(), sender.inner()));
        let receiver_t = time(n, || {
            encrypted.decrypt(LegRole::receiver(), receiver.inner())
        });
        let row = Row {
            amount,
            n,
            mediator: (
                median(&mediator),
                *mediator.iter().max().context("no samples")?,
            ),
            sender: median(&sender_t),
            receiver: median(&receiver_t),
        };
        println!(
            "{:>10} {:>18} {:>3} {:>11} ms {:>11} ms {:>9} ms {:>11} ms",
            label(row.amount),
            row.amount,
            row.n,
            ms(row.mediator.0),
            ms(row.mediator.1),
            ms(row.sender),
            ms(row.receiver)
        );
        if should_stop(row.mediator.0) {
            println!(
                "  stopped: the mediator's median at {} ({}) exceeds the threshold of {} s",
                label(amount),
                amount,
                SELF_STOP.as_secs()
            );
            break;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// THE EDGE IS LOCATED, NOT ASSUMED: the spike's list has nothing between
    /// 10⁸ and 10⁹, so its "flat to 10⁸" could as well have been "flat to
    /// 5·10⁸". The two edge points are what make the boundary a measurement.
    #[test]
    fn the_amounts_are_the_spikes_list_plus_the_edge() {
        for edge in [200_000_000u64, 500_000_000] {
            assert!(AMOUNTS.contains(&edge), "the edge point {edge} is missing");
        }
        assert_eq!(AMOUNTS[0], 100);
        assert_eq!(*AMOUNTS.last().unwrap(), 1 << 45);
        assert!(
            AMOUNTS.windows(2).all(|w| w[0] < w[1]),
            "ascending, so the curve reads as one"
        );
    }

    /// The self-stop is the spike's own threshold, and it is strictly past it.
    #[test]
    fn the_run_stops_itself_past_four_seconds() {
        assert!(!should_stop(Duration::from_millis(3_999)));
        assert!(!should_stop(Duration::from_secs(4)));
        assert!(should_stop(Duration::from_millis(4_001)));
    }

    /// By the AMOUNT, not the list's position: 2⁴⁰ is cheaper than 10¹³.
    #[test]
    fn iterations_fall_with_the_cost() {
        assert_eq!(iterations_for(100), 20);
        assert_eq!(iterations_for(500_000_000), 20);
        assert_eq!(iterations_for(1_000_000_000), 3);
        assert_eq!(iterations_for(1 << 40), 3);
        assert_eq!(iterations_for(1 << 42), 3);
        assert_eq!(iterations_for(10_000_000_000_000), 1);
        assert_eq!(iterations_for(1 << 45), 1);
    }

    #[test]
    fn labels_read_as_the_spikes_table_does() {
        assert_eq!(label(100), "10^2");
        assert_eq!(label(100_000_000), "10^8");
        assert_eq!(label(200_000_000), "2·10^8");
        assert_eq!(label(500_000_000), "5·10^8");
        assert_eq!(label(1 << 40), "2^40");
        assert_eq!(label(1 << 45), "2^45");
    }

    #[test]
    fn the_median_is_the_middle_of_the_sorted_sample() {
        let s = [3, 1, 2].map(Duration::from_millis);
        assert_eq!(median(&s), Duration::from_millis(2));
    }
}
