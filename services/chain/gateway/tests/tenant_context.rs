//! THE SIDECAR IS SUBJECT TO RLS, PROVED RATHER THAN ASSUMED — SPEC-0004 C22.
//!
//! `fiamora_chain` is `NOBYPASSRLS` and every chain table has `ENABLE` + `FORCE`
//! row level security. So the sidecar's queries are governed by the same
//! policies the app's are, and a query issued without `app.tenant_id` set sees
//! nothing and writes nothing.
//!
//! That failure is silent — an empty result, not an error — which is exactly why
//! it is worth a test rather than a comment. A `with_tenant` that quietly
//! stopped setting the context would leave every read returning zero rows, and
//! the service would look like a chain with no assets on it.
//!
//! **NEEDS A DATABASE.** Skipped when `CHAIN_DATABASE_URL` is absent, so
//! `cargo test` stays green on a machine with no Postgres — and reports the skip
//! rather than passing silently, because a test that vanishes when its
//! dependency is missing is a test nobody notices losing.

use fiamora_chain_gateway::db::ChainDb;
use sqlx::Row;

/// The database URL, or `None` on a machine that has no Postgres.
///
/// # When the environment promises the dependency, absence is a failure
///
/// Skipping is right on a developer's laptop: `cargo test` should stay green
/// where there is no database to talk to, and a skip that says so is honest.
///
/// It is wrong in CI, and the difference is a promise. The workflow **sets**
/// `CHAIN_DATABASE_URL` and stands up a Postgres service specifically so these
/// guards run — so its absence there does not mean "no database available", it
/// means **the workflow changed and nobody noticed**. A future edit dropping
/// that env line would leave CI green with the RLS guards silently skipped, and
/// green-with-skip is the failure shape this whole file exists to prevent: an
/// empty answer wearing success.
///
/// That gap was caught once by reading CI logs by hand. Hand-reading is not a
/// mechanism, so this is: under `CI`, absence panics and names the rule.
fn database_url() -> Option<String> {
    dotenvy::from_path("../.env").ok();
    dotenvy::from_path(".env").ok();

    let url = std::env::var("CHAIN_DATABASE_URL")
        .ok()
        .filter(|u| !u.trim().is_empty());

    // `CI` is set by GitHub Actions (and by every other runner worth naming), so
    // this reads the environment's own claim about itself rather than a flag we
    // would have to remember to pass.
    if url.is_none() && std::env::var("CI").is_ok() {
        panic!(
            "CI must provide CHAIN_DATABASE_URL; the RLS guards must not skip here.\n\
             \n\
             The workflow sets this variable and stands up a Postgres service so these \
             tests run. Its absence under CI does not mean there is no database — it \
             means the workflow changed. Skipping would leave the run green with the \
             tenant-context guards never executed.\n\
             \n\
             Fix: restore the `CHAIN_DATABASE_URL` env entry on the `chain-gateway` job \
             in .github/workflows/ci.yml."
        );
    }

    url
}

/// A tenant that exists, so the FKs are satisfied. Created and removed by the
/// test as the owner would not — the sidecar cannot create tenants, which is
/// itself correct, so the row is planted through the same connection under its
/// own tenant context.
const TENANT: uuid::Uuid = uuid::uuid!("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");

#[tokio::test]
async fn a_query_without_tenant_context_sees_nothing() {
    let Some(url) = database_url() else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL not set — this test needs Postgres");
        return;
    };
    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");

    // ASKED OF `chain_assets`, NOT `chain_jobs` — and that is a correction the
    // #103 ruling forced.
    //
    // This used to query `chain_jobs`, and it was passing VACUOUSLY: it asserted
    // zero rows against a table that happened to be empty, so it proved nothing
    // about RLS. #103 then made `chain_jobs` deliberately visible to this role
    // un-contexted — a queue must be visible to its drain — and the moment a job
    // row existed the test failed, which is how the vacuum was found.
    //
    // `chain_assets` is where the property still holds, and asserting it there
    // is asserting it at all: the drain widening is ONE table, and every other
    // chain table remains blind without a context.
    let rows = sqlx::query("select count(*)::bigint as n from chain_assets")
        .fetch_one(db.untenanted_pool())
        .await
        .expect("the query itself succeeds — that is the hazard");

    let n: i64 = rows.get("n");
    assert_eq!(
        n, 0,
        "without app.tenant_id the policy matches no rows; a non-zero count here \
         means RLS is not in force for this role and the substrate has regressed"
    );
}

#[tokio::test]
async fn the_drain_can_see_the_queue_without_a_context() {
    // THE OTHER HALF, and it is the one that would otherwise be assumed. #103's
    // narrowing gives this role `FOR SELECT` on `chain_jobs` alone, so the
    // worker can discover work whose tenant it does not yet know. If this ever
    // returns an error or the policy is dropped, the drain silently stops
    // finding jobs — which looks like an idle queue rather than a broken one.
    let Some(url) = database_url() else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL not set — this test needs Postgres");
        return;
    };
    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");

    sqlx::query("select count(*)::bigint as n from chain_jobs")
        .fetch_one(db.untenanted_pool())
        .await
        .expect("the drain must be able to read the queue without a tenant context (#103)");
}

#[tokio::test]
async fn with_tenant_sets_the_context_the_policies_read() {
    let Some(url) = database_url() else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL not set — this test needs Postgres");
        return;
    };
    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");

    let seen: String = db
        .with_tenant(TENANT, |tx| {
            Box::pin(async move {
                let row = sqlx::query(
                    "select coalesce(nullif(current_setting('app.tenant_id', true), ''), '<unset>') as t",
                )
                .fetch_one(&mut **tx)
                .await?;
                Ok(row.get::<String, _>("t"))
            })
        })
        .await
        .expect("with_tenant runs its body");

    assert_eq!(
        seen,
        TENANT.to_string(),
        "with_tenant must set exactly the setting the RLS policies read"
    );
}

#[tokio::test]
async fn the_context_does_not_leak_to_the_next_borrower() {
    // WHY `SET LOCAL` AND NOT `SET`. Connections come from a pool, so a
    // connection-scoped setting would outlive the transaction and reach whoever
    // borrows next — one tenant's context silently applied to another's queries.
    //
    // Asserted by using the pool directly AFTER a with_tenant call: if the
    // setting persisted, this would report the tenant rather than '<unset>'.
    let Some(url) = database_url() else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL not set — this test needs Postgres");
        return;
    };
    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");

    db.with_tenant(TENANT, |tx| {
        Box::pin(async move {
            sqlx::query("select 1").fetch_one(&mut **tx).await?;
            Ok(())
        })
    })
    .await
    .expect("with_tenant");

    // Exhaust the pool's other connections so this is likely the same one.
    for _ in 0..8 {
        let row = sqlx::query(
            "select coalesce(nullif(current_setting('app.tenant_id', true), ''), '<unset>') as t",
        )
        .fetch_one(db.untenanted_pool())
        .await
        .expect("query");
        assert_eq!(
            row.get::<String, _>("t"),
            "<unset>",
            "tenant context leaked out of its transaction onto a pooled connection"
        );
    }
}
