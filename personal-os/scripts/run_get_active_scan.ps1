Set-Location "C:\Users\Aiden\personal-os"
Get-Content "personal-os\scripts\get_active_scan_prompt.txt" -Raw | claude -p `
  --allow-dangerously-skip-permissions `
  --allowedTools "Bash(node personal-os/write_events.js *),Bash(node write_events.js *),Read,Write,WebSearch,WebFetch" `
  --model sonnet
