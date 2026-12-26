[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$VencordPath,
    [switch]$SkipDependencies,
    [switch]$PrepareOnly
)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'This plugin currently supports Windows only.' }
$pluginRoot = Split-Path -Parent $PSScriptRoot
$vencordRoot = (Resolve-Path -LiteralPath $VencordPath).Path
$packageFile = Join-Path $vencordRoot 'package.json'
$package = Get-Content -LiteralPath $packageFile -Raw | ConvertFrom-Json
if ($package.name -ne 'vencord' -or -not (Test-Path -LiteralPath (Join-Path $vencordRoot 'src/plugins'))) {
    throw 'VencordPath must point to a Vencord source checkout, not the installed dist folder.'
}
if ($package.packageManager -notmatch '^pnpm@([0-9]+\.[0-9]+\.[0-9]+)') { throw 'Cannot determine the pnpm version required by Vencord.' }
$pnpmVersion = $Matches[1]
Get-Command node, pnpm -ErrorAction Stop | Out-Null
$destination = Join-Path $vencordRoot 'src/userplugins/wwplayerPresence'
if (Test-Path -LiteralPath $destination) {
    $backup = $destination + '.backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss-ffff')
    # Keep backups outside userplugins: every directory there is treated as a plugin.
    $backupRoot = Join-Path $vencordRoot 'wwplayer-plugin-backups'
    New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
    Copy-Item -LiteralPath $destination -Destination (Join-Path $backupRoot (Split-Path -Leaf $backup)) -Recurse
}
New-Item -ItemType Directory -Force -Path $destination | Out-Null
foreach ($name in @('index.tsx', 'native.ts', 'credentials.ts')) {
    Copy-Item -LiteralPath (Join-Path $pluginRoot "src/wwplayerPresence/$name") -Destination (Join-Path $destination $name) -Force
}
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) { $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe' }
if (-not (Test-Path -LiteralPath $compiler)) { throw '.NET Framework 4 C# compiler was not found.' }
$dist = Join-Path $vencordRoot 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$probe = Join-Path $dist 'wwplayer-probe.exe'
& $compiler /nologo /target:exe /platform:anycpu /reference:System.Web.Extensions.dll "/out:$probe" (Join-Path $pluginRoot 'native/WWPlayerProbe.cs')
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile the native title probe.' }
if ($PrepareOnly) { Write-Output "Plugin source and native probe prepared in $vencordRoot"; return }
Push-Location -LiteralPath $pluginRoot
try {
    if (-not $SkipDependencies) {
        & pnpm dlx "pnpm@$pnpmVersion" --dir $vencordRoot install --frozen-lockfile
        if ($LASTEXITCODE -ne 0) { throw 'Vencord dependency installation failed.' }
    }
    & pnpm dlx "pnpm@$pnpmVersion" --dir $vencordRoot test:ts
    if ($LASTEXITCODE -ne 0) { throw 'Vencord TypeScript check failed.' }
    & pnpm dlx "pnpm@$pnpmVersion" --dir $vencordRoot build --disable-updater
    if ($LASTEXITCODE -ne 0) { throw 'Vencord build failed.' }
} finally { Pop-Location }
if (-not (Test-Path -LiteralPath (Join-Path $dist 'patcher.js')) -or -not (Test-Path -LiteralPath $probe)) { throw 'Build outputs are incomplete.' }
Write-Output "Build complete: $dist"
Write-Output "Next, run: pnpm dlx pnpm@$pnpmVersion --dir `"$vencordRoot`" inject"
Write-Output 'Use the official installer to select your Discord install, then fully quit and restart Discord.'
Write-Output 'The native probe must remain next to patcher.js. No credentials were read or copied by this script.'
