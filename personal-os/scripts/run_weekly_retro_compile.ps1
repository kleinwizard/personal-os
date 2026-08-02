# personal-os/scripts/run_weekly_retro_compile.ps1
Set-Location "C:\Users\Aiden\personal-os"
# Deterministic aggregation runs as plain node -- no LLM judgment involved,
# so it never goes through claude -p at all.
node personal-os\compute_weekly_retro_aggregates.js
Get-Content "personal-os\scripts\weekly_retro_compile_prompt.txt" -Raw | claude -p `
  --allow-dangerously-skip-permissions `
  --allowedTools "Read,Bash(node personal-os/write_weekly_retro.js *)" `
  --model sonnet
