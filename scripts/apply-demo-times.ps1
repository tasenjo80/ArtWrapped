param(
  [string]$Root = (Join-Path $PSScriptRoot '..\fixtures\demo-art')
)

$Root = (Resolve-Path -LiteralPath $Root).Path
$manifestPath = Join-Path $Root '.fixture-times.json'
if (-not (Test-Path -LiteralPath $manifestPath)) {
  Write-Error "Missing $manifestPath"
  exit 1
}

$entries = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$culture = [System.Globalization.CultureInfo]::InvariantCulture
$count = 0

foreach ($entry in $entries) {
  $full = Join-Path $Root $entry.path
  if (-not (Test-Path -LiteralPath $full)) {
    Write-Warning "Missing $full"
    continue
  }

  $item = Get-Item -LiteralPath $full
  $created = [DateTime]::ParseExact($entry.creation, 'yyyy-MM-dd HH:mm:ss', $culture)
  $modified = [DateTime]::ParseExact($entry.modified, 'yyyy-MM-dd HH:mm:ss', $culture)
  $item.CreationTime = $created
  $item.LastWriteTime = $modified
  $count++
}

Write-Host "Applied timestamps to $count demo files."
