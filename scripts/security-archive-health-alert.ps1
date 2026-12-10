# Local best-effort warning for both collectors. No log contents are printed.
param([switch]$NoNotify)
$ErrorActionPreference='Stop'

function Get-ArchiveHealthReason($Entry, [DateTimeOffset]$Now, [string]$TaskState, [long]$TaskResult) {
  if ($null -eq $Entry) { return 'health_unreadable' }
  if ($TaskState -eq 'Disabled') { return 'collector_disabled' }
  if ($TaskState -notin @('Ready','Running','Queued')) { return 'health_unreadable' }
  if ($TaskState -eq 'Ready' -and $TaskResult -ne 0) { return 'collector_failed' }
  if ($Entry.outcome -ne 'success' -or $Entry.audit_complete -ne $true) { return 'capture_incomplete' }
  if ($null -eq $Entry.coverage -or $Entry.coverage.state -ne 'windows_overlap') { return 'coverage_unverified' }
  try { $when=[DateTimeOffset]::Parse([string]$Entry.timestamp) } catch { return 'health_unreadable' }
  if ($when -gt $Now.AddMinutes(5)) { return 'clock_invalid' }
  if (($Now-$when).TotalHours -gt 18) { return 'snapshot_stale' }
  return 'no_new_warning'
}

# A later successful snapshot does not fill an earlier missed window. Keep
# reporting a recorded gap until it has been investigated and recovered.
function Get-ArchiveHistoryReason($Entries) {
  foreach ($entry in $Entries) {
    if ($entry.coverage.state -eq 'window_gap') { return 'historical_gap_unresolved' }
  }
  return 'no_new_warning'
}

$folder='D:/spa/.artifacts/FishingSecuritySnapshots'
$healthFile=Join-Path $folder 'archive-health.ndjson'
$reason='health_unreadable'
try {
  $entries=@(Get-Content -LiteralPath $healthFile | ForEach-Object { $_ | ConvertFrom-Json })
  if ($entries.Count -eq 0) { throw 'No archive health records' }
  $entry=$entries[-1]
  $task=Get-ScheduledTask -TaskName FishingSecurityLogSnapshot
  $info=Get-ScheduledTaskInfo -TaskName FishingSecurityLogSnapshot
  $reason=Get-ArchiveHealthReason $entry ([DateTimeOffset]::UtcNow) ([string]$task.State) ([long]$info.LastTaskResult)
  if ($reason -eq 'no_new_warning') { $reason=Get-ArchiveHistoryReason $entries }
} catch { $reason='health_unreadable' }

$cloudReason='cloud_health_unreadable'
try {
  $cloudOutput=& pwsh -NoProfile -File 'D:/spa/supabase-mobile-fishing/scripts/prepare-security-archive.ps1' -Health
  $cloud=$cloudOutput|ConvertFrom-Json
  if($cloud.reason -in @('no_new_warning','cloud_schedule_disabled','cloud_archive_stale','cloud_window_incomplete','cloud_capacity_warning','cloud_logs_token_expiring')){$cloudReason=$cloud.reason}
}catch{$cloudReason='cloud_health_unreadable'}
if($reason -eq 'no_new_warning' -and $cloudReason -ne 'no_new_warning'){$reason=$cloudReason}

if ($NoNotify) {
  [PSCustomObject]@{reason=$reason;cloud_reason=$cloudReason;warning=($reason -ne 'no_new_warning')} | ConvertTo-Json -Compress
} else {
  # This file contains only a timestamp and fixed status code, never IPs, IDs or log data.
  try {
    $event=[ordered]@{timestamp=[DateTimeOffset]::UtcNow.ToString('O');reason=$reason;cloud_reason=$cloudReason}
    [IO.File]::AppendAllText((Join-Path $folder 'health-alert.ndjson'),(($event|ConvertTo-Json -Compress)+[Environment]::NewLine),[Text.UTF8Encoding]::new($false))
  } catch { $reason='health_unreadable' }
  if ($reason -ne 'no_new_warning') {
    try {
      $shell=New-Object -ComObject WScript.Shell
      $null=$shell.Popup('钓友集安全日志归档存在时间缺口、执行失败、容量或令牌到期问题。请检查本机与 Supabase 云端归档健康状态。',30,'钓友集安全日志提醒',48)
    } catch { [Console]::Error.WriteLine('Local log health warning could not be displayed.') }
  }
}
if ($reason -ne 'no_new_warning') { exit 1 }
