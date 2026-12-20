#!/usr/bin/env bash
# Usage: bash psql-query.sh "<sql>"
# Runs a SQL query against the broker's aeos-storage-dev postgres.
# The broker's postgres is not always co-located with the broker (CI uses an
# FQDN into aeos-system; devspace uses a bare name in the broker's namespace),
# so pick the aeos-storage-dev whose DB actually holds the broker schema.
set -eu
NS=""
for candidate in aeos-system default; do
  kubectl -n "$candidate" get deployment aeos-storage-dev >/dev/null 2>&1 || continue
  [ -z "$NS" ] && NS="$candidate"
  PW=$(kubectl -n "$candidate" get secret aeos-storage-dev-password \
    -o jsonpath='{.data.password}' 2>/dev/null | base64 -d)
  [ -n "$PW" ] || continue
  HAS=$(kubectl exec -n "$candidate" deployment/aeos-storage-dev -- \
    env "PGPASSWORD=$PW" sh -c \
    "psql -U postgres -d aeos -t -A -c \"SELECT to_regclass('public.messages') IS NOT NULL;\"" \
    2>/dev/null | tr -d ' \n')
  [ "$HAS" = "t" ] && { NS="$candidate"; break; }
done
NS=${NS:-aeos-system}
PGPASSWORD=$(kubectl -n "$NS" get secret aeos-storage-dev-password \
  -o jsonpath='{.data.password}' | base64 -d)
kubectl exec -n "$NS" deployment/aeos-storage-dev -- sh -c \
  "PGPASSWORD='${PGPASSWORD}' psql -U postgres -d aeos -t -c \"$1\""
