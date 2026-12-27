# One key for everything. Press: start Tasha on the desktop and start a voice call in the Claude app.
# Press again during a call: end it. She stays where she is.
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
# ---- In a call already? Then this press ends it.
$end = Find-Control $button "End call"
if ($end) {
  Write-Step "call is on: ending it"
  if (-not $DryRun) { Invoke-Control $end }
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

# ---- Tasha. Already there? Then this only makes her wave
$electron = Join-Path $root "desktop\node_modules\electron\dist\electron.exe"
if (-not (Test-Path $electron)) { Stop-WithMessage "Tasha isn't installed yet. Run 'npm install' in the desktop folder once." }
Start-Process $electron -ArgumentList "`"$root\desktop`""
Write-Step "Tasha is up"

# ---- The call goes to the session you used last: the one on screen, or else the one you looked at most recently
# The app notes when each session was last in view, in one small file per session. Only that time, the id and whether
# it is archived are read. The folder differs by how the app was installed, and by who is asking.
function Get-LastSession {
  $places = "$env:LOCALAPPDATA\Claude-Data\*", "$env:APPDATA\Claude", "$env:LOCALAPPDATA\Packages\Claude_*\LocalCache\Local\Claude-Data\*", "$env:LOCALAPPDATA\Packages\Claude_*\LocalCache\Roaming\Claude"
  $files = foreach ($place in $places) { Get-ChildItem "$place\claude-code-sessions\*\*\local_*.json" -ErrorAction SilentlyContinue }
  $best = 0; $id = $null
  foreach ($file in $files | Sort-Object LastWriteTime -Descending | Select-Object -First 25) {
    try { $text = [IO.File]::ReadAllText($file.FullName) } catch { continue }
    if ($text -match '"isArchived"\s*:\s*true' -or $text -notmatch '"lastFocusedAt"\s*:\s*(\d+)') { continue }
    $seen = [long]$Matches[1]
    if ($seen -gt $best) { $best = $seen; $id = $file.BaseName }
  }
  return $id
}
$window = Get-ClaudeWindow
if (-not $window) {
  Write-Step "starting the Claude app"
  Start-Process "claude://"
  for ($i = 0; $i -lt 150 -and -not (Get-ClaudeWindow); $i++) { Start-Sleep -Milliseconds 300 }
  $window = Get-ClaudeWindow
  if (-not $window) { Stop-WithMessage "The Claude app didn't open. Open it, then press the keys again." }
  Start-Sleep -Seconds 2
}
if ([Win]::IsIconic($window)) { [void][Win]::ShowWindow($window, 9); Start-Sleep -Milliseconds 400 }

$talk = Wait-Control $button "Talk to Claude" 1.5
if ($talk) { Write-Step "using the session on screen" }
else {
  $last = Get-LastSession
  if ($last) { Write-Step "opening the session used last"; Start-Process "claude://claude.ai/epitaxy/$last"; $talk = Wait-Control $button "Talk to Claude" 15 }
}
if (-not $talk) {                                            # no luck: the Code tab shows whatever was open there
  $code = Find-Control ([Windows.Automation.ControlType]::RadioButton) "Code"
  if ($code) { Write-Step "switching to the Code tab"; Invoke-Control $code; $talk = Wait-Control $button "Talk to Claude" 6 }
}
if (-not $talk) { Stop-WithMessage "Open a Code session in the Claude app, then press the keys again." }
Write-Step "found Talk to Claude"
if ($DryRun) { Write-Step "dry run: not pressing it"; exit }
Invoke-Control $talk
if (Wait-Control $button "End call" 12) { Write-Step "call started" }
else { Write-Step "pressed, but no End call button appeared within 12 s" }
