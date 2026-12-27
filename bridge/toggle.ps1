# One key for everything. Press: start her server, open her window, start a voice call in the Claude app.
# Press again during a call: end the call and close her window (the server then stops by itself).
# -DryRun does all of it except pressing the call button, so the microphone stays off.
param([switch]$DryRun)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
$port = 5189
$log = Join-Path $env:TEMP "companion-toggle.log"
function Write-Step($text) { "$(Get-Date -Format HH:mm:ss.fff) $text" | ForEach-Object { Add-Content $log $_ -Encoding utf8; $_ } }
function Stop-WithMessage($text) {
  Write-Step "FAILED $text"
  if (-not $DryRun) { [void](New-Object -ComObject WScript.Shell).Popup($text, 8, "Companion", 48) }
  exit 1
}

$mutex = New-Object Threading.Mutex($false, "CompanionToggle")
if (-not $mutex.WaitOne(0)) { exit }                       # already busy with the last key press
Set-Content $log "" -Encoding utf8

. (Join-Path $PSScriptRoot "claude-app.ps1")
function Wait-Control($type, $name, $seconds) {
  $until = (Get-Date).AddSeconds($seconds)
  do { $e = Find-Control $type $name; if ($e) { return $e }; Start-Sleep -Milliseconds 250 } while ((Get-Date) -lt $until)
}
# Every call belongs to one session, so the conversation carries on. Its link is in session.txt.
$sessionFile = Join-Path $PSScriptRoot "session.txt"
if (-not (Test-Path $sessionFile)) { Stop-WithMessage "Copy bridge\session.example.txt to bridge\session.txt and paste the link of your Claude Code session." }
$link = "$(Get-Content $sessionFile -TotalCount 1)".Trim()
if ($link -notmatch '^claude://claude\.ai/[\w/-]+/(local_[\w-]+)$') { Stop-WithMessage "bridge\session.txt doesn't hold a session link." }
$sessionId = $Matches[1]
function Test-Session {
  $window = Get-ClaudeWindow
  if (-not $window) { return $false }
  $document = New-Object Windows.Automation.PropertyCondition($UIA::ControlTypeProperty, [Windows.Automation.ControlType]::Document)
  foreach ($page in [Win]::Pages($window)) {
    try {
      foreach ($d in $UIA::FromHandle($page).FindAll("Subtree", $document)) {
        $value = $null
        if ($d.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$value) -and $value.Current.Value -like "https://claude.ai/*$sessionId*") { return $true }
      }
    } catch { }
  }
  return $false
}


# ---- In a call already? Then this press ends it.
$end = Find-Control $button "End call"
if ($end) {
  Write-Step "call is on: ending it"
  if (-not $DryRun) { Invoke-Control $end }
  $her = [Win]::Companion()
  if ($her -ne [IntPtr]::Zero) { [void][Win]::PostMessage($her, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) }
  Write-Step "done"; exit
}

# ---- Her server
function Test-Server { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
if (-not (Test-Server)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { Stop-WithMessage "Node.js was not found, so her server can't start." }
  $env:COMPANION_AUTOSTOP = "1"
  Start-Process $node -ArgumentList "`"$root\bridge\server.mjs`"" -WorkingDirectory $root -WindowStyle Hidden
  for ($i = 0; $i -lt 40 -and -not (Test-Server); $i++) { Start-Sleep -Milliseconds 150 }
  if (-not (Test-Server)) { Stop-WithMessage "Her server didn't start. Run 'node bridge/server.mjs' in the tasha folder to see why." }
}
Write-Step "server is up"

# ---- The desktop pet if it is installed, else her window. desktop\main.js remembers the view used last
$electron = Join-Path $root "desktop\node_modules\electron\dist\electron.exe"
$view = try { (Get-Content (Join-Path $root "desktop\view.json") -Raw -ErrorAction Stop | ConvertFrom-Json).view } catch { "pet" }
if ($view -in "pet", "peek" -and (Test-Path $electron)) {
  Start-Process $electron -ArgumentList "`"$root\desktop`""     # already running? then this only makes her show herself
} elseif ([Win]::Companion() -eq [IntPtr]::Zero) {
  $browser = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($browser) { Start-Process $browser -ArgumentList "--app=http://localhost:$port", "--window-size=720,450" } else { Start-Process "http://localhost:$port" }
}
Write-Step "window is open"

# ---- The call, always in the same session
$window = Get-ClaudeWindow
if ($window -and [Win]::IsIconic($window)) { [void][Win]::ShowWindow($window, 9) }
$there = $false
for ($i = 0; $i -lt 4 -and -not $there; $i++) { $there = Test-Session; if (-not $there -and $window) { Start-Sleep -Milliseconds 250 } }
if (-not $there) {
  Write-Step "opening the companion session"
  Start-Process $link                                        # starts the app too, if it was closed
  $until = (Get-Date).AddSeconds(45); $again = (Get-Date).AddSeconds(15)
  while (-not ($there = Test-Session) -and (Get-Date) -lt $until) {
    Start-Sleep -Milliseconds 300
    if ((Get-Date) -gt $again) { Start-Process $link; $again = $until }   # a link sent while the app was still loading can get lost
  }
  if (-not $there) { Stop-WithMessage "The companion session didn't open. If it was archived or deleted, put another session's link in bridge\session.txt." }
}
Write-Step "companion session is showing"
$talk = Wait-Control $button "Talk to Claude" 15
if (-not $talk) { Stop-WithMessage "Couldn't find the Talk to Claude button in the companion session." }
Write-Step "found Talk to Claude"
if ($DryRun) { Write-Step "dry run: not pressing it"; exit }
Invoke-Control $talk
if (Wait-Control $button "End call" 12) { Write-Step "call started" }
else { Write-Step "pressed, but no End call button appeared within 12 s" }
