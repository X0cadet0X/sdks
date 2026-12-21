[CmdletBinding()]
param(
    [string]$Python = "py",
    [string]$Name = "sdks",
    [switch]$Clean
)

$ErrorActionPreference = "Stop"

$Tools = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $Tools
Set-Location $Root

function Stop-Build([string]$Message) {
    Write-Host "СБОРКА ОСТАНОВЛЕНА: $Message" -ForegroundColor Red
    exit 1
}

if ($env:OS -ne "Windows_NT") { Stop-Build "сборка exe выполняется на Windows 11" }

$Required = @("app\server.py", "app\routes.py", "app\session.py", "adapters\schema.sql", "adapters\seed.py", "adapters\db_sqlite.py", "core\services.py", "ui\index.html", "ui\app.js", "web\transport_local.js")
foreach ($item in $Required) {
    if (-not (Test-Path (Join-Path $Root $item))) { Stop-Build "нет обязательного пути: $item" }
}

foreach ($package in @("app", "core", "adapters")) {
    $init = Join-Path $Root "$package\__init__.py"
    if (-not (Test-Path $init)) { New-Item -ItemType File -Path $init | Out-Null }
}

if ($Clean) {
    foreach ($item in @("var\build", "var\$Name.spec", "dist\$Name.exe")) {
        $target = Join-Path $Root $item
        if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    }
    Write-Host "предыдущие артефакты удалены"
}

$Venv = Join-Path $Root "var\venv-build"
$Vpy = Join-Path $Venv "Scripts\python.exe"

if (-not (Test-Path $Vpy)) {
    New-Item -ItemType Directory -Force -Path (Join-Path $Root "var") | Out-Null
    if ($Python -eq "py") { & py -3.12 -m venv $Venv } else { & $Python -m venv $Venv }
    if ($LASTEXITCODE -ne 0) { Stop-Build "не удалось создать виртуальное окружение" }
}

& $Vpy -m pip install --upgrade pip pyinstaller
if ($LASTEXITCODE -ne 0) { Stop-Build "не удалось установить PyInstaller" }

& $Vpy -m PyInstaller `
    --onefile `
    --name $Name `
    --distpath dist `
    --workpath var\build `
    --specpath var `
    --add-data "ui;ui" `
    --add-data "web;web" `
    --add-data "adapters\schema.sql;adapters" `
    --hidden-import sqlite3 `
    --noconfirm `
    app\server.py

if ($LASTEXITCODE -ne 0) { Stop-Build "PyInstaller завершился с ошибкой" }

$Exe = Join-Path $Root "dist\$Name.exe"
if (-not (Test-Path $Exe)) { Stop-Build "исполняемый файл не появился в dist" }

$Size = [math]::Round((Get-Item $Exe).Length / 1MB, 2)
Write-Host ""
Write-Host "готово: $Exe" -ForegroundColor Green
Write-Host "размер: $Size МБ"
Write-Host "запуск двойным кликом: сервер только на 127.0.0.1, база в профиле пользователя"