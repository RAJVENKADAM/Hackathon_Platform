$paths = 'public/domains','public/timeline','public/faqs','public/options','public/team','public/problems','notifications'
foreach ($p in $paths) {
  try {
    $r = Invoke-WebRequest -Uri ('http://localhost:8321/api/v1/' + $p) -UseBasicParsing -TimeoutSec 10
    Write-Output ($p + ' -> ' + $r.StatusCode)
  } catch {
    Write-Output ($p + ' -> ' + $_.Exception.Message)
  }
}
