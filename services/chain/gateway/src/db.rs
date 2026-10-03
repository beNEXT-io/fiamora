//! THE SIDECAR'S DATABASE ACCESS, AND THE TENANT CONTEXT IT MUST SET.
//!
//! # `withTenant`, in Rust
//!
//! Every one of the seven chain tables has `ENABLE` **and** `FORCE` row level
//! security, with a policy comparing `tenant_id` against
//! `nullif(current_setting('app.tenant_id', true), '')::uuid`. `fiamora_chain`
//! is `NOBYPASSRLS`, deliberately — it is subject to those policies, not exempt
//! from them.
//!
//! So a query issued **without** the setting sees nothing and writes nothing:
//! `current_setting` returns empty, `nullif` makes it NULL, and `tenant_id =
//! NULL` is NULL, which is not TRUE. Every SELECT returns zero rows and every
//! INSERT fails its `WITH CHECK`.
//!
//! That is the substrate working. It also means the sidecar cannot simply open a
//! connection and query — it needs the same discipline `apps/web`'s `withTenant`
//! imposes, and this module is it.
//!
//! # `SET LOCAL`, and why not `SET`
//!
//! `SET LOCAL` is scoped to the transaction and reverts on commit or rollback.
//! Plain `SET` persists for the whole **connection**, and connections come from
//! a pool — so one tenant's context would leak into the next borrower's queries,
//! silently, and the leak would look like data appearing where it should not.
//! The app's own `withTenant` passes `true` to `set_config` for exactly this
//! reason; this is the same decision in the same shape.
//!
//! # What this module deliberately does not do
//!
//! It holds no key material and never will (C8). It writes chain-derived facts
//! and reads its own queue; the public halves of keys are data like any other.

use anyhow::{Context, Result};
use sqlx::postgres::{PgPool, PgPoolOptions};
use sqlx::{Postgres, Transaction};

/// The sidecar's pool, connecting as `fiamora_chain`.
///
/// NOT `fiamora_app`'s URL, and the separation is the point of C21: this process
/// holds chain keys, and handing it the app's credential would give it every
/// table in SPEC-0003. Its grants are exactly the chain tables — asserted by the
/// drift guard in `security-substrate.test.ts`, which reads
/// `information_schema` rather than trusting this sentence.
///
/// CLONE SHARES THE POOL (chain chore 1, R-9): a clone is another handle on
/// the same four connections and the same credential, not a second door —
/// which is what `serve`'s pulse needs to beat beside the lap.
#[derive(Clone)]
pub struct ChainDb {
    pool: PgPool,
}

impl ChainDb {
    /// THE ONE DOOR TO A DATABASE for every subcommand — ruling 35.
    ///
    /// `interpret-once` reached `CHAIN_DATABASE_URL` straight from the process
    /// environment without calling `Config::from_env()`, which is this service's
    /// only `.env` loader. It therefore ran in a shell that had sourced `.env`
    /// by hand and failed in a clean one, reporting the variable's absence
    /// rather than the omission that caused it.
    ///
    /// Taking a `&Config` is what makes the omission unrepresentable: the
    /// environment is loaded by the act of having one. `connect` remains for the
    /// tests, which build URLs directly and deliberately.
    pub async fn from_config(config: &crate::config::Config) -> Result<Self> {
        Self::connect(&config.database_url).await
    }

    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub async fn connect(url: &str) -> Result<Self> {
        let pool = PgPoolOptions::new()
            // Small on purpose. The sidecar is one process doing one thing at a
            // time; a large pool would only make a stuck transaction take longer
            // to notice.
            .max_connections(4)
            .connect(url)
            .await
            .context("could not connect as the chain service role — is CHAIN_DATABASE_URL set, and does fiamora_chain have a password? (see services/chain/README.md)")?;
        Ok(Self { pool })
    }

    /// Runs `body` inside a transaction with `app.tenant_id` set.
    ///
    /// THE ONLY WAY THIS SERVICE TOUCHES A TENANT-SCOPED TABLE. A bare
    /// `sqlx::query` against the pool would silently see nothing, which is the
    /// worst failure shape available: not an error, an empty result.
    ///
    /// The tenant id is bound as a parameter rather than formatted into the SQL.
    /// `set_config` takes it as a value, so there is no interpolation and
    /// nothing to escape — the same reason the app's version uses `set_config`
    /// rather than `SET LOCAL app.tenant_id = '…'`.
    pub async fn with_tenant<T, F>(&self, tenant_id: uuid::Uuid, body: F) -> Result<T>
    where
        F: for<'a> FnOnce(
            &'a mut Transaction<'static, Postgres>,
        ) -> std::pin::Pin<
            Box<dyn std::future::Future<Output = Result<T>> + Send + 'a>,
        >,
    {
        let mut tx = self.pool.begin().await.context("begin")?;

        // `true` is the local flag — scoped to this transaction, gone on commit.
        sqlx::query("select set_config('app.tenant_id', $1, true)")
            .bind(tenant_id.to_string())
            .execute(&mut *tx)
            .await
            .context("could not set tenant context")?;

        let out = body(&mut tx).await?;
        tx.commit().await.context("commit")?;
        Ok(out)
    }

    /// A TRANSACTION OVER THE UNTENANTED TABLES, and only those.
    ///
    /// Exists for one requirement, ruling 24's: the watcher's cursor must advance
    /// in the SAME transaction as the harvest rows it accounts for — the cursor
    /// commits with its harvest or neither does. Without that, "every event up to
    /// block N is consumed" is a hope, and ruling 23's halt (which accuses the
    /// watcher of an incomplete history) rests on it being a fact.
    ///
    /// `with_tenant` cannot serve: it pins a transaction to exactly one tenant,
    /// and a finalized block carries events for several. That is also why the two
    /// tables it writes carry no `tenant_id` — see migration 0036.
    ///
    /// NAMED TO BE OBVIOUS, like `untenanted_pool` beside it. Nothing
    /// tenant-scoped may be touched in here: no `app.tenant_id` is set, so an
    /// RLS-protected table would return nothing and report no error, which is the
    /// worst failure shape available.
    pub async fn untenanted_transaction<T, F>(&self, body: F) -> Result<T>
    where
        F: for<'a> FnOnce(
            &'a mut Transaction<'static, Postgres>,
        ) -> std::pin::Pin<
            Box<dyn std::future::Future<Output = Result<T>> + Send + 'a>,
        >,
    {
        let mut tx = self.pool.begin().await.context("begin")?;
        let out = body(&mut tx).await?;
        tx.commit().await.context("commit")?;
        Ok(out)
    }

    /// Escape hatch for queries against nothing tenant-scoped.
    ///
    /// Named so it is obvious at the call site, and used by nothing that touches
    /// the seven tables. A pool handle with an innocuous name is how a
    /// tenant-scoped query ends up outside its context.
    pub fn untenanted_pool(&self) -> &PgPool {
        &self.pool
    }
}
