#!/usr/bin/env python3
"""
fiamora-schema.dbml generator — drizzle snapshot (v7, postgresql) -> DBML.

Source of truth: apps/web/drizzle/meta/<NNNN>_snapshot.json (as built).
Drizzle cannot express RLS, policies or grants; those are appended by hand to
the migration .sql files, so the security posture per table is carried here as
a hand-maintained ledger (SECURITY) read off the migrations' own statements
(grep of ENABLE/FORCE ROW LEVEL SECURITY, CREATE POLICY, GRANT, REVOKE).

Usage: gen_dbml.py <snapshot.json> <basis-label> > fiamora-schema.dbml
"""
import json, re, sys

snap_path, basis = sys.argv[1], sys.argv[2]
d = json.load(open(snap_path))
assert d["dialect"] == "postgresql" and d["version"] == "7", "unexpected snapshot shape"

# ---------------------------------------------------------------------------
# The security ledger — one entry per table, read off the migration SQL.
#   rls: 'E+F' (ENABLE + FORCE) | None
#   policies: [(name, 'roles/kind')]
#   app / chain: grant letters for fiamora_app / fiamora_chain (S I U D), or '—'
#   born: the migration that created the table as it stands
# ---------------------------------------------------------------------------
SECURITY = {
 "tenants":               dict(born="0000", rls="E+F (0001)", policies=["tenants_self_isolation", "tenants_platform_seat_read (0065): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat", "tenants_made_from_the_console (0066): AS RESTRICTIVE FOR INSERT TO fiamora_app WITH CHECK ((SELECT platform_seat_held()) OR (SELECT operator_invitation_admits(slug))) — P-3 at the database: the app makes a tenant through a live platform seat or an operator invitation being redeemed, and no third door"], app="S I U D (0001)", chain="—"),
 "users":                 dict(born="0000", rls="NONE — the only table in public with no row security (0023)", policies=[], app="S I (0001; UPDATE, DELETE revoked 0023)", chain="—"),
 "memberships":           dict(born="0000", rls="E+F (0001)", policies=["memberships_tenant_isolation (0001 → 0004 → 0006)", "memberships_self_read (0006)", "memberships_platform_seat_read (0065): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat"], app="S I U D (0001)", chain="—"),
 "marketplaces":          dict(born="0000", rls="E+F (0001)", policies=["marketplaces_tenant_isolation", "marketplaces_public_read (0005)", "marketplaces_platform_seat_read (0065): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat"], app="S I U D (0001)", chain="—"),
 "offerings":             dict(born="0000", rls="E+F (0001)", policies=["offerings_tenant_isolation", "offerings_participant_read (0019)"], app="S I U D (0001) — the mediator requirement's two columns frozen once published, and a published offering never back to draft, by trigger (0058)", chain="—"),
 "events":                dict(born="0000", rls="E+F (0001)", policies=["events_tenant_isolation", "events_platform_seat_read (0065): FOR SELECT TO fiamora_app USING (type = 'TenantCreated' AND (SELECT platform_seat_held())) — the console reads who made an operator, and nothing else"], app="S I (0001) — append-only by grant", chain="—"),
 "rulesets":              dict(born="0000", rls="E+F (0001)", policies=["rulesets_tenant_isolation"], app="S I (0001; UPDATE, DELETE revoked 0061), and U of status alone (0061) — archive and unarchive (R-31): never the version, the definition or the label", chain="—"),
 "legal_entities":        dict(born="0007", rls="E+F (0007)", policies=["legal_entities_tenant_isolation", "legal_entities_platform_seat_read (0066): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat — the issuer's name beside an asset"], app="S I U D (0007)", chain="—"),
 "assets":                dict(born="0007", rls="E+F (0007)", policies=["assets_tenant_isolation", "assets_participant_read (0019)", "assets_platform_seat_read (0065): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat"], app="S I U D (0007)", chain="—"),
 "invitations":           dict(born="0016", rls="E+F (0016)", policies=["invitations_tenant_isolation", "invitations_token_read (0016)"], app="S I U D (0016)", chain="—"),
 "participations":        dict(born="0016", rls="E+F (0016)", policies=["participations_tenant_isolation", "participations_self_read (0016)"], app="S I U D (0016)", chain="—"),
 "kyc_cases":             dict(born="0017", rls="E+F (0017)", policies=["kyc_cases_tenant_isolation", "kyc_cases_provider_ref_read (0017)", "kyc_cases_self_read (0017)"], app="S I U (0017)", chain="—"),
 "verdicts":              dict(born="0017", rls="E+F (0017)", policies=["verdicts_tenant_isolation"], app="S I (0017) — append-only by grant", chain="— (C21: the sidecar holds zero access; 0040's FK is an oracle across that wall)"),
 "orders":                dict(born="0020", rls="E+F (0020)", policies=["orders_tenant_isolation", "orders_participant_read (0021)"], app="S I U (0020) — `returned` written beside a person's refusal's posting (0058)", chain="—"),
 "ledger_accounts":       dict(born="0020", rls="E+F (0020)", policies=["ledger_accounts_tenant_isolation"], app="S I (0020)", chain="—"),
 "ledger_entries":        dict(born="0020", rls="E+F (0020)", policies=["ledger_entries_tenant_isolation"], app="S I (0020) — append-only by grant", chain="—"),
 "referrals":             dict(born="0058", rls="E+F (0058)", policies=["referrals_tenant_isolation"], app="S I (0058) — append-only by grant: what the requirement said at acceptance", chain="— (R-16: the gateway reads no table of the desk's)"),
 "decisions":             dict(born="0058", rls="E+F (0058)", policies=["decisions_tenant_isolation"], app="S I (0058) — append-only by grant; one per settlement; names no job (addendum 2); its verdict's letter and its seat's person ride its keys (addendum 3)", chain="— (R-16)"),
 "holds":                 dict(born="0058", rls="E+F (0058)", policies=["holds_tenant_isolation"], app="S I (0058) — append-only by grant: a renewal is a new row", chain="— (R-16)"),
 "exceptions":            dict(born="0059", rls="E+F (0059)", policies=["exceptions_tenant_isolation"], app="S I (0059) — append-only by grant, and never UPDATEd by any role, the owner included, by trigger (W2 addendum 1, ruling 1): a change of status is a new row; the owner's DELETE kept for the sweeps", chain="— (the gateway reads no table of the desk's)"),
 "attestations":          dict(born="0059", rls="E+F (0059)", policies=["attestations_tenant_isolation"], app="S I (0059) — append-only by grant, and never UPDATEd by any role, by trigger (ruling 1): a new attestation never edits an old one; the owner's DELETE kept for the sweeps", chain="— (the gateway reads no table of the desk's)"),
 "seat_invitations":      dict(born="0060", rls="E+F (0060)", policies=["seat_invitations_tenant_isolation", "seat_invitations_token_read (0060): FOR SELECT TO fiamora_app USING (token_hash = app.invitation_token_hash) — the redeem's one row, before a tenant is bound (0016's shape)"], app="S I (0060), and U of the life's columns alone — state, accepted_at, accepted_by, seat_id, withdrawn_by, withdrawn_at, withdrawn_reason (W3 §4.4): never the address, the asset, the role or the token's hash", chain="— (the gateway reads no table of the desk's)"),
 "seats":                 dict(born="0056", rls="E+F (0056)", policies=["seats_tenant_isolation: FOR ALL TO fiamora_app", "seats_self_read (0056): FOR SELECT TO fiamora_app USING (user_id = app.user_id) — a person's own seats, before a tenant is bound", "seats_platform_seat_read (0065): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat"], app="S I U (0056) — no DELETE: revocation is an UPDATE, the row stays", chain="— (C21: the sidecar holds zero access)"),
 "platform_seats":        dict(born="0065", rls="E+F (0065)", policies=["platform_seats_self_read (0065): FOR SELECT TO fiamora_app USING (user_id = app.user_id) — a person's own seats, before a tenant is bound", "platform_seats_console_read (0065): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held()))", "platform_seats_console_grant (0065): FOR INSERT TO fiamora_app WITH CHECK ((SELECT platform_seat_held()) AND granted_by = app.user_id AND granted_at = now() AND revoked_at IS NULL) — granted by the session's person, now, born live", "platform_seats_console_revoke (0065): FOR UPDATE TO fiamora_app USING ((SELECT platform_seat_held()) AND revoked_at IS NULL) WITH CHECK ((SELECT platform_seat_held()) AND revoked_by = app.user_id AND revoked_at = now()) — a live seat alone, revoked by the session's person, now; a revocation never rewritten"], app="S I (0065), and U of the revocation's three columns alone — revoked_at, revoked_by, revoke_note: never the person, the granter or the note; no DELETE. The console predicate is platform_seat_held(), SECURITY DEFINER, search_path '', EXECUTE to fiamora_app alone (0065)", chain="— (the gateway reads no person's power)"),
 "operator_invitations":  dict(born="0066", rls="E+F (0066)", policies=["operator_invitations_console_read (0066): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held()))", "operator_invitations_console_issue (0066): FOR INSERT TO fiamora_app WITH CHECK ((SELECT platform_seat_held()) AND invited_by = app.user_id AND invited_at = now() AND state = 'pending') — issued by the session's person, now, pending", "operator_invitations_console_withdraw (0066): FOR UPDATE TO fiamora_app USING ((SELECT platform_seat_held()) AND state = 'pending') WITH CHECK ((SELECT platform_seat_held()) AND state = 'withdrawn' AND withdrawn_by = app.user_id AND withdrawn_at = now()) — a pending row ended by the session's person, now", "operator_invitations_token_read (0066): FOR SELECT TO fiamora_app USING (token_hash = app.invitation_token_hash) — the redeem's one row, before any tenant exists (0016's and 0060's GUC)", "operator_invitations_redeem (0066): FOR UPDATE TO fiamora_app USING (token_hash = app.invitation_token_hash AND state = 'pending') WITH CHECK (token_hash = app.invitation_token_hash AND id = app.operator_invitation AND state = 'accepted' AND accepted_at = now() AND accepted_by = the user of owner_email AND accepted_tenant_id = app.tenant_id) — the invitee's one write, its WITH CHECK carrying its own door (the review pass: the UPDATE policies' USINGs and WITH CHECKs are OR'd apart)"], app="S I (0066), and U of the life's columns alone — state, accepted_at, accepted_by, accepted_tenant_id, withdrawn_by, withdrawn_at, withdraw_note: never the name, the slug, the address or the token's hash; no DELETE. The invitation door is operator_invitation_admits(slug) — pending, in date, its id and its token's hash, its slug, and its issuer still seated — and the redeem asks operator_invitation_issuer_seated() first, by the token's hash alone (addendum 1, C); each SECURITY DEFINER, search_path '', EXECUTE to fiamora_app alone (0066)", chain="— (the gateway reads no invitation)"),
 "asset_policies":        dict(born="0064", rls="E+F (0064)", policies=["asset_policies_tenant_isolation"], app="S I (0064) — append-only by grant: every version kept, none edited (I-16); the current policy the highest version; v1 for every asset written by 0064", chain="— (the gateway reads no table of the desk's)"),
 "chain_jobs":            dict(born="0026 (+0027 +0029 +0030 +0032 +0041 +0044)", rls="E+F (0026)", policies=["chain_jobs_tenant_isolation", "chain_jobs_service_drain (0029): FOR SELECT TO fiamora_chain USING (true) — a queue must be visible to its drain", "chain_jobs_platform_seat_read (0065): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat"], app="S (0026) I (0027) — the outbox: INSERT only", chain="S I U (0026)"),
 "chain_assets":          dict(born="0026 (+0031 +0035)", rls="E+F (0026)", policies=["chain_assets_tenant_isolation", "chain_assets_service_discovery (0037): FOR SELECT TO fiamora_chain USING (true)", "chain_assets_platform_seat_read (0065): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat"], app="S (0026)", chain="S I U (0026)"),
 "chain_issuer_accounts": dict(born="0026", rls="E+F (0026)", policies=["chain_issuer_accounts_tenant_isolation", "chain_issuer_accounts_platform_seat_read (0066): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat — custody"], app="S (0026)", chain="S I U (0026)"),
 "chain_investor_accounts": dict(born="0026", rls="E+F (0026)", policies=["chain_investor_accounts_tenant_isolation", "chain_investor_accounts_platform_seat_read (0066): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat — custody"], app="S (0026)", chain="S I U (0026)"),
 "chain_settlements":     dict(born="0026 (+0040 +0042)", rls="E+F (0026)", policies=["chain_settlements_tenant_isolation", "chain_settlements_service_discovery (0037): FOR SELECT TO fiamora_chain USING (true) — tier 1, ours by reference", "chain_settlements_platform_seat_read (0067): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat — a settlement names its asset, so the jobs page names it"], app="S (0026)", chain="S I U (0026)"),
 "chain_settlement_legs": dict(born="0026 (+0039)", rls="E+F (0026)", policies=["chain_settlement_legs_tenant_isolation"], app="S (0026)", chain="S I U (0026)"),
 "chain_holdings_events": dict(born="0026 (+0038 +0054)", rls="E+F (0026)", policies=["chain_holdings_events_tenant_isolation"], app="S (0026)", chain="S I (0026) — append-only by grant; the watcher is the only writer (C23)"),
 "chain_evidence":        dict(born="0028", rls="E+F (0028)", policies=["chain_evidence_tenant_isolation", "chain_evidence_service_discovery (0037): FOR SELECT TO fiamora_chain USING (true) — where a backfill starts"], app="S (0028)", chain="S I (0028) — append-only by grant"),
 "chain_asset_seats":     dict(born="0031", rls="E+F (0031)", policies=["chain_asset_seats_tenant_isolation", "chain_asset_seats_service_discovery (0037): FOR SELECT TO fiamora_chain USING (true)", "chain_asset_seats_platform_seat_read (0066): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat — custody: the platform's seat on each asset"], app="S (0031)", chain="S I U (0031)"),
 "chain_service_status":  dict(born="0031", rls="E+F (0031) — UNTENANTED, role-scoped policies", policies=["chain_service_status_app_read: FOR SELECT TO fiamora_app USING (true)", "chain_service_status_service_write: FOR ALL TO fiamora_chain"], app="S (0031)", chain="S I U (0031)"),
 "chain_account_states":  dict(born="0034", rls="E+F (0034)", policies=["chain_account_states_tenant_isolation"], app="NOTHING — not even SELECT (0034): the prover's private state", chain="S I U (0034)"),
 "chain_events":          dict(born="0036", rls="E+F (0036) — UNTENANTED, role-scoped policies (the harvest is what the chain SAID)", policies=["chain_events_service_write: FOR ALL TO fiamora_chain USING (true)", "chain_events_app_read: FOR SELECT TO fiamora_app USING (true)"], app="S (0036)", chain="S I (0036) — append-only by grant"),
 "chain_mediation_hands": dict(born="0063", rls="E+F (0063)", policies=["chain_mediation_hands_tenant_isolation", "chain_mediation_hands_platform_seat_read (0066): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat — whether a person's decision stands, for the jobs page"], app="S I (0063) — append-only by grant: a laid hand is never revised; 0027's sibling, the desk telling the engine a fact", chain="S (0063) — the interpreter reads whether a hand stands, and yields (ruling 9.3)"),
 "chain_job_acts":        dict(born="0069 (key on chain_jobs: 0068)", rls="E+F (0069)", policies=["chain_job_acts_tenant_isolation: FOR SELECT TO fiamora_app — the house's tenant policy, SELECT because SELECT is all the app holds", "chain_job_acts_platform_seat_read (0069): FOR SELECT TO fiamora_app USING ((SELECT platform_seat_held())) — the console's read, admitted by a live platform seat — a retired or retried job reads by its act"], app="S (0069) — written by the two definer doors alone, platform_retry_job and platform_retire_job; never by grant", chain="NOTHING (0069) — the gateway never reads an act"),
 "chain_watcher_cursor":  dict(born="0036 (+0038)", rls="E+F (0036) — UNTENANTED", policies=["chain_watcher_cursor_service_write: FOR ALL TO fiamora_chain", "chain_watcher_cursor_app_read_interpreter: FOR SELECT TO fiamora_app USING (id = 'interpreter') (0057)"], app="S — the interpreter's row alone (0057); the watcher's stays the service's", chain="S I U (0036)"),
}

def q(s):  # DBML single-quoted string escape
    return s.replace("\\", "\\\\").replace("'", "\\'")

def dbml_type(t):
    t = t.strip()
    if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*(\([0-9, ]*\))?(\[\])?", t):
        return t
    return '"' + t + '"'

def default_setting(v):
    if isinstance(v, bool):
        return "default: " + ("true" if v else "false")
    if isinstance(v, (int, float)):
        return f"default: {v}"
    s = str(v)
    m = re.fullmatch(r"'(.*)'", s)
    if m and "::" not in s:
        return f"default: '{q(m.group(1))}'"
    return "default: `" + s.replace("`", "'") + "`"

tables = d["tables"]
order = sorted(tables, key=lambda k: (0 if not tables[k]["name"].startswith("chain_") else 1, tables[k]["name"]))

out = []
w = out.append
w("// fiamora-schema.dbml — GENERATED from the drizzle snapshot; do not edit by hand.")
w(f"// Basis: {basis}")
w(f"// Snapshot id {d['id']} (prev {d['prevId']}); drizzle snapshot v{d['version']}, {d['dialect']}.")
w("// Generator: gen_dbml.py (snapshot → tables, columns, keys, indexes, FKs; CHECKs, RLS, policies and grants as notes).")
w("// RLS / policies / grants are not in the snapshot (drizzle cannot express them); they are read off the migration SQL.")
w("")
w("Project fiamora {")
w("  database_type: 'PostgreSQL'")
w("  Note: '''")
w(f"  Fiamora schema as built — {basis}.")
w(f"  {len(tables)} tables. Two runtime roles: fiamora_app (the web app: domain tables under RLS; INSERT-only on chain_jobs) and fiamora_chain (the sidecar: exactly the chain tables). Neither role may DELETE from any chain table.")
w("  Every tenant-scoped table is ENABLE + FORCE ROW LEVEL SECURITY with a tenant_isolation policy keyed on current_setting('app.tenant_id'); a FORCE-RLS table read without a tenant context returns zero rows and no error.")
w("  Untenanted by design: chain_service_status (0031), chain_events and chain_watcher_cursor (0036) — role-scoped policies instead. Unsecured by design: users (0023) — the only table in public with no row security.")
w("  Append-only by grant (SELECT, INSERT only): events, verdicts, ledger_entries, chain_evidence, chain_holdings_events, chain_events.")
w("  '''")
w("}")
w("")

refs = []
for key in order:
    t = tables[key]
    name = t["name"]
    sec = SECURITY.get(name, {})
    cpk = set()
    for v in t["compositePrimaryKeys"].values():
        cpk.update(v["columns"])
    uniq_single = {v["columns"][0] for v in t["uniqueConstraints"].values() if len(v["columns"]) == 1}
    w(f"Table {name} {{")
    for c in t["columns"].values():
        settings = []
        if c.get("primaryKey"):
            settings.append("pk")
        elif c["name"] in cpk:
            pass  # composite pk emitted in Indexes
        if c.get("notNull") and not c.get("primaryKey"):
            settings.append("not null")
        if c["name"] in uniq_single:
            settings.append("unique")
        if "default" in c:
            settings.append(default_setting(c["default"]))
        s = f" [{', '.join(settings)}]" if settings else ""
        w(f"  {c['name']} {dbml_type(c['type'])}{s}")
    # indexes: composite pk, composite uniques, indexes
    idx_lines = []
    for n, v in t["compositePrimaryKeys"].items():
        idx_lines.append(f"    ({', '.join(v['columns'])}) [pk, name: '{n}']")
    for n, v in t["uniqueConstraints"].items():
        if len(v["columns"]) > 1:
            idx_lines.append(f"    ({', '.join(v['columns'])}) [unique, name: '{n}']")
    for n, v in t["indexes"].items():
        cols = []
        for c in v["columns"]:
            cols.append("`" + c["expression"] + "`" if c["isExpression"] else c["expression"])
        settings = []
        if v.get("isUnique"):
            settings.append("unique")
        settings.append(f"name: '{n}'")
        if v.get("where"):
            settings.append(f"note: 'WHERE {q(v['where'])}'")
        colspec = cols[0] if len(cols) == 1 else "(" + ", ".join(cols) + ")"
        idx_lines.append(f"    {colspec} [{', '.join(settings)}]")
    if idx_lines:
        w("")
        w("  Indexes {")
        out.extend(idx_lines)
        w("  }")
    # note: born, checks, security
    w("")
    w("  Note: '''")
    if sec:
        w(f"  Created: migration {sec['born']}.")
    if t["checkConstraints"]:
        w("  CHECK constraints:")
        for n, v in t["checkConstraints"].items():
            w(f"    - {n}: {v['value']}")
    if sec:
        w(f"  RLS: {sec['rls']}.")
        if sec["policies"]:
            w("  Policies: " + "; ".join(sec["policies"]) + ".")
        w(f"  Grants — fiamora_app: {sec['app']}; fiamora_chain: {sec['chain']}.")
    w("  '''")
    w("}")
    w("")
    for n, fk in t["foreignKeys"].items():
        a = f"{fk['tableFrom']}.({', '.join(fk['columnsFrom'])})" if len(fk["columnsFrom"]) > 1 else f"{fk['tableFrom']}.{fk['columnsFrom'][0]}"
        b = f"{fk['tableTo']}.({', '.join(fk['columnsTo'])})" if len(fk["columnsTo"]) > 1 else f"{fk['tableTo']}.{fk['columnsTo'][0]}"
        acts = []
        if fk.get("onDelete") and fk["onDelete"] != "no action":
            acts.append(f"delete: {fk['onDelete']}")
        if fk.get("onUpdate") and fk["onUpdate"] != "no action":
            acts.append(f"update: {fk['onUpdate']}")
        refs.append(f"Ref {n}: {a} > {b}" + (f" [{', '.join(acts)}]" if acts else ""))

w("// ---- foreign keys (composite where the target is (tenant_id, id): same-tenant by key, ADR-0015) ----")
out.extend(refs)
# NO TRAILING NEWLINE, deliberately (P11). The parity guard strips at most one
# trailing newline from each side before diffing; emitting none here means a
# committed copy and a fresh run agree byte for byte, and a tool that appends
# one byte to either side (as `gh --json body` does) still agrees.
sys.stdout.write("\n".join(out))
