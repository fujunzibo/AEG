param(
    [ValidateSet("testnet", "mainnet")]
    [string]$Network = "testnet"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$JdkHome = "D:\aegisChain\tools\jdk-25"
$BesuHome = "D:\aegisChain\tools\besu-26.11.3"
$Besu = Join-Path $BesuHome "bin\besu.bat"
if (-not (Test-Path $Besu)) {
    throw "Besu not found at $Besu. Download besu-26.11.3 into D:\aegisChain\tools first."
}
if (-not (Test-Path (Join-Path $JdkHome "bin\java.exe"))) {
    throw "JDK 25 not found at $JdkHome."
}
$env:JAVA_HOME = $JdkHome
$env:PATH = "$(Join-Path $JdkHome 'bin');$env:PATH"

$Data = Join-Path $Root "data\$Network"
$NetworkFiles = Join-Path $Data "network"
New-Item -ItemType Directory -Force -Path $Data | Out-Null

if (Test-Path (Join-Path $NetworkFiles "genesis.json")) {
    Write-Output "Genesis already exists: $NetworkFiles\genesis.json"
    exit 0
}

python (Join-Path $PSScriptRoot "write_config.py") `
    --network $Network `
    --config-out (Join-Path $Data "qbftConfig.json") `
    --faucet-out (Join-Path $Data "faucet.json")

$configFile = Join-Path $Data "qbftConfig.json"
& $Besu operator generate-blockchain-config --config-file $configFile --to $NetworkFiles --private-key-file-name key

if (-not (Test-Path (Join-Path $NetworkFiles "genesis.json"))) {
    throw "Besu did not write genesis.json"
}

$genesis = Get-Content (Join-Path $NetworkFiles "genesis.json") -Raw | ConvertFrom-Json
Write-Output "Initialized $Network chainId=$($genesis.config.chainId)"
