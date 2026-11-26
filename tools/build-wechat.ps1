param(
    [Parameter(Mandatory = $true)]
    [string]$Creator
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$editor = (Resolve-Path -LiteralPath $Creator).Path
$build = Join-Path $root 'build'
New-Item -ItemType Directory -Path $build -Force | Out-Null
if ((Get-Item -LiteralPath $build).LinkType) {
    throw "Expected a local build directory: $build"
}

# Creator expects authoring assets in assets/. The root assets/ is the WeChat runtime.
$stage = Join-Path $build 'creator'
if (Test-Path -LiteralPath $stage) {
    $canonical = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $canonical) -ne $build -or (Get-Item -LiteralPath $canonical).LinkType) {
        throw "Unexpected Creator staging directory: $canonical"
    }
    Remove-Item -LiteralPath $canonical -Recurse -Force
}
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'game-src') -Destination (Join-Path $stage 'assets') -Recurse
Copy-Item -LiteralPath (Join-Path $root 'settings') -Destination (Join-Path $stage 'settings') -Recurse
Copy-Item -LiteralPath (Join-Path $root 'package.json') -Destination $stage
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'tsconfig.creator.json') -Destination (Join-Path $stage 'tsconfig.json')

$log = Join-Path $build 'cocos-wechat.log'
$config = Join-Path $root 'build-config.json'
$parameters = "configPath=$config;platform=wechatgame;debug=false;buildPath=$build;logDest=$log"
$process = Start-Process -FilePath $editor -ArgumentList @('--project', ('"' + $stage + '"'), '--build', ('"' + $parameters + '"')) -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode -ne 36) {
    throw "Creator build exited with code $($process.ExitCode). See $log"
}

& node (Join-Path $PSScriptRoot 'export-map-previews.cjs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& node (Join-Path $PSScriptRoot 'publish-wechat.cjs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
