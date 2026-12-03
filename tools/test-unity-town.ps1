param(
  [string]$SourceRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$generated = Join-Path $root 'unity/Assets/Resources/Generated/Maps'
$scratch = Join-Path $root 'build/unity-parity'
$fixture = Join-Path $scratch 'maps-fixture.json'
$testExe = Join-Path $scratch 'TownParity.exe'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
& node (Join-Path $PSScriptRoot 'export-unity-town.cjs') $SourceRoot $fixture
if ($LASTEXITCODE) { throw "Town export failed with exit code $LASTEXITCODE" }

$scripts = Join-Path $root 'unity/Assets/Scripts'
$sources = @('TownData.cs', 'TownTarget.cs', 'TownWorld.cs', 'TownDiagnostics.cs') | ForEach-Object { Join-Path $scripts $_ }
& $compiler /nologo /codepage:65001 /reference:System.Web.Extensions.dll "/out:$testExe" @sources (Join-Path $root 'tests/TownParity.cs')
if ($LASTEXITCODE) { throw "Town parity compilation failed with exit code $LASTEXITCODE" }

& $testExe $generated $fixture
if ($LASTEXITCODE) { throw "Town parity check failed with exit code $LASTEXITCODE" }
