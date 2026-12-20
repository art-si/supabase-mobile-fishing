#requires -Version 7.0
# Uses only the existing Supabase CLI default credential, never enumerates credentials.
# Default: read-only status. -Prepare: prebind the hook with all sending disabled.
# -EnableLogin: enable phone + hook routing, requiring delivery to remain disabled.
# -EnableDelivery / -DisableDelivery: toggle SMS delivery for mainland numbers.
# -EmailStatus / -ConfigureEmailChange: inspect or update only the email change template.
# -ConfigureQqSmtp <sender>: interactive QQ SMTP setup, then apply the email change template.
param([switch]$Prepare, [switch]$EnableLogin, [switch]$ConfigurePassword, [switch]$EmailStatus,
  [switch]$ConfigureEmailChange, [string]$ConfigureQqSmtp,
  [switch]$EnableDelivery, [Alias('DisableTestDelivery')][switch]$DisableDelivery)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$projectRef = 'jupuypvmgjpnpntfetqv'
$apiRoot = "https://api.supabase.com/v1/projects/$projectRef"
$hookUri = "https://$projectRef.supabase.co/functions/v1/send-sms-hook"
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class FishingSupabaseCredential {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  private struct Credential {
    public UInt32 Flags; public UInt32 Type; public IntPtr TargetName; public IntPtr Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public UInt32 CredentialBlobSize; public IntPtr CredentialBlob; public UInt32 Persist;
    public UInt32 AttributeCount; public IntPtr Attributes; public IntPtr TargetAlias; public IntPtr UserName;
  }
  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]
  private static extern bool Read(string target, UInt32 type, UInt32 flags, out IntPtr value);
  [DllImport("advapi32.dll")] private static extern void CredFree(IntPtr value);
  public static string ReadCliDefault() {
    IntPtr value;
    if (!Read("Supabase CLI:supabase", 1, 0, out value)) return null;
    try {
      var cred = Marshal.PtrToStructure<Credential>(value);
      var bytes = new byte[cred.CredentialBlobSize];
      Marshal.Copy(cred.CredentialBlob, bytes, 0, bytes.Length);
      try { return Encoding.UTF8.GetString(bytes); } finally { Array.Clear(bytes, 0, bytes.Length); }
    } finally { CredFree(value); }
  }
}
'@
$token = $null
$headers = $null
$authConfig = $null
$hookSecret = $null
$idempotencySecret = $null
$newSecrets = @()
function Invoke-ProjectApi([string]$Path, [string]$Method = 'GET', [object]$Body = $null) {
  $requestOptions = @{ Uri = "$apiRoot$Path"; Method = $Method; Headers = $headers; TimeoutSec = 25; MaximumRedirection = 0 }
  if ($null -ne $Body) {
    $requestOptions.ContentType = 'application/json'
    $requestOptions.Body = ConvertTo-Json -InputObject $Body -Depth 8 -Compress
  }
  try {
    $result = Invoke-RestMethod @requestOptions
    return $result
  } catch {
    # Upstream bodies or request dumps can contain secrets: never emit them.
    $responseProperty = $_.Exception.PSObject.Properties['Response']
    $status = if ($responseProperty -and $responseProperty.Value) { [int]$responseProperty.Value.StatusCode } else { 0 }
    if (($ConfigureEmailChange -or $ConfigureQqSmtp) -and $Method -eq 'PATCH' -and $status -eq 400 -and
        $_.ErrorDetails.Message -match '(?i)custom.smtp|smtp.provider|default.smtp|free.plan|free.tier|custom email provider') {
      throw 'The email service requires custom SMTP or a plan supporting template changes.'
    }
    throw "Project configuration request failed (HTTP $status). Sensitive diagnostics withheld."
  }
}
function Set-FishingQqSmtp([string]$Sender) {
  if ($Sender -notmatch '^[1-9][0-9]{4,11}@qq\.com$' -or $authConfig.smtp_host -or [Console]::IsInputRedirected) {
    throw 'Expected an interactive console, a numeric QQ email and no existing custom SMTP.'
  }
  $python = (Get-Command python.exe -CommandType Application | Select-Object -First 1).Source
  # Pass the code only through stdin, never through argv, environment variables or files.
  $probe = @'
import smtplib, ssl, sys
try:
    with smtplib.SMTP_SSL("smtp.qq.com", 465, timeout=10, context=ssl.create_default_context()) as client:
        client.login(sys.argv[1], sys.stdin.readline().strip())
except smtplib.SMTPAuthenticationError:
    sys.exit(2)
except Exception:
    sys.exit(1)
'@
  Write-Host "钓友集 · QQ 邮箱发信设置  |  $Sender"
  Write-Host "仅连接 QQ 邮箱验证授权，并保存到钓友集 Supabase ($projectRef)。不会发送测试邮件。"
  Write-Host '验证通过后自动启用 8 位绑定邮箱验证码。留空按回车取消。'
  $secret = Read-Host '请粘贴 16 位 QQ 邮箱授权码，按回车确认（请勿输入 QQ 密码）' -AsSecureString
  try {
    $code = [Net.NetworkCredential]::new('', $secret).Password.Trim()
    if ($code -cnotmatch '^[a-zA-Z0-9]{16}$') { throw '未输入有效的 16 位授权码，未更改后台。' }
    $code | & $python -I -B -c $probe $Sender
    if ($LASTEXITCODE -eq 2) { throw 'QQ 邮箱拒绝授权，未更改后台。请确认邮箱和授权码。' }
    if ($LASTEXITCODE -ne 0) { throw '无法验证 QQ 邮箱连接，未更改后台。' }
    $current = Invoke-ProjectApi '/config/auth'
    if ($current.smtp_host -or $current.hook_send_email_enabled -or !$current.external_email_enabled -or
        !$current.mailer_secure_email_change_enabled -or $current.mailer_otp_length -ne 8) {
      throw 'Email settings changed while waiting. No changes made.'
    }
    $null = Invoke-ProjectApi '/config/auth' 'PATCH' @{
      smtp_host = 'smtp.qq.com'
      smtp_port = '465'
      smtp_admin_email = $Sender
      smtp_user = $Sender
      smtp_sender_name = '钓友集'
      smtp_pass = $code
    }
  } finally {
    $code = $null
    $secret.Dispose()
  }
  $saved = Invoke-ProjectApi '/config/auth'
  if ($saved.smtp_host -ne 'smtp.qq.com' -or $saved.smtp_port -ne '465' -or
      $saved.smtp_user -ne $Sender -or $saved.smtp_admin_email -ne $Sender -or $saved.smtp_sender_name -ne '钓友集') {
    throw 'Could not verify SMTP settings. Check email status before retrying.'
  }
}
function Secret-Digest([string]$Value) {
  [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($Value))).ToLowerInvariant()
}
function Auth-SecretDigest([string]$Value) {
  # Management API Auth config returns HMAC-SHA256 keyed by the project reference.
  $hmac = [Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($projectRef))
  try { [Convert]::ToHexString($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes($Value))).ToLowerInvariant() }
  finally { $hmac.Dispose() }
}
try {
  if (@(@($Prepare, $EnableLogin, $ConfigurePassword, $EnableDelivery, $DisableDelivery, $EmailStatus, $ConfigureEmailChange, $ConfigureQqSmtp) | Where-Object { $_ }).Count -gt 1) { throw 'Configuration operations must be separate.' }
  if ($ConfigureQqSmtp) { $ConfigureEmailChange = $true }
  $token = [FishingSupabaseCredential]::ReadCliDefault()
  if ($token -notmatch '^sbp_(oauth_)?[a-f0-9]{40}$') { throw 'Supabase CLI default login not available. No changes made.' }
  $headers = @{ Authorization = "Bearer $token" }
  $authConfig = Invoke-ProjectApi '/config/auth'
  if ($EmailStatus -or $ConfigureEmailChange) {
    $content = (Get-Content -LiteralPath (Join-Path $PSScriptRoot '../supabase/templates/email-change.html') -Raw -Encoding utf8).Replace([string][char]13,'').Trim()
    $subject = '钓友集 · 邮箱验证码'
    if ($ConfigureEmailChange) {
      if (!$authConfig.external_email_enabled -or $authConfig.hook_send_email_enabled -or
          !$authConfig.mailer_secure_email_change_enabled -or $authConfig.mailer_otp_length -ne 8 -or
          !$content.Contains('{{ .Token }}') -or $content -match 'ConfirmationURL|TokenHash|href=') {
        throw 'Unexpected email configuration. No changes made.'
      }
      if ($ConfigureQqSmtp) { Set-FishingQqSmtp $ConfigureQqSmtp }
      $null = Invoke-ProjectApi '/config/auth' 'PATCH' @{
        mailer_subjects_email_change = $subject
        mailer_templates_email_change_content = $content
      }
      $authConfig = Invoke-ProjectApi '/config/auth'
    }
    $template = [string]$authConfig.mailer_templates_email_change_content
    $matchesTemplate = $template -ceq $content -and $authConfig.mailer_subjects_email_change -ceq $subject
    if ($ConfigureEmailChange -and !$matchesTemplate) { throw 'Email change template readback mismatch.' }
    [pscustomobject]@{
      Project = $projectRef
      EmailEnabled = $authConfig.external_email_enabled
      SiteHost = ([uri]$authConfig.site_url).Host
      SitePort = ([uri]$authConfig.site_url).Port
      RedirectHosts = @($authConfig.uri_allow_list.Split(',') | ForEach-Object {
        if ($_ -match '^https?://[a-z0-9.-]+(:[0-9]+)?(/|$)') { ([uri]$_).Host }
      } | Select-Object -Unique)
      CustomHook = $authConfig.hook_send_email_enabled
      CustomSmtp = [bool]$authConfig.smtp_host
      QqSmtp = $authConfig.smtp_host -eq 'smtp.qq.com' -and $authConfig.smtp_port -eq '465'
      EmailLimitPerHour = $authConfig.rate_limit_email_sent
      DoubleConfirm = $authConfig.mailer_secure_email_change_enabled
      OTPCharacters = $authConfig.mailer_otp_length
      ExpirySeconds = $authConfig.mailer_otp_exp
      MinimumInterval = $authConfig.smtp_max_frequency
      EmailChangeTemplate = [bool]$template
      MatchesTemplate = $matchesTemplate
      ContainsCode = $template -match '\{\{\s*\.Token\s*\}\}'
      ContainsLink = $template -match 'ConfirmationURL|TokenHash|href='
    } | ConvertTo-Json -Compress
    return
  }
  $stored = @(Invoke-ProjectApi '/secrets')
  if ($DisableDelivery) {
    $null = Invoke-ProjectApi '/secrets' 'POST' @(@{ name = 'SMS_DELIVERY_ENABLED'; value = 'false' })
    $stored = @(Invoke-ProjectApi '/secrets')
    if (@($stored | Where-Object { $_.name -eq 'SMS_DELIVERY_ENABLED' -and $_.value -eq (Secret-Digest 'false') }).Count -ne 1) {
      throw 'Could not confirm SMS delivery is disabled. Do not make further OTP requests.'
    }
  }
  if ($EnableDelivery) {
    if (-not $authConfig.external_phone_enabled -or -not $authConfig.hook_send_sms_enabled -or
        $authConfig.hook_send_sms_uri -ne $hookUri -or $authConfig.sms_autoconfirm -or
        [string]::IsNullOrEmpty($authConfig.hook_send_sms_secrets) -or
        $authConfig.sms_otp_length -ne 6 -or $authConfig.sms_otp_exp -ne 300 -or
        $authConfig.sms_max_frequency -lt 60) { throw 'Auth configuration is not ready for SMS delivery.' }
    foreach ($required in @('SEND_SMS_HOOK_SECRET', 'SMS_IDEMPOTENCY_SECRET', 'ALIYUN_PNVS_ACCESS_KEY_ID',
        'ALIYUN_PNVS_ACCESS_KEY_SECRET', 'ALIYUN_PNVS_SIGN_NAME', 'ALIYUN_PNVS_TEMPLATE_CODE',
        'ALIYUN_PNVS_SCHEME_NAME', 'SMS_OTP_EXPIRY_SECONDS', 'SMS_MIN_INTERVAL_SECONDS')) {
      if (@($stored | Where-Object name -eq $required).Count -ne 1) { throw 'Required server configuration is missing. Delivery remains unchanged.' }
    }
    $null = Invoke-ProjectApi '/secrets' 'POST' @(@{ name = 'SMS_DELIVERY_ENABLED'; value = 'true' })
    $stored = @(Invoke-ProjectApi '/secrets')
    if (@($stored | Where-Object { $_.name -eq 'SMS_DELIVERY_ENABLED' -and $_.value -eq (Secret-Digest 'true') }).Count -ne 1) {
      # Fail closed if activation cannot be confirmed.
      $null = Invoke-ProjectApi '/secrets' 'POST' @(@{ name = 'SMS_DELIVERY_ENABLED'; value = 'false' })
      throw 'Could not confirm delivery activation. Sending disabled again.'
    }
  }
  if ($ConfigurePassword) {
    if (@($stored | Where-Object { $_.name -eq 'SMS_DELIVERY_ENABLED' -and $_.value -eq (Secret-Digest 'false') }).Count -ne 1) {
      throw 'Password preparation requires SMS delivery to remain disabled.'
    }
    $null = Invoke-ProjectApi '/config/auth' 'PATCH' @{
      password_min_length = 8
      password_required_characters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789'
      security_update_password_require_reauthentication = $true
      # A freshly verified SMS session can recover a forgotten password.
      security_update_password_require_current_password = $false
      refresh_token_rotation_enabled = $true
    }
    $authConfig = Invoke-ProjectApi '/config/auth'
    if ($authConfig.password_min_length -ne 8 -or
        $authConfig.password_required_characters -ne 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789' -or
        -not $authConfig.security_update_password_require_reauthentication -or
        $authConfig.security_update_password_require_current_password -or
        -not $authConfig.refresh_token_rotation_enabled) { throw 'Password configuration readback mismatch.' }
    $stored = @(Invoke-ProjectApi '/secrets')
  }
  if ($Prepare) {
    if ($authConfig.external_phone_enabled -or $authConfig.hook_send_sms_enabled) {
      throw 'Phone or SMS hook already enabled. Refusing to overwrite active configuration.'
    }
    $existingAuthDigest = [string]$authConfig.hook_send_sms_secrets
    $hookEntries = @($stored | Where-Object name -eq 'SEND_SMS_HOOK_SECRET')
    if (-not [string]::IsNullOrEmpty($existingAuthDigest) -or $hookEntries.Count -gt 0) {
      throw 'Existing hook secret found. Refusing automatic rotation; inspect the existing setup instead.'
    }
    $hookSecret = 'v1,whsec_' + [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $newSecrets += @{ name = 'SEND_SMS_HOOK_SECRET'; value = $hookSecret }
    $newSecrets += @{ name = 'SMS_DELIVERY_ENABLED'; value = 'false' }
    if (@($stored | Where-Object name -eq 'SMS_IDEMPOTENCY_SECRET').Count -eq 0) {
      $idempotencySecret = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
      $newSecrets += @{ name = 'SMS_IDEMPOTENCY_SECRET'; value = $idempotencySecret }
    }
    $null = Invoke-ProjectApi '/secrets' 'POST' $newSecrets
    $stored = @(Invoke-ProjectApi '/secrets')
    foreach ($entry in $newSecrets) {
      $verified = @($stored | Where-Object name -eq $entry.name)
      if ($verified.Count -ne 1 -or $verified[0].value -ne (Secret-Digest $entry.value)) {
        throw 'Edge secret digest verification failed. Auth remains unchanged; do not enable sending.'
      }
    }
    $null = Invoke-ProjectApi '/config/auth' 'PATCH' @{
      external_phone_enabled = $false
      sms_autoconfirm = $false
      hook_send_sms_enabled = $false
      hook_send_sms_uri = $hookUri
      hook_send_sms_secrets = $hookSecret
    }
    $authConfig = Invoke-ProjectApi '/config/auth'
    if ($authConfig.hook_send_sms_uri -ne $hookUri -or
        $authConfig.hook_send_sms_secrets -ne (Auth-SecretDigest $hookSecret) -or
        $authConfig.external_phone_enabled -or $authConfig.sms_autoconfirm -or $authConfig.hook_send_sms_enabled) {
      throw 'Auth readback did not match the disabled prepared configuration. Do not enable sending.'
    }
  }
  if ($EnableLogin) {
    $requiredSecrets = @('SEND_SMS_HOOK_SECRET', 'SMS_IDEMPOTENCY_SECRET', 'ALIYUN_PNVS_ACCESS_KEY_ID', 'ALIYUN_PNVS_ACCESS_KEY_SECRET', 'ALIYUN_PNVS_SIGN_NAME', 'ALIYUN_PNVS_TEMPLATE_CODE')
    foreach ($required in $requiredSecrets) {
      if (@($stored | Where-Object name -eq $required).Count -ne 1) { throw 'Required server configuration missing. Login was not enabled.' }
    }
    $delivery = @($stored | Where-Object name -eq 'SMS_DELIVERY_ENABLED')
    if ($delivery.Count -ne 1 -or $delivery[0].value -ne (Secret-Digest 'false')) {
      throw 'This preparation requires SMS delivery to remain disabled.'
    }
    if ($authConfig.hook_send_sms_uri -ne $hookUri -or [string]::IsNullOrEmpty($authConfig.hook_send_sms_secrets)) { throw 'Hook binding missing. Login was not enabled.' }
    $null = Invoke-ProjectApi '/config/auth' 'PATCH' @{
      external_phone_enabled = $true
      sms_autoconfirm = $false
      hook_send_sms_enabled = $true
      sms_otp_exp = 300
      sms_otp_length = 6
      sms_max_frequency = 60
    }
    $authConfig = Invoke-ProjectApi '/config/auth'
    if (-not $authConfig.external_phone_enabled -or -not $authConfig.hook_send_sms_enabled -or $authConfig.sms_autoconfirm -or $authConfig.sms_otp_exp -ne 300 -or $authConfig.sms_otp_length -ne 6) { throw 'Login configuration readback mismatch; inspect before proceeding.' }
  }
  $secretNames = @($stored | ForEach-Object { $_ } | ForEach-Object { $_.name })
  [pscustomobject]@{
    Project = $projectRef
    Prepared = [bool]$Prepare
    PhoneEnabled = [bool]$authConfig.external_phone_enabled
    AutoConfirm = [bool]$authConfig.sms_autoconfirm
    HookEnabled = [bool]$authConfig.hook_send_sms_enabled
    HookUriMatches = $authConfig.hook_send_sms_uri -eq $hookUri
    HookSecretConfigured = -not [string]::IsNullOrEmpty($authConfig.hook_send_sms_secrets)
    SmsDeliveryDisabled = @($stored | Where-Object { $_.name -eq 'SMS_DELIVERY_ENABLED' -and $_.value -eq (Secret-Digest 'false') }).Count -eq 1
    OtpLength = $authConfig.sms_otp_length
    OtpExpirySeconds = $authConfig.sms_otp_exp
    MinimumIntervalSeconds = $authConfig.sms_max_frequency
    CaptchaEnabled = [bool]$authConfig.security_captcha_enabled
    SignupDisabled = [bool]$authConfig.disable_signup
    PasswordMinimumLength = $authConfig.password_min_length
    PasswordLettersAndDigits = $authConfig.password_required_characters -eq 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789'
    PasswordReauthentication = [bool]$authConfig.security_update_password_require_reauthentication
    PasswordRecoveryViaFreshSms = -not [bool]$authConfig.security_update_password_require_current_password
    RefreshTokenRotation = [bool]$authConfig.refresh_token_rotation_enabled
    SignNameMatches = @($stored | Where-Object { $_.name -eq 'ALIYUN_PNVS_SIGN_NAME' -and $_.value -eq (Secret-Digest '恒创联众') }).Count -eq 1
    TemplateMatches = @($stored | Where-Object { $_.name -eq 'ALIYUN_PNVS_TEMPLATE_CODE' -and $_.value -eq (Secret-Digest '100001') }).Count -eq 1
    EdgeHookSecretConfigured = $secretNames -contains 'SEND_SMS_HOOK_SECRET'
    IdempotencySecretConfigured = $secretNames -contains 'SMS_IDEMPOTENCY_SECRET'
    AliyunIdConfigured = $secretNames -contains 'ALIYUN_PNVS_ACCESS_KEY_ID'
    AliyunSecretConfigured = $secretNames -contains 'ALIYUN_PNVS_ACCESS_KEY_SECRET'
    SmsDispatchRequestsFromHelper = 0
  } | ConvertTo-Json -Compress
} finally {
  $token = $null; $headers = $null; $authConfig = $null; $hookSecret = $null; $idempotencySecret = $null; $newSecrets = @(); $stored = $null
}
