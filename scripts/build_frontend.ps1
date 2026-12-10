<#
.SYNOPSIS
    Prepares and copies the ShopIntent frontend into backend/ShopIntent.Api/wwwroot/ for same-origin deployment.
.DESCRIPTION
    Reads from the frontend/ directory (runs npm ci + production build if package.json exists,
    otherwise copies the static HTML/CSS/ES-module files directly).
    Cleans backend/ShopIntent.Api/wwwroot/ completely and excludes node_modules, source maps, and .env files.
#>
[CmdletBinding()]
param(
    [string]$FrontendDir = "",
    [string]$WwwrootDir  = ""
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($FrontendDir)) {
    $FrontendDir = Join-Path $PSScriptRoot "..\frontend"
}
if ([string]::IsNullOrWhiteSpace($WwwrootDir)) {
    $WwwrootDir = Join-Path $PSScriptRoot "..\backend\ShopIntent.Api\wwwroot"
}

$FrontendDir = (Resolve-Path $FrontendDir).Path
$WwwrootParent = Split-Path -Parent $WwwrootDir
if (-not (Test-Path $WwwrootParent)) {
    throw "Backend project directory not found: $WwwrootParent"
}

$sourceOutDir = $FrontendDir
$pkgJson = Join-Path $FrontendDir "package.json"

if (Test-Path $pkgJson) {
    Write-Host "Detected package.json in $FrontendDir" -ForegroundColor Cyan
    Push-Location $FrontendDir
    try {
        if (Test-Path (Join-Path $FrontendDir "package-lock.json")) {
            npm ci
        } else {
            npm install
        }
        if ($LASTEXITCODE -ne 0) { throw "npm install/ci failed with exit code $LASTEXITCODE" }

        # Force same-origin relative API base URL for production build
        $env:VITE_API_BASE_URL = ""
        $env:VITE_API_URL = ""
        $env:REACT_APP_API_BASE_URL = ""
        $env:REACT_APP_API_URL = ""

        npm run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE" }
    }
    finally {
        Pop-Location
    }

    if (Test-Path (Join-Path $FrontendDir "dist")) {
        $sourceOutDir = Join-Path $FrontendDir "dist"
    } elseif (Test-Path (Join-Path $FrontendDir "build")) {
        $sourceOutDir = Join-Path $FrontendDir "build"
    } else {
        throw "Expected build output folder (dist or build) not found in $FrontendDir"
    }
} else {
    Write-Host "Static HTML/CSS/ES-module frontend detected in $FrontendDir (no package.json; skipping npm ci/build)." -ForegroundColor Cyan
}

if (Test-Path $WwwrootDir) {
    Write-Host "Cleaning existing $WwwrootDir ..." -ForegroundColor Yellow
    Remove-Item -Path $WwwrootDir -Recurse -Force
}
New-Item -ItemType Directory -Path $WwwrootDir -Force | Out-Null

Write-Host "Copying frontend assets from $sourceOutDir -> $WwwrootDir ..." -ForegroundColor Cyan
$sourceResolved = (Resolve-Path $sourceOutDir).Path
Get-ChildItem -Path $sourceResolved -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($sourceResolved.Length).TrimStart('\', '/')
    # Exclude node_modules, source maps, .env files, and .gitignore
    if ($rel -match '(^|[\\/])node_modules([\\/]|$)' -or
        $rel -match '\.map$' -or
        $_.Name -match '^\.env' -or
        $_.Name -eq '.gitignore') {
        return
    }
    $dest = Join-Path $WwwrootDir $rel
    $destParent = Split-Path -Parent $dest
    if (-not (Test-Path $destParent)) {
        New-Item -ItemType Directory -Path $destParent -Force | Out-Null
    }
    Copy-Item -Path $_.FullName -Destination $dest -Force
}

$files = Get-ChildItem -Path $WwwrootDir -Recurse -File
$totalBytes = ($files | Measure-Object -Property Length -Sum).Sum
Write-Host ("Synced {0} files ({1:N2} KB) into {2}" -f $files.Count, ($totalBytes / 1024), $WwwrootDir) -ForegroundColor Green
