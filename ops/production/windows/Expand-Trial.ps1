# Extract reviewed runtime components only, without an OS installer or service changes.
[CmdletBinding()]
param([Parameter(Mandatory)][string] $Directory)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Directory).Path
$runtime = Join-Path $root 'runtime'
if (Test-Path -LiteralPath $runtime) { throw 'Choose a fresh extraction directory' }
$files = @{
    'pg.zip' = 'A8CC32B7B87F849FE02F53A07A08F5F3FEA1941BD607D347F1454E0502806A08'
    'weed.zip' = '460B9256BFBB5CDB9C90010C3E171BE57D3695088FA2DDA8051770C091372525'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($name in $files.Keys) {
    if ((Get-FileHash -LiteralPath (Join-Path $root $name) -Algorithm SHA256).Hash -ne $files[$name]) {
        throw "Archive digest mismatch for $name"
    }
}
[void][IO.Directory]::CreateDirectory($runtime)
foreach ($name in $files.Keys) {
    $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $root $name))
    try {
        foreach ($entry in $zip.Entries) {
            $file = $entry.FullName
            if ($name -eq 'weed.zip') {
                if ($file -ne 'weed.exe') { continue }
            } elseif (
                $file -notmatch '^pgsql/(server_license|commandlinetools_3rd_party_licenses)\.txt$' -and
                $file -notmatch '^pgsql/bin/(postgres|pg_ctl|initdb|pg_dump|pg_restore|pg_isready|psql)\.exe$' -and
                $file -notmatch '^pgsql/bin/(icu[a-z]+67|lib(crypto-3-x64|ssl-3-x64|iconv-2|intl-9|lz4|pq|xml2|xslt|zstd)|zlib1)\.dll$' -and
                $file -notmatch '^pgsql/lib/(plpgsql|dict_snowball|utf8_and_[\w]+|pg_trgm|pgcrypto|uuid-ossp|unaccent|citext)\.dll$' -and
                $file -notmatch '^pgsql/share/[\w.-]+$' -and
                $file -notmatch '^pgsql/share/(timezone|timezonesets|tsearch_data)/[\w+./-]+[^/]$' -and
                $file -notmatch '^pgsql/share/extension/(plpgsql|pg_trgm|pgcrypto|uuid-ossp|unaccent|citext)(--[\w.-]+)?\.(control|sql)$'
            ) { continue }
            if (!$entry.Name) { continue }
            $path = [IO.Path]::GetFullPath((Join-Path $runtime $file))
            if (!$path.StartsWith($runtime + '\') -or $file.Contains('..')) { throw 'Unexpected archive path' }
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $path))
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $path, $false)
        }
    } finally { $zip.Dispose() }
}
Get-ChildItem -LiteralPath $runtime -Recurse -File | Measure-Object -Property Length -Sum | Select-Object Count,Sum
