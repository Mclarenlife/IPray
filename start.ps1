$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Please install Node.js 22 or later.' }
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'dist/index.html'))) {
    & node scripts/build.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
}
& node --env-file-if-exists=.env server.mjs
