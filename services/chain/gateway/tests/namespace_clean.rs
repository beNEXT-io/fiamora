//! R-2 — THE GATE DATABASE IS LEFT AS THE RUST TESTS FOUND IT (chain chore 1,
//! decoy (f)).
//!
//! `interpret.rs`'s fixtures sweep their lane BEFORE each test and nothing
//! after, so every run left its tenants, settlements, orders and the rest on
//! the gate database — 32 tenants and 58 settlements on `fiamora_scratch` when
//! C1b counted (R-2), and on-chain ids that later read as foreign to the
//! desk's fixture guard. This counts what remains of that namespace once
//! `cargo test` has finished.
//!
//! COMPILED ONLY WITH `--features namespace-check`. Since gate chore 1 the gate
//! builds once with every test feature (`cargo test --features
//! harness,namespace-check`), so this binary runs once mid-suite — harmlessly,
//! after the lib's own tests, which are the namespace's only planter — and
//! then again as its own step on the same build (`… --test namespace_clean`),
//! where "after the suite" is true: inside one `cargo test` there is no after
//! to stand on, and the second invocation recompiles nothing. Built without the
//! feature, this binary is empty, as `harness_reject` is without its own.
//!
//! THE CHECK IS BROADER THAN THE SWEEP (CLAUDE.md rule 3): the sweep deletes one
//! lane's tenant at a time; this counts the whole `aa11bb00-` prefix in every
//! table the fixtures plant, and the receiver-custody users by their address.
#![cfg(feature = "namespace-check")]

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

/// The tables `interpret.rs`'s fixtures plant, in their sweep's order.
const PLANTED: &[&str] = &[
    "chain_jobs",
    "chain_holdings_events",
    "chain_evidence",
    "chain_settlement_legs",
    "chain_settlements",
    "chain_asset_seats",
    "chain_issuer_accounts",
    "chain_investor_accounts",
    "orders",
    "verdicts",
    "offerings",
    "participations",
    "invitations",
    "marketplaces",
    "chain_assets",
    "assets",
    "legal_entities",
    "tenants",
];

#[tokio::test]
async fn the_interpreter_fixtures_namespace_is_empty_after_the_suite() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&urls.owner)
        .await
        .expect("owner pool");

    let mut left: Vec<(String, i64)> = Vec::new();
    for t in PLANTED {
        let col = if *t == "tenants" { "id" } else { "tenant_id" };
        let n: i64 = sqlx::query_scalar(&format!(
            "select count(*) from {t} where {col}::text like 'aa11bb00-%'"
        ))
        .fetch_one(&owner)
        .await
        .unwrap_or_else(|e| panic!("count {t}: {e}"));
        if n > 0 {
            left.push((t.to_string(), n));
        }
    }
    let users: i64 =
        sqlx::query_scalar("select count(*) from users where email like 'interp-recv-aa11bb00-%'")
            .fetch_one(&owner)
            .await
            .expect("count the receiver-custody users");
    if users > 0 {
        left.push(("users".to_string(), users));
    }

    assert!(
        left.is_empty(),
        "the interpreter fixtures' `aa11bb00-` namespace still holds rows after `cargo test` \
         (R-2): {left:?}"
    );
}
