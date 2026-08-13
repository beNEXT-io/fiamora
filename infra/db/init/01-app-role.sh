#!/bin/bash
# Local development only. Runs once, on first boot of an empty postgres volume.
#
# Creates the runtime role and gives it a password. The migration (0001) also
# creates this role, but deliberately without a password — migrations run in
# every environment including production, and a credential in migration history
# is a committed secret (iron rule 6). Password assignment is therefore
# environment setup: this script locally, an ALTER ROLE step in CI, a secrets
# manager when deployed.
#
# APP_DB_PASSWORD is supplied by docker-compose.yml and is local-only, in the
# same class as POSTGRES_PASSWORD next to it. It is not a real credential.
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
	DO \$\$
	BEGIN
	  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fiamora_app') THEN
	    CREATE ROLE fiamora_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT
	      PASSWORD '${APP_DB_PASSWORD}';
	  ELSE
	    ALTER ROLE fiamora_app PASSWORD '${APP_DB_PASSWORD}';
	  END IF;
	END
	\$\$;
EOSQL
