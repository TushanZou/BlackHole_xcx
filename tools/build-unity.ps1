param(
  [Parameter(Mandatory = $true)][string]$Editor,
  [ValidateSet('Windows', 'Maps', 'Verify')][string]$Target = 'Windows'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$editorPath = (Resolve-Path -LiteralPath $Editor).Path
$project = Join-Path $root 'unity'
$build = Join-Path $root 'build/unity'
New-Item -ItemType Directory -Force -Path $build | Out-Null
& node (Join-Path $PSScriptRoot 'export-unity-town.cjs') $root
if ($LASTEXITCODE) { throw "Map export failed with exit code $LASTEXITCODE." }

$log = Join-Path $build ($Target + '.log')
$arguments = @('-batchmode', '-quit', '-projectPath', ('"{0}"' -f $project), '-logFile', ('"{0}"' -f $log))
switch ($Target) {
  'Windows' {
    $executable = Join-Path $build 'Windows/BlackHole.exe'
    $arguments += @('-executeMethod', 'BlackHole.TownPreview.BuildWindows', '-blackHoleOutput', ('"{0}"' -f $executable))
  }
  'Maps' { $arguments += @('-executeMethod', 'BlackHole.TownMapPreviews.Export') }
  'Verify' { $arguments += @('-nographics', '-executeMethod', 'BlackHole.TownPreview.VerifyMaps') }
}
$process = Start-Process -FilePath $editorPath -ArgumentList $arguments -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode) {
  Get-Content -LiteralPath $log -Tail 28
  throw "Tuanjie failed with exit code $($process.ExitCode). Log: $log"
}
$errors = Select-String -LiteralPath $log -Pattern 'error CS\d+|Shader error|BuildFailedException'
if ($errors) {
  $errors | ForEach-Object { $_.Line }
  throw "Tuanjie reported compilation errors. Log: $log"
}
Write-Output "Tuanjie $Target completed. Log: $log"
