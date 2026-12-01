$urls = @(
  'http://localhost:8321/api/v1/notifications',
  'http://localhost:8321/favicon.ico',
  'http://localhost:8321/',
  'http://localhost:8321/assets/js/config.js',
  'http://localhost:8321/admin/dashboard.html',
  'http://localhost:8321/participant/dashboard.html'
)
foreach ($u in $urls) {
  try {
    $r = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 5
    Write-Output ($r.StatusCode.ToString() + ' ' + $u)
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    Write-Output ($code.ToString() + ' ' + $u)
  }
}
