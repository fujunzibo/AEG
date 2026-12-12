# Single-market matcher. Does not start Besu and does not change gas.
param(
    [Parameter(Position = 0)]
    [ValidateSet("test", "soak", "verify", "lane", "net")]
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
& $Javac --release 25 -d $Out (Join-Path $Root "src\Book.java") (Join-Path $Root "src\BookGate.java") (Join-Path $Root "src\Bench.java") (Join-Path $Root "src\Lane.java") (Join-Path $Root "src\NetNode.java")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($Mode -eq "net") {
    $LogDir = Join-Path $Out "net"
    New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
    $Procs = @()
    foreach ($Id in 0..3) {
        $Procs += Start-Process -FilePath $Java -WindowStyle Hidden -PassThru `
            -RedirectStandardOutput (Join-Path $LogDir "node$Id.log") `
            -RedirectStandardError (Join-Path $LogDir "node$Id.err") `
            -ArgumentList @("-cp", $Out, "NetNode", "--id", "$Id", "--base", "19100", "--data-views", "8")
    }
    Wait-Process -InputObject $Procs -Timeout 60
    $Hashes = @()
    foreach ($Id in 0..3) {
        $Log = Get-Content (Join-Path $LogDir "node$Id.log")
        $Log | Write-Output
        $Line = $Log | Where-Object { $_ -like "HASH *" } | Select-Object -Last 1
        if (-not $Line) { throw "node $Id produced no hash" }
        $Cert2 = [array]::IndexOf($Log, ($Log | Where-Object { $_ -eq "CERT id=$Id view=2" } | Select-Object -First 1))
        $Exec0 = [array]::IndexOf($Log, ($Log | Where-Object { $_ -eq "EXEC id=$Id view=0" } | Select-Object -First 1))
        if ($Cert2 -lt 0 -or $Exec0 -lt 0 -or $Exec0 -lt $Cert2) {
            throw "node $Id executed before the third certificate"
        }
        $Hashes += ($Line -split "hash=")[1].Split(" ")[0]
    }
    if (($Hashes | Select-Object -Unique).Count -ne 1) {
        throw "order books diverged: $($Hashes -join ',')"
    }
    $Chains = @()
    $ByView = @{}
    foreach ($Id in 0..3) {
        $Log = Get-Content (Join-Path $LogDir "node$Id.log")
        $ChainLine = $Log | Where-Object { $_ -like "CHAIN id=$Id *" } | Select-Object -Last 1
        if (-not $ChainLine) { throw "node $Id produced no chain hash" }
        $Chains += ($ChainLine -split "hash=")[1]
        $Blocks = @($Log | Where-Object { $_ -like "BLOCK id=$Id *" })
        if ($Blocks.Count -lt 8) { throw "node $Id wrote $($Blocks.Count) blocks" }
        $SawBlock = $false
        $Continued = $false
        foreach ($Block in $Blocks) {
            if ($Block -notmatch "view=(\d+) batch=([0-9a-f]+) book=([0-9a-f]+) block=([0-9a-f]+).*denied=1") {
                throw "node $Id block is missing the batch hash or the quota stop: $Block"
            }
            $Key = $Matches[1]
            $Record = "$($Matches[2]) $($Matches[3]) $($Matches[4])"
            if (-not $ByView.ContainsKey($Key)) { $ByView[$Key] = @() }
            $ByView[$Key] += $Record
            if ($SawBlock) { $Continued = $true }
            $SawBlock = $true
        }
        if (-not $Continued) { throw "node $Id stopped the order channel when the read quota was spent" }
    }
    if (($Chains | Select-Object -Unique).Count -ne 1) {
        throw "block chains diverged: $($Chains -join ',')"
    }
    foreach ($Key in $ByView.Keys) {
        if (($ByView[$Key] | Select-Object -Unique).Count -ne 1 -or $ByView[$Key].Count -ne 4) {
            throw "view $Key blocks diverged: $($ByView[$Key] -join ',')"
        }
    }
    Write-Output "NET OK hash=$($Hashes[0]) chain=$($Chains[0]) blocks=$($ByView.Count)"
    exit 0
}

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
