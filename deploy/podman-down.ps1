$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host '[vlcm/podman] Dang dung VoLamChiMong stack...'
podman compose -f (Join-Path $PSScriptRoot 'compose.yaml') down
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host '[vlcm/podman] Da dung xong.'
