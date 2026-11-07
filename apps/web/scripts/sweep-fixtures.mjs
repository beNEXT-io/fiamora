/**
 * The one cleanup both smoke scripts use.
 *
 * They had a copy each, and the copies rotted in OPPOSITE halves — which is
 * what makes this an extraction rather than tidying:
 *
 *   smoke.mjs         deleted a fixed list of four addresses, so SPEC-0003's
 *                     per-run investor was never swept (eight leaked, #55), but
 *                     it did gain a check that the sweep worked.
 *   smoke-webkit.mjs  matched on a pattern and never leaked, but logged
 *                     "cleaned up after itself" with nothing verifying it — the
 *                     exact claim #55 had to stop trusting in its sibling.
 *
 * Each held the half the other was missing, and neither could be fixed by
 * copying the other. So the guarded thing is the helper now, and one mutation
 * test covers both callers (CLAUDE.md workflow rule 9).
 *
 * TWO PATTERNS, DELIBERATELY. `deleteEmailLike` is narrow — exactly what a run
 * creates. `checkEmailLike` is BROADER, and must stay broader: a check written
 * with the same predicate as its delete can only ever catch a failed DELETE,
 * never a too-narrow one, which is precisely the failure that happened (rule 3,
 * *plant outside what the fix repairs*).
 *
 * WHY CHECKING USERS AND TENANTS IS COMPLETE, rather than a table list somebody
 * has to remember to extend: every `tenant_id` column in this database has a
 * foreign key to `tenants`, asserted directly in `security-substrate.test.ts`
 * ("gives every tenant_id a foreign key to tenants"). A child row therefore
 * cannot outlive its tenant — the delete would have failed. So if no tenant and
 * no user survives, nothing of ours does. The previous per-table checks were a
 * list that a new table joins only if someone remembers; this is a property.
 */

/**
 * THE TABLES A RUN'S TENANTS ARE SWEPT FROM, children first — exported so the
 * catalogue can be asked whether it agrees (`sweep-fixtures.test.mjs`).
 *
 * FK order. `participations` names an invitation and an invitation names a
 * marketplace, both by composite same-tenant keys, so venues cannot go first.
 * Tables absent from a given script's flow simply delete nothing. SPEC-0003
 * step 5 put THREE tables in front of the rest, and getting that order wrong is
 * not a quiet failure — it is a loud one wearing someone else's clothes.
 * `orders` references `offerings`, `participations` AND `verdicts`, so leaving
 * it out made the delete of all three fail, the sweep abort, and the NEXT run
 * report "compiling a ruleset redirected to ruleset_exists" — a message about
 * rulesets, caused by orders, three tables away. Children first, always.
 *
 * CHAIN TABLES FIRST (PR 7a). An accepted order now raises chain work, so
 * `smoke` — which invests — writes `chain_jobs` where it never used to. This
 * sweep learned about them the way the paragraph above describes: the delete
 * of `tenants` failed on `chain_jobs_tenant_id_tenants_id_fk`, the sweep aborted
 * mid-way, and the report said "swept 58, and then the sweep itself errored" —
 * a message about tenants, caused by a table three steps away.
 *
 * AND THE THIRD TIME, CAUGHT BY THE CATALOGUE RATHER THAN BY A RUN (SPEC-0005
 * W1's review): every accepted order writes a `referrals` row since W1 commit
 * 4, and `referrals` names its order — so the delete of `orders` would have
 * failed on `referrals_tenant_order_fk` at the first `pnpm chain`. The list was
 * a mirror somebody had to remember to extend (rule 15); the test now reads
 * every `tenant_id` column and every foreign key from the live catalogue and
 * holds this list to both.
 */
export const SWEPT_TABLES = [
  // THE AUDITOR'S ROWS FIRST (W2): an exception names a settlement, an asset
  // and a seat; an attestation an asset and a seat. Never UPDATEd by anyone,
  // and deleted here by the owner — a sweep resets a world; it does not edit
  // history (W2 addendum 1, ruling 1).
  "exceptions", "attestations",
  // THE DESK'S ROWS (W1): a decision and a hold name a settlement, a seat and
  // a verdict. A PERSON'S HAND beside them (chain chore 4, 0063): it names a
  // settlement, a seat and a verdict too, and outlives nothing it names.
  "decisions", "holds", "chain_mediation_hands",
  "chain_evidence", "chain_asset_seats", "chain_holdings_events",
  // JOBS BEFORE SETTLEMENTS — reversed by ruling 38's `chain_jobs.settlement_id`
  // FK. The old order deletes a settlement a job still names, and the sweep
  // aborts exactly as it did on `chain_jobs_tenant_id_tenants_id_fk`. AN ACT
  // BEFORE THE JOBS IT NAMES (chain chore 5, 0069): a platform seat's retry or
  // retirement names its job and the job a retry made.
  "chain_settlement_legs", "chain_job_acts", "chain_jobs", "chain_settlements",
  "chain_investor_accounts", "chain_issuer_accounts", "chain_account_states", "chain_assets",
  // A REFERRAL BEFORE ITS ORDER AND ITS OFFERING (W1).
  "ledger_entries", "ledger_accounts", "referrals", "orders",
  "events", "verdicts", "kyc_cases", "participations", "invitations",
  // A SEAT INVITATION BEFORE THE SEAT IT BECAME AND ITS ASSET (W3, 0060); A
  // SEAT BEFORE ITS ASSET. A DUTIES POLICY BEFORE ITS ASSET (W4, 0064): every
  // version, by the owner — a sweep resets a world; it does not edit history.
  "offerings", "seat_invitations", "seats", "asset_policies", "assets", "legal_entities", "rulesets", "marketplaces",
];

/**
 * A leftover count's words where its column's name cannot say it — Postgres
 * cuts an identifier at 63 bytes, so the sentence lives here, not in the alias.
 */
const LEFT_WORDS = {
  foreign_platform_seats: "platform seats held by another person, granted or revoked by a run's person",
  foreign_operator_invitations: "operator invitations issued or withdrawn by a run's person",
};

/**
 * @param {object} options
 * @param {string|undefined} options.url          MIGRATION_DATABASE_URL; absent → skip
 * @param {string} options.deleteEmailLike        narrow: what a run creates
 * @param {string} options.checkEmailLike         BROADER than the delete
 * @param {string} options.checkLabelLike         tenant name/slug prefix
 * @param {(message: string) => void} options.log
 * @returns {Promise<boolean>} true when nothing was left behind
 */
export async function sweepFixtures({ url, deleteEmailLike, checkEmailLike, checkLabelLike, log }) {
  if (!url) {
    log("(sweep skipped: no MIGRATION_DATABASE_URL)");
    return true;
  }

  const { Client } = await import("pg");
  const client = new Client({ connectionString: url });
  let swept = 0;

  /*
   * CONNECTING IS THE ONLY THING THAT MAY FAIL QUIETLY, and it is outside the
   * try for exactly that reason.
   *
   * The distinction is real — an unreachable database is the harness having a
   * bad day, and failing a run for it would make the suite flaky about
   * something that is not under test. What was wrong was where the line sat.
   * Everything below this point is a QUERY, and a query that fails is the
   * database refusing something this script asked for.
   *
   * Structural rather than by error code: nothing here inspects a SQLSTATE to
   * decide what kind of failure it just had, because that is a second thing to
   * get subtly wrong and it would be wrong silently.
   */
  try {
    await client.connect();
  } catch (error) {
    console.warn(`  (sweep skipped: ${error instanceof Error ? error.message : error})`);
    await client.end().catch(() => {});
    return true;
  }

  try {
    const mine = `select id from users where email like $1`;

    // Captured BEFORE the memberships go, and by id rather than by a name or
    // slug prefix. The two scripts had guessed differently here — one matched
    // `slug like 'smoke%'`, the other `name like 'webkit-%'` — and a guess that
    // has to agree with whatever slug a run's operator was made with (by the
    // console's form since R1a, by sign-in before it) is a third thing to keep
    // in step. An id cannot drift.
    const { rows: owned } = await client.query(
      `select distinct tenant_id from memberships where user_id in (${mine})`,
      [deleteEmailLike],
    );
    const tenantIds = owned.map((r) => r.tenant_id);

    const run = async (sql, params) => {
      const result = await client.query(sql, params);
      swept += result.rowCount ?? 0;
    };

    // FK order, children first (`SWEPT_TABLES`): a sweep that does not know
    // about a table is a sweep that blocks every run after it.
    for (const table of SWEPT_TABLES) {
      await run(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenantIds]);
    }
    // AN OPERATOR INVITATION BEFORE THE TENANT IT BECAME AND THE PEOPLE IT
    // NAMES (R1c, 0066): no tenant column — it names a tenant only once
    // accepted (`accepted_tenant_id`), and three people besides its owner's
    // address (who issued, withdrew or accepted it). DELETED BY ITS OWNER'S
    // ADDRESS ALONE — the seats' doctrine (stop 6), ruled for invitations too
    // (addendum 1, H; the reading's F9): one owned by another address that a
    // run's person issued or withdrew is a run's staff inviting a real
    // address, a fault in the run. It is never deleted; the check below counts
    // it by name, and the people it names are spared with it.
    await run(`delete from operator_invitations where owner_email like $1`, [deleteEmailLike]);
    await run(`delete from memberships where user_id in (${mine})`, [deleteEmailLike]);
    // Only tenants nobody else still belongs to.
    await run(
      `delete from tenants
        where id = any($1::uuid[]) and id not in (select tenant_id from memberships)`,
      [tenantIds],
    );
    // A PLATFORM SEAT BEFORE ITS PERSON (R1a, 0065) — AND BY ITS HOLDER ALONE
    // (R1c, stop 6). A seat names a user three ways: its person, its granter,
    // its revoker. Until R1c this deleted a seat whose granter or revoker was a
    // run's person even when its holder was not, which is a real person's seat
    // gone because a run once touched it. Now a seat held by someone else is
    // never deleted: if a run's person granted or revoked it, that is a fault
    // in the run, not in the sweep. The check below counts it and the run is
    // red. The person it names stays with it (their row is spared below), so
    // the users delete cannot abort on the seat's foreign key and hide the
    // finding behind an error about users.
    await run(`delete from platform_seats where user_id in (${mine})`, [deleteEmailLike]);
    await run(
      `delete from users u
        where u.email like $1
          and not exists (select 1 from platform_seats p where p.granted_by = u.id or p.revoked_by = u.id)
          and not exists (
            select 1 from operator_invitations i
             where i.invited_by = u.id or i.withdrawn_by = u.id or i.accepted_by = u.id
          )`,
      [deleteEmailLike],
    );

    const { rows } = await client.query(
      `select
         (select count(*) from users where email like $1)::int as users,
         (select count(*) from tenants
           where name like $2 or slug like $2)::int as tenants,
         (select count(*) from platform_seats p join users u on u.id = p.user_id
           where u.email like $1)::int as platform_seats,
         (select count(*) from platform_seats p
           where p.granted_by in (select id from users where email like $1)
              or p.revoked_by in (select id from users where email like $1))::int as foreign_platform_seats,
         (select count(*) from operator_invitations
           where owner_email like $1 or name like $2 or slug like $2)::int as operator_invitations,
         (select count(*) from operator_invitations i
           where i.invited_by in (select id from users where email like $1)
              or i.withdrawn_by in (select id from users where email like $1))::int as foreign_operator_invitations`,
      [checkEmailLike, checkLabelLike],
    );
    const left = Object.entries(rows[0]).filter(([, n]) => n > 0);

    if (left.length > 0) {
      // A log line that COUNTS, replacing one that only claimed. "cleaned up
      // after itself" printed whether or not it was true in both scripts, which
      // is exactly how the leak survived: the only evidence was the script
      // agreeing with itself.
      console.error(
        `\n✗ FIXTURE SWEEP FAILED: swept ${swept}, but ${left
          .map(([t, n]) => `${n} ${LEFT_WORDS[t] ?? t}`)
          .join(", ")} remain\n`,
      );
      process.exitCode = 1;
      return false;
    }

    log(`swept ${swept}, 0 remain`);
    return true;
  } catch (error) {
    /*
     * A QUERY FAILED, SO THE SWEEP FAILED. It used to return `true` here.
     *
     * That comment claimed a leak "is handled above, before this can swallow
     * it" — and it is not, because the leak check lives INSIDE this try. A
     * DELETE blocked by a foreign key threw before the count ever ran, this
     * catch reported success, and `smoke` printed its green banner with rows
     * still in the database.
     *
     * It is not hypothetical: #71 walked this path. `orders` was added to the
     * schema and not to the delete order, all three of its parents failed to
     * delete, the sweep aborted here, and the NEXT run reported a problem about
     * rulesets — three tables from the cause. The ordering was fixed; this was
     * not, so every green run before now carried an asterisk.
     */
    console.error(
      `\n✗ FIXTURE SWEEP FAILED: swept ${swept}, and then the sweep itself errored: ${
        error instanceof Error ? error.message : error
      }\n`,
    );
    process.exitCode = 1;
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}
