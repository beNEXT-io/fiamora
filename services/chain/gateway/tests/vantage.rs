//! PR 10, item 1 — THE VANTAGE TABLE'S DECRYPTIONS, measured offline.
//!
//! A binary of its own, deliberately: a trial that a key which is not a
//! recipient's starts has no bounded refusal in polymesh-dart's `decrypt`
//! path (at `76f766f` as at `bbfb31e`: the amount search runs to the
//! `max_amount` bound, `None` here at the pin move — PR 10's "2^48 per chunk"
//! mechanism was withdrawn by the founder; the cost is the search, not a
//! chunking), so `vantage` abandons it at the bound and the thread runs on
//! until its process exits. In the lib
//! suite's process it would run beside two hundred other tests; here it dies
//! with this binary. No database, no node: the leg is built with the test
//! seed's keys through the bench's own construction (the r1 ruling's
//! correction — no test seed opens a real leg), and the real leg from the
//! fixture is the control.
//!
//! EVERY TEST WARMS FIRST, as the command does at boot: the first decryption
//! of a process builds the baby-steps table (26 s under debug, measured: a
//! sender opening its own leg cold through a trial took 86 s in a two-thread
//! pool and 7 ms warm), and a trial that paid it would read as the bound.
use std::time::{Duration, Instant};

use fiamora_chain_gateway::bench::{bench_leg, BENCH_ASSET_ID};
use fiamora_chain_gateway::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
use fiamora_chain_gateway::vantage::{open_as_control, open_as_party, open_as_seat, Answer};
use fiamora_chain_gateway::watcher::SeatCatalogue;

const BOUND: Duration = Duration::from_secs(3);

fn catalogue(max: u32) -> SeatCatalogue {
    SeatCatalogue {
        key_indices: vec![0],
        max_asset_id: Some(max),
        supplies: [(BENCH_ASSET_ID, 1_000_000_000)].into(),
    }
}

/// THE DECRYPT HALF: the sender opens the leg as sender, the receiver as
/// receiver, the seat as mediator 0 — each reading amount 100 of asset 39 —
/// and every one answers well inside the bound.
#[test]
fn the_three_vantages_open_a_leg_built_with_our_keys() {
    fiamora_chain_gateway::warm_baby_steps();
    let leg = bench_leg(100, true).expect("a leg of ours");
    let expect = |role: &str| Answer::Decrypts {
        role: role.into(),
        amount: 100,
        asset: BENCH_ASSET_ID,
    };
    let started = Instant::now();
    assert_eq!(
        open_as_party(
            &leg.encrypted,
            polymesh_dart::LegRole::sender(),
            &leg.sender,
            BOUND
        ),
        expect("sender")
    );
    assert_eq!(
        open_as_party(
            &leg.encrypted,
            polymesh_dart::LegRole::receiver(),
            &leg.receiver,
            BOUND
        ),
        expect("receiver")
    );
    assert_eq!(
        open_as_seat(&leg.encrypted, &leg.seat, &catalogue(BENCH_ASSET_ID), BOUND),
        expect("mediator 0")
    );
    assert!(
        started.elapsed() < BOUND,
        "a key of ours answers inside the bound: {:?}",
        started.elapsed()
    );
}

/// THE CONTROL: a key nobody holds gets no answer within the bound — and it
/// is the bound that answers, at about the bound, because the crate is still
/// searching. That is the fourth line's own measurement.
#[test]
fn a_key_that_is_not_a_recipients_gets_no_answer_within_the_bound() {
    fiamora_chain_gateway::warm_baby_steps();
    let leg = bench_leg(100, true).expect("a leg of ours");
    let started = Instant::now();
    assert_eq!(
        open_as_control(&leg.encrypted, &catalogue(BENCH_ASSET_ID), BOUND),
        Answer::NoAnswerWithin(BOUND)
    );
    let took = started.elapsed();
    assert!(
        took >= BOUND && took < BOUND + Duration::from_secs(2),
        "the bound is what answered: {took:?}"
    );
}

/// THE DECODE HALF, on real bytes: S1's `SettlementCreated` from the fixture
/// at 25803994 decodes to a leg, and that leg — encrypted on 10 September for
/// the REAL platform seat — gets no answer under the test seat within the
/// bound, nor under the control: the real leg under the test seat is the
/// control, as ruled.
#[test]
fn the_real_leg_from_the_fixture_decodes_and_does_not_open_under_the_test_seat() {
    fiamora_chain_gateway::warm_baby_steps();
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/events");
    let bytes = std::fs::read(dir.join("events-25803994.scale")).expect("the fixture");
    let records: Vec<
        polymesh_api_client::EventRecord<fiamora_chain_gateway::watcher::RuntimeEvent>,
    > = codec::Decode::decode(&mut &bytes[..]).expect("the block decodes");
    let created =
        fiamora_chain_gateway::watcher::harvest_block(25_803_994, &records).expect("harvested");
    assert_eq!(created[0].kind, "ConfidentialAssets.SettlementCreated");
    let legs = fiamora_chain_gateway::watcher::legs_of(&created[0].payload).expect("the legs");
    assert_eq!(legs.len(), 1, "S1 had one leg");
    let leg = <polymesh_dart::LegEncrypted as codec::Decode>::decode(&mut &legs[0][..])
        .expect("the leg decodes");

    let source = EnvMasterSeed::new(
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
    );
    let seat = source
        .confidential(&DerivationLabel::platform_tier0())
        .expect("the test seat");
    assert_eq!(
        open_as_seat(&leg, &seat, &catalogue(39), BOUND),
        Answer::NoAnswerWithin(BOUND)
    );
    assert_eq!(
        open_as_control(&leg, &catalogue(39), BOUND),
        Answer::NoAnswerWithin(BOUND)
    );
}
