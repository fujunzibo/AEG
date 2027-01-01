import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { Contract, ContractFactory, JsonRpcProvider, Wallet, parseEther } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const feeBps = 1n;
const officialUsdc = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
const aegis = {
  rpc: 'https://rpc-testnet.aegscan.com',
  chainId: 2000251,
  keyFile: path.join(root, 'data', 'testnet', 'faucet.json'),
  expect: '0x25b4347A654b9577Bb4d9BaA02BA316DF71d6e88'
};
const ethereum = {
  rpc: 'https://ethereum-sepolia-rpc.publicnode.com',
  chainId: 11155111
};

function loadKey(file) {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  return parsed.privateKey.startsWith('0x') ? parsed.privateKey : `0x${parsed.privateKey}`;
}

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
  const provider = new JsonRpcProvider(rpc, chainId, { staticNetwork: true, cacheTimeout: -1 });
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
const operatorFile = path.join(root, 'data', 'bridge', 'operator.json');
if (!fs.existsSync(operatorFile)) throw new Error('缺少桥运营账户');
const operatorKey = loadKey(operatorFile);
const aegisWallet = await walletFor(aegis.rpc, aegis.chainId, loadKey(aegis.keyFile), aegis.expect);
const ethWallet = await walletFor(ethereum.rpc, ethereum.chainId, operatorKey, '0x379044f489082425339A78D527De8f2161a4cE80');
const operator = ethWallet.address;

const usdc = new Contract(officialUsdc, [
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)'
], ethWallet.provider);
const [symbol, decimals] = await Promise.all([usdc.symbol(), usdc.decimals()]);
if (symbol !== 'USDC' || Number(decimals) !== 6) throw new Error('Sepolia USDC 不是 Circle 官方合约');

const funded = await aegisWallet.sendTransaction({ to: operator, value: parseEther('1') });
await funded.wait();

const aegisGateway = await deploy(aegisWallet, artifacts.BridgeGateway, [aegis.chainId, ethereum.chainId, operator, feeBps]);
const wrappedUsdc = await deploy(aegisWallet, artifacts.WrappedAsset, ['Bridged USDC', 'USDC', 6, await aegisGateway.getAddress()]);
const ethGateway = await deploy(ethWallet, artifacts.BridgeGateway, [ethereum.chainId, aegis.chainId, operator, feeBps]);

const aegisBridge = new Contract(await aegisGateway.getAddress(), artifacts.BridgeGateway.abi, aegisWallet);
const ethBridge = new Contract(await ethGateway.getAddress(), artifacts.BridgeGateway.abi, ethWallet);
await (await aegisBridge.configureWrapped(await wrappedUsdc.getAddress(), officialUsdc)).wait();
await (await ethBridge.configureLockedToken(officialUsdc, await wrappedUsdc.getAddress())).wait();

const aegisReceipt = await aegisGateway.deploymentTransaction().wait();
const ethReceipt = await ethGateway.deploymentTransaction().wait();
const deploymentFile = path.join(root, 'deployments', 'eth-bridge-testnet.json');
const deployment = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));
deployment.stables = {
  deployedAt: new Date().toISOString(),
  aegis: {
    gateway: await aegisGateway.getAddress(),
    usdc: await wrappedUsdc.getAddress(),
    usdt: '',
    fromBlock: aegisReceipt.blockNumber,
    deployGatewayTx: aegisGateway.deploymentTransaction().hash,
    deployUsdcTx: wrappedUsdc.deploymentTransaction().hash,
    fundOperatorTx: funded.hash
  },
  ethereum: {
    gateway: await ethGateway.getAddress(),
    usdc: officialUsdc,
    usdt: '',
    fromBlock: ethReceipt.blockNumber,
    deployGatewayTx: ethGateway.deploymentTransaction().hash
  }
};
fs.writeFileSync(deploymentFile, JSON.stringify(deployment, null, 2));
console.log(JSON.stringify(deployment.stables, null, 2));
