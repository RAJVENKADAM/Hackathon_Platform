$env:GetContent = Get-Content -Raw 'E:\My Works\College Products\hackathon-platform\.env'
$lines = Get-Content 'E:\My Works\College Products\hackathon-platform\.env' | Where-Object { $_ -match '=' }
foreach ($l in $lines) { $p = $l -split '=', 2; Write-Output ('env: [' + $p[0] + '] = [' + $p[1] + ']') }

$email = ($lines | Where-Object { $_ -like 'ADMIN_EMAIL=*' }) -replace '^ADMIN_EMAIL=', ''
$pass  = ($lines | Where-Object { $_ -like 'ADMIN_PASSWORD=*' }) -replace '^ADMIN_PASSWORD=', ''

$body = @{ username = $email; password = $pass } | ConvertTo-Json
try {
  $r = Invoke-WebRequest -Uri 'http://localhost:8321/api/v1/auth/admin/login' -Method POST -Body $body -ContentType 'application/json' -UseBasicParsing -TimeoutSec 10
  Write-Output ('LOGIN OK: ' + $r.StatusCode + ' ' + $r.Content)
} catch {
  $sr = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
  Write-Output ('LOGIN FAIL: ' + $_.Exception.Response.StatusCode.value__ + ' ' + $sr.ReadToEnd())
}
