param([string]$App = "Claude")
$ErrorActionPreference = "Stop"
Add-Type -Path (Join-Path $PSScriptRoot "AudioMeter.cs")
[AudioMeter]::Run($App)
