$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

if (-not (Get-Command py -ErrorAction SilentlyContinue)) {
    throw "Python launcher 'py' was not found. Install 64-bit Python 3.10-3.12 first."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "npm was not found. Install Node.js 20 LTS or newer first."
}

$python = Join-Path $root "backend\.venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $python)) {
    & py -3.12 -m venv (Join-Path $root "backend\.venv")
    if ($LASTEXITCODE -ne 0) {
        & py -3.11 -m venv (Join-Path $root "backend\.venv")
    }
}

& $python -m pip install --upgrade pip
& $python -m pip install -r (Join-Path $root "backend\requirements-ml.txt")

$backendEnv = Join-Path $root "backend\.env"
if (-not (Test-Path -LiteralPath $backendEnv)) {
    Copy-Item -LiteralPath (Join-Path $root "backend\.env.example") -Destination $backendEnv
}

$frontendEnv = Join-Path $root "frontend\.env.local"
if (-not (Test-Path -LiteralPath $frontendEnv)) {
    Copy-Item -LiteralPath (Join-Path $root "frontend\.env.local.example") -Destination $frontendEnv
}

Push-Location (Join-Path $root "frontend")
try {
    & npm ci
} finally {
    Pop-Location
}

$checkpoint = Join-Path $root "backend\data\checkpoints_protected\stratified_segformer_mit_b2.pth"
if (-not (Test-Path -LiteralPath $checkpoint)) {
    Write-Warning "The ML checkpoint is missing. Graph tools will run, but Vision requires the faculty ZIP checkpoint."
}

Write-Host "Setup complete. Run .\start_demo.ps1 and open http://localhost:3000" -ForegroundColor Green
