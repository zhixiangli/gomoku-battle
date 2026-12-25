#Requires -Version 5.1
param(
    [Alias('c')]
    [string]$Config = '',

    [Alias('d')]
    [switch]$Headless,

    [Alias('p')]
    [switch]$Preflight,

    [Alias('h')]
    [switch]$Help,

    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ExtraArgs = @()
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$BaseDir = $PSScriptRoot
$BinDir = Join-Path $BaseDir 'bin'
$LogDir = Join-Path $BaseDir 'log'

function Show-Usage {
    @'
Usage: battle.ps1 [OPTION]... [-- TOURNAMENT_OPTION...]
  -c, -Config VALUE   specify the configuration file
  -d, -Headless       run without UI (headless / tournament mode)
  -p, -Preflight      validate the AlphaZero setup and exit
  -h, -Help           display help

Headless tournament options (forwarded when -d / -Headless is set):
  --games N           number of games to play
  --black AGENT       agent id or name for Black
  --white AGENT       agent id or name for White
  --swap-sides        alternate Black and White each game
  --timeout-ms MS     per-move agent response timeout in milliseconds
  --log-out PATH      write JSONL game records to PATH
'@ | Write-Output
}

function Fail([string]$Message, [int]$Code = 1) {
    [Console]::Error.WriteLine("Error: $Message")
    exit $Code
}

if ($Help) {
    Show-Usage
    exit 0
}

if ([string]::IsNullOrWhiteSpace($Config)) {
    Show-Usage
    exit 2
}

if (-not (Test-Path -LiteralPath $Config -PathType Leaf)) {
    Fail "Player configuration does not exist: $Config"
}

$forwarded = @()
if ($null -ne $ExtraArgs) {
    $forwarded = @($ExtraArgs)
    if ($forwarded.Count -gt 0 -and $forwarded[0] -eq '--') {
        if ($forwarded.Count -eq 1) {
            $forwarded = @()
        } else {
            $forwarded = @($forwarded[1..($forwarded.Count - 1)])
        }
    }
}

if ($forwarded.Count -gt 0 -and -not $Headless) {
    Fail 'Tournament options require -d (-Headless) mode'
}

if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
    Fail 'Java is not installed or not on PATH'
}

$jarPattern = if ($Headless) {
    'gomoku-battle-console-*-jar-with-dependencies.jar'
} else {
    'gomoku-battle-dashboard-*-jar-with-dependencies.jar'
}

$jars = @()
if (Test-Path -LiteralPath $BinDir -PathType Container) {
    $jars = @(Get-ChildItem -LiteralPath $BinDir -Filter $jarPattern -File -ErrorAction SilentlyContinue)
}

if ($jars.Count -eq 0) {
    Fail "No launch JAR found in $BinDir; build first with .\mvnw.cmd --batch-mode clean package and copy fat JARs into bin\"
}
if ($jars.Count -gt 1) {
    Fail "Multiple launch JARs found in $BinDir; clean and rebuild"
}

if ($Preflight) {
    $alphaCommand = ''
    foreach ($line in Get-Content -LiteralPath $Config -Encoding UTF8) {
        if ($line -match '^\s*agent\.alphazero\.cmd\s*=\s*(.+)$') {
            $alphaCommand = $Matches[1].Trim()
        }
    }
    if ([string]::IsNullOrWhiteSpace($alphaCommand)) {
        Fail "agent.alphazero.cmd is missing from $Config"
    }

    Push-Location -LiteralPath $BaseDir
    try {
        if ($env:OS -eq 'Windows_NT') {
            & cmd.exe /c "$alphaCommand --preflight"
        } else {
            & sh -c "$alphaCommand --preflight"
        }
        $preflightExit = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($preflightExit -ne 0) {
        exit $preflightExit
    }
    Write-Output 'Battle preflight passed'
    exit 0
}

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$javaArgs = @('-jar', $jars[0].FullName, '-player', $Config)
if ($forwarded.Count -gt 0) {
    $javaArgs += $forwarded
}

& java @javaArgs
exit $LASTEXITCODE
