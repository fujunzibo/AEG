# Single-market matcher. Does not start Besu and does not change gas.
param(
    [Parameter(Position = 0)]
    [ValidateSet("test", "soak", "verify", "lane")]
    [string] $Mode = "test",
    [Parameter(Position = 1)]
    [string] $Arg1,
    [Parameter(Position = 2)]
    [string] $Arg2,
    [Parameter(Position = 3)]
    [string] $Arg3
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Java = "D:\aegisChain\tools\jdk-25\bin\java.exe"
$Javac = "D:\aegisChain\tools\jdk-25\bin\javac.exe"
$Out = Join-Path $Root "out"
New-Item -ItemType Directory -Force -Path $Out | Out-Null
& $Javac --release 25 -d $Out (Join-Path $Root "src\Book.java") (Join-Path $Root "src\Bench.java") (Join-Path $Root "src\Lane.java")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$Main = "Bench"
$ModeArg = $Mode
if ($Mode -eq "lane") {
    $Main = "Lane"
    $ModeArg = $null
}
$javaArgs = @("-Xms512m", "-Xmx512m", "-XX:+AlwaysPreTouch", "-XX:+UseSerialGC", "-cp", $Out, $Main)
if ($ModeArg) { $javaArgs += $ModeArg }
if ($Arg1) { $javaArgs += $Arg1 }
if ($Arg2) { $javaArgs += $Arg2 }
if ($Arg3) { $javaArgs += $Arg3 }
& $Java @javaArgs
exit $LASTEXITCODE
