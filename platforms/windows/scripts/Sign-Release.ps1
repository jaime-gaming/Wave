# Sign and verify the standalone Wave.exe using the official Windows SDK.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$ExecutablePath,
  [Parameter(Mandatory)][string]$CertificateThumbprint,
  [Parameter(Mandatory)][uri]$TimestampServer
)
$ErrorActionPreference = 'Stop'
if ($TimestampServer.Scheme -ne 'https') { throw 'Use an HTTPS timestamp service supplied by your certificate provider.' }
$binary = (Resolve-Path $ExecutablePath).Path
$certificate = Get-Item "Cert:\CurrentUser\My\$CertificateThumbprint"
if (-not $certificate.HasPrivateKey -or $certificate.NotAfter -le (Get-Date) -or $certificate.NotBefore -gt (Get-Date)) { throw 'A current code-signing certificate with its private key is required.' }
$usages = @($certificate.Extensions | Where-Object { $_ -is [System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension] } | ForEach-Object { $_.EnhancedKeyUsages } | ForEach-Object { $_.Value })
if (-not ($usages -contains '1.3.6.1.5.5.7.3.3')) { throw 'The certificate must permit code signing.' }
$kit = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
$tool = @(Get-ChildItem $kit -Filter signtool.exe -File -Recurse | Where-Object { $_.FullName -match '\\x64\\signtool\.exe$' } | Sort-Object FullName -Descending | Select-Object -First 1)
if ($tool.Count -ne 1) { throw 'Windows SDK SignTool was not found on this runner.' }
& $tool[0].FullName sign /fd SHA256 /sha1 $CertificateThumbprint /tr $TimestampServer.AbsoluteUri /td SHA256 $binary
if ($LASTEXITCODE -ne 0) { throw "Windows signing or timestamping failed (SignTool exit $LASTEXITCODE). Check the certificate and timestamp service." }
& $tool[0].FullName verify /pa /v $binary
if ($LASTEXITCODE -ne 0) { throw "Windows signature verification failed (SignTool exit $LASTEXITCODE). Check the certificate trust chain." }
Write-Host "Wave executable signed and verified with the Windows SDK."
