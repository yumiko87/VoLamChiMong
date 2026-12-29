param(
    [int]$Port = 3100,
    [switch]$Test,
    [switch]$V2Lite,
    [switch]$Podman,
    [switch]$OpenLogin,
    [switch]$Readable
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
Set-Location $root

if ($Podman) {
    & (Join-Path $root 'deploy\podman-up.ps1')
    exit $LASTEXITCODE
}

if ($Test) {
    Write-Host '[vlcm] Chay bo test TypeScript monorepo (Phase 1)...'
    npm run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    npm test
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    $rt = Join-Path $root 'runtime\mongchiton-runtime'
    if (Test-Path $rt) {
        Write-Host '[vlcm] Chay bo test full graphical runtime + v2 enhancements...'
        Push-Location $rt
        npm test
        $code = $LASTEXITCODE
        Pop-Location
        if ($code -ne 0) { exit $code }
    }
    exit 0
}

if ($V2Lite) {
    if (-not (Test-Path (Join-Path $root 'node_modules'))) { npm install; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
    npm run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $env:PORT = [string]$Port
    $env:HOST = '127.0.0.1'
    $env:ADMIN_LOCAL = '1'
    $env:OFFLINE = '1'
    $env:CAPTCHA_PROVIDER = 'pow'
    Write-Host "[vlcm] Client v2 Lite tai http://127.0.0.1:$Port/"
    node apps/game-server/dist/dev-all.js
    exit $LASTEXITCODE
}

$rt = Join-Path $root 'runtime\mongchiton-runtime'
if (-not (Test-Path $rt)) {
    throw 'Khong tim thay runtime\mongchiton-runtime. Hay chay: git clone --depth 1 https://github.com/zhaduchanhzz/Vo-lam-chi-mong-Offline.git runtime'
}

if (-not (Test-Path (Join-Path $rt 'node_modules'))) {
    Push-Location $rt
    npm ci --no-audit --no-fund
    $code = $LASTEXITCODE
    Pop-Location
    if ($code -ne 0) { exit $code }
}

$localDir = Join-Path $root 'local-data'
New-Item -ItemType Directory -Force -Path $localDir | Out-Null

$env:PORT = [string]$Port
$env:STATE_FILE = Join-Path $localDir 'vlcm-state.json'
$env:OFFLINE = '1'
$env:ADMIN_LOCAL = '1'
$env:CLIENT_READABLE = if ($Readable) { '1' } else { '0' }
if ($OpenLogin) { $env:OPEN_LOGIN = '1' } else { Remove-Item Env:OPEN_LOGIN -ErrorAction SilentlyContinue }

Write-Host "[vlcm] Dang ky:   http://localhost:$Port/dang-ky/"
Write-Host "[vlcm] Dang nhap: http://localhost:$Port/"
Write-Host "[vlcm] Vao game:  http://localhost:$Port/choi/"
Write-Host "[vlcm] Quan tri:  http://localhost:$Port/admin/"
Write-Host "[vlcm] Nhan Ctrl+C de dung."

Push-Location $rt
node server/index.cjs
$exit = $LASTEXITCODE
Pop-Location
exit $exit
