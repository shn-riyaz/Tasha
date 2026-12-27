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

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Win {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  [DllImport("user32")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  // The page areas of an Electron window. Asking for their accessibility object makes the app build its button list.
  public static List<IntPtr> Pages(IntPtr window) {
    var found = new List<IntPtr>();
    EnumChildWindows(window, (h, l) => {
      var s = new StringBuilder(64); GetClassName(h, s, 64);
      if (s.ToString().StartsWith("Chrome_RenderWidgetHostHWND")) {
        IntPtr r; SendMessageTimeout(h, 0x3D, IntPtr.Zero, (IntPtr)1, 2, 500, out r); SendMessageTimeout(h, 0x3D, IntPtr.Zero, (IntPtr)(-4), 2, 500, out r);
        found.Add(h);
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static IntPtr Companion() {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      var t = new StringBuilder(64); GetWindowText(h, t, 64); var c = new StringBuilder(64); GetClassName(h, c, 64);
      if (IsWindowVisible(h) && (t.ToString() == "Companion" || t.ToString().StartsWith("Companion: ")) && c.ToString().StartsWith("Chrome_WidgetWin")) found = h;
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@
$UIA = [Windows.Automation.AutomationElement]

function Get-ClaudeWindow {
  Get-Process claude -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 -ExpandProperty MainWindowHandle
}
function Find-Control($type, $name) {
  $window = Get-ClaudeWindow
  if (-not $window) { return }
  $same = New-Object Windows.Automation.AndCondition(
    (New-Object Windows.Automation.PropertyCondition($UIA::ControlTypeProperty, $type)),
    (New-Object Windows.Automation.PropertyCondition($UIA::NameProperty, $name)))
  foreach ($page in [Win]::Pages($window)) {
    try {
      foreach ($e in $UIA::FromHandle($page).FindAll("Descendants", $same)) {
        if ($e.Current.IsEnabled -and -not $e.Current.IsOffscreen) { return $e }
      }
    } catch { }                                              # the page changed while we looked: try again
  }
}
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

$button = [Windows.Automation.ControlType]::Button
function Invoke-Control($e) { $e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }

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

# ---- Her window
if ([Win]::Companion() -eq [IntPtr]::Zero) {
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
