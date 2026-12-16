<#
  Runs the whole shop on Windows without Docker.

      powershell -ExecutionPolicy Bypass -File scripts\dev.ps1

  Needs Node 22+ and Python 3.13. The first run downloads PostgreSQL and a mail catcher into .local\
  (nothing is installed on the computer). Press Ctrl+C to stop everything.
  Docker is the real setup. This uses the same PostgreSQL, but a stand-in for Redis.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$local = Join-Path $root '.local'
$logs = Join-Path $local 'logs'
$data = Join-Path $local 'pgdata'
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'
$pgbin = Join-Path $local 'node_modules\@embedded-postgres\windows-x64\native\bin'
New-Item -ItemType Directory -Force $logs | Out-Null

function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed." } }

foreach ($port in 1025, 1080, 5173, 5433, 6380, 8000) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
        throw "Port $port is already in use. Is the shop already running in another window?"
    }
}

# --- The first run only: download what is missing
if (-not (Test-Path $python)) {
    Write-Host 'Installing the Python packages...'
    & py -3.13 -m venv (Join-Path $backend '.venv'); Assert-Ok 'Making the Python environment (is Python 3.13 installed?)'
    & $python -m pip install --quiet -r (Join-Path $backend 'requirements-dev.txt'); Assert-Ok 'pip install'
}
if (-not (Test-Path $pgbin) -or -not (Test-Path "$local\node_modules\maildev")) {
    Write-Host 'Downloading PostgreSQL and the mail catcher...'
    & npm install --prefix $local --no-fund --no-audit '@embedded-postgres/windows-x64@17.12.0-beta.19' 'maildev@2.2.1'; Assert-Ok 'npm install'
}
if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
    & npm ci --prefix $frontend --no-fund --no-audit; Assert-Ok 'npm ci'
}

# --- The same names as in .env.example. They win over a .env file.
$env:PATH = "$pgbin;$env:PATH"
$env:DEBUG = 'true'
$env:SECRET_KEY = 'change-me-local-only-key-0123456789abcdef'
$env:SITE_URL = 'http://localhost:5173'
$env:POSTGRES_HOST = '127.0.0.1'; $env:POSTGRES_PORT = '5433'; $env:POSTGRES_DB = 'shop'; $env:POSTGRES_USER = 'shop'
$env:REDIS_URL = 'redis://127.0.0.1:6380'
$env:EMAIL_HOST = '127.0.0.1'; $env:EMAIL_PORT = '1025'
$env:PAYMENT_SIMULATOR = 'true'
if (-not (Test-Path (Join-Path $root '.env'))) { $env:RAZORPAY_WEBHOOK_SECRET = 'local-webhook-secret' }

$started = @()
function Start-Part($name, $folder, $program, $arguments) {
    $options = @{
        FilePath = $program; ArgumentList = $arguments; WorkingDirectory = $folder; PassThru = $true; WindowStyle = 'Hidden'
        RedirectStandardOutput = "$logs\$name.log"; RedirectStandardError = "$logs\$name.err.log"
    }
    $script:started += Start-Process @options
}

try {
    if (-not (Test-Path $data)) {
        & "$pgbin\initdb.exe" -D $data -U shop -A trust -E UTF8 | Out-Null; Assert-Ok 'Making the database'
    }
    Start-Part 'postgres' $root "$pgbin\postgres.exe" "-D `"$data`" -p 5433 -c max_connections=200"
    Start-Part 'redis' $root $python "`"$root\scripts\local_redis.py`""
    Start-Part 'mail' $local 'node.exe' 'node_modules/maildev/bin/maildev --smtp 1025 --web 1080 --ip 127.0.0.1 --web-ip 127.0.0.1'

    Push-Location $backend
    & $python "$root\scripts\make_database.py"; Assert-Ok 'Connecting to PostgreSQL'
    & $python manage.py migrate --verbosity 0; Assert-Ok 'migrate'
    & $python manage.py seed_demo; Assert-Ok 'seed_demo'
    Pop-Location

    Start-Part 'api' $backend $python 'manage.py runserver 127.0.0.1:8000 --noreload'
    Start-Part 'worker-payments' $backend $python '-m celery -A config worker --queues payments --pool solo --hostname payments@local --loglevel INFO'
    Start-Part 'worker-default' $backend $python '-m celery -A config worker --queues default --pool solo --hostname default@local --loglevel INFO'
    Start-Part 'beat' $backend $python "-m celery -A config beat --schedule `"$local\beat`" --loglevel INFO"

    Start-Sleep -Seconds 6
    $dead = $started | Where-Object { $_.HasExited }
    if ($dead) { throw "A part of the shop stopped. Look for the error in $logs" }

    Write-Host "`nThe shop:  http://localhost:5173"
    Write-Host 'Emails:    http://localhost:1080'
    Write-Host 'API docs:  http://localhost:5173/api/docs/'
    Write-Host "Logs:      $logs`nPress Ctrl+C to stop.`n"
    & npm --prefix $frontend run dev
}
finally {
    Write-Host 'Stopping...'
    $ErrorActionPreference = 'Continue' # a part that is already gone must not stop the cleanup
    # Only what this script started. PostgreSQL is first in the list and stops last, in its own safe way.
    $started | Select-Object -Skip 1 | Where-Object { -not $_.HasExited } | ForEach-Object { & taskkill.exe /PID $_.Id /T /F 2>$null | Out-Null }
    if ($started) { & "$pgbin\pg_ctl.exe" stop -D $data -m fast | Out-Null }
}
