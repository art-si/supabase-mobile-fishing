#requires -Version 7.0
# Validate only local, unconfigured input with the real installer and CLI adapter.
$ErrorActionPreference = 'Stop'
$repository = Split-Path -Parent $PSScriptRoot
$workingDirectory = Join-Path $repository ('artifacts/amap-secret-setup/' + [guid]::NewGuid().ToString('N'))
$scriptDirectory = Join-Path $workingDirectory 'scripts'
$linkDirectory = Join-Path $workingDirectory 'supabase/.temp'
$null = New-Item -ItemType Directory -Path $scriptDirectory, $linkDirectory -Force
foreach ($name in @('configure-amap-web-service.ps1', 'private-supabase-cli.ps1')) {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $scriptDirectory
}
$installer = Join-Path $scriptDirectory 'configure-amap-web-service.ps1'
$inputPath = Join-Path $workingDirectory '.env.amap-web-service.local'
$link = Join-Path $linkDirectory 'project-ref'
function Assert-Refused([string]$reason) {
  try { $null = & $installer } catch {
    if ($_.Exception.Message.Contains($reason)) { return }
    throw
  }
  throw "Expected input validation to refuse the operation: $reason"
}
Assert-Refused 'unconfirmed linked Supabase project'
[IO.File]::WriteAllText($link, 'jupuypvmgjpnpntfetqv')
Assert-Refused 'input file is missing'
[IO.File]::WriteAllText($inputPath, 'AMAP_WEB_SERVICE_KEY=')
$status = (& $installer) | ConvertFrom-Json
if ($status.ready -or $status.applied -or $status.reason -ne 'awaiting_web_service_key') {
  throw 'An empty setting must wait for the owner to provide a key.'
}
[IO.File]::WriteAllText($inputPath, 'AMAP_WEB_SERVICE_KEY=?')
Assert-Refused 'Use only AMAP_WEB_SERVICE_KEY='
[IO.File]::WriteAllText($inputPath, (' ' * 4097))
Assert-Refused 'Unexpected input file size'
Write-Output 'Validated the project link and missing, empty, malformed and oversized configuration.'
