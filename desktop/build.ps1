#requires -Version 5.1
[CmdletBinding()]
param(
    [string]$SdkPath,
    [switch]$SmokeTest
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$base = Join-Path $root '.build\desktop'
$work = Join-Path $base ([Guid]::NewGuid().ToString('N'))
$stage = Join-Path $work 'app'
$out = Join-Path $root 'outputs'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$packageName = 'microsoft.web.webview2.1.0.4402.50.nupkg'
$packageHash = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
if (!(Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'The x64 .NET Framework C# compiler is unavailable.'
}
New-Item -Path $stage, $out -ItemType Directory -Force | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem

if (!$SdkPath) {
    $archive = Join-Path $base $packageName
    if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $packageHash) {
        $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/$packageName"
        $download = Join-Path $work $packageName
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $download
        if ((Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash -ne $packageHash) {
            throw 'The WebView2 SDK package failed SHA-256 verification.'
        }
        Copy-Item -LiteralPath $download -Destination $archive -Force
    }
    $SdkPath = Join-Path $work 'sdk'
    [System.IO.Compression.ZipFile]::ExtractToDirectory($archive, $SdkPath)
}

$sdk = (Resolve-Path -LiteralPath $SdkPath).ProviderPath
$managed = Join-Path $sdk 'lib\net462'
foreach ($name in 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll') {
    Copy-Item -LiteralPath (Join-Path $managed $name) -Destination $stage
}
Copy-Item -LiteralPath (Join-Path $sdk 'runtimes\win-x64\native\WebView2Loader.dll') -Destination $stage
foreach ($name in 'LICENSE.txt', 'NOTICE.txt') {
    Copy-Item -LiteralPath (Join-Path $sdk $name) -Destination (Join-Path $stage "WebView2-$name")
}
foreach ($name in 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md') {
    $file = Join-Path $root $name
    if (Test-Path -LiteralPath $file -PathType Leaf) { Copy-Item -LiteralPath $file -Destination $stage }
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Destination (Join-Path $stage 'Windows-README.md')
Copy-Item -LiteralPath (Join-Path $root 'web') -Recurse -Destination (Join-Path $stage 'web')

# Wrap the project's 192px PNG in a single-frame Windows ICO directory.
$png = Join-Path $stage 'web\icon-192.png'
$ico = Join-Path $work 'app.ico'
$exe = Join-Path $stage 'ScoreBraille.exe'
$arguments = @(
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    "/out:$exe", "/win32manifest:$PSScriptRoot\app.manifest",
    '/reference:System.dll', '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll',
    "/reference:$stage\Microsoft.Web.WebView2.Core.dll",
    "/reference:$stage\Microsoft.Web.WebView2.WinForms.dll"
)
if (Test-Path -LiteralPath $png) {
    $bytes = [IO.File]::ReadAllBytes($png)
    $writer = New-Object System.IO.BinaryWriter([IO.File]::Create($ico))
    try {
        $writer.Write([byte[]](0, 0, 1, 0, 1, 0, 192, 192, 0, 0, 1, 0, 32, 0))
        $writer.Write([int]$bytes.Length)
        $writer.Write([int]22)
        $writer.Write($bytes)
    } finally { $writer.Dispose() }
    $arguments += "/win32icon:$ico"
}
& $compiler @arguments (Join-Path $PSScriptRoot 'ScoreBraille.cs') (Join-Path $PSScriptRoot 'Audiveris.cs')
if ($LASTEXITCODE -ne 0) { throw "C# compilation failed ($LASTEXITCODE)." }
if ($SmokeTest) {
    $process = Start-Process -FilePath $exe -ArgumentList '--smoke-test' -WindowStyle Hidden -PassThru
    if (!$process.WaitForExit(45000)) { throw 'WebView2 smoke test timed out.' }
    if ($process.ExitCode -ne 0) {
        $log = Join-Path $stage 'smoke-error.txt'
        if (Test-Path -LiteralPath $log) { Write-Warning (Get-Content -Encoding UTF8 -Raw -LiteralPath $log) }
        throw "WebView2 smoke test failed ($($process.ExitCode))."
    }
    Write-Host 'WebView2 local page and conversion smoke test passed.'
}

$package = Join-Path $work 'ScoreBraille-win-x64.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $package)
$zip = [IO.Compression.ZipFile]::OpenRead($package)
try {
    $entries = @($zip.Entries | ForEach-Object { $_.FullName.Replace('\', '/') })
    foreach ($required in 'ScoreBraille.exe', 'WebView2Loader.dll', 'Microsoft.Web.WebView2.Core.dll',
             'Microsoft.Web.WebView2.WinForms.dll', 'WebView2-LICENSE.txt', 'WebView2-NOTICE.txt',
             'web/index.html', 'web/braille.js', 'web/omr.js', 'web/app.js', 'web/score.js', 'web/app.css') {
        if ($entries -notcontains $required) { throw "Missing package file: $required" }
    }
} finally { $zip.Dispose() }
Copy-Item -LiteralPath $package -Destination $out -Force
Write-Host "Built $out\ScoreBraille-win-x64.zip"
