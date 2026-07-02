$VPS_IP = "147.93.3.29"
$VPS_USER = "root"
$APP_NAME = "tdp-erp-core"
$REMOTE_PATH = "/opt/tdp/apps/$APP_NAME"
$IDENTITY_FILE = "$HOME\.ssh\id_rsa"
$SSH_ID_OPT = if (Test-Path $IDENTITY_FILE) { "-i `"$IDENTITY_FILE`"" } else { "" }

Write-Host "INICIANDO DEPLOY TDP: $APP_NAME" -ForegroundColor Cyan

Write-Host "--- Verificando build local ---" -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "--- Empaquetando proyecto ---" -ForegroundColor Cyan
if (Test-Path "tdp-erp-core-deploy.tar.gz") { Remove-Item "tdp-erp-core-deploy.tar.gz" -Force }

tar `
  --exclude=".git" `
  --exclude="node_modules" `
  --exclude="dist" `
  --exclude="tdp-erp-core-deploy.tar.gz" `
  -czf "tdp-erp-core-deploy.tar.gz" .

Write-Host "--- Subiendo paquete al VPS ---" -ForegroundColor Cyan
scp $SSH_ID_OPT .\tdp-erp-core-deploy.tar.gz "${VPS_USER}@${VPS_IP}:/tmp/tdp-erp-core-deploy.tar.gz"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$bashCmd = @"
set -e
mkdir -p $REMOTE_PATH
cd $REMOTE_PATH

if [ -f .env ]; then
  cp .env /tmp/tdp-erp-core.env.bak
fi

rm -rf ./*
tar -xzf /tmp/tdp-erp-core-deploy.tar.gz -C $REMOTE_PATH

if [ -f /tmp/tdp-erp-core.env.bak ]; then
  cp /tmp/tdp-erp-core.env.bak $REMOTE_PATH/.env
else
  echo "ERROR: No existe .env previo en servidor. Crea $REMOTE_PATH/.env antes de desplegar."
  exit 1
fi

docker compose build
docker compose up -d

rm /tmp/tdp-erp-core-deploy.tar.gz

docker ps --filter "name=tdp-erp-core"
"@

$bashCmd = $bashCmd -replace "`r", ""

Write-Host "--- Ejecutando deploy remoto ---" -ForegroundColor Cyan
ssh $SSH_ID_OPT "${VPS_USER}@${VPS_IP}" "bash -c `"$bashCmd`""
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "DEPLOY COMPLETADO" -ForegroundColor Green
