# PowerShell 7.4+. Create short-lived per-run credentials entirely in memory.
# No Windows machine or user certificate store is accessed or changed.
using namespace System.Security.Cryptography
using namespace System.Security.Cryptography.X509Certificates
param([Parameter(Mandatory)][string] $Directory)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Directory).Path
if ((Split-Path -Leaf $root) -notmatch '^(trial|restore)-[\w-]{6}$') { throw 'Unexpected trial state' }
$path = Join-Path $root '.seaweedfs'
[void](New-Item -ItemType Directory -Path $path -ErrorAction Stop)
$authority = [ECDsa]::Create([ECCurve+NamedCurves]::nistP256)
$service = [ECDsa]::Create([ECCurve+NamedCurves]::nistP256)
$start = [DateTimeOffset]::UtcNow.AddMinutes(-5)
$req = [CertificateRequest]::new('CN=Isolated storage trial CA', $authority, [HashAlgorithmName]::SHA256)
$req.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($true,$false,0,$true))
$req.CertificateExtensions.Add([X509KeyUsageExtension]::new([X509KeyUsageFlags]::KeyCertSign,$true))
$ca = $req.CreateSelfSigned($start,$start.AddDays(2))
$req = [CertificateRequest]::new('CN=localhost', $service, [HashAlgorithmName]::SHA256)
$req.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($false,$false,0,$true))
$san = [SubjectAlternativeNameBuilder]::new()
$san.AddDnsName('localhost')
$san.AddIpAddress([Net.IPAddress]::Loopback)
$req.CertificateExtensions.Add($san.Build())
$leaf = $req.Create($ca,$start,$start.AddDays(1),[RandomNumberGenerator]::GetBytes(16))
[IO.File]::WriteAllText((Join-Path $path 'ca.pem'),$ca.ExportCertificatePem())
[IO.File]::WriteAllText((Join-Path $path 'service.pem'),$leaf.ExportCertificatePem())
[IO.File]::WriteAllText((Join-Path $path 'service.key'),$service.ExportPkcs8PrivateKeyPem())
$authority.Dispose()
$service.Dispose()
$ca.Dispose()
$leaf.Dispose()
