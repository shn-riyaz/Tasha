# Finds and presses buttons in the Claude desktop app through Windows' accessibility interface.
# Shared by toggle.ps1 and call.ps1.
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
$button = [Windows.Automation.ControlType]::Button
function Invoke-Control($e) { $e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }

# The controls of a running voice call: @{ End; Mute; Muted; Names }, or nothing when there is no call.
function Get-Call {
  $window = Get-ClaudeWindow
  if (-not $window) { return }
  $any = New-Object Windows.Automation.PropertyCondition($UIA::ControlTypeProperty, $button)
  $call = $null; $near = @()
  foreach ($page in [Win]::Pages($window)) {
    try {
      foreach ($e in $UIA::FromHandle($page).FindAll("Descendants", $any)) {
        $name = $e.Current.Name
        if ($name -eq "End call") { $call = @{ End = $e; Mute = $null; Muted = $false; Names = @() } }
        if ($name.Length -gt 0 -and $name.Length -lt 40) { $near += , @($e, $name) }
      }
    } catch { }
  }
  if (-not $call) { return }
  foreach ($pair in $near) {
    if ($pair[1] -match '^(un-?mute|turn on (your )?(mic|microphone))\b') { $call.Mute = $pair[0]; $call.Muted = $true; break }
    if ($pair[1] -match '^(mute|turn off (your )?(mic|microphone))\b') { $call.Mute = $pair[0]; break }
  }
  $call.Names = $near | ForEach-Object { $_[1] } | Select-Object -Last 14
  return $call
}
