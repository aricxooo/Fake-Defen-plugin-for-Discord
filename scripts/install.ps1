param(
    [Parameter(Mandatory = $false)]
    [string]$Path,

    [switch]$Inject
)

$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   FakeDeafen Installer (by aricxoo)    " -ForegroundColor Cyan
Write-Host "   Equicord & Vencord User Plugin       " -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

if (-not $Path) {
    $Path = Read-Host "Enter path to your Equicord or Vencord source folder"
}

$Path = $Path.Trim().Trim('"')
if (-not (Test-Path (Join-Path $Path "package.json"))) {
    Write-Host "[ERROR] Could not find package.json in: $Path" -ForegroundColor Red
    Write-Host "Make sure this is a valid Equicord or Vencord source checkout." -ForegroundColor Yellow
    exit 1
}

$srcDir = Split-Path $PSScriptRoot -Parent
$targetDir = Join-Path $Path "src\userplugins\fakeDeafen"

Write-Host "[1/3] Installing plugin files into: $targetDir" -ForegroundColor Green
New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
Copy-Item -Force (Join-Path $srcDir "index.tsx") (Join-Path $targetDir "index.tsx")
Copy-Item -Force (Join-Path $srcDir "settings.ts") (Join-Path $targetDir "settings.ts")

$pnpmCmd = if (Get-Command "pnpm.cmd" -ErrorAction SilentlyContinue) {
    "pnpm.cmd"
} elseif (Get-Command "pnpm" -ErrorAction SilentlyContinue) {
    "pnpm"
} else {
    Write-Host "[ERROR] pnpm not found! Install it with: npm.cmd install -g pnpm" -ForegroundColor Red
    exit 1
}

Push-Location $Path
try {
    if (-not (Test-Path (Join-Path $Path "node_modules"))) {
        Write-Host "[2/3] node_modules not found. Running $pnpmCmd install --frozen-lockfile..." -ForegroundColor Yellow
        & $pnpmCmd install --frozen-lockfile
    }

    Write-Host "[2/3] Building with $pnpmCmd build..." -ForegroundColor Green
    & $pnpmCmd build
    if ($LASTEXITCODE -ne 0) {
        throw "Build failed with exit code $LASTEXITCODE"
    }

    if ($Inject) {
        Write-Host "[3/3] Injecting with $pnpmCmd inject..." -ForegroundColor Green
        & $pnpmCmd inject
    } else {
        Write-Host "[3/3] Build complete! Run '$pnpmCmd inject' if you haven't injected yet, then press Ctrl+R in Discord." -ForegroundColor Green
    }

    Write-Host ""
    Write-Host "Done! Enable 'FakeDeafen' in Equicord/Vencord Settings -> Plugins." -ForegroundColor Cyan
    Write-Host "Credit: aricxoo" -ForegroundColor DarkGray
} finally {
    Pop-Location
}
