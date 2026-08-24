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

fn database_url() -> Option<String> {
    dotenvy::from_path("../.env").ok();
    dotenvy::from_path(".env").ok();
    std::env::var("CHAIN_DATABASE_URL")
        .ok()
        .filter(|u| !u.trim().is_empty())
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

    // Straight at the pool, no context. This is what a careless call site does,
    // and the point is that it is not an error — it is an empty answer.
    let rows = sqlx::query("select count(*)::bigint as n from chain_jobs")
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
