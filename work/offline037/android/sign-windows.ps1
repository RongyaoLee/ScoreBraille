#requires -Version 5.1
# The private keystore stays local. Never put it or the DPAPI file in a release.
[CmdletBinding()]
param(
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
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($secret),$null,'CurrentUser')
    $env:SB_LOCAL_PASSPHRASE = [Convert]::ToBase64String($bytes)
    if ($Apk) {
        if (-not $ApkSig) { throw 'Supply the verified Google apksig library with -ApkSig.' }
        $out = Join-Path (Split-Path $PSScriptRoot -Parent) 'outputs'
        New-Item -ItemType Directory -Force -Path $out | Out-Null
        $target=Join-Path $out 'ScoreBraille-0.3.7.apk'
        & java -cp $ApkSig (Join-Path $PSScriptRoot 'SignRelease.java') $store $aliasName $Apk $target
        if ($LASTEXITCODE -ne 0) { throw 'APK signing failed.' }
        Get-FileHash -LiteralPath $target -Algorithm SHA256
    }
} finally {
    $env:SB_LOCAL_PASSPHRASE=$null
    if ($bytes) { [Array]::Clear($bytes,0,$bytes.Length) }
}
