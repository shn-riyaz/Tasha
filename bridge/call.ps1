# Mutes and ends the Claude voice call for server.mjs. Orders come in on standard input, one per line, or from the
# keyboard: Ctrl+Alt+M mutes and unmutes, Ctrl+Alt+E ends the call. Answers go out as lines of JSON.
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "claude-app.ps1")
Add-Type @'
using System; using System.Collections.Concurrent; using System.Runtime.InteropServices; using System.Threading;
public static class Orders {
  public static readonly BlockingCollection<string> Queue = new BlockingCollection<string>();
  [StructLayout(LayoutKind.Sequential)] struct Msg { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  [DllImport("user32")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint key);
  [DllImport("user32")] static extern int GetMessage(out Msg m, IntPtr h, uint a, uint b);
  public static void Start() {
    new Thread(() => { string l; while ((l = Console.In.ReadLine()) != null) Queue.Add(l.Trim()); Queue.Add("quit"); }) { IsBackground = true }.Start();
    new Thread(() => {
      const uint CtrlAltOnce = 0x4003;
      if (!RegisterHotKey(IntPtr.Zero, 1, CtrlAltOnce, 'M')) Queue.Add("taken Ctrl+Alt+M");
      if (!RegisterHotKey(IntPtr.Zero, 2, CtrlAltOnce, 'E')) Queue.Add("taken Ctrl+Alt+E");
      Msg m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) if (m.m == 0x312) Queue.Add((int)m.w == 1 ? "mute" : "end");
    }) { IsBackground = true }.Start();
  }
}
'@
function Send($data) { [Console]::Out.WriteLine(($data | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
function Send-Status($call) { Send @{ call = [bool]$call; muted = [bool]($call -and $call.Muted); button = [bool]($call -and $call.Mute) } }

[Orders]::Start()
while ($true) {
  $order = [Orders]::Queue.Take()
  if ($order -eq "quit") { exit }
  if ($order -like "taken *") { Send @{ error = "$($order.Substring(6)) is used by another program." }; continue }
  try {
    $call = Get-Call
    if ($order -eq "end") {
      if (-not $call) { Send @{ call = $false; muted = $false; error = "There's no call to end." }; continue }
      Invoke-Control $call.End
      for ($i = 0; $i -lt 12 -and $call; $i++) { Start-Sleep -Milliseconds 250; $call = Get-Call }
      Send-Status $call
    } elseif ($order -eq "mute") {
      if (-not $call) { Send @{ call = $false; muted = $false; error = "There's no call to mute." }; continue }
      if (-not $call.Mute) { Send @{ call = $true; useWindows = $true; names = @($call.Names) }; continue }     # server.mjs mutes in Windows instead
      $was = $call.Muted
      Invoke-Control $call.Mute
      for ($i = 0; $i -lt 10; $i++) { Start-Sleep -Milliseconds 150; $call = Get-Call; if (-not $call -or $call.Muted -ne $was) { break } }
      Send-Status $call
    } else { Send-Status $call }
  } catch { Send @{ error = "The Claude app didn't respond. Try again." } }
}
