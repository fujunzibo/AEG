param(
    [ValidateSet("testnet", "mainnet")]
    [string]$Network = "testnet"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$JdkHome = "D:\aegisChain\tools\jdk-25"
$Besu = "D:\aegisChain\tools\besu-26.11.3\bin\besu.bat"
if (-not (Test-Path (Join-Path $JdkHome "bin\java.exe"))) {
    throw "JDK 25 not found at $JdkHome."
}
$env:JAVA_HOME = $JdkHome
$env:PATH = "$(Join-Path $JdkHome 'bin');$env:PATH"
$Data = Join-Path $Root "data\$Network"
$NetworkFiles = Join-Path $Data "network"
$Genesis = Join-Path $NetworkFiles "genesis.json"

if (-not (Test-Path $Genesis)) {
    & (Join-Path $PSScriptRoot "init-network.ps1") -Network $Network
}

$KeyDir = Get-ChildItem (Join-Path $NetworkFiles "keys") -Directory | Select-Object -First 1
if (-not $KeyDir) {
    throw "No validator key under $NetworkFiles\keys"
}
$KeyFile = Join-Path $KeyDir.FullName "key"

$PublicPort = if ($Network -eq "testnet") { 8545 } else { 8547 }
$HttpPort = if ($Network -eq "testnet") { 18545 } else { 18547 }
$P2pPort = if ($Network -eq "testnet") { 30303 } else { 30304 }
$NodeData = Join-Path $Data "node"
$GenesisHash = (Get-FileHash -Algorithm SHA256 -Path $Genesis).Hash
$HashFile = Join-Path $Data "genesis.sha256"
$PreviousHash = ""
if (Test-Path $HashFile) {
    $PreviousHash = (Get-Content $HashFile -Raw).Trim()
}
if ($PreviousHash -and $PreviousHash -ne $GenesisHash) {
    if (Test-Path $NodeData) {
        Remove-Item -Recurse -Force $NodeData
    }
    Get-ChildItem (Join-Path $Data "explorer.sqlite*") -ErrorAction SilentlyContinue | Remove-Item -Force
}
Set-Content -Path $HashFile -Value $GenesisHash -NoNewline
$GatewayArgs = @(
    (Join-Path $PSScriptRoot "rpc_gateway.py"),
    "--port", "$PublicPort",
    "--upstream", "http://127.0.0.1:$HttpPort",
    "--html", (Join-Path $Root "viewer\index.html"),
    "--data", $Data
)
if ($Network -eq "testnet") {
    $GatewayArgs += @("--faucet", (Join-Path $Data "faucet.json"))
}
$Usdae = ""
$LatestPath = Join-Path $Root "deployments\latest.json"
if (Test-Path $LatestPath) {
    $Deployed = (Get-Content $LatestPath -Raw -Encoding utf8 | ConvertFrom-Json).$Network
    if ($Deployed -and $Deployed.usdae) { $Usdae = [string]$Deployed.usdae }
}
if (-not $Usdae -and $Network -eq "testnet") {
    $Usdae = "0x6581d1271509AcA5Ff340c3Cf486C0C2f2993ec9"
}
if ($Usdae) {
    $GatewayArgs += @("--usdae", $Usdae)
}
$Gateway = Start-Process -FilePath "python" -PassThru -WindowStyle Hidden -ArgumentList $GatewayArgs

$Rules = Get-Content (Join-Path $Root "rules.json") -Raw -Encoding utf8 | ConvertFrom-Json
$MinGasPrice = [string]$Rules.minGasPriceWei
$env:BESU_OPTS = "-Xms512m -Xmx2g"
if ($Network -eq "testnet") {
    $PluginDir = Join-Path $Root "shielded\plugin"
    $env:BESU_OPTS = "$env:BESU_OPTS -Dbesu.plugins.dir=$PluginDir"
}
try {
    & $Besu `
        --data-path=$NodeData `
        --genesis-file=$Genesis `
        --node-private-key-file=$KeyFile `
        --rpc-http-enabled `
        --rpc-http-host=127.0.0.1 `
        --rpc-http-port=$HttpPort `
        --rpc-http-api=ETH,NET,WEB3,QBFT,TXPOOL `
        --host-allowlist=* `
        --rpc-http-cors-origins=all `
        --p2p-port=$P2pPort `
        --discovery-enabled=false `
        --min-gas-price=$MinGasPrice `
        --sync-mode=FULL
} finally {
    if ($Gateway) {
        Stop-Process -Id $Gateway.Id -Force -ErrorAction SilentlyContinue
    }
}
