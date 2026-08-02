' Launches start_personal_os.ps1 with a hidden window (the 0 argument), so
' logon doesn't flash a PowerShell console. False = don't wait for it to finish.
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File ""C:\Users\Aiden\personal-os\personal-os\scripts\start_personal_os.ps1""", 0, False
