$lockFile = "C:\Users\Aiden\personal-os\personal-os\data\.email_triage.lock"

if (Test-Path $lockFile) {
  $age = (Get-Date) - (Get-Item $lockFile).LastWriteTime
  if ($age.TotalMinutes -lt 15) {
    Write-Output "Skipping run: lockfile present and fresh ($([int]$age.TotalMinutes) min old)."
    exit 0
  }
}

New-Item -ItemType File -Path $lockFile -Force | Out-Null
try {
  Set-Location "C:\Users\Aiden\personal-os"
  Get-Content "personal-os\scripts\email_triage_mechanical_prompt.txt" -Raw | claude -p `
    --allow-dangerously-skip-permissions `
    --allowedTools "Read,mcp__claude_ai_Gmail__search_threads,mcp__claude_ai_Gmail__get_message,mcp__claude_ai_Gmail__get_thread,mcp__claude_ai_Gmail__label_message,mcp__claude_ai_Gmail__label_thread,Bash(node personal-os/update_email_triage.js mark-reply-detected *),Bash(node personal-os/update_email_triage.js mark-response-detected *)" `
    --model sonnet
} finally {
  Remove-Item $lockFile -Force -ErrorAction SilentlyContinue
}
