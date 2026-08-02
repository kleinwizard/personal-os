# Starts the Personal OS server (if it isn't already up) and opens the dashboard.
# Run at logon by the PersonalOS-Startup scheduled task, via start_personal_os.vbs
# (the .vbs wrapper is what keeps a console window from flashing on screen).
# Safe to run by hand at any time: it never starts a second server.

$root = "C:\Users\Aiden\personal-os\personal-os"
$url = "http://127.0.0.1:7373"
$log = "$root\data\.startup.log"

function Write-Log($msg) {
  "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $msg" | Add-Content -Path $log -Encoding utf8
}

function Test-ServerUp {
  return @(Get-NetTCPConnection -LocalPort 7373 -State Listen -ErrorAction SilentlyContinue).Count -gt 0
}

if (Test-ServerUp) {
  Write-Log "Server already listening on 7373 - not starting another."
} else {
  Start-Process -FilePath "C:\Program Files\nodejs\node.exe" `
    -ArgumentList "server.js" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput "$root\data\.server.out.log" `
    -RedirectStandardError "$root\data\.server.err.log"

  $waited = 0
  while (-not (Test-ServerUp) -and $waited -lt 30) {
    Start-Sleep -Seconds 1
    $waited++
  }

  if (Test-ServerUp) {
    Write-Log "Started server.js (up after ${waited}s)."
  } else {
    Write-Log "ERROR: server.js did not start listening within 30s - see .server.err.log."
    exit 1
  }
}

# Open the dashboard as its own Chrome app window (no tabs/address bar), so it
# reads as an app rather than a browser tab. Falls back to the default browser.
$chrome = "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
if (Test-Path $chrome) {
  Start-Process -FilePath $chrome -ArgumentList "--app=$url"
  Write-Log "Opened dashboard in a Chrome app window."
} else {
  Start-Process $url
  Write-Log "Opened dashboard in the default browser."
}

# Keep the startup log from growing without bound.
if ((Test-Path $log) -and (Get-Content $log).Count -gt 300) {
  Get-Content $log -Tail 150 | Set-Content $log -Encoding utf8
}
