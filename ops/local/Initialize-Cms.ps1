[CmdletBinding()]
param(
    [ValidateRange(1024, 65535)][int]$DatabasePort = 35432,
    [ValidateRange(1024, 65535)][int]$ObjectPort = 38333,
    [ValidateRange(1024, 65535)][int]$WebPort = 3300,
    [switch]$Isolated
)

$ErrorActionPreference = 'Stop'
if (@($DatabasePort, $ObjectPort, $WebPort | Sort-Object -Unique).Count -ne 3) {
    throw 'Choose three distinct loopback ports.'
}

$schoolRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$relativePath = if ($Isolated) { '.school-local/cms.env' } else { 'web/.env.local' }
$envPath = Join-Path $schoolRoot $relativePath
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $envPath) | Out-Null
function New-LocalSecret {
    return [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
}

$databasePassword = New-LocalSecret
$settings = @"
SCHOOL_CMS_ENABLED=true
SCHOOL_CMS_ORIGIN=http://127.0.0.1:${WebPort}
PAYLOAD_SECRET=$(New-LocalSecret)
DATABASE_URL=postgresql://vasu_school:${databasePassword}@127.0.0.1:${DatabasePort}/vasu_school
S3_ENDPOINT=http://127.0.0.1:${ObjectPort}
S3_REGION=us-east-1
S3_BUCKET=vasu-school-private
S3_ACCESS_KEY_ID=vasu-school-$(New-LocalSecret)
S3_SECRET_ACCESS_KEY=$(New-LocalSecret)
SCHOOL_LOCAL_POSTGRES_PASSWORD=$databasePassword
SCHOOL_LOCAL_POSTGRES_PORT=$DatabasePort
SCHOOL_LOCAL_S3_PORT=$ObjectPort
SCHOOL_CMS_SCHEMA_PUSH=true
SCHOOL_CMS_LOCAL_OWNER_SETUP=true
"@

try {
    $envFile = [IO.File]::Open($envPath, [IO.FileMode]::CreateNew)
} catch [IO.IOException] {
    if (Test-Path -LiteralPath $envPath) {
        throw "$relativePath already exists. The initializer preserves the existing settings."
    }
    throw
}
try {
    $writer = [IO.StreamWriter]::new($envFile)
    try { $writer.WriteLine($settings) } finally { $writer.Dispose() }
} finally {
    $envFile.Dispose()
}
Write-Output "Created $relativePath with school-local service credentials."
