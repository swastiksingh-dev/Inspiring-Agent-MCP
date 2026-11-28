' Launch the Inspiring Agent MCP stdio bridge with no console window.
Dim shell, here, cmd
Set shell = CreateObject("WScript.Shell")
here = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
cmd = "node """ & here & "\node_modules\tsx\dist\cli.mjs"" """ & here & "\src\cli.ts"" --stdio"
shell.Run cmd, 0, True
