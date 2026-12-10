# Deterministic local checks: no real logs, task mutation or visible notifications.
$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot '../scripts/security-archive-health-alert.ps1'
$tokens=$null;$errors=$null
$tree=[Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Health monitor syntax invalid'}
$definition=$tree.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-ArchiveHealthReason'},$true)
if(!$definition){throw 'Health function missing'}
. ([scriptblock]::Create($definition.Extent.Text))
$historyDefinition=$tree.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-ArchiveHistoryReason'},$true)
if(!$historyDefinition){throw 'Health history function missing'}
. ([scriptblock]::Create($historyDefinition.Extent.Text))
$now=[DateTimeOffset]::Parse('2026-01-02T12:00:00Z')
function Entry([string]$Outcome,[string]$Coverage,[DateTimeOffset]$When,[bool]$Audit=$true) {
  [pscustomobject]@{outcome=$Outcome;coverage=[pscustomobject]@{state=$Coverage};timestamp=$When.ToString('O');audit_complete=$Audit}
}
$cases=@(
  @{name='no new warning';entry=(Entry 'success' 'windows_overlap' $now);state='Ready';result=0;expected='no_new_warning'},
  @{name='running';entry=(Entry 'success' 'windows_overlap' $now);state='Running';result=267009;expected='no_new_warning'},
  @{name='disabled';entry=(Entry 'success' 'windows_overlap' $now);state='Disabled';result=0;expected='collector_disabled'},
  @{name='unknown task';entry=(Entry 'success' 'windows_overlap' $now);state='Unknown';result=0;expected='health_unreadable'},
  @{name='task failure';entry=(Entry 'success' 'windows_overlap' $now);state='Ready';result=1;expected='collector_failed'},
  @{name='partial audit';entry=(Entry 'partial' 'windows_overlap' $now $false);state='Ready';result=0;expected='capture_incomplete'},
  @{name='window gap';entry=(Entry 'success' 'window_gap' $now);state='Ready';result=0;expected='coverage_unverified'},
  @{name='unknown window';entry=(Entry 'success' 'unknown' $now);state='Ready';result=0;expected='coverage_unverified'},
  @{name='stale';entry=(Entry 'success' 'windows_overlap' $now.AddHours(-19));state='Ready';result=0;expected='snapshot_stale'},
  @{name='future';entry=(Entry 'success' 'windows_overlap' $now.AddMinutes(6));state='Ready';result=0;expected='clock_invalid'},
  @{name='unreadable';entry=$null;state='Ready';result=0;expected='health_unreadable'}
)
foreach($case in $cases) {
  $actual=Get-ArchiveHealthReason $case.entry $now $case.state $case.result
  if($actual -ne $case.expected){throw "Incorrect health classification: $($case.name)"}
  Write-Output "PASS $($case.name)"
}
$history=@((Entry 'success' 'windows_overlap' $now.AddHours(-2)),(Entry 'success' 'window_gap' $now.AddHours(-1)),(Entry 'success' 'windows_overlap' $now))
if((Get-ArchiveHistoryReason $history) -ne 'historical_gap_unresolved'){throw 'A later success hid a historical gap'}
if((Get-ArchiveHistoryReason @((Entry 'success' 'unknown' $now),(Entry 'success' 'windows_overlap' $now))) -ne 'no_new_warning'){throw 'Unexpected historical gap'}
Write-Output 'PASS historical gap persists after a successful capture'
Write-Output 'PASS unknown initial coverage is not invented as a gap'
