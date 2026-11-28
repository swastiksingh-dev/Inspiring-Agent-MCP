' Install this file in the Windows Startup folder to keep MCP running hidden.
Dim shell
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""D:\Inspiring Agent MCP\watchdog.ps1""", 0, False
