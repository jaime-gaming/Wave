# Sign and verify the standalone Wave.exe using the official Windows SDK.
# The certificate never touches the machine store: SignTool signs the PFX
# directly, so the flow works the same on any runner, and Import-PfxCertificate
# store quirks (or its failures) can no longer abort the release.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$ExecutablePath,
  [Parameter(Mandatory)][string]$PfxPath,
  [Parameter(Mandatory)][uri]$TimestampServer
)
$ErrorActionPreference = 'Stop'
if ($TimestampServer.Scheme -ne 'https') { throw 'Use an HTTPS timestamp service supplied by your certificate provider.' }
$binary = (Resolve-Path $ExecutablePath).Path
$pfx = (Resolve-Path $PfxPath).Path
$password = $env:WINDOWS_SIGNING_CERT_PASSWORD
if ([string]::IsNullOrEmpty($password)) { throw 'WINDOWS_SIGNING_CERT_PASSWORD is missing.' }

# Validate the PFX in memory first, with diagnostics a maintainer can act on.
try {
  $ephemeral = [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet
  $cert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($pfx, $password, $ephemeral)
} catch {
  throw 'Could not load the PFX with the supplied password. The password may be wrong, or WINDOWS_SIGNING_CERT_BASE64 does not hold a valid PKCS#12 archive (.pfx/.p12).'
}
if (-not $cert.HasPrivateKey) { throw 'The PFX does not carry a private key. Export the certificate WITH the private key.' }
$now = Get-Date
if ($cert.NotBefore -gt $now -or $cert.NotAfter -le $now) { throw "The signing certificate is not current (NotBefore $($cert.NotBefore.ToString('u')), NotAfter $($cert.NotAfter.ToString('u')))." }
$usages = @($cert.Extensions | Where-Object { $_ -is [System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension] } | ForEach-Object { $_.EnhancedKeyUsages } | ForEach-Object { $_.Value })
if (-not ($usages -contains '1.3.6.1.5.5.7.3.3')) { throw 'The certificate must permit code signing (EKU 1.3.6.1.5.5.7.3.3).' }
Write-Host "Signing with '$($cert.Subject)' - thumbprint $($cert.Thumbprint), $($cert.SignatureAlgorithm.FriendlyName), valid until $($cert.NotAfter.ToString('yyyy-MM-dd'))."
$cert.Dispose()

$kit = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
$tool = @(Get-ChildItem $kit -Filter signtool.exe -File -Recurse | Where-Object { $_.FullName -match '\\x64\\signtool\.exe$' } | Sort-Object FullName -Descending | Select-Object -First 1)
if ($tool.Count -ne 1) { throw 'Windows SDK SignTool was not found on this runner.' }
& $tool[0].FullName sign /fd SHA256 /f $pfx /p $password /tr $TimestampServer.AbsoluteUri /td SHA256 $binary
if ($LASTEXITCODE -ne 0) { throw "Windows signing or timestamping failed (SignTool exit $LASTEXITCODE). Check the certificate and timestamp service." }
& $tool[0].FullName verify /pa /v $binary
if ($LASTEXITCODE -ne 0) { throw "Windows signature verification failed (SignTool exit $LASTEXITCODE). Check the certificate trust chain." }
Write-Host "Wave executable signed and verified with the Windows SDK."
