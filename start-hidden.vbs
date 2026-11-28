' Start the Inspiring Agent MCP background server with no console window.
Dim shell, fso, here, cmd
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
cmd = "node """ & here & "\dist\cli.js"""
shell.Run cmd, 0, False
