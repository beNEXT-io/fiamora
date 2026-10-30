//! FINALITY IS THE CITATION — `confirm()` records the finalized block, and a
//! job is done when its act is final (PR 10, G1, item 3(a); F-S6-1).
//!
//! # What went wrong
//!
//! `confirm()` awaited `wait_in_block()` and stored the hash it was given. For
//! stranger B's reject at Sitting Five that was `0xeb2290…531a` — a block the
//! chain abandoned at height 25833460; the extrinsic was re-included in the
//! finalized block `0xb1cebe…9ece7`, the harvest recorded the canonical clock,
//! the evidence row kept the abandoned hash, and the panel's link built from
//! it was dead (Sitting Six). A block hash recorded at inclusion is not a
//! citation; finality is.
//!
//! # What this does
//!
//! Inclusion first — `wait_in_block` — because inclusion is where #115's
//! window closes and the number we may have to search from. Then
//! `wait_finalized`: the subscription's `Finalized(block)` carries the
//! canonical block, and a `Retracted` in between clears the earlier one, so a
//! fork is handled by the crate's own status machine. The stream can also end
//! WITHOUT finality — `FinalityTimeout`, `Dropped`, `Invalid`, `Usurped` all
//! answer `Ok(None)` — and that arm gets the fallback: poll the finalized head
//! until it has passed the inclusion height (bounded — past the bound the act
//! is not final and the job is not done, ever, on an inclusion); then the
//! canonical hash at that height, and if it is not the one we saw, our
//! extrinsic's hash searched forward through the finalized blocks, because a
//! re-included extrinsic may land later than its first inclusion.
//!
//! # The seam
//!
//! `Confirmation` is the subscription — implemented for the crate's
//! `TransactionResults` and for a recorded stand-in — and the block reads go
//! through `reads::ChainReads`, so every arm above is driven by a test with no
//! node.

use crate::burst::Evidence;
use crate::reads::ChainReads;
use anyhow::{Context, Result};
use polymesh_api_client::BlockHash;
use std::time::Duration;

/// A submission's status stream, as `confirm()` needs it.
#[allow(async_fn_in_trait)]
pub trait Confirmation {
    /// The extrinsic's own hash.
    fn extrinsic_hash(&self) -> [u8; 32];
    /// Waits for inclusion — the included block's hash, or `None` if the stream ended first.
    async fn wait_in_block(&mut self) -> Result<Option<BlockHash>>;
    /// Waits for finality — the FINALIZED block's hash, or `None` if the stream
    /// ended without it (`FinalityTimeout`, `Dropped`, `Invalid`, `Usurped`).
    async fn wait_finalized(&mut self) -> Result<Option<BlockHash>>;
    /// The names of the events the transaction raised, from the block it is in.
    async fn event_names(&mut self) -> Vec<String>;
}

impl Confirmation for polymesh_api_client::TransactionResults<crate::Api> {
    fn extrinsic_hash(&self) -> [u8; 32] {
        self.hash().0
    }

    async fn wait_in_block(&mut self) -> Result<Option<BlockHash>> {
        polymesh_api_client::TransactionResults::wait_in_block(self)
            .await
            .context("waiting for inclusion")
    }

    async fn wait_finalized(&mut self) -> Result<Option<BlockHash>> {
        polymesh_api_client::TransactionResults::wait_finalized(self)
            .await
            .context("waiting for finality")
    }

    async fn event_names(&mut self) -> Vec<String> {
        // Event names only. The full records are large and carry chain internals;
        // a name is what says "the thing we asked for happened" (C14).
        match self.events().await {
            Ok(Some(records)) => event_names_of(&format!("{records:?}")),
            _ => Vec::new(),
        }
    }
}

/// THE EVENTS' NAMES, FROM THE RECORDS' DEBUG TEXT — pure, so its table is a
/// test (chain chore 3; addendum 1, K1). Each record's `event: ` is followed by
/// `Pallet(Variant { … })`, and the name is `Pallet.Variant`.
///
/// It took the first token up to a comma or a space — `Balances(Withdraw`, its
/// bracket never closed, the form every evidence row written before chain
/// chore 3 carries and keeps: evidence is what was written.
pub fn event_names_of(debug: &str) -> Vec<String> {
    // Where a variant's name ends: its fields, a space or comma after it, or
    // the pallet's own closing bracket for a unit variant.
    const VARIANT_ENDS: &[char] = &['(', '{', ' ', ',', ')'];
    debug
        .split("event: ")
        .skip(1)
        .filter_map(|record| {
            let head = record.split(&[',', ' '][..]).next().unwrap_or("");
            match head.split_once('(') {
                // `Pallet(Variant…` — the pallet, then the variant up to its end.
                Some((pallet, rest)) => {
                    let variant = rest.split(VARIANT_ENDS).next().unwrap_or("");
                    (!pallet.is_empty() && !variant.is_empty())
                        .then(|| format!("{pallet}.{variant}"))
                }
                // No bracket: a name with no pallet around it, said whole.
                None => (!head.is_empty()).then(|| head.to_string()),
            }
        })
        .collect()
}

/// How long the fallback waits and how far it looks.
#[derive(Debug, Clone, Copy)]
pub struct FinalityPolicy {
    /// Polls of the finalized head before the wait is given up — one per block
    /// at the poll interval, so a bound in blocks.
    pub bound_blocks: u32,
    /// The pause between polls.
    pub poll: Duration,
    /// How many finalized blocks past the inclusion height are searched for a
    /// re-included extrinsic.
    pub search_blocks: u32,
}

impl FinalityPolicy {
    /// The live policy: forty blocks at the chain's six seconds — about four
    /// minutes — and a twenty-block search. The starting figure the ruling
    /// named; the sitting measures the real lag.
    pub const LIVE: Self = Self {
        bound_blocks: 40,
        poll: Duration::from_secs(6),
        search_blocks: 20,
    };
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Waits for the act to be final and returns its evidence — the finalized
/// block's number and hash, never an inclusion's.
pub async fn finalized_evidence(
    step: &'static str,
    conf: &mut impl Confirmation,
    reads: &impl ChainReads,
    policy: FinalityPolicy,
) -> Result<Evidence> {
    let tx = conf.extrinsic_hash();
    let included = conf.wait_in_block().await?.with_context(|| {
        format!(
            "{step}: the status stream ended before inclusion — whether it landed is unknown \
             from here (#115)"
        )
    })?;
    let included_at = reads.header_number(included).await?.with_context(|| {
        format!(
            "{step}: the inclusion block 0x{} has no header",
            hex(&included.0)
        )
    })?;

    let (number, hash, how) = match conf.wait_finalized().await? {
        Some(finalized) => {
            let n = reads.header_number(finalized).await?.with_context(|| {
                format!(
                    "{step}: the finalized block 0x{} has no header",
                    hex(&finalized.0)
                )
            })?;
            let how = if finalized == included {
                "finalized where included"
            } else {
                "re-included — the first block was abandoned"
            };
            (n, finalized, how)
        }
        None => {
            // THE FALLBACK. The stream ended without `Finalized`. Wait — bounded
            // — for the finalized head to pass the inclusion height, then ask
            // the chain what it kept there.
            let mut polls = 0u32;
            loop {
                let (head, _) = reads.finalized_head_now().await?;
                if head >= included_at {
                    break;
                }
                polls += 1;
                if polls > policy.bound_blocks {
                    anyhow::bail!(
                        "{step}: finality not observed within {} blocks of inclusion at \
                         {included_at} — the act is not final and the job is not done",
                        policy.bound_blocks
                    );
                }
                tokio::time::sleep(policy.poll).await;
            }
            match reads.block_hash(included_at).await? {
                Some(canonical) if canonical == included => (
                    included_at,
                    included,
                    "finalized where included (seen by poll)",
                ),
                _ => {
                    let found = locate_final(reads, &tx, included_at, policy.search_blocks).await?;
                    let (n, h) = found.with_context(|| {
                        format!(
                            "{step}: included in 0x{} at {included_at}, which the chain \
                             abandoned, and the extrinsic was not found in the {} finalized \
                             blocks after it — not final; the job is not done",
                            hex(&included.0),
                            policy.search_blocks
                        )
                    })?;
                    (n, h, "re-included — found by search")
                }
            }
        }
    };

    let events = conf.event_names().await;
    let evidence = Evidence {
        step,
        extrinsic_hash: tx.to_vec(),
        block_hash: format!("0x{}", hex(&hash.0)),
        block_number: i64::from(number),
        events,
    };
    println!(
        "  {step}: final in block {} ({number}) — {how}",
        evidence.block_hash
    );
    if hash != included {
        println!(
            "    included first in 0x{} at {included_at}; that block is not the chain's",
            hex(&included.0)
        );
    }
    for e in &evidence.events {
        println!("    event: {e}");
    }
    println!("    {}", evidence.subscan());
    Ok(evidence)
}

/// Where the finalized chain holds an extrinsic: the first finalized block at
/// or after `from` whose body carries `extrinsic` — `None` within the search
/// window. ONE search for the two callers that need it (rule 9): `confirm()`'s
/// fallback and `evidence-correct`, whose stale row is exactly this question
/// asked after the fact.
pub async fn locate_final(
    reads: &impl ChainReads,
    extrinsic: &[u8; 32],
    from: u32,
    search_blocks: u32,
) -> Result<Option<(u32, BlockHash)>> {
    for n in from..=from.saturating_add(search_blocks) {
        let Some(h) = reads.block_hash(n).await? else {
            break;
        };
        if reads.block_holds_extrinsic(h, extrinsic).await? {
            return Ok(Some((n, h)));
        }
    }
    Ok(None)
}

/// A recorded status stream — what a submission's subscription said, replayed.
#[derive(Debug, Clone)]
pub struct RecordedConfirmation {
    /// The extrinsic's hash.
    pub extrinsic: [u8; 32],
    /// The `InBlock` the stream carried, if any.
    pub included: Option<BlockHash>,
    /// The `Finalized` the stream carried, if any.
    pub finalized: Option<BlockHash>,
    /// The event names of the block.
    pub events: Vec<String>,
}

impl Confirmation for RecordedConfirmation {
    fn extrinsic_hash(&self) -> [u8; 32] {
        self.extrinsic
    }
    async fn wait_in_block(&mut self) -> Result<Option<BlockHash>> {
        Ok(self.included)
    }
    async fn wait_finalized(&mut self) -> Result<Option<BlockHash>> {
        Ok(self.finalized)
    }
    async fn event_names(&mut self) -> Vec<String> {
        self.events.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reads::{keys, Recorded, RecordedReads};

    const NOW: FinalityPolicy = FinalityPolicy {
        bound_blocks: 3,
        poll: Duration::ZERO,
        search_blocks: 5,
    };
    fn h(b: u8) -> BlockHash {
        BlockHash::from_slice(&[b; 32])
    }
    fn conf(included: Option<BlockHash>, finalized: Option<BlockHash>) -> RecordedConfirmation {
        RecordedConfirmation {
            extrinsic: [0x71u8; 32],
            included,
            finalized,
            events: vec!["MediatorRejected".into()],
        }
    }

    /// CHAIN CHORE 3 (addendum 1, K1) — THE NAMES AS `Pallet.Variant`, from
    /// the records' debug text in its own shape: a struct variant, a tuple
    /// variant, a unit variant, and an event whose debug has no pallet bracket
    /// at all — each named whole, no bracket left open.
    #[test]
    fn the_events_are_named_pallet_dot_variant() {
        let debug = "[EventRecord { phase: ApplyExtrinsic(1), event: Balances(Withdraw { who: \
                     5Grw, amount: 123 }), topics: [] }, EventRecord { phase: \
                     ApplyExtrinsic(1), event: ConfidentialAssets(AccountRegistered { \
                     account: 0x01 }), topics: [] }, EventRecord { phase: ApplyExtrinsic(1), \
                     event: Balances(Deposit(5Grw, 7)), topics: [] }, EventRecord { phase: \
                     ApplyExtrinsic(1), event: Session(NewSession), topics: [] }, EventRecord \
                     { phase: Finalization, event: Bare, topics: [] }]";
        assert_eq!(
            event_names_of(debug),
            vec![
                "Balances.Withdraw",
                "ConfidentialAssets.AccountRegistered",
                "Balances.Deposit",
                "Session.NewSession",
                "Bare",
            ]
        );
        assert_eq!(
            event_names_of("[]"),
            Vec::<String>::new(),
            "no records, no names"
        );
    }

    /// F-S6-1's case: included in one block, finalized in another. The evidence
    /// carries the FINALIZED block — not the one the stream first named.
    #[tokio::test]
    async fn the_evidence_carries_the_finalized_block_not_the_inclusion() {
        let reads = RecordedReads::at(25833470, h(0xff))
            .record(keys::header_number(&h(0xeb).0), Recorded::U32(25833460))
            .record(keys::header_number(&h(0xb1).0), Recorded::U32(25833460));
        let e = finalized_evidence(
            "mediator_affirmation",
            &mut conf(Some(h(0xeb)), Some(h(0xb1))),
            &reads,
            NOW,
        )
        .await
        .unwrap();
        assert_eq!(
            e.block_hash,
            format!("0x{}", "b1".repeat(32)),
            "the finalized hash"
        );
        assert_eq!(e.block_number, 25833460);
        assert_eq!(e.extrinsic_hash, vec![0x71u8; 32]);
        assert_eq!(e.events, vec!["MediatorRejected"]);
    }

    /// The stream ended without `Finalized`; the poll waits for the head to pass
    /// the inclusion height and the chain still holds our block there.
    #[tokio::test]
    async fn without_finalized_the_poll_confirms_the_inclusion_when_canonical() {
        let reads = RecordedReads::at(100, h(1))
            .heads([(100, h(1)), (101, h(2)), (102, h(3))])
            .record(keys::header_number(&h(0xaa).0), Recorded::U32(102))
            .record(keys::block_hash(102), Recorded::Bytes(vec![0xaa; 32]));
        let e = finalized_evidence(
            "sender_affirmation",
            &mut conf(Some(h(0xaa)), None),
            &reads,
            NOW,
        )
        .await
        .unwrap();
        assert_eq!(e.block_number, 102);
        assert_eq!(e.block_hash, format!("0x{}", "aa".repeat(32)));
    }

    /// The stream ended without `Finalized` and the chain abandoned our block:
    /// the extrinsic is found two finalized blocks later, and THAT is the citation.
    #[tokio::test]
    async fn without_finalized_an_abandoned_inclusion_is_found_by_search() {
        let tx = [0x71u8; 32];
        let reads = RecordedReads::at(110, h(9))
            .record(keys::header_number(&h(0xeb).0), Recorded::U32(105))
            .record(keys::block_hash(105), Recorded::Bytes(vec![0x50; 32]))
            .record(
                keys::block_holds_extrinsic(&[0x50; 32], &tx),
                Recorded::Bool(false),
            )
            .record(keys::block_hash(106), Recorded::Bytes(vec![0x51; 32]))
            .record(
                keys::block_holds_extrinsic(&[0x51; 32], &tx),
                Recorded::Bool(false),
            )
            .record(keys::block_hash(107), Recorded::Bytes(vec![0x52; 32]))
            .record(
                keys::block_holds_extrinsic(&[0x52; 32], &tx),
                Recorded::Bool(true),
            );
        let e = finalized_evidence(
            "receiver_claim",
            &mut conf(Some(h(0xeb)), None),
            &reads,
            NOW,
        )
        .await
        .unwrap();
        assert_eq!(e.block_number, 107);
        assert_eq!(e.block_hash, format!("0x{}", "52".repeat(32)));
    }

    /// Past the bound the act is NOT final and the job is NOT done — never on an
    /// inclusion, never by waiting for ever.
    #[tokio::test]
    async fn past_the_bound_the_wait_fails_naming_it() {
        let reads = RecordedReads::at(90, h(1))
            .heads([(90, h(1))])
            .record(keys::header_number(&h(0xaa).0), Recorded::U32(100));
        let err = finalized_evidence(
            "receiver_claim",
            &mut conf(Some(h(0xaa)), None),
            &reads,
            NOW,
        )
        .await
        .unwrap_err()
        .to_string();
        assert!(
            err.contains("finality not observed within 3 blocks of inclusion at 100"),
            "{err}"
        );
        assert!(err.contains("not done"), "{err}");
    }

    /// A stream that ended before inclusion is #115's window, said as such.
    #[tokio::test]
    async fn a_stream_that_ends_before_inclusion_is_the_lost_result() {
        let reads = RecordedReads::at(1, h(1));
        let err = finalized_evidence("mint_asset", &mut conf(None, None), &reads, NOW)
            .await
            .unwrap_err()
            .to_string();
        assert!(err.contains("#115"), "{err}");
    }
}
