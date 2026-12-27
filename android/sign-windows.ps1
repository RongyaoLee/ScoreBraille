#requires -Version 5.1
# The private keystore stays local. Never put it or the DPAPI file in a release.
[CmdletBinding()]
param(
    [switch]$Initialize,
    [string]$Apk,
    [string]$ApkSig,
    [string]$KeyDirectory = (Join-Path (Split-Path $PSScriptRoot -Parent) '.signing')
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$store = Join-Path $KeyDirectory 'ScoreBraille-release.p12'
$secret = Join-Path $KeyDirectory 'ScoreBraille-release.dpapi'
$aliasName='scorebraille'
try {
    if ($Initialize) {
        if ((Test-Path -LiteralPath $store) -or (Test-Path -LiteralPath $secret)) {
            throw 'Signing identity already exists. Refusing to replace it.'
        }
        New-Item -ItemType Directory -Force -Path $KeyDirectory | Out-Null
        $bytes = New-Object byte[] 36
        $random = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $random.GetBytes($bytes) } finally { $random.Dispose() }
        [IO.File]::WriteAllBytes($secret, [Security.Cryptography.ProtectedData]::Protect($bytes,$null,'CurrentUser'))
        $env:SB_LOCAL_PASSPHRASE = [Convert]::ToBase64String($bytes)
        & keytool -genkeypair -noprompt -storetype PKCS12 -keystore $store -alias $aliasName -storepass:env SB_LOCAL_PASSPHRASE -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=ScoreBraille Release,O=ScoreBraille'
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the Android signing key.' }
    } else {
        $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($secret),$null,'CurrentUser')
        $env:SB_LOCAL_PASSPHRASE = [Convert]::ToBase64String($bytes)
    }
    if ($Apk) {
        if (-not $ApkSig) { throw 'Supply the verified Google apksig library with -ApkSig.' }
        $out = Join-Path (Split-Path $PSScriptRoot -Parent) 'outputs'
        New-Item -ItemType Directory -Force -Path $out | Out-Null
        $target=Join-Path $out 'ScoreBraille-release.apk'
        & java -cp $ApkSig (Join-Path $PSScriptRoot 'SignRelease.java') $store $aliasName $Apk $target
        if ($LASTEXITCODE -ne 0) { throw 'APK signing failed.' }
        Get-FileHash -LiteralPath $target -Algorithm SHA256
    }
    & keytool -list -keystore $store -alias $aliasName -storepass:env SB_LOCAL_PASSPHRASE
    if ($LASTEXITCODE -ne 0) { throw 'Could not verify the Android signing identity.' }
} finally {
    $env:SB_LOCAL_PASSPHRASE=$null
    if ($bytes) { [Array]::Clear($bytes,0,$bytes.Length) }
}
