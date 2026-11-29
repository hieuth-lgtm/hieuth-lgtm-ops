# Cai So Ban Hang len VPS at-office-vps (222.255.181.64) qua SSH.
# Chay tren may Windows:  powershell -ExecutionPolicy Bypass -File .\cai-len-vps.ps1
# - Khong dung toi container/app khac tren VPS. Neu cong 80 da bi dung -> tu chon 8080/8443 (hoac cong trong khac).
# - Mat khau admin KHONG in ra man hinh, duoc ghi vao MAT-KHAU-ADMIN-VPS.txt canh file nay.
param(
  [string]$VpsHost = "at-office-vps",
  [string]$RemoteDir = "/opt/so-ban-hang",
  [switch]$SkipSshHardening,
  # Ten mien gan qua Caddy dang chay tren VPS (Caddy tu cap HTTPS). De trong de bo qua.
  [string]$Domain = "ops.anthinhtech.vn"
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$ssh = @("-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=30")

function Invoke-Remote([string]$cmd) {
  & ssh @ssh $VpsHost $cmd
  if ($LASTEXITCODE -ne 0) { throw "Lenh tren VPS loi (exit $LASTEXITCODE)" }
}

Write-Host "== 1. Kiem tra VPS (chi doc)" -ForegroundColor Cyan
& ssh @ssh $VpsHost "lsb_release -d 2>/dev/null; nproc; free -h; df -h /; docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null; ss -ltnp | grep -E ':(80|443|8080|8443)\b' || true"
if ($LASTEXITCODE -ne 0) { throw "Khong SSH duoc vao $VpsHost bang khoa. Kiem tra ~/.ssh/config va D:\SSH." }

Write-Host "== 2. Dong goi va chep ma nguon (bo .env, node_modules, dist, backups)" -ForegroundColor Cyan
$tmp = Join-Path $env:TEMP "so-ban-hang-upload"
New-Item -ItemType Directory -Force $tmp | Out-Null
$tgz = Join-Path $tmp "src.tgz"
& tar.exe -czf $tgz --exclude=.env --exclude=node_modules --exclude=dist --exclude=backups --exclude=MAT-KHAU-ADMIN-VPS.txt --exclude=cai-len-vps.ps1 -C $PSScriptRoot .
if ($LASTEXITCODE -ne 0) { throw "tar loi" }

$setup = @'
#!/usr/bin/env bash
set -euo pipefail
D="$1"
mkdir -p "$D"
tar -xzf /tmp/sbh-src.tgz -C "$D"
rm -f /tmp/sbh-src.tgz
cd "$D"
# Dam bao ket thuc dong LF
find . -type f \( -name '*.sh' -o -name '*.conf' -o -name '*.toml' -o -name '*.yml' -o -name '*.yaml' -o -name 'Dockerfile' -o -name '.env.example' \) -not -path './web/node_modules/*' -exec sed -i 's/\r$//' {} +
chmod +x deploy.sh nginx/*.sh backup/*.sh 2>/dev/null || true

# Docker CLI co the da co nhung daemon chua chay -> bat len
if command -v docker >/dev/null 2>&1 && ! docker info >/dev/null 2>&1; then
  echo ">> Docker daemon chua chay, dang bat..."
  echo "   docker: $(command -v docker)"
  if command -v snap >/dev/null 2>&1 && snap list docker >/dev/null 2>&1; then
    snap start --enable docker || true
  fi
  systemctl unmask docker.service docker.socket containerd.service 2>/dev/null || true
  systemctl enable --now containerd 2>/dev/null || true
  systemctl enable --now docker.socket docker.service 2>/dev/null || true
  for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 2; done
  if ! docker info >/dev/null 2>&1; then
    echo "!! Van khong bat duoc Docker. Chan doan:"
    systemctl status docker --no-pager -l 2>&1 | tail -25 || true
    journalctl -u docker --no-pager -n 30 2>&1 || true
    dpkg -l | grep -Ei 'docker|containerd' || true
    snap list 2>/dev/null | grep -i docker || true
    echo ">> Thu cai lai Docker chinh thuc..."
    curl -fsSL https://get.docker.com | sh
    systemctl enable --now docker
    docker info >/dev/null 2>&1 || { echo "!! Docker van loi, dung lai"; exit 1; }
  fi
  echo ">> Docker OK: $(docker --version)"
fi

port_free() { ! ss -ltnH "( sport = :$1 )" | grep -q .; }
pick() { for p in "$@"; do if port_free "$p"; then echo "$p"; return; fi; done; echo ""; }

rh() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }
if [ ! -f .env ]; then
  # Neu 80/443 trong thi dung 80/443, nguoc lai chon cong khac (khong dung toi app dang chay)
  HP=$(pick 80 8080 8088 8090 8180); SP=$(pick 443 8443 8444 9443)
  [ -n "$HP" ] && [ -n "$SP" ] || { echo "Khong tim duoc cong trong"; exit 1; }
  cat > .env <<EOT
POSTGRES_PASSWORD=$(rh 16)
REDIS_PASSWORD=$(rh 16)
GARAGE_RPC_SECRET=$(rh 32)
GARAGE_ADMIN_TOKEN=$(rh 32)
S3_ACCESS_KEY=GK$(rh 12)
S3_SECRET_KEY=$(rh 32)
ADMIN_USERNAME=admin
ADMIN_PASSWORD=Sbh-$(rh 5)
HTTP_PORT=$HP
HTTPS_PORT=$SP
COOKIE_SECURE=false
DOMAIN=
EOT
  chmod 600 .env
fi
HP=$(grep '^HTTP_PORT=' .env | cut -d= -f2)
SP=$(grep '^HTTPS_PORT=' .env | cut -d= -f2)
echo "HTTP_PORT=$HP HTTPS_PORT=$SP"
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 22/tcp >/dev/null; ufw allow "$HP/tcp" >/dev/null; ufw allow "$SP/tcp" >/dev/null
fi
# deploy.sh in mat khau admin -> loc bo dong do
./deploy.sh 2>&1 | grep -v -i 'admin /'
echo "---- docker compose ps"
docker compose ps
echo "---- healthz"
curl -s "http://localhost:$HP/api/healthz"; echo
echo "---- docker stats"
docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}'
'@
$setupPath = Join-Path $tmp "sbh-setup.sh"
[IO.File]::WriteAllText($setupPath, ($setup -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding($false)))

& scp -o BatchMode=yes $tgz "${VpsHost}:/tmp/sbh-src.tgz"; if ($LASTEXITCODE -ne 0) { throw "scp loi" }
& scp -o BatchMode=yes $setupPath "${VpsHost}:/tmp/sbh-setup.sh"; if ($LASTEXITCODE -ne 0) { throw "scp loi" }

Write-Host "== 3. Cai Docker (neu thieu), build va chay (lan dau 5-10 phut)" -ForegroundColor Cyan
Invoke-Remote "bash /tmp/sbh-setup.sh $RemoteDir; rc=`$?; rm -f /tmp/sbh-setup.sh; exit `$rc"

Write-Host "== 4. Luu mat khau admin vao file tren may nay (khong in ra)" -ForegroundColor Cyan
$pw = (& ssh @ssh $VpsHost "grep '^ADMIN_PASSWORD=' $RemoteDir/.env | cut -d= -f2").Trim()
$port = (& ssh @ssh $VpsHost "grep '^HTTP_PORT=' $RemoteDir/.env | cut -d= -f2").Trim()
$url = if ($port -eq "80") { "http://222.255.181.64" } else { "http://222.255.181.64:$port" }
$out = Join-Path $PSScriptRoot "MAT-KHAU-ADMIN-VPS.txt"
"So Ban Hang tren VPS $VpsHost`r`nURL: $url`r`nTai khoan: admin`r`nMat khau: $pw`r`n(Doi mat khau ngay sau khi dang nhap. Khong chia se file nay.)" | Out-File -Encoding utf8 $out
Write-Host "Da ghi: $out"

Write-Host "== 5. Kiem tra tu may Windows" -ForegroundColor Cyan
try {
  $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 "$url/api/healthz"
  Write-Host "Tu Windows: $($r.StatusCode) $($r.Content)" -ForegroundColor Green
} catch {
  Write-Host "Tu Windows KHONG mo duoc $url ($($_.Exception.Message)). Co the firewall cua nha cung cap VPS chan cong $port." -ForegroundColor Yellow
}

if ($Domain) {
  Write-Host "== 5b. Gan ten mien $Domain qua Caddy (HTTPS tu dong)" -ForegroundColor Cyan
  ipconfig /flushdns | Out-Null
  $dns = @(Resolve-DnsName $Domain -Type A -DnsOnly -Server 1.1.1.1 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress } | ForEach-Object IPAddress)
  if ($dns -notcontains "222.255.181.64") {
    Write-Host "DNS $Domain chua tro ve 222.255.181.64 (hien: $($dns -join ', ')). Them ban ghi A: ops -> 222.255.181.64, Proxy status = DNS only (may xam) tren Cloudflare roi chay lai script." -ForegroundColor Yellow
  } else {
    $caddy = @"
set -e
CF=/etc/caddy/Caddyfile
[ -f "`$CF" ] || { echo "Khong thay `$CF - Caddy cau hinh o cho khac, can xem tay"; exit 1; }
if grep -q '^$Domain' "`$CF"; then echo "Caddyfile da co $Domain"; else
  cp "`$CF" "`$CF.bak-sbh-`$(date +%Y%m%d%H%M%S)"
  printf '\n%s {\n\tencode gzip\n\treverse_proxy 127.0.0.1:$port\n}\n' '$Domain' >> "`$CF"
  if ! caddy validate --config "`$CF" --adapter caddyfile >/dev/null 2>&1; then
    echo "!! Caddyfile loi sau khi them, hoan tac"; cp "`$(ls -t `$CF.bak-sbh-* | head -1)" "`$CF"; exit 1
  fi
  systemctl reload caddy && echo "Da them $Domain vao Caddy va reload"
fi
cd $RemoteDir && sed -i 's/^COOKIE_SECURE=.*/COOKIE_SECURE=true/' .env && docker compose up -d api >/dev/null && echo "COOKIE_SECURE=true"
"@
    $caddyPath = Join-Path $tmp "sbh-caddy.sh"
    [IO.File]::WriteAllText($caddyPath, ($caddy -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding($false)))
    & scp -o BatchMode=yes $caddyPath "${VpsHost}:/tmp/sbh-caddy.sh"; if ($LASTEXITCODE -ne 0) { throw "scp loi" }
    Invoke-Remote "bash /tmp/sbh-caddy.sh; rc=`$?; rm -f /tmp/sbh-caddy.sh; exit `$rc"
    Start-Sleep -Seconds 15
    try {
      $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 30 "https://$Domain/api/healthz"
      Write-Host "https://$Domain -> $($r.StatusCode) $($r.Content)" -ForegroundColor Green
      $url = "https://$Domain"
      (Get-Content $out) -replace '^URL: .*', "URL: $url" | Out-File -Encoding utf8 $out
    } catch { Write-Host "Chua mo duoc https://$Domain ($($_.Exception.Message)). Caddy co the dang xin chung chi, thu lai sau 1-2 phut." -ForegroundColor Yellow }
  }
}

if (-not $SkipSshHardening) {
  Write-Host "== 6. Tat dang nhap SSH bang mat khau (xoa sshd_config.d/0.conf neu co)" -ForegroundColor Cyan
  Invoke-Remote "if [ -f /etc/ssh/sshd_config.d/0.conf ]; then mv /etc/ssh/sshd_config.d/0.conf /root/sshd-0.conf.bak && if sshd -t; then systemctl reload ssh || systemctl reload sshd; echo 'Da xoa 0.conf (ban sao: /root/sshd-0.conf.bak)'; else mv /root/sshd-0.conf.bak /etc/ssh/sshd_config.d/0.conf; echo 'sshd -t loi, da hoan tac'; fi; else echo 'Khong co 0.conf'; fi"
  & ssh @ssh $VpsHost "echo SSH bang khoa van OK"
  if ($LASTEXITCODE -ne 0) { Write-Host "CANH BAO: SSH lai bang khoa that bai!" -ForegroundColor Red }
}

Write-Host "`nXONG. Mo: $url  (tai khoan admin, mat khau trong MAT-KHAU-ADMIN-VPS.txt)" -ForegroundColor Green
