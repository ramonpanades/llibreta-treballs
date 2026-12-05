#!/usr/bin/env bash
# Executa l'esquema i les proves de seguretat en un PostgreSQL LOCAL (crea i esborra
# una base de dades temporal). La connexió es configura amb les variables habituals
# de PostgreSQL: PGHOST, PGPORT, PGUSER, PGPASSWORD.
#   Exemple:  PGHOST=localhost PGUSER=postgres ./tests/sql-local/executa.sh
# NO l'executis contra el projecte real de Supabase.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
TMPDB="proves_llibreta_$$"
psql -d postgres -q -c "create database $TMPDB"
trap 'psql -d postgres -q -c "drop database if exists $TMPDB" >/dev/null' EXIT
psql -d "$TMPDB" -q -v ON_ERROR_STOP=1 -f "$DIR/00_simula_supabase.sql"
PGOPTIONS="-c client_min_messages=warning" psql -d "$TMPDB" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/schema.sql" >/dev/null
echo "Esquema creat. Executant-lo una segona vegada (ha de ser idempotent)..."
PGOPTIONS="-c client_min_messages=warning" psql -d "$TMPDB" -q -v ON_ERROR_STOP=1 -f "$ROOT/supabase/schema.sql" >/dev/null
psql -d "$TMPDB" -q -v ON_ERROR_STOP=1 -f "$DIR/02_proves_seguretat.sql" 2>&1 | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR):  /\1: /'
