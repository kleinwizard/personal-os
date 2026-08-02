$lockFile = "C:\Users\Aiden\personal-os\personal-os\data\.task_watchdog.lock"

if (Test-Path $lockFile) {
  $age = (Get-Date) - (Get-Item $lockFile).LastWriteTime
  if ($age.TotalMinutes -lt 10) {
    Write-Output "Skipping run: lockfile present and fresh ($([int]$age.TotalMinutes) min old)."
    exit 0
  }
}

New-Item -ItemType File -Path $lockFile -Force | Out-Null
try {
  Set-Location "C:\Users\Aiden\personal-os"
  node "personal-os\scripts\task_watchdog.js"
} finally {
  Remove-Item $lockFile -Force -ErrorAction SilentlyContinue
}
