//! CHAIN CHORE 7, F2 — THE MEDIATOR'S AFFIRMATION IS THE FORM THE CHAIN VERIFIES.
//!
//! The mediator's affirmation is the platform's signature on a person's
//! decision (I-3), and at DART v1.0.0 (Polymesh 8002000) its `inner` is an
//! enum the chain reads by variant (`polymesh-dart@406b834`
//! `src/bp/leg/proofs.rs` 105–128):
//!
//! - `Hidden` — a ring affirmation over the leg's own mediator entry. Only a
//!   leg that HIDES its asset id carries one (`dart-bp/src/leg/mod.rs` 483–490).
//! - `Revealed` — a proof of knowledge of the mediator's affirmation key, which
//!   the chain holds per leg (`LegMediators`) for a leg that REVEALS its asset
//!   id and checks the proof against (`pallets/confidential-assets/src/
//!   settlement.rs` 373–384 at 5a69307).
//!
//! Every leg the platform makes reveals its asset id (ruling 22), so every
//! affirmation it sends is `Revealed` — the order said `Hidden`, the form sent
//! at v0.1.0, and that form cannot be built for a leg with no mediator entry.
//! These tests pin the variant on the WIRE — the proof decoded into the chain's
//! generated type, exactly as `submit_mediator_affirmation` does, and the
//! variant's own byte in the encoding — and that it verifies against the key
//! the chain holds. No database, no namespace.
use codec::{Decode, Encode};
use fiamora_chain_gateway::bench::bench_leg;
use fiamora_chain_gateway::burst::build_mediator_affirmation;
use fiamora_chain_gateway::polymesh::types::polymesh_dart::bp::leg::proofs as chain;

fn leg_ref() -> polymesh_dart::LegRef {
    polymesh_dart::LegRef::new(polymesh_dart::SettlementRef([0x7e; 32]), 0)
}

/// THE VARIANT'S BYTE: `MediatorAffirmationProof` encodes `leg_ref` (a 32-byte
/// settlement reference and a `u8` leg id), `accept` (one byte), `key_index`
/// (a `u8` `MediatorId`), then `inner` — whose first byte is its variant index,
/// `Hidden` 0 and `Revealed` 1 in the metadata's own enum.
const INNER_AT: usize = 32 + 1 + 1 + 1;

/// The seat's affirmation (account) key — the key the chain holds for a
/// revealed leg's mediator — through the keys' public door.
fn affirmation_key(
    seat: &fiamora_chain_gateway::keys::ConfidentialKeys,
) -> polymesh_dart::AccountPublicKey {
    let (account, _encryption) = seat.public_key_bytes().expect("the seat's public keys");
    polymesh_dart::AccountPublicKey::decode(&mut &account[..]).expect("an account key")
}

/// A platform leg — its asset id revealed, the seat at 0 holding both roles, as
/// `create_asset` registers it — is affirmed in the REVEALED form, accept and
/// refuse alike, and the proof verifies against the seat's affirmation key.
#[test]
fn a_leg_that_reveals_its_asset_id_is_affirmed_in_the_revealed_form() {
    let leg = bench_leg(100, true).expect("a platform leg");
    assert!(
        leg.encrypted
            .is_asset_id_revealed()
            .expect("the leg decodes"),
        "the fixture is a platform leg: its asset id is revealed (ruling 22)"
    );
    for accept in [true, false] {
        let proof = build_mediator_affirmation(&leg_ref(), &leg.encrypted, &leg.seat, 0, accept)
            .expect("the affirmation builds");
        assert!(
            proof.is_asset_id_revealed(),
            "accept={accept}: a revealed leg has no mediator entry — the proof is the revealed form"
        );
        proof
            .verify_revealed(&affirmation_key(&leg.seat))
            .expect("it verifies against the seat's affirmation key, as the pallet checks it");
        let wire = proof.encode();
        assert_eq!(
            wire[INNER_AT], 1,
            "accept={accept}: the variant on the wire is Revealed"
        );
        let on_chain = chain::MediatorAffirmationProof::decode(&mut &wire[..])
            .expect("the proof decodes as the chain's own type");
        assert!(
            matches!(on_chain.inner, chain::MediatorAffirmationInner::Revealed(_)),
            "accept={accept}: and decodes as Revealed"
        );
        assert_eq!(on_chain.accept, accept, "and it carries the decision");
    }
}

/// A leg that hides its asset id — none of ours — keeps the ring form over its
/// mediator entry, so the builder makes what the chain verifies either way.
#[test]
fn a_leg_that_hides_its_asset_id_keeps_the_ring_form() {
    let leg = bench_leg(100, false).expect("a leg with its asset id hidden");
    let proof = build_mediator_affirmation(&leg_ref(), &leg.encrypted, &leg.seat, 0, true)
        .expect("the affirmation builds");
    assert!(!proof.is_asset_id_revealed(), "the ring form");
    let entry = leg
        .encrypted
        .mediator_encryption(0)
        .expect("a hidden leg carries the seat's mediator entry");
    proof
        .verify(&entry)
        .expect("it verifies over the leg's mediator entry");
    let wire = proof.encode();
    assert_eq!(wire[INNER_AT], 0, "the variant on the wire is Hidden");
    let on_chain = chain::MediatorAffirmationProof::decode(&mut &wire[..])
        .expect("the proof decodes as the chain's own type");
    assert!(
        matches!(on_chain.inner, chain::MediatorAffirmationInner::Hidden(_)),
        "and decodes as Hidden"
    );
}
