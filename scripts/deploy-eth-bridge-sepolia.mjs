import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { Contract, ContractFactory, JsonRpcProvider, Wallet } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const feeBps = 1n;
const aegisInfo = JSON.parse(fs.readFileSync(path.join(root, 'deployments', 'eth-bridge-aegis.json'), 'utf8'));
const operatorFile = path.join(root, 'data', 'bridge', 'operator.json');
const operatorKeyRaw = JSON.parse(fs.readFileSync(operatorFile, 'utf8')).privateKey;
const operatorKey = operatorKeyRaw.startsWith('0x') ? operatorKeyRaw : `0x${operatorKeyRaw}`;
const faucetRaw = JSON.parse(fs.readFileSync(path.join(root, 'data', 'testnet', 'faucet.json'), 'utf8')).privateKey;
const faucetKey = faucetRaw.startsWith('0x') ? faucetRaw : `0x${faucetRaw}`;

const aegis = {
  rpc: 'https://rpc-testnet.aegscan.com',
  chainId: 2000251
};
const ethereum = {
  rpc: 'https://ethereum-sepolia-rpc.publicnode.com',
  chainId: 11155111
};

function compile() {
  const source = fs.readFileSync(path.join(root, 'contracts', 'AegisEthBridge.sol'), 'utf8');
  const compiled = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'AegisEthBridge.sol': { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'shanghai',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
    }
  })));
  const errors = (compiled.errors || []).filter((error) => error.severity === 'error');
  if (errors.length) throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
  return compiled.contracts['AegisEthBridge.sol'];
}

async function walletFor(rpc, chainId, key, expect) {
  const provider = new JsonRpcProvider(rpc, chainId, { staticNetwork: true });
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== chainId) throw new Error(`链 ID 不是 ${chainId}`);
  const wallet = new Wallet(key, provider);
  if (expect && wallet.address.toLowerCase() !== expect.toLowerCase()) {
    throw new Error('签名账户不匹配');
  }
  return wallet;
}

async function deploy(wallet, artifact, args) {
  const fee = await wallet.provider.getFeeData();
  const gasPrice = fee.gasPrice && fee.gasPrice > 0n ? fee.gasPrice : undefined;
  const factory = new ContractFactory(artifact.abi, `0x${artifact.evm.bytecode.object}`, wallet);
  const contract = await factory.deploy(...args, gasPrice ? { gasPrice } : {});
  await contract.waitForDeployment();
  return contract;
}

const artifacts = compile();
const ethWallet = await walletFor(ethereum.rpc, ethereum.chainId, operatorKey, '0x379044f489082425339A78D527De8f2161a4cE80');
const aegisWallet = await walletFor(aegis.rpc, aegis.chainId, faucetKey, '0x25b4347A654b9577Bb4d9BaA02BA316DF71d6e88');
const operator = ethWallet.address;
const balance = await ethWallet.provider.getBalance(operator);
if (balance === 0n) throw new Error('运营账户还没有 Sepolia ETH');

const ethGateway = await deploy(ethWallet, artifacts.BridgeGateway, [ethereum.chainId, aegis.chainId, operator, feeBps]);
const waeg = await deploy(ethWallet, artifacts.WrappedAsset, ['Wrapped AEG', 'wAEG', 18, await ethGateway.getAddress()]);
const ethBridge = new Contract(await ethGateway.getAddress(), artifacts.BridgeGateway.abi, ethWallet);
const aegisBridge = new Contract(aegisInfo.aegis.gateway, artifacts.BridgeGateway.abi, aegisWallet);

await (await ethBridge.configureWrapped(await waeg.getAddress(), '0x0000000000000000000000000000000000000000')).wait();
await (await ethBridge.configureNativeReturn(aegisInfo.aegis.weth)).wait();
await (await aegisBridge.configureNativeReturn(await waeg.getAddress())).wait();

const ethReceipt = await ethGateway.deploymentTransaction().wait();
const out = {
  deployedAt: new Date().toISOString(),
  feeBps: 1,
  operator,
  aegis: {
    chainId: aegis.chainId,
    rpc: aegis.rpc,
    gateway: aegisInfo.aegis.gateway,
    weth: aegisInfo.aegis.weth,
    fromBlock: aegisInfo.aegis.fromBlock,
    deployGatewayTx: aegisInfo.aegis.deployGatewayTx,
    deployWrappedTx: aegisInfo.aegis.deployWrappedTx
  },
  ethereum: {
    chainId: ethereum.chainId,
    rpc: ethereum.rpc,
    gateway: await ethGateway.getAddress(),
    waeg: await waeg.getAddress(),
    fromBlock: ethReceipt.blockNumber,
    deployGatewayTx: ethGateway.deploymentTransaction().hash,
    deployWrappedTx: waeg.deploymentTransaction().hash
  }
};
fs.writeFileSync(path.join(root, 'deployments', 'eth-bridge-testnet.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
