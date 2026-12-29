$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Get-Command podman -ErrorAction SilentlyContinue)) {
    throw 'Podman khong duoc tim thay trong PATH. Vui long cai dat Podman Desktop / Podman CLI.'
}

$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) {
    throw 'Thieu file .env. Chay: Copy-Item .env.example .env roi dien cac secret bat buoc.'
}

Write-Host '[vlcm/podman] Dang khoi chay VoLamChiMong stack bang Podman...'
podman compose --env-file $envFile -f (Join-Path $PSScriptRoot 'compose.yaml') up -d --build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host '[vlcm/podman] San sang tai http://127.0.0.1:8080/'
