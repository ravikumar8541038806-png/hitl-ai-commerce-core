# Run only after production approval, deployment and Worker secret configuration.
$ErrorActionPreference = 'Stop'
$target = 'https://hitl-ai-commerce-core.ktravi181229.workers.dev/api/webhooks/telegram-public'
function Read-PublicBotValue([string]$Prompt) {
    $inputValue = Read-Host -Prompt $Prompt -AsSecureString
    try { return [System.Net.NetworkCredential]::new('', $inputValue).Password }
    finally { $inputValue.Dispose() }
}
function Invoke-PublicBotRequest([string]$Method, [hashtable]$Payload) {
    try {
        $answer = Invoke-RestMethod -Method Post -Uri "https://api.telegram.org/bot$token/$Method" -ContentType 'application/json' -Body ($Payload | ConvertTo-Json -Compress) -TimeoutSec 15 -MaximumRedirection 0 -Verbose:$false -Debug:$false
    } catch { throw "Telegram request failed for $Method. Check credentials and connection." }
    if (-not $answer.ok) { throw "Telegram rejected $Method." }
    return $answer.result
}
try {
    $token = Read-PublicBotValue 'Public @StambhaOneBot token'
    if ($token -notmatch '^[0-9]+:[A-Za-z0-9_-]{30,}$') { throw 'Invalid token format.' }
    $identity = Invoke-PublicBotRequest 'getMe' @{}
    if (!$identity.is_bot -or $identity.username -ne 'StambhaOneBot') { throw 'Unexpected bot. No changes made.' }
    $before = Invoke-PublicBotRequest 'getWebhookInfo' @{}
    if ($before.url -and $before.url -ne $target) { throw 'A different webhook exists. No changes made.' }
    $secret = Read-PublicBotValue 'Dedicated PUBLIC_BOT_WEBHOOK_SECRET from the Worker'
    if ($secret -notmatch '^[A-Za-z0-9_-]{32,256}$') {throw 'Invalid webhook secret format.'}
    try {
        $probe = Invoke-RestMethod -Method Post -Uri $target -Headers @{'X-Telegram-Bot-Api-Secret-Token'=$secret} -Body '{}' -ContentType 'application/json' -TimeoutSec 15 -MaximumRedirection 0
    } catch { throw 'Worker did not accept the authenticated probe. No webhook changes made.' }
    if (!$probe.ok) { throw 'Unexpected probe result.' }
    $registered = Invoke-PublicBotRequest 'setWebhook' @{url=$target;secret_token=$secret;allowed_updates=@('message');drop_pending_updates=$false}
    $after = Invoke-PublicBotRequest 'getWebhookInfo' @{}
    if (!$registered -or $after.url -ne $target) {throw 'Webhook registration could not be verified.'}
    Write-Output 'Public webhook URL verified. Check /start and /help in Telegram before announcing availability.'
} finally {
    Remove-Variable token,secret -ErrorAction SilentlyContinue
}
