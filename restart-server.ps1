Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.js' } | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force
  Write-Output ('stopped ' + $_.ProcessId)
}
Set-Location 'e:\My Works\College Products\hackathon-platform'
Start-Process node -ArgumentList 'server.js' -WindowStyle Hidden
Start-Sleep 2
try { $r = Invoke-WebRequest -Uri http://localhost:8321/api/v1/health -UseBasicParsing -TimeoutSec 10; Write-Output ('health -> ' + $r.Content) } catch { Write-Output ('health failed: ' + $_.Exception.Message) }
try { $r2 = Invoke-WebRequest -Uri http://localhost:8321/api/v1/notifications -UseBasicParsing -TimeoutSec 10; Write-Output ('notifications -> ' + $r2.StatusCode + ' ' + $r2.Content) } catch { Write-Output ('notifications failed: ' + $_.Exception.Message) }
