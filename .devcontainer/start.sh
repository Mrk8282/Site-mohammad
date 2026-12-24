#!/usr/bin/env bash
set -euo pipefail
cd /workspaces/${RepositoryName:-Site-mohammad}
if [[ ! -x .venv/bin/python ]]; then
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
fi
export MRK_BIND=0.0.0.0
export MRK_HTTP_PORT=8080
if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
  export MRK_PUBLIC_URL="https://${CODESPACE_NAME}-8080.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
fi
mkdir -p /tmp/mrk-site
if pgrep -af '[r]un-local.py' >/dev/null; then
  exit 0
fi
nohup .venv/bin/python -u run-local.py --state /tmp/mrk-site > /tmp/mrk-site-codespaces.log 2>&1 &
echo "Site startup launched. Log: /tmp/mrk-site-codespaces.log"
