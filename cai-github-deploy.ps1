# Thiết lập MỘT LẦN để GitHub tự deploy lên VPS mỗi khi có code mới trên nhánh main.
# Chạy trên máy Windows:  powershell -ExecutionPolicy Bypass -File .\cai-github-deploy.ps1
# - Tạo khoá SSH riêng cho GitHub ngay trên VPS (không dùng lại khoá cá nhân của anh).
# - Đưa khoá đó + vân tay máy chủ vào GitHub Secrets của repo (bằng GitHub CLI nếu có,
#   nếu không thì chép vào clipboard và mở trang Secrets để anh dán).
param(
  [string]$VpsHost = "at-office-vps",
  [string]$VpsIp = "222.255.181.64",
  [string]$Repo = "hieuth-lgtm/hieuth-lgtm-ops"
)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ssh = @("-o", "BatchMode=yes", "-o", "ConnectTimeout=15")

Write-Host "== 1. Tạo khoá deploy riêng trên VPS" -ForegroundColor Cyan
$remote = @'
set -e
K=/root/.ssh/github_deploy
mkdir -p /root/.ssh && chmod 700 /root/.ssh
[ -f "$K" ] || ssh-keygen -q -t ed25519 -N '' -C 'github-actions-deploy' -f "$K"
grep -qF "$(cat $K.pub)" /root/.ssh/authorized_keys 2>/dev/null || cat "$K.pub" >> /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
cat "$K"
'@
$tmp = Join-Path $env:TEMP "sbh-gh-setup.sh"
[IO.File]::WriteAllText($tmp, ($remote -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding($false)))
& scp -o BatchMode=yes $tmp "${VpsHost}:/tmp/sbh-gh-setup.sh"; if ($LASTEXITCODE -ne 0) { throw "scp lỗi" }
Remove-Item $tmp
$key = (& ssh @ssh $VpsHost "bash /tmp/sbh-gh-setup.sh; rc=`$?; rm -f /tmp/sbh-gh-setup.sh; exit `$rc") -join "`n"
if ($LASTEXITCODE -ne 0 -or $key -notmatch 'BEGIN OPENSSH PRIVATE KEY') { throw "Không tạo được khoá trên VPS" }
$key = $key.Trim() + "`n"

Write-Host "== 2. Lấy vân tay máy chủ (known_hosts)" -ForegroundColor Cyan
$kh = (& ssh @ssh $VpsHost "cat /etc/ssh/ssh_host_ed25519_key.pub /etc/ssh/ssh_host_ecdsa_key.pub 2>/dev/null | cut -d' ' -f1,2") | Where-Object { $_ } | ForEach-Object { "$VpsIp $_" }
$kh = ($kh -join "`n")
if (-not $kh) { throw "Không đọc được host key" }

Write-Host "== 3. Đưa vào GitHub Secrets của $Repo" -ForegroundColor Cyan
$gh = Get-Command gh -ErrorAction SilentlyContinue
$ok = $false
if ($gh) {
  & gh auth status *> $null
  if ($LASTEXITCODE -eq 0) {
    $key | & gh secret set VPS_SSH_KEY -R $Repo
    $kh  | & gh secret set VPS_KNOWN_HOSTS -R $Repo
    $VpsIp | & gh secret set VPS_HOST -R $Repo
    if ($LASTEXITCODE -eq 0) { $ok = $true; Write-Host "Đã lưu 3 secret bằng GitHub CLI." -ForegroundColor Green }
  }
}
if (-not $ok) {
  $url = "https://github.com/$Repo/settings/secrets/actions/new"
  Write-Host "Máy chưa có GitHub CLI đăng nhập, anh tạo 3 secret bằng tay tại: $url" -ForegroundColor Yellow
  $items = @(
    @{ Name = "VPS_HOST"; Value = $VpsIp },
    @{ Name = "VPS_KNOWN_HOSTS"; Value = $kh },
    @{ Name = "VPS_SSH_KEY"; Value = $key }
  )
  foreach ($it in $items) {
    Set-Clipboard -Value $it.Value
    Start-Process $url
    Write-Host ""
    Write-Host "Name:  $($it.Name)" -ForegroundColor Green
    Write-Host "Secret: ĐÃ CHÉP SẴN vào clipboard -> bấm vào ô Secret, Ctrl+V, rồi bấm 'Add secret'."
    Read-Host "Xong secret $($it.Name) thì bấm Enter để sang cái tiếp"
  }
  Set-Clipboard -Value " "
}

Write-Host "`nXONG. Từ giờ mỗi lần có code mới trên nhánh main, GitHub tự kiểm tra và deploy lên VPS." -ForegroundColor Green
Write-Host "Xem tiến trình: https://github.com/$Repo/actions"
