#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
mkdir -p .preview
export PORT=8080
healthy() {
  curl -fsS --max-time 2 http://127.0.0.1:8080/api/session 2>/dev/null | grep -q '"sitekey"'
}
if ! healthy; then
  nohup node edge/local.mjs >.preview/console.log 2>&1 </dev/null &
  server=$!
  for _ in {1..60}; do
    healthy && break
    kill -0 "$server" 2>/dev/null || break
    sleep .5
  done
fi
if ! healthy; then
  echo 'Preview failed to start. See .preview/console.log' >&2
  exit 1
fi
echo 'Open private port 8080. Local credentials and data stay in .preview/.'
