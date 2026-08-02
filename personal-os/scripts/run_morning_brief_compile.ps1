# personal-os/scripts/run_morning_brief_compile.ps1
Set-Location "C:\Users\Aiden\personal-os"
Get-Content "personal-os\scripts\morning_brief_compile_prompt.txt" -Raw | claude -p `
  --allow-dangerously-skip-permissions `
  --allowedTools "Read,WebSearch,WebFetch,Bash(node personal-os/write_morning_brief.js *),Bash(node personal-os/update_networking_reminders.js list-due),Bash(node personal-os/update_networking_reminders.js annotate-stage * * *)" `
  --model sonnet
