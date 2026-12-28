#requires -Version 5.1
# Offline signing of the one pinned public build. Nothing is uploaded.
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$jar = Join-Path $root '.build\publish\apksig.jar'
$keys = Join-Path $root '.signing'
$apk = Join-Path $PSScriptRoot 'ScoreBraille-unsigned.apk'
$base64 = Join-Path $PSScriptRoot 'unsigned.b64'
$signer = Join-Path $PSScriptRoot 'android\sign-windows.ps1'
$android = Join-Path $PSScriptRoot 'outputs\ScoreBraille-0.3.7.apk'
$transfer = Join-Path $PSScriptRoot 'outputs\ScoreBraille-0.3.7-signed.txt'
function Assert-OfflineInput([string]$Path,[string]$Digest) {
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Digest) {
        throw "File hash mismatch. Signing stopped for $Path"
    }
}
try {
    Write-Host 'ScoreBraille v0.3.7 - verifying the application and Android signing library.'
    [IO.File]::WriteAllBytes($apk,[Convert]::FromBase64String([IO.File]::ReadAllText($base64)))
    Assert-OfflineInput $apk '275b4961ee3b437a52aecc7acc1f0cf786678bdea24e77cd6a5cae13cf40e476'
    Assert-OfflineInput $jar 'c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89'
    foreach ($name in @('ScoreBraille-release.p12','ScoreBraille-release.dpapi')) {
        if (-not (Test-Path -LiteralPath (Join-Path $keys $name) -PathType Leaf)) {
            throw 'The original local signing identity is missing. No new key will be created.'
        }
    }
    Get-Command java.exe -CommandType Application -ErrorAction Stop | Out-Null
    & $signer -Apk $apk -ApkSig $jar -KeyDirectory $keys
    $digest = (Get-FileHash -LiteralPath $android -Algorithm SHA256).Hash.ToLowerInvariant()
    $encoded = [Convert]::ToBase64String([IO.File]::ReadAllBytes($android),[Base64FormattingOptions]::InsertLineBreaks)
    [IO.File]::WriteAllLines($transfer, [string[]]@("ScoreBraille-0.3.7.apk $digest",$encoded), [Text.Encoding]::ASCII)
    Write-Host 'Signed and verified with the original release certificate.' -ForegroundColor Green
    Write-Host 'Return ONLY ScoreBraille-0.3.7-signed.txt to the chat. It contains only the public APK and its hash.'
    Write-Host $transfer
    exit 0
} catch {
    Write-Host ('Signing stopped: ' + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
