//! PR 10, item 1 — THE VANTAGE TABLE'S DECRYPTIONS, measured offline.
//!
//! A binary of its own, deliberately: a key that is not a party's is turned
//! away at the door in milliseconds (`is_party` since PR 11 5(c) — the
//! investor door, asked as an investor since DART v1.0.0, the auditor door
//! with the catalogue's closure), and the seat's own trial runs under the pre-filter's
//! supply bound, as the watcher's tier 2 opens a leg (5(b)). What remains
//! unbounded is polymesh-dart's `decrypt` path itself: a trial that reaches
//! it with no bound (PR 10's "2^48 per chunk" mechanism was withdrawn by the
//! founder; the cost is the search, not a chunking) runs to the amount bound
//! or to `vantage`'s 10 s cap, and a thread abandoned at the cap runs on
//! until its process exits. In the lib suite's process it would run beside
//! two hundred other tests; here it dies with this binary. No database, no
//! node: the leg is built with the test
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
        mediator_indices: vec![0],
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

/// THE CONTROL (PR 11, item 5(c); R26): a key nobody holds is NOT A PARTY,
/// and says so in milliseconds — `is_party`'s auditor door with the
/// catalogue's closure (a revealed id of ours: the amount search bounded by
/// its supply; a hidden id: the asset-id search bounded by the catalogue),
/// never a search to the crate's limit. Sitting Seven's three controls read
/// `no answer within 10 s`; Sitting Eight's re-measure is this line.
#[test]
fn a_key_that_is_not_a_recipients_is_not_a_party_in_milliseconds() {
    fiamora_chain_gateway::warm_baby_steps();
    let leg = bench_leg(100, true).expect("a leg of ours");
    let started = Instant::now();
    let answer = open_as_control(&leg.encrypted, &catalogue(BENCH_ASSET_ID), BOUND);
    let took = started.elapsed();
    // THE VARIANT IS THE PROOF — the door answered, not the bound. The wall
    // clock is pinned an order of magnitude under the 10 s cap rather than at
    // twice the measured debug figure (46 ms): this binary's four tests run
    // concurrently, each on its own two-thread pool, in a gate that is also
    // building — a 2x margin there is #82's shape, a red about the machine.
    assert!(
        matches!(answer, Answer::NotAParty { ms } if ms < 1_000),
        "the door answers, not the bound: {answer:?}"
    );
    assert!(
        took < Duration::from_millis(1_000),
        "in milliseconds, an order under the bound: {took:?}"
    );
    println!("control: {answer:?} in {took:?}");
}

/// THE DOOR IS REAL: the seat's own key through the same door answers
/// `Some` — the mutation R26 names, kept as a test so "not a party" can never
/// be the vacuous answer of a door that checks nothing.
#[test]
fn the_seats_own_key_passes_the_door_the_control_fails() {
    fiamora_chain_gateway::warm_baby_steps();
    let leg = bench_leg(100, true).expect("a leg of ours");
    let role = fiamora_chain_gateway::vantage::seat_door(
        &leg.encrypted,
        &leg.seat,
        &catalogue(BENCH_ASSET_ID),
    )
    .expect("the door answers");
    assert!(
        role.is_some(),
        "the seat that encrypted it is a party: {role:?}"
    );
    let sender_role = fiamora_chain_gateway::vantage::party_door(&leg.encrypted, &leg.sender)
        .expect("the door answers");
    assert_eq!(
        sender_role.map(|r| format!("{r:?}")),
        Some(format!("{:?}", polymesh_dart::LegRole::sender())),
        "the sender's own key is the sender"
    );
    assert!(
        fiamora_chain_gateway::vantage::party_door(&leg.encrypted, &leg.seat)
            .expect("answers")
            .is_none(),
        "the seat is not a SENDER or RECEIVER of the leg — the investor door says so"
    );
}

/// THE DECODE HALF, on real bytes: S1's `SettlementCreated` from the fixture
/// at 25803994 decodes to a leg, and that leg — encrypted on 10 September for
/// the REAL platform seat, under DART v0.1.0 — is A LEG OF THE PREVIOUS
/// FORMAT to this build (chain chore 7, stop 2 (b)), READ THROUGH: it is not
/// a party's under the test seat, nor under the control, in milliseconds — the
/// answers PR 11 read here under v0.1.0 (5(c): S1's leg reveals asset 38,
/// which the test catalogue, asset 39, does not serve). The line's source says
/// it was read through. And a leg of the same length with its bytes corrupted
/// is NOT the previous format — it stays unreadable: the two are told apart by
/// structure, not by length.
#[test]
fn the_real_leg_from_the_fixture_is_read_through_and_does_not_open_under_the_test_seat() {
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
    assert!(
        fiamora_chain_gateway::watcher::is_previous_format(&leg),
        "S1's leg is DART v0.1.0's"
    );
    assert!(
        fiamora_chain_gateway::vantage::with_previous_format("the source".into(), &leg)
            .ends_with(fiamora_chain_gateway::watcher::PREVIOUS_FORMAT),
        "and its lines say it was read through"
    );
    let started = Instant::now();
    let seat_answer = open_as_seat(&leg, &seat, &catalogue(39), BOUND);
    let control_answer = open_as_control(&leg, &catalogue(39), BOUND);
    let took = started.elapsed();
    // Measured 3 ms each (debug) under v0.1.0; pinned an order under the
    // bound, not at a multiple of the measurement — see the control test's
    // note.
    assert!(
        matches!(seat_answer, Answer::NotAParty { ms } if ms < 1_000),
        "{seat_answer:?}"
    );
    assert!(
        matches!(control_answer, Answer::NotAParty { ms } if ms < 1_000),
        "{control_answer:?}"
    );
    assert!(
        took < Duration::from_millis(2_000),
        "both in milliseconds, an order under the bound: {took:?}"
    );

    // THE SAME LENGTH, CORRUPTED: thirty-two bytes of 0xFF from byte 8 of the
    // leg's canonical bytes — past the SCALE length prefix, so the leg still
    // decodes as a `LegEncrypted` — put a field element over its modulus.
    let mut corrupt = legs[0].clone();
    for byte in &mut corrupt[8..40] {
        *byte = 0xFF;
    }
    assert_eq!(corrupt.len(), legs[0].len(), "the same length");
    let corrupt = <polymesh_dart::LegEncrypted as codec::Decode>::decode(&mut &corrupt[..])
        .expect("still a LegEncrypted by its SCALE");
    assert!(
        !fiamora_chain_gateway::watcher::is_previous_format(&corrupt),
        "a corrupt leg is not the previous format"
    );
    assert_eq!(
        fiamora_chain_gateway::vantage::with_previous_format("the source".into(), &corrupt),
        "the source",
        "and its lines claim no reading through"
    );
    assert!(
        matches!(
            open_as_seat(&corrupt, &seat, &catalogue(39), BOUND),
            Answer::Unreadable(_)
        ),
        "and stays unreadable"
    );
    println!("real leg 25803994 under the test seat: {seat_answer:?}; control: {control_answer:?}; {took:?}");
}
