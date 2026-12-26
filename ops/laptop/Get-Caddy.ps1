param([Parameter(Mandatory)][string]$State)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $State).Path
$dir = Join-Path $root 'tools'
$null = New-Item -ItemType Directory -Path $dir -Force
$archive = Join-Path $dir 'caddy_2.11.9_windows_amd64.zip'
if (!(Test-Path -LiteralPath $archive)) {
    Invoke-WebRequest -Uri 'https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_windows_amd64.zip' -OutFile $archive -TimeoutSec 120
}
$expected = 'ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472'
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) {
    throw 'Caddy release archive checksum mismatch'
}
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    $entry = $zip.GetEntry('caddy.exe')
    if (!$entry) { throw 'Missing Caddy executable' }
    $target = Join-Path $dir 'caddy.exe'
    if (!(Test-Path -LiteralPath $target)) {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $false)
    }
    $inputFile = $entry.Open()
    try {
        $digest = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($inputFile))
        if ($digest -ne (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash) { throw 'Caddy executable checksum mismatch' }
    } finally { $inputFile.Dispose() }
    Write-Output "Verified Caddy 2.11.9 SHA256 $digest"
} finally { $zip.Dispose() }
