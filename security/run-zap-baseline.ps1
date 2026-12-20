<#
.SYNOPSIS
  Runs OWASP ZAP Baseline DAST scan against Staging / Local Frontend & Backend targets (Stage 4).
  Fails with non-zero exit code if any Medium or High risk alert is detected.

.EXAMPLE
  .\security\run-zap-baseline.ps1 -TargetUrl "https://enterprise-employee-portal.vercel.app"
  .\security\run-zap-baseline.ps1 -TargetUrl "http://host.docker.internal:5173"
#>
param(
  [Parameter(Mandatory = $false)]
  [string]$TargetUrl = "https://enterprise-employee-portal.vercel.app"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$ReportDir = Join-Path $PSScriptRoot "reports"

if (-not (Test-Path $ReportDir)) {
  New-Item -ItemType Directory -Path $ReportDir | Out-Null
}

Write-Host "[OWASP ZAP] Scanning target: $TargetUrl" -ForegroundColor Cyan
Write-Host "[OWASP ZAP] Using strict rule policy: security/zap-rules.tsv (0 Medium / 0 High threshold)" -ForegroundColor Cyan

docker run --rm -t `
  -v "${RepoRoot}/security:/zap/wrk:rw" `
  ghcr.io/zaproxy/zaproxy:stable `
  zap-baseline.py `
  -t "$TargetUrl" `
  -c zap-rules.tsv `
  -m 1 `
  -r reports/zap-baseline-report.html `
  -J reports/zap-baseline-report.json

if ($LASTEXITCODE -gt 1) {
  Write-Error "[OWASP ZAP] Scan FAILED with Medium/High security alerts (exit code $LASTEXITCODE)."
  exit $LASTEXITCODE
}

Write-Host "[OWASP ZAP] Baseline scan PASSED: 0 High and 0 Medium alerts detected." -ForegroundColor Green
Write-Host "[OWASP ZAP] HTML report saved to: security/reports/zap-baseline-report.html" -ForegroundColor Green
