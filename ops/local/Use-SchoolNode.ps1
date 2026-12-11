# Dot-source this script from the school root to select the school toolchain for this shell.
$schoolNodeRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$schoolNodeCache = Join-Path $schoolNodeRoot '.cache/toolchain'
$schoolNpmTools = Join-Path $schoolNodeRoot '.cache/npm-toolchain'
$schoolNpmCache = Join-Path $schoolNodeRoot '.cache/npm'
$schoolNodeBin = Join-Path $schoolNodeCache 'node_modules/node/bin'
$schoolNpmBin = Join-Path $schoolNpmTools 'node_modules/.bin'

if (!(Test-Path -LiteralPath (Join-Path $schoolNodeBin 'node.exe'))) {
    New-Item -ItemType Directory -Force -Path $schoolNodeCache | Out-Null
    npm --prefix $schoolNodeCache install --no-save --no-package-lock --cache $schoolNpmCache node@24.24.0
    if ($LASTEXITCODE -ne 0) { throw 'School Node installation failed.' }
}
if (!(Test-Path -LiteralPath (Join-Path $schoolNpmBin 'npm.cmd'))) {
    New-Item -ItemType Directory -Force -Path $schoolNpmTools | Out-Null
    npm --prefix $schoolNpmTools install --no-save --no-package-lock --cache $schoolNpmCache npm@11.19.0
    if ($LASTEXITCODE -ne 0) { throw 'School npm installation failed.' }
}
$env:Path = "$schoolNpmBin;$schoolNodeBin;$env:Path"
if ((node --version) -ne 'v24.24.0' -or (npm --version) -ne '11.19.0') {
    throw 'The school toolchain did not resolve to Node 24.24.0 and npm 11.19.0.'
}
