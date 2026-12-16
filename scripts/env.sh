# Settings for running without Docker (Git Bash). Use:  source scripts/env.sh
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$ROOT/.local/node_modules/@embedded-postgres/windows-x64/native/bin:$PATH"
export DEBUG=true SECRET_KEY=change-me-local-only-key-0123456789abcdef SITE_URL=http://localhost:5173
export POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=5433 POSTGRES_DB=shop POSTGRES_USER=shop
export REDIS_URL=redis://127.0.0.1:6380 EMAIL_HOST=127.0.0.1 EMAIL_PORT=1025
export PAYMENT_SIMULATOR=true RAZORPAY_WEBHOOK_SECRET=local-webhook-secret
export PY="$ROOT/backend/.venv/Scripts/python.exe"
