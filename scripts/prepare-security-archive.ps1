#requires -Version 7.0
# Uses the already-authorized local Supabase CLI login only. No key is printed.
param([switch]$Prepare,[switch]$Verify,[switch]$Health,[string]$WindowEnd)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$projectRef='jupuypvmgjpnpntfetqv'
$keyPath='D:/spa/.artifacts/FishingSecuritySnapshots/cloud-archive-keys.dpapi'
Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
$helper=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'prepare-sms-hook.ps1'))
$type=[regex]::Matches($helper,"(?s)Add-Type\s+-TypeDefinition\s+@'\r?\n(?<source>.*?)\r?\n'@")
if($type.Count -ne 1 -or !$type[0].Groups['source'].Value.Contains('class FishingSupabaseCredential')){throw 'Credential helper missing'}
Add-Type -TypeDefinition $type[0].Groups['source'].Value
$token=$null;$headers=$null;$keys=$null;$plain=$null;$step='credential'
function Invoke-ArchiveApi([string]$Path,[string]$Method='GET',[object]$Body=$null) {
  $opts=@{Uri="https://api.supabase.com/v1/projects/$projectRef$Path";Method=$Method;Headers=$headers;TimeoutSec=40;MaximumRedirection=0}
  if($null -ne $Body){$opts.ContentType='application/json';$opts.Body=ConvertTo-Json -InputObject $Body -Depth 8 -Compress}
  try {Invoke-RestMethod @opts} catch {$status=0;if($_.Exception.PSObject.Properties['Response'] -and $_.Exception.Response){$status=[int]$_.Exception.Response.StatusCode};throw "ARCHIVE_API_HTTP_$status"}
}
function Digest([string]$Value){[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($Value))).ToLowerInvariant()}
try {
  $token=[FishingSupabaseCredential]::ReadCliDefault()
  if(!$token){throw 'Local project credential unavailable'}
  $headers=@{Authorization="Bearer $token"}
  $step='project'
  $project=Invoke-ArchiveApi ''
  if($project.id -ne $projectRef -or $project.name -ne 'fishing' -or $project.status -ne 'ACTIVE_HEALTHY'){throw 'Unexpected project'}
  $step='secret-names'
  $stored=Invoke-ArchiveApi '/secrets'
  if(@($stored|Where-Object name -eq 'FISHING_LOGS_READ_TOKEN').Count -ne 1){throw 'Scoped Logs Read secret missing'}
  if($Health){
    $step='cloud-health'
    $sql=@'
select jsonb_build_object(
  'last_success',(select max(updated_at) from fishing_private.security_archive_runs where state='succeeded'),
  'failed_windows',(select count(*) from fishing_private.security_archive_runs where state='failed' or (state='running' and lease_until<clock_timestamp())),
  'missing_windows',(select count(*) from generate_series((select min(window_end) from fishing_private.security_archive_runs),date_trunc('hour',clock_timestamp()-interval '10 minutes')-interval '15 minutes',interval '1 hour') expected where not exists(select 1 from fishing_private.security_archive_runs r where r.window_end=expected and r.state='succeeded')),
  'usage',public.fishing_archive_usage(),
  'schedule_active',(select active from cron.job where jobname='fishing-security-archive')
) as health;
'@
    $rows=Invoke-ArchiveApi '/database/query' 'POST' @{query=$sql}
    if(@($rows|ForEach-Object {$_}).Count -ne 1){throw 'Unexpected health response'}
    $cloudHealth=$rows[0].health
    if($cloudHealth -is [string]){$cloudHealth=$cloudHealth|ConvertFrom-Json}
    $reason='no_new_warning'
    if(!$cloudHealth.schedule_active){$reason='cloud_schedule_disabled'}
    elseif(!$cloudHealth.last_success -or [DateTimeOffset]::Parse($cloudHealth.last_success) -lt [DateTimeOffset]::UtcNow.AddHours(-2)){$reason='cloud_archive_stale'}
    elseif($cloudHealth.failed_windows -gt 0 -or $cloudHealth.missing_windows -gt 0){$reason='cloud_window_incomplete'}
    elseif($null -eq $cloudHealth.usage -or $cloudHealth.usage.projectBytes -gt 450MB -or $cloudHealth.usage.archiveBytes -gt 230MB){$reason='cloud_capacity_warning'}
    elseif([DateTimeOffset]::UtcNow -gt [DateTimeOffset]::Parse('2027-02-24T00:00:00Z')){$reason='cloud_logs_token_expiring'}
    [PSCustomObject]@{reason=$reason;warning=($reason -ne 'no_new_warning');schedule_active=$cloudHealth.schedule_active;failed_windows=$cloudHealth.failed_windows;missing_windows=$cloudHealth.missing_windows;last_success=$cloudHealth.last_success;archive_bytes=$cloudHealth.usage.archiveBytes;token_expires='2027-03-10'}|ConvertTo-Json -Compress
    if($reason -ne 'no_new_warning'){exit 1};exit 0
  }
  if($Prepare -and $Verify){throw 'Choose setup or verification'}
  if(!$Prepare -and !$Verify){[PSCustomObject]@{project=$projectRef;scoped_log_secret_present=$true;local_recovery_key_present=(Test-Path -LiteralPath $keyPath)}|ConvertTo-Json -Compress;exit 0}
  $step='key-custody'
  if(Test-Path -LiteralPath $keyPath){
    $plain=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($keyPath),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    $keys=[Text.Encoding]::UTF8.GetString($plain)|ConvertFrom-Json
  }else{
    if($Verify){throw 'Recovery key not available'}
    if(@($stored|Where-Object name -in @('FISHING_ARCHIVE_AES_KEY','FISHING_ARCHIVE_HMAC_KEY')).Count){throw 'Existing cloud keys cannot be rotated automatically'}
    $keys=@{project=$projectRef;version=1;created_at=[DateTimeOffset]::UtcNow.ToString('o');aes=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant();hmac=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()}
    $plain=[Text.Encoding]::UTF8.GetBytes(($keys|ConvertTo-Json -Compress))
    $encrypted=[Security.Cryptography.ProtectedData]::Protect($plain,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    $file=[IO.File]::Open($keyPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$file.Write($encrypted);$file.Flush($true)}finally{$file.Dispose()}
  }
  if($keys.project -ne $projectRef -or $keys.version -ne 1 -or $keys.aes -notmatch '^[a-f0-9]{64}$' -or $keys.hmac -notmatch '^[a-f0-9]{64}$'){throw 'Invalid recovery key file'}
  $recovered=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($keyPath),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
  try{$check=[Text.Encoding]::UTF8.GetString($recovered)|ConvertFrom-Json;if($check.aes -ne $keys.aes -or $check.hmac -ne $keys.hmac){throw 'Recovery readback mismatch'}}finally{[Array]::Clear($recovered,0,$recovered.Length);$check=$null}
  if($Verify){
    $step='cloud-recovery'
    $env:FISHING_OPERATIONS_TOKEN=$token;$env:FISHING_OPERATIONS_AES=$keys.aes;$env:FISHING_OPERATIONS_HMAC=$keys.hmac
    try {
      $argsList=@((Join-Path $PSScriptRoot 'verify-security-archive.mjs'));if($WindowEnd){$argsList+=$WindowEnd}
      & node @argsList
      $verifyExit=$LASTEXITCODE
    }finally{
      Remove-Item Env:/FISHING_OPERATIONS_TOKEN,Env:/FISHING_OPERATIONS_AES,Env:/FISHING_OPERATIONS_HMAC -ErrorAction SilentlyContinue
    }
    exit $verifyExit
  }
  $entries=@(@{name='FISHING_ARCHIVE_AES_KEY';value=$keys.aes},@{name='FISHING_ARCHIVE_HMAC_KEY';value=$keys.hmac})
  foreach($entry in $entries){$existing=@($stored|Where-Object name -eq $entry.name);if($existing.Count -and $existing[0].value -ne (Digest $entry.value)){throw 'Cloud key differs; refusing rotation'}}
  $null=Invoke-ArchiveApi '/secrets' 'POST' $entries
  $stored=Invoke-ArchiveApi '/secrets'
  foreach($entry in $entries){if(@($stored|Where-Object {$_.name -eq $entry.name -and $_.value -eq (Digest $entry.value)}).Count -ne 1){throw 'Secret digest mismatch'}}
  $sql="do `$`$ begin if not exists(select 1 from vault.secrets where name='fishing_security_archive_hmac') then perform vault.create_secret('$($keys.hmac)','fishing_security_archive_hmac','HMAC for scoped security log archive scheduler'); end if; if not exists(select 1 from vault.secrets where name='fishing_security_archive_aes') then perform vault.create_secret('$($keys.aes)','fishing_security_archive_aes','Owner-only recovery copy of archive AES key'); end if; if not exists(select 1 from vault.decrypted_secrets where name='fishing_security_archive_hmac' and decrypted_secret='$($keys.hmac)') or not exists(select 1 from vault.decrypted_secrets where name='fishing_security_archive_aes' and decrypted_secret='$($keys.aes)') then raise exception 'ARCHIVE_KEY_MISMATCH'; end if; end `$`$;"
  $null=Invoke-ArchiveApi '/database/query' 'POST' @{query=$sql}
  [PSCustomObject]@{project=$projectRef;cloud_secrets_verified=$true;scheduler_vault_verified=$true;recovery_key_dpapi_verified=$true;recovery_key_vault_verified=$true;log_token_expires='2027-03-10'}|ConvertTo-Json -Compress
}catch{$code=if($_.Exception.Message -match '^ARCHIVE_API_HTTP_[0-9]+$'){$_.Exception.Message}else{$_.Exception.GetType().Name};$line=$_.InvocationInfo.ScriptLineNumber;Write-Output "Archive setup incomplete (step=$step, line=$line, code=$code). Keys and provider diagnostics withheld.";exit 1}
finally{if($plain){[Array]::Clear($plain,0,$plain.Length)};$token=$null;$headers=$null;$keys=$null;$entries=$null}
