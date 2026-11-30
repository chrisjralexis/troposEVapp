#!/bin/sh
# Local PostgreSQL stand-in only: create a NON-superuser owner for the Tropos database, because
# superusers bypass row-level security. Managed PostgreSQL: do the same with the provider's admin role.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE tropos_owner LOGIN PASSWORD '${TROPOS_DB_PASSWORD}' NOSUPERUSER CREATEROLE NOBYPASSRLS;
CREATE DATABASE tropos OWNER tropos_owner;
SQL
