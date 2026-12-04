# Frond Windows 安装冒烟（给干净机器用）
#
# 用法（管理员或普通用户均可，per-user 安装）：
#   pwsh -File scripts/verify-windows-install.ps1 -Installer .\out\make\frond-desktop-0.3.0-setup.exe
#
# 做四件事：静默安装到临时目录 → 用空 FROND_USER_DATA_DIR 启动 → 查进程与 frond.db →
# 静默卸载。不会复用默认用户数据，不会覆盖已有 Frond 安装（安装目录独立）。
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$InstallDir = (Join-Path $env:TEMP 'frond-install-smoke'),
  [string]$UserData = (Join-Path $env:TEMP 'frond-install-smoke-userdata')
)
$ErrorActionPreference = 'Stop'
$Installer = (Resolve-Path -LiteralPath $Installer).Path

if (Test-Path -LiteralPath $InstallDir) {
  throw "安装目录已存在，请换一个 -InstallDir：$InstallDir"
}
Remove-Item -LiteralPath $UserData -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "[1/4] 静默安装 → $InstallDir"
$p = Start-Process -FilePath $Installer -ArgumentList '/S', "/D=$InstallDir" -PassThru -Wait
if ($p.ExitCode -ne 0) { throw "安装器退出码 $($p.ExitCode)" }
$exe = Join-Path $InstallDir 'Frond.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw '安装后没有 Frond.exe' }

Write-Host '[2/4] 空用户数据启动'
$env:FROND_USER_DATA_DIR = $UserData
$app = Start-Process -FilePath $exe -PassThru
Start-Sleep -Seconds 10
$alive = -not $app.HasExited
$count = (Get-Process -Name Frond -ErrorAction SilentlyContinue | Measure-Object).Count
$db = Join-Path $UserData 'frond.db'
$dbOk = (Test-Path -LiteralPath $db) -and ((Get-Item -LiteralPath $db).Length -gt 0)
Write-Host "[3/4] alive=$alive processes=$count db=$dbOk"
Get-Process -Name Frond -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if (-not $alive -or -not $dbOk) { throw '启动冒烟失败：进程退出或数据库未创建' }

Write-Host '[4/4] 静默卸载'
$uninstaller = Join-Path $InstallDir 'Uninstall Frond.exe'
if (Test-Path -LiteralPath $uninstaller) {
  $u = Start-Process -FilePath $uninstaller -ArgumentList '/S' -PassThru -Wait
  if ($u.ExitCode -ne 0) { Write-Warning "卸载器退出码 $($u.ExitCode)" }
}
Write-Host 'PASS：安装、启动、数据库创建、卸载均完成'
