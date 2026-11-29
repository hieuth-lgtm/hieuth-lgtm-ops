# Chạy Sổ Bán Hàng trên máy Windows (cần Docker Desktop đang chạy).
# Cách dùng: chuột phải file -> Run with PowerShell, hoặc: powershell -ExecutionPolicy Bypass -File .\chay-local.ps1
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function RandHex([int]$bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $_.ToString("x2") })
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Host "Chưa có Docker Desktop. Tải tại https://www.docker.com/products/docker-desktop/ rồi chạy lại." -ForegroundColor Red
  exit 1
}
docker info *> $null
if ($LASTEXITCODE -ne 0) { Write-Host "Docker Desktop chưa chạy. Mở Docker Desktop, đợi biểu tượng cá voi xanh rồi chạy lại." -ForegroundColor Red; exit 1 }

if (-not (Test-Path .env)) {
  $adminPw = "Sbh-" + (RandHex 5)
  $lines = @(
    "POSTGRES_PASSWORD=$(RandHex 16)",
    "REDIS_PASSWORD=$(RandHex 16)",
    "GARAGE_RPC_SECRET=$(RandHex 32)",
    "GARAGE_ADMIN_TOKEN=$(RandHex 32)",
    "S3_ACCESS_KEY=GK$(RandHex 12)",
    "S3_SECRET_KEY=$(RandHex 32)",
    "ADMIN_USERNAME=admin",
    "ADMIN_PASSWORD=$adminPw",
    "HTTP_PORT=8080",
    "HTTPS_PORT=8443",
    "COOKIE_SECURE=false",
    "DOMAIN="
  )
  [System.IO.File]::WriteAllText("$PSScriptRoot\.env", (($lines -join "`n") + "`n"))
  Write-Host "Đã tạo file .env với mật khẩu ngẫu nhiên." -ForegroundColor Green
}

Write-Host "Đang build và khởi động (lần đầu mất 3-8 phút)..." -ForegroundColor Cyan
docker compose up -d --build
if ($LASTEXITCODE -ne 0) { Write-Host "Khởi động lỗi, xem thông báo phía trên." -ForegroundColor Red; exit 1 }

$port = (Select-String -Path .env -Pattern '^HTTP_PORT=(.*)$').Matches[0].Groups[1].Value
$pw = (Select-String -Path .env -Pattern '^ADMIN_PASSWORD=(.*)$').Matches[0].Groups[1].Value
for ($i = 0; $i -lt 60; $i++) {
  try { $r = Invoke-WebRequest -UseBasicParsing "http://localhost:$port/api/healthz" -TimeoutSec 3; if ($r.StatusCode -eq 200) { break } } catch {}
  Start-Sleep -Seconds 2
}
Write-Host ""
Write-Host "XONG! Mở http://localhost:$port" -ForegroundColor Green
Write-Host "Đăng nhập: admin / $pw  (đổi mật khẩu trong mục Người dùng)" -ForegroundColor Green
Start-Process "http://localhost:$port"
