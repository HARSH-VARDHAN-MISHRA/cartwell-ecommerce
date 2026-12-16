<#
  Settings for running without Docker. Load them once in every new terminal, from the project folder:

      Set-ExecutionPolicy -Scope Process Bypass
      . .\scripts\env.ps1

  They win over .env, except for Razorpay and a real mail server: those are read from .env.
#>
$project = Split-Path $PSScriptRoot -Parent
$env:PATH = "$project\backend\.venv\Scripts;$project\.local\node_modules\@embedded-postgres\windows-x64\native\bin;$env:PATH"
$env:DEBUG = 'true'
$env:SECRET_KEY = 'change-me-local-only-key-0123456789abcdef'
$env:SITE_URL = 'http://localhost:5173'
$env:POSTGRES_HOST = '127.0.0.1'; $env:POSTGRES_PORT = '5433'
$env:POSTGRES_DB = 'shop'; $env:POSTGRES_USER = 'shop'; $env:POSTGRES_PASSWORD = 'shop-local-only'
$env:REDIS_URL = 'redis://127.0.0.1:6380'
$env:PAYMENT_SIMULATOR = 'true'

$dotenv = Join-Path $project '.env'
if (-not (Test-Path $dotenv)) { $env:RAZORPAY_WEBHOOK_SECRET = 'local-webhook-secret' }
# "mailpit" is a name inside Docker. Here it is the mail catcher on this computer.
if (-not (Test-Path $dotenv) -or -not (Select-String -Path $dotenv -Pattern '^\s*EMAIL_HOST=(?!mailpit\s*$)\S+' -Quiet)) {
    $env:EMAIL_HOST = '127.0.0.1'; $env:EMAIL_PORT = '1025'
}
