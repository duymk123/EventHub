$ErrorActionPreference = "Stop"

$serviceDir = $PSScriptRoot
$python = Join-Path $serviceDir ".venv\Scripts\python.exe"
$modelDir = Join-Path $serviceDir "models"

if (-not (Test-Path $python)) {
    throw "Python environment not found. Create it with: py -3.12 -m venv face-service/.venv"
}
foreach ($model in @("det_10g.onnx", "w600k_r50.onnx", "minifasnet_v2_2.7.onnx", "minifasnet_v1se_4.0.onnx")) {
    if (-not (Test-Path (Join-Path $modelDir $model))) {
        throw "Model missing: $model. Run the local model setup first."
    }
}

$env:FACE_MODEL_DIR = $modelDir
$env:FACE_EMBEDDING_KEY = if ($env:FACE_EMBEDDING_KEY) { $env:FACE_EMBEDDING_KEY } else { "vWZrRAZMXpSzwQnh+akwtBs9/bVzzzCPMNUeerfRJJ8=" }
$env:DB_HOST = if ($env:DB_HOST) { $env:DB_HOST } else { "localhost" }
$env:DB_PORT = if ($env:DB_PORT) { $env:DB_PORT } else { "3306" }
$env:DB_NAME = if ($env:DB_NAME) { $env:DB_NAME } else { "eventhub_face" }
$env:DB_USERNAME = if ($env:DB_USERNAME) { $env:DB_USERNAME } else { "root" }
$env:DB_PASSWORD = if ($env:DB_PASSWORD) { $env:DB_PASSWORD } else { "root" }
$env:KEYCLOAK_ISSUER = if ($env:KEYCLOAK_ISSUER) { $env:KEYCLOAK_ISSUER } else { "http://localhost:8180/realms/eventhub" }
$env:KEYCLOAK_JWK_SET_URI = if ($env:KEYCLOAK_JWK_SET_URI) { $env:KEYCLOAK_JWK_SET_URI } else { "http://localhost:8180/realms/eventhub/protocol/openid-connect/certs" }
$env:EVENTHUB_JWT_AUDIENCE = if ($env:EVENTHUB_JWT_AUDIENCE) { $env:EVENTHUB_JWT_AUDIENCE } else { "eventhub-api" }
$env:INTERNAL_CLIENTS = if ($env:INTERNAL_CLIENTS) { $env:INTERNAL_CLIENTS } else { "eventhub-ticket-service" }
$env:FACE_CONSENT_VERSION = if ($env:FACE_CONSENT_VERSION) { $env:FACE_CONSENT_VERSION } else { "2026-12-v1" }

Push-Location $serviceDir
try {
    & $python -m uvicorn app.main:app --host 127.0.0.1 --port 8087 --workers 1 --no-server-header
} finally {
    Pop-Location
}
