#!/usr/bin/env bash
# Compare row counts and financial invariants between two databases (e.g. source vs restored copy).
# Usage: SOURCE_DATABASE_URL=… TARGET_DATABASE_URL=… scripts/db-verify.sh
set -euo pipefail
: "${SOURCE_DATABASE_URL:?}" "${TARGET_DATABASE_URL:?}"
q='SELECT (SELECT count(*) FROM users)||'"'"','"'"'||(SELECT count(*) FROM charging_sessions)||'"'"','"'"'||(SELECT count(*) FROM payments)||'"'"','"'"'||(SELECT count(*) FROM ledger_entries)||'"'"','"'"'||(SELECT count(*) FROM audit_events)||'"'"','"'"'||(SELECT coalesce(sum(amount_minor),0) FROM payments)||'"'"','"'"'||(SELECT coalesce(sum(balance_minor),0) FROM wallets)||'"'"','"'"'||(SELECT count(*) FROM energy_intervals)'
a=$(psql "$SOURCE_DATABASE_URL" -Atc "$q"); b=$(psql "$TARGET_DATABASE_URL" -Atc "$q")
echo "source  users,sessions,payments,ledger,audit,paid_minor,wallet_minor,intervals = $a"
echo "target  users,sessions,payments,ledger,audit,paid_minor,wallet_minor,intervals = $b"
[ "$a" = "$b" ] && echo "VERIFIED: restored copy matches" || { echo "MISMATCH"; exit 1; }
# RLS must still be enforced on the restored copy.
rls=$(psql "$TARGET_DATABASE_URL" -Atc "SELECT count(*) FROM pg_tables WHERE schemaname='public' AND rowsecurity")
echo "tables with row-level security: $rls"
[ "$rls" -gt 10 ] || { echo "RLS missing after restore"; exit 1; }
# The application role must keep its (restricted) privileges, otherwise every request fails.
priv=$(psql "$TARGET_DATABASE_URL" -Atc "SELECT has_table_privilege('tropos_app','charging_sessions','SELECT') AND NOT has_table_privilege('tropos_app','audit_events','DELETE') AND NOT has_table_privilege('tropos_app','auth_sessions','SELECT')")
[ "$priv" = "t" ] && echo "application role privileges intact" || { echo "application role privileges wrong after restore"; exit 1; }
