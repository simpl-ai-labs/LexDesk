$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$projectRoot = Split-Path $root -Parent
$lib = Join-Path $root 'lib'
$bin = Join-Path $root 'bin'
$tmpDir = if ($env:TEMP -and -not $env:TEMP.StartsWith('C:', 'OrdinalIgnoreCase')) { $env:TEMP } else { Join-Path $projectRoot 'data\tmp' }
New-Item -ItemType Directory -Force $lib, $bin, $tmpDir | Out-Null
$env:TEMP = $tmpDir
$env:TMP = $tmpDir

$version = '1.0.4191.47'
$assemblies = @(
    @{ Entry = 'lib/net462/Microsoft.Web.WebView2.Core.dll'; Name = 'Microsoft.Web.WebView2.Core.dll' },
    @{ Entry = 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'; Name = 'Microsoft.Web.WebView2.WinForms.dll' },
    @{ Entry = 'runtimes/win-x64/native/WebView2Loader.dll'; Name = 'WebView2Loader.dll' }
)
$missing = @($assemblies | Where-Object { -not (Test-Path -LiteralPath (Join-Path $lib $_.Name)) })
if ($missing.Count -gt 0) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = Join-Path $tmpDir ('webview2-' + [Guid]::NewGuid().ToString('N') + '.zip')
    $package = $null
    try {
        Write-Host "Downloading WebView2 SDK $version..."
        Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $archive -UseBasicParsing
        $package = [IO.Compression.ZipFile]::OpenRead($archive)
        foreach ($assembly in $assemblies) {
            $entry = $package.GetEntry($assembly.Entry)
            if ($null -eq $entry) { throw "Missing entry $($assembly.Entry)" }
            $sourceStream = $entry.Open()
            $targetStream = $null
            try {
                $targetStream = [IO.File]::Create((Join-Path $lib $assembly.Name))
                $sourceStream.CopyTo($targetStream)
            } finally {
                if ($null -ne $targetStream) { $targetStream.Dispose() }
                $sourceStream.Dispose()
            }
        }
    } finally {
        if ($null -ne $package) { $package.Dispose() }
        if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive -Force }
    }
}

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw '64-bit .NET Framework C# compiler not found.' }

$versionSource = Join-Path $bin 'LexDesk-version.cs'
$versionText = @"
using System.Reflection;
[assembly: AssemblyTitle("LexDesk")]
[assembly: AssemblyProduct("LexDesk")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
[assembly: AssemblyCopyright("GPL-3.0 LexDesk")]
"@
[IO.File]::WriteAllText($versionSource, $versionText, (New-Object Text.UTF8Encoding($false)))

& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
    /win32manifest:"$root\app.manifest" `
    /win32icon:"$root\LexDesk.ico" `
    /out:"$bin\LexDesk.exe" `
    /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll `
    /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll `
    /r:"$lib\Microsoft.Web.WebView2.Core.dll" /r:"$lib\Microsoft.Web.WebView2.WinForms.dll" `
    "$root\Native.cs" "$root\Storage.cs" "$root\ThemesManager.cs" "$root\DesktopScanner.cs" `
    "$root\WallpaperMonitorForm.cs" "$root\SettingsWindow.cs" "$root\HostContext.cs" "$root\HostContext.Messages.cs" "$root\Program.cs" "$versionSource"

if ($LASTEXITCODE -ne 0) { throw "Compilation failed with exit code $LASTEXITCODE" }
foreach ($assembly in $assemblies) { Copy-Item -LiteralPath (Join-Path $lib $assembly.Name) -Destination $bin -Force }
Copy-Item -LiteralPath (Join-Path $root 'LexDesk.ico') -Destination (Join-Path $bin 'LexDesk.ico') -Force
Copy-Item -LiteralPath (Join-Path $root 'LexDesk.exe.config') -Destination (Join-Path $bin 'LexDesk.exe.config') -Force
Write-Host "Build OK: $bin\LexDesk.exe"
