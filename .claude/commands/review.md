Review the current diff (git diff main...HEAD) against Fiamora's iron rules
before a PR is raised.

Check, in order: (1) money handled as bigint minor units + currency — flag any
float or string arithmetic on amounts; (2) tenant scoping — every new query on
tenant-scoped tables goes through withTenant, no raw db access from handlers;
(3) module boundaries — imports only via module index.ts, no cross-module
table access; (4) events append-only — no UPDATE/DELETE on events or verdicts;
(5) every investor-facing gate calls compliance.evaluate and persists the
verdict; (6) no secrets or real keys in code, config, or tests; (7) tests
exist for money-path changes and they assert failure cases, not just happy
paths. Report findings with file:line, severity, and a suggested fix. Then
STOP — do not auto-fix without confirmation.
