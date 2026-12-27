# Puts a "Talk to Tasha" shortcut on the desktop and gives it a key combination.
#   powershell -ExecutionPolicy Bypass -File bridge\install-hotkey.ps1 [-Keys "Ctrl+Alt+T"]
# To remove it, delete the shortcut.
param([string]$Keys = "Ctrl+Alt+T", [string]$Extra = "")
$link = Join-Path ([Environment]::GetFolderPath("Desktop")) "Talk to Tasha.lnk"
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = "$env:SystemRoot\System32\conhost.exe"        # --headless: no console window flashes up
$s.Arguments = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\toggle.ps1`" $Extra".Trim()
$s.WorkingDirectory = Split-Path $PSScriptRoot
$s.Description = "Start or end a voice call with Claude, with the companion"
$s.Hotkey = $Keys
$s.Save()
"$link = $($s.Hotkey)"
