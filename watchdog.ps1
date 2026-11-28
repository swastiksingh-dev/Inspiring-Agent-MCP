# Keeps Inspiring Agent MCP running in the background with no console window.
$node = 'D:\nodejs\node.exe'
$cli = 'D:\Inspiring Agent MCP\dist\cli.js'
while ($true) {
  $listener = Get-NetTCPConnection -LocalPort 4747 -State Listen -ErrorAction SilentlyContinue
  if (-not $listener) {
    Start-Process -FilePath $node -ArgumentList ('"' + $cli + '"') -WindowStyle Hidden
  }
  Start-Sleep -Seconds 2
}
