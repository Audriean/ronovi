# Draws Rovix avatars with RCCService. It asks the site for work, so no port has to be opened.
# With -RccHost it uses an RCCService that already runs on that computer and shares its content\rovix folder as -Store.
param([string]$RccFolder, [string]$Site = 'https://rovix.win', [string]$RobloxKey, [string]$RccHost, [string]$Store, [switch]$SkipFirewall, [switch]$Once)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$port = 64989
$settingsFile = Join-Path $PSScriptRoot 'settings.json'
$script:service = $null
$rcc = if ($RccHost) { $RccHost } else { '127.0.0.1' }

function Say($text, $color = 'Gray') { Write-Host ('{0:HH:mm:ss}  {1}' -f (Get-Date), $text) -ForegroundColor $color }

function Read-Settings {
  if ($env:RENDER_KEY) { return [pscustomobject]@{ rccFolder = ''; robloxKey = ''; key = $env:RENDER_KEY.Trim() } }
  if (Test-Path $settingsFile) {
    # People paste folders with single backslashes and keys that were split over lines, so both are put right first.
    $text = (Get-Content $settingsFile -Raw) -replace '[\r\n]+' -creplace '(?<!\\)((?:\\\\)*)\\(?!\\|u[0-9a-f]{4})', '$1\\'
    $saved = $text | ConvertFrom-Json
    if (-not $saved.PSObject.Properties['robloxKey']) { $saved | Add-Member robloxKey ''; Save-Settings $saved }
    return $saved
  }
  $bytes = New-Object byte[] 32
  $random = [Security.Cryptography.RandomNumberGenerator]::Create()
  $random.GetBytes($bytes)
  $random.Dispose()
  $settings = [pscustomobject]@{ rccFolder = ''; robloxKey = ''; key = -join ($bytes | ForEach-Object { $_.ToString('x2') }) }
  Save-Settings $settings
  return $settings
}
# A key that comes from the environment isn't written to disk.
function Save-Settings($settings) { if (-not $env:RENDER_KEY) { $settings | ConvertTo-Json | Set-Content $settingsFile -Encoding ASCII } }

# The Roblox key is kept in the Windows profile, encrypted for this Windows user, so it outlives this folder.
$savedKey = Join-Path (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Rovix') 'roblox-key.txt'
function Read-SavedKey {
  if ($RccHost -or -not (Test-Path $savedKey)) { return '' }
  try { return (New-Object Net.NetworkCredential('', (ConvertTo-SecureString ([IO.File]::ReadAllText($savedKey).Trim())))).Password } catch { return '' }
}
function Save-Key($key) {
  if ($RccHost) { return }
  try {
    New-Item (Split-Path $savedKey) -ItemType Directory -Force | Out-Null
    [IO.File]::WriteAllText($savedKey, (ConvertFrom-SecureString (ConvertTo-SecureString $key -AsPlainText -Force)))
    if ((Read-SavedKey) -cne $key) { throw 'It could not be read back.' }
  } catch { Say "The key could not be saved for next time: $($_.Exception.Message)" Yellow; return }
  if ($settings.robloxKey) { $settings.robloxKey = ''; Save-Settings $settings }
}

function Find-Rcc($settings) {
  $folder = @($RccFolder, $settings.rccFolder, $PSScriptRoot, (Split-Path $PSScriptRoot)) | Where-Object { $_ -and (Test-Path (Join-Path $_ 'RCCService.exe')) } | Select-Object -First 1
  while (-not $folder) {
    $answer = (Read-Host 'Folder that has RCCService.exe in it').Trim().Trim('"')
    if ($answer -and (Test-Path (Join-Path $answer 'RCCService.exe'))) { $folder = $answer } else { Say 'RCCService.exe is not in that folder.' Yellow }
  }
  $folder = (Resolve-Path $folder).ProviderPath
  if ($settings.rccFolder -ne $folder) { $settings.rccFolder = $folder; Save-Settings $settings }
  return $folder
}

# RCCService runs any script sent to its port and reports to its old owner's site, so it gets no network at all.
function Protect-Rcc($exe) {
  $blocked = @(Get-NetFirewallApplicationFilter -Program $exe -ErrorAction SilentlyContinue | Get-NetFirewallRule | Where-Object { $_.Action -eq 'Block' -and $_.Enabled -eq 'True' } | ForEach-Object { "$($_.Direction)" } | Select-Object -Unique)
  if ($blocked.Count -ge 2) { return }
  Say 'Windows will ask for permission to block RCCService from the network.' Yellow
  $path = $exe.Replace("'", "''")
  $command = "foreach (`$way in 'Inbound', 'Outbound') { New-NetFirewallRule -DisplayName `"Rovix: block RCCService (`$way)`" -Direction `$way -Program '$path' -Action Block -Profile Any -ErrorAction Stop | Out-Null }"
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
  $done = Start-Process powershell -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', $encoded
  if ($done.ExitCode -ne 0) { throw 'RCCService could not be blocked in Windows Firewall, so it was not started.' }
}

function Test-Port {
  $client = New-Object Net.Sockets.TcpClient
  try { $client.Connect($rcc, $port); return $true } catch { return $false } finally { $client.Close() }
}
function Start-Rcc($folder) {
  if (Test-Port) { return }
  if ($RccHost) {
    for ($i = 0; $i -lt 90; $i++) { Start-Sleep -Seconds 1; if (Test-Port) { return } }
    throw "RCCService does not answer on $RccHost."
  }
  Say 'Starting RCCService...'
  $script:service = Start-Process (Join-Path $folder 'RCCService.exe') -ArgumentList '-Console' -WorkingDirectory $folder -WindowStyle Minimized -PassThru
  for ($i = 0; $i -lt 150; $i++) { Start-Sleep -Milliseconds 200; if (Test-Port) { return } }
  throw 'RCCService did not start.'
}
function Stop-Rcc {
  # Where RCCService runs by itself, this file asks for it to be started again.
  if ($RccHost) { [IO.File]::WriteAllBytes((Join-Path $store 'restart'), (New-Object byte[] 0)); Start-Sleep -Seconds 3; return }
  if ($script:service -and -not $script:service.HasExited) { $script:service.Kill(); $script:service.WaitForExit(5000) | Out-Null }
  $script:service = $null
}

function Invoke-Rcc($namespace, $code) {
  $text = [Security.SecurityElement]::Escape($code)
  $envelope = "<?xml version=`"1.0`" encoding=`"UTF-8`"?><s:Envelope xmlns:s=`"http://schemas.xmlsoap.org/soap/envelope/`" xmlns:r=`"$namespace`"><s:Body><r:BatchJobEx><r:job><r:id>$([guid]::NewGuid())</r:id><r:expirationInSeconds>40</r:expirationInSeconds><r:category>0</r:category><r:cores>1</r:cores></r:job><r:script><r:name>avatar</r:name><r:script>$text</r:script></r:script></r:BatchJobEx></s:Body></s:Envelope>"
  $reply = Invoke-WebRequest "http://${rcc}:$port/" -Method Post -UseBasicParsing -TimeoutSec 60 -ContentType 'text/xml; charset=utf-8' -Headers @{ SOAPAction = "${namespace}BatchJobEx" } -Body ([Text.Encoding]::UTF8.GetBytes($envelope))
  $content = $reply.Content
  if ($content -is [byte[]]) { $content = [Text.Encoding]::UTF8.GetString($content) }
  return @(([xml]$content).SelectNodes("//*[local-name()='LuaValue']/*[local-name()='value']") | ForEach-Object { $_.InnerText })
}

# Puts item files where RCCService can read them and returns the ids that are there. Roblox only gives some items out with an API key.
function Get-Assets($ids) {
  if (-not @($ids).Count) { return @() }
  return @([RovixAssets]::Fetch([long[]]@($ids), $store, $roblox))
}
# The files each item needs are remembered, so RCCService is only asked once per item.
function Get-Needed($items) {
  $new = @($items | Where-Object { -not (Test-Path (Join-Path $store "$_.list")) })
  if ($new.Count) {
    $answer = @(Invoke-Rcc $namespace ('MODE="list" ' + (Format-Items $new) + "`n" + $lua))
    $lines = @([string]$answer[0] -split "`n" | Where-Object { $_ -match '^\d{1,18} \d{1,18}$' })
    foreach ($id in $new) { [IO.File]::WriteAllText((Join-Path $store "$id.list"), (@($lines | Where-Object { $_.StartsWith("$id ") } | ForEach-Object { $_.Split(' ')[1] } | Select-Object -Unique -First 100) -join "`n")) }
  }
  return @($items | ForEach-Object { [IO.File]::ReadAllText((Join-Path $store "$_.list")) -split "`n" } | Where-Object { $_ } | Select-Object -Unique -First 400)
}
function Format-Items($ids) { 'ITEMS={' + ((@($ids) | ForEach-Object { '{"' + $_ + '"}' }) -join ',') + '}' }

function Convert-Colors($colors) {
  $names = @{ head = 'Head'; torso = 'Torso'; leftArm = 'Left Arm'; rightArm = 'Right Arm'; leftLeg = 'Left Leg'; rightLeg = 'Right Leg' }
  $parts = foreach ($name in $names.Keys) {
    $hex = [string]$colors.$name
    if ($hex -notmatch '^#[0-9a-f]{6}$') { throw "The color for $name is not valid." }
    '["{0}"]={{{1},{2},{3}}}' -f $names[$name], [Convert]::ToInt32($hex.Substring(1, 2), 16), [Convert]::ToInt32($hex.Substring(3, 2), 16), [Convert]::ToInt32($hex.Substring(5, 2), 16)
  }
  return $parts -join ','
}

function New-Avatar($job) {
  $ids = @($job.items | Where-Object { $_ } | ForEach-Object { [long]$_.id })
  $present = @(Get-Assets $ids)
  $absent = @($ids | Where-Object { $present -notcontains $_ })
  $ready = @(if ($present.Count) { Get-Assets (Get-Needed $present) })
  $mode = if ($job.frames) { "MODE=`"spin`" FRAMES=$([int]$job.frames)" } else { 'MODE="draw"' }
  $setup = "$mode $(Format-Items $present) COLORS={$(Convert-Colors $job.colors)} READY={" + (($ready | ForEach-Object { '["' + $_ + '"]=true' }) -join ',') + "}`n"
  $result = @(Invoke-Rcc $namespace ($setup + $lua))
  if ($job.frames) {
    if ($result.Count -ne [int]$job.frames) { throw 'RCCService did not draw every side.' }
    return @{ id = $job.id; frames = @($result | ForEach-Object { $_ -replace '\s' }) }
  }
  if ($result.Count -lt 2) { throw 'RCCService sent no picture back.' }
  $absent += @("$($result[2])" -split ',' | Where-Object { $_ } | ForEach-Object { [long]$_ })
  return @{ id = $job.id; body = $result[0] -replace '\s'; head = $result[1] -replace '\s'; missing = $absent }
}

# Reads one key press at a time, because a normal question cuts long keys off. Shows stars, so the key can't end up in a screenshot.
function Read-Key {
  Write-Host '  Paste it here (right-click or Ctrl+V), then press Enter: ' -NoNewline
  $text = New-Object Text.StringBuilder
  while ($true) {
    $press = [Console]::ReadKey($true)
    $char = $press.KeyChar
    if ($press.Key -eq 'Enter') {
      # A key that was copied over several lines brings its line ends along.
      Start-Sleep -Milliseconds 300
      if ([Console]::KeyAvailable) { continue }
      break
    }
    if ($press.Key -eq 'Backspace') { if ($text.Length) { $text.Length--; Write-Host "`b `b" -NoNewline }; continue }
    $added = if ([int]$char -eq 22) { [string](Get-Clipboard -Raw) } else { [string]$char }
    foreach ($one in $added.ToCharArray()) {
      if ([int]$one -le 32 -or $one -eq '"') { continue }
      [void]$text.Append($one)
      if ($text.Length -le 20) { Write-Host '*' -NoNewline }
    }
  }
  Write-Host "  ($($text.Length) characters)"
  return $text.ToString()
}
# Roblox only gives this shirt out with a key.
function Test-Key($key) {
  try { $answer = [RovixAssets]::Check(6786214304, $key) } catch { Say "Roblox could not be asked about the key: $($_.Exception.InnerException.Message)" Yellow; return $true }
  if ($null -eq $answer) { Say 'Roblox API key: works. Newer clothes can be drawn.' Green; return $true }
  Say "Roblox API key: refused. Roblox answered: $answer" Red
  return $false
}
# Asks until there is a key that works or the player goes on without one.
function Request-Key($key) {
  $ask = -not $RccHost -and -not $Once -and -not [Console]::IsInputRedirected
  while ($true) {
    if ($key -and (Test-Key $key)) { if ($settings.robloxKey -or $key -cne (Read-SavedKey)) { Save-Key $key }; return $key }
    if (-not $key) { Say 'Roblox API key: none, so newer clothes can not be drawn.' Yellow }
    if (-not $ask) { return $key }
    Write-Host ''
    Write-Host '  Make a key at https://create.roblox.com/dashboard/credentials' -ForegroundColor White
    Write-Host '  Add "legacy-assets" to it with the permission legacy-asset:manage, and allow the IP address 0.0.0.0/0.'
    Write-Host '  To go on without a key, only press Enter.'
    $answer = Read-Key
    Write-Host ''
    if (-not $answer) { return $key }
    $key = $answer
  }
}

function Send-Site($path, $body) {
  $json = ConvertTo-Json $body -Depth 5 -Compress
  Invoke-RestMethod "$Site/api/render/$path" -Method Post -TimeoutSec 60 -ContentType 'application/json' -Headers @{ Authorization = "Bearer $($settings.key)" } -Body $json
}

$settings = Read-Settings
$roblox = "$(@($RobloxKey, $env:ROBLOX_KEY, $settings.robloxKey, (Read-SavedKey)) | Where-Object { $_ } | Select-Object -First 1)" -replace '\s'
$folder = Find-Rcc $settings
$exe = Join-Path $folder 'RCCService.exe'
if (-not $SkipFirewall -and -not $RccHost) { Protect-Rcc $exe }
Add-Type -Path (Join-Path $PSScriptRoot 'Assets.cs') -IgnoreWarnings -WarningAction SilentlyContinue
$lua = Get-Content (Join-Path $PSScriptRoot 'avatar.lua') -Raw
$store = if ($Store) { $Store } else { Join-Path (Join-Path $folder 'content') 'rovix' }
New-Item $store -ItemType Directory -Force | Out-Null
# Copies of RCCService are often patched to another domain, and its commands carry that domain.
$found = [regex]::Match([Text.Encoding]::GetEncoding(28591).GetString([IO.File]::ReadAllBytes($exe)), 'http://[\w.-]{4,40}/(?=RCCServiceSoap)')
if (-not $found.Success) { throw 'This RCCService.exe has a different job interface, so it can not be used.' }
$namespace = $found.Value

Say "Site: $Site" Cyan
Say "RCCService: $folder" Cyan
$roblox = Request-Key $roblox
# With a new key, avatars that miss something are drawn again.
$keyFile = Join-Path $store 'key-used'
$keyName = if ($roblox) { [RovixAssets]::Name($roblox) } else { '' }
$again = $keyName -and -not ((Test-Path $keyFile) -and [IO.File]::ReadAllText($keyFile) -eq $keyName)
# The first drawing after a start is slow, so it happens before anyone waits for it.
$gray = '#a3a2a5'
$blank = [pscustomobject]@{ id = ''; items = @(); colors = [pscustomobject]@{ head = $gray; torso = $gray; leftArm = $gray; rightArm = $gray; leftLeg = $gray; rightLeg = $gray } }
try { Start-Rcc $folder; New-Avatar $blank | Out-Null; Say 'RCCService is ready.' Green } catch { Say "RCCService could not draw: $($_.Exception.Message)" Red; Stop-Rcc }
$connected = $false
$failures = 0
try {
  while ($true) {
    $job = $null
    try {
      $job = (Send-Site 'next' @{ version = 2; again = [bool]$again }).job
      if ($again) { [IO.File]::WriteAllText($keyFile, $keyName); $again = $false }
      if (-not $connected) { Say 'Connected. Avatars are drawn as players change them. Keep this window open.' Green; $connected = $true }
    } catch {
      $connected = $false
      $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
      if ($status -in 401, 404) {
        Say 'The site does not know this key yet. In Cloudflare, open the website Worker, then Settings, then Variables and Secrets,' Yellow
        Say 'and add a Secret named RENDER_KEY with this value:' Yellow
        Write-Host "`n  $($settings.key)`n" -ForegroundColor White
        Say 'Waiting for it...' Yellow
      } else { Say "The site did not answer: $($_.Exception.Message)" Yellow }
      if ($Once) { exit 1 }
      Start-Sleep -Seconds 30
      continue
    }
    if ($job) {
      try {
        Start-Rcc $folder
        $watch = [Diagnostics.Stopwatch]::StartNew()
        $picture = New-Avatar $job
        $picture.seconds = [Math]::Round($watch.Elapsed.TotalSeconds, 2)
        Send-Site 'done' $picture | Out-Null
        $failures = 0
        $what = if ($job.frames) { '3D view' } else { 'Avatar' }
        $note = if (@($picture.missing | Where-Object { $_ }).Count) { " Not drawn: $($picture.missing -join ', ')" } else { '' }
        Say ("{0} drawn in {1:n1} s.{2}" -f $what, $watch.Elapsed.TotalSeconds, $note)
      } catch {
        Say "Could not draw an avatar: $($_.Exception.Message)" Red
        Stop-Rcc
        $failures++
        Start-Sleep -Seconds ([Math]::Min(5 * $failures, 60))
      }
      continue
    }
    if ($Once) { break }
    # The site holds the question until there is work, so there is no need to wait here.
  }
} finally { if (-not $RccHost) { Stop-Rcc } }
