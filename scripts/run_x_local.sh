#!/usr/bin/env bash
set -euo pipefail

# Run the optional Altimis/Scweet X collector locally on your MacBook
# (safer IP than GitHub Actions datacenter IPs).
#
# Setup (one time):
#   1. pip install -e ".[x]"
#   2. Add X_AUTH_TOKEN=<burner_auth_token> to .env (never commit .env!)
#
# Usage:
#   ./scripts/run_x_local.sh

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [ -z "${X_AUTH_TOKEN:-}" ] && [ -z "${X_COOKIES:-}" ]; then
  echo "ERROR: Set X_AUTH_TOKEN (burner X account cookie) in .env first." >&2
  exit 1
fi

PYTHON_BIN=".venv/bin/python"
if [ ! -x "$PYTHON_BIN" ]; then
  PYTHON_BIN="python3"
fi

"$PYTHON_BIN" -m pipeline.run --state-dir data --output data/feed.json
