<#
.SYNOPSIS
    Copies the ShopIntent local SQL Server database (schema, keys, indexes, relations, and all data)
    to the MonsterASP.NET host SQL Server database.

.DESCRIPTION
    1. Generates an idempotent SQL schema script from EF Core Migrations (tables, PKs, FKs, indexes, __EFMigrationsHistory).
    2. Applies the schema to the target host database.
    3. Clears existing rows in target tables (reverse FK order) so the run is repeatable.
    4. Streams all rows from local to host in FK dependency order using SqlBulkCopy (preserving IDENTITY IDs and checking FKs).
    5. Verifies that source and target row counts match for every table.

.EXAMPLE
    .\copy_db_to_host.ps1
#>
[CmdletBinding()]
param(
    [string]$SourceConnectionString,
    [string]$TargetConnectionString,
    [switch]$SkipSchema
)

$ErrorActionPreference = "Stop"

$backendDir = $PSScriptRoot
$apiProject = Join-Path $backendDir "ShopIntent.Api\ShopIntent.Api.csproj"
$devSettingsPath = Join-Path $backendDir "ShopIntent.Api\appsettings.json"
$prodSettingsPath = Join-Path $backendDir "ShopIntent.Api\appsettings.Production.json"

if (-not $SourceConnectionString) {
    if (-not (Test-Path $devSettingsPath)) {
        throw "Source config not found: $devSettingsPath"
    }
    $SourceConnectionString = (Get-Content $devSettingsPath -Raw | ConvertFrom-Json).ConnectionStrings.Default
}

if (-not $TargetConnectionString) {
    if (-not (Test-Path $prodSettingsPath)) {
        throw "Target config not found: $prodSettingsPath"
    }
    $TargetConnectionString = (Get-Content $prodSettingsPath -Raw | ConvertFrom-Json).ConnectionStrings.Default
}

if ([string]::IsNullOrWhiteSpace($SourceConnectionString)) {
    throw "Source ConnectionStrings:Default is empty."
}
if ([string]::IsNullOrWhiteSpace($TargetConnectionString)) {
    throw "Target ConnectionStrings:Default is empty."
}

# Ordered by foreign key dependencies (parents before children)
$tablesInInsertOrder = @(
    "AspNetRoles",
    "AspNetUsers",
    "AspNetRoleClaims",
    "AspNetUserClaims",
    "AspNetUserLogins",
    "AspNetUserRoles",
    "AspNetUserTokens",
    "Batches",
    "RefreshTokens",
    "ResetCodes",
    "Sessions"
)

$tablesInDeleteOrder = @(
    "Sessions",
    "Batches",
    "ResetCodes",
    "RefreshTokens",
    "AspNetUserTokens",
    "AspNetUserRoles",
    "AspNetUserLogins",
    "AspNetUserClaims",
    "AspNetRoleClaims",
    "AspNetUsers",
    "AspNetRoles"
)

function Open-SqlConnection([string]$connStr) {
    $conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
    $conn.Open()
    return $conn
}

function Invoke-SqlNonQuery([System.Data.SqlClient.SqlConnection]$conn, [string]$sql, [int]$timeout = 120) {
    $cmd = $conn.CreateCommand()
    $cmd.CommandTimeout = $timeout
    $cmd.CommandText = $sql
    [void]$cmd.ExecuteNonQuery()
}

function Get-TableRowCount([System.Data.SqlClient.SqlConnection]$conn, [string]$tableName) {
    $cmd = $conn.CreateCommand()
    $cmd.CommandTimeout = 60
    $cmd.CommandText = "SELECT COUNT_BIG(*) FROM [dbo].[$tableName];"
    return [int64]$cmd.ExecuteScalar()
}

Write-Host "1) Testing connections..." -ForegroundColor Cyan
$srcTest = Open-SqlConnection $SourceConnectionString
try { $srcTest.Close() } finally { $srcTest.Dispose() }
$dstConn = Open-SqlConnection $TargetConnectionString
Write-Host "   Connected to both local and host SQL Server." -ForegroundColor Green

try {
    if (-not $SkipSchema) {
        Write-Host "2) Generating EF Core idempotent schema script..." -ForegroundColor Cyan
        $tempSchema = Join-Path $env:TEMP ("shopintent_schema_" + [guid]::NewGuid().ToString("N") + ".sql")
        try {
            Push-Location $backendDir
            try {
                & dotnet ef migrations script --idempotent --project $apiProject --startup-project $apiProject --output $tempSchema
                if ($LASTEXITCODE -ne 0) {
                    throw "dotnet ef migrations script failed with exit code $LASTEXITCODE"
                }
            }
            finally {
                Pop-Location
            }

            Write-Host "3) Applying schema (tables, PKs, FKs, indexes, __EFMigrationsHistory) to host DB..." -ForegroundColor Cyan
            $schemaSql = Get-Content $tempSchema -Raw -Encoding UTF8
            $batches = [regex]::Split($schemaSql, '(?im)^\s*GO\s*\r?$')
            foreach ($batch in $batches) {
                if (-not [string]::IsNullOrWhiteSpace($batch)) {
                    Invoke-SqlNonQuery -conn $dstConn -sql $batch -timeout 180
                }
            }
            Write-Host "   Schema applied successfully." -ForegroundColor Green
        }
        finally {
            if (Test-Path $tempSchema) {
                Remove-Item $tempSchema -Force -ErrorAction SilentlyContinue
            }
        }
    }
    else {
        Write-Host "2-3) Skipping schema step (-SkipSchema)." -ForegroundColor Yellow
    }

    Write-Host "4) Clearing existing rows in target tables (reverse FK order)..." -ForegroundColor Cyan
    foreach ($table in $tablesInDeleteOrder) {
        Invoke-SqlNonQuery -conn $dstConn -sql "DELETE FROM [dbo].[$table];" -timeout 180
    }
    Write-Host "   Target tables cleared." -ForegroundColor Green

    Write-Host "5) Copying data from local DB to host DB..." -ForegroundColor Cyan
    $srcConn = Open-SqlConnection $SourceConnectionString
    try {
        foreach ($table in $tablesInInsertOrder) {
            $srcCount = Get-TableRowCount -conn $srcConn -tableName $table
            if ($srcCount -eq 0) {
                Write-Host "   - $table : 0 rows (skipped)"
                continue
            }

            $selectCmd = $srcConn.CreateCommand()
            $selectCmd.CommandTimeout = 180
            $selectCmd.CommandText = "SELECT * FROM [dbo].[$table];"
            $reader = $selectCmd.ExecuteReader()
            try {
                $bulkOptions = [System.Data.SqlClient.SqlBulkCopyOptions]::KeepIdentity -bor
                               [System.Data.SqlClient.SqlBulkCopyOptions]::CheckConstraints
                $bulk = New-Object System.Data.SqlClient.SqlBulkCopy($dstConn, $bulkOptions, $null)
                try {
                    $bulk.DestinationTableName = "[dbo].[$table]"
                    $bulk.BatchSize = 2000
                    $bulk.BulkCopyTimeout = 300
                    $bulk.EnableStreaming = $true

                    for ($i = 0; $i -lt $reader.FieldCount; $i++) {
                        $colName = $reader.GetName($i)
                        [void]$bulk.ColumnMappings.Add($colName, $colName)
                    }

                    $bulk.WriteToServer($reader)
                }
                finally {
                    $bulk.Close()
                }
            }
            finally {
                $reader.Close()
            }

            Write-Host "   - $table : copied $srcCount row(s)" -ForegroundColor Green
        }
    }
    finally {
        $srcConn.Close()
    }

    Write-Host "6) Verifying row counts..." -ForegroundColor Cyan
    $srcVerify = Open-SqlConnection $SourceConnectionString
    try {
        $mismatch = $false
        $results = @()
        foreach ($table in (@("__EFMigrationsHistory") + $tablesInInsertOrder)) {
            $sCount = Get-TableRowCount -conn $srcVerify -tableName $table
            $tCount = Get-TableRowCount -conn $dstConn -tableName $table
            $ok = ($sCount -eq $tCount)
            if (-not $ok) { $mismatch = $true }
            $results += [PSCustomObject]@{
                Table      = $table
                LocalRows  = $sCount
                HostRows   = $tCount
                Match      = $ok
            }
        }

        $results | Format-Table -AutoSize
        if ($mismatch) {
            throw "Row count mismatch detected between local and host databases!"
        }
        Write-Host "All tables, relations, and data copied and verified successfully." -ForegroundColor Green
    }
    finally {
        $srcVerify.Close()
    }
}
finally {
    $dstConn.Close()
}
