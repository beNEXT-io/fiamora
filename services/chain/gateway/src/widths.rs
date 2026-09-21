//! DATABASE WIDTHS INTO CHAIN WIDTHS, refusing rather than wrapping.
//!
//! Postgres has no unsigned integers, so every chain number arrives as `i64` and
//! has to be narrowed. `as` does that by TRUNCATING, silently, and the two things
//! being narrowed here are the two things least able to survive it.
//!
//! # The identity is the dangerous one
//!
//! `chain_assets.on_chain_asset_id` is documented as *"the u32 is the identity"* —
//! it is not a quantity, it is which asset. `4_294_967_297 as u32` is `1`, so a
//! wrap does not produce a wrong number, it produces **a valid identifier for a
//! different asset**, and every downstream call is then correct-looking work aimed
//! at the wrong instrument. There is no error, no log line, and nothing to grep
//! for.
//!
//! And the column is a bare `bigint`: unique-indexed, nullable, otherwise
//! unbounded. Nothing between the database and the cast said otherwise, so this
//! module and the `chain_assets_on_chain_id_fits_u32` CHECK are both new — the
//! guard at the boundary and the belt in the schema, the arrangement `supply`
//! already has (`chain_assets_supply_within_ceiling` beside `SUPPLY_CEILING`).
//!
//! # Six copies, so one home
//!
//! The cast appeared at six sites across `chain.rs`. Rule 9 fires at three: the
//! fourth is the one that gets missed. So it is one function, called six times,
//! and a new call site inherits the refusal rather than re-deciding it.
use anyhow::{Context, Result};

/// The chain's asset identity, from the database's `bigint`.
///
/// Named in the error, because "out of range" without the number and without the
/// word *identity* reads as a quantity problem.
pub fn asset_id(value: i64) -> Result<u32> {
    u32::try_from(value).with_context(|| {
        format!(
            "on-chain asset id {value} does not fit a u32 — the u32 IS the asset's identity, \
             so narrowing it would silently name a DIFFERENT asset"
        )
    })
}

/// A token count, from the database's `bigint`.
///
/// `supply` carries `> 0 AND <= 100000000`, so today this cannot fail. It is
/// still checked: the CHECK is the reason it holds, and a function that depends
/// on a constraint declared in another repository's migration should say so by
/// asking rather than by assuming. C13's ceiling can move (the M2 re-measure
/// rider is already registered) and a negative here would wrap to an enormous
/// balance.
pub fn tokens(value: i64) -> Result<u64> {
    u64::try_from(value)
        .with_context(|| format!("token count {value} is not a non-negative amount"))
}

/// A SIGNED token total, from a sum over the projection's `bigint` deltas.
///
/// `tokens` is the width for a quantity that cannot be negative — a supply, a
/// leg. The projection's stream is signed by design (a sender's row is the
/// negative of the receiver's, C19), so its sum is accumulated wider than the
/// column (`i128`) and checked back into the column's width here, refusing in
/// words rather than wrapping. An issuer's sum is legitimately negative — the
/// net delivered out — so this narrows to `i64`, not `u64` (PR 11, item 1(b)).
pub fn signed_tokens(total: i128) -> Result<i64> {
    i64::try_from(total)
        .with_context(|| format!("token total {total} is outside i64 — the projection's width"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// THE WRAP THAT NAMES ANOTHER ASSET. `2^32 + 1` is a perfectly ordinary
    /// `bigint` and `as u32` turns it into `1` — asset 1, which probably exists.
    #[test]
    fn an_id_past_u32_is_refused_not_wrapped() {
        let past_the_end = i64::from(u32::MAX) + 2;
        assert_eq!(
            past_the_end as u32, 1,
            "this is the hazard: the cast produces a valid id for a different asset"
        );
        let err = asset_id(past_the_end).expect_err("must refuse");
        let text = format!("{err}");
        assert!(
            text.contains("identity"),
            "the refusal must name what is at stake: {text}"
        );
        assert!(
            text.contains(&past_the_end.to_string()),
            "and the value: {text}"
        );
    }

    #[test]
    fn a_negative_id_is_refused() {
        assert!(asset_id(-1).is_err(), "there is no asset -1");
    }

    #[test]
    fn the_whole_u32_range_is_accepted() {
        assert_eq!(asset_id(0).unwrap(), 0);
        assert_eq!(asset_id(i64::from(u32::MAX)).unwrap(), u32::MAX);
    }

    #[test]
    fn a_negative_token_count_is_refused_not_wrapped() {
        // `-1 as u64` is u64::MAX — a balance of eighteen quintillion tokens.
        assert_eq!(-1i64 as u64, u64::MAX, "this is the hazard");
        assert!(tokens(-1).is_err());
        assert_eq!(tokens(0).unwrap(), 0);
        assert_eq!(tokens(100_000_000).unwrap(), 100_000_000);
    }
}
