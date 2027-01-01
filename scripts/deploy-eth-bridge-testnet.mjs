import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { Contract, ContractFactory, JsonRpcProvider, Wallet } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const feeBps = 1n;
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
const operatorFile = path.join(root, 'data', 'bridge', 'operator.json');
if (!fs.existsSync(operatorFile)) throw new Error('缺少桥运营账户');
const operatorKey = loadKey(operatorFile);
const aegisWallet = await walletFor(aegis.rpc, aegis.chainId, loadKey(aegis.keyFile), aegis.expect);
const ethWallet = await walletFor(ethereum.rpc, ethereum.chainId, operatorKey);
const operator = new Wallet(operatorKey).address;

const aegisGateway = await deploy(aegisWallet, artifacts.BridgeGateway, [aegis.chainId, ethereum.chainId, operator, feeBps]);
const weth = await deploy(aegisWallet, artifacts.WrappedAsset, ['Wrapped Ether', 'wETH', 18, await aegisGateway.getAddress()]);
const ethGateway = await deploy(ethWallet, artifacts.BridgeGateway, [ethereum.chainId, aegis.chainId, operator, feeBps]);
const waeg = await deploy(ethWallet, artifacts.WrappedAsset, ['Wrapped AEG', 'wAEG', 18, await ethGateway.getAddress()]);

const aegisBridge = new Contract(await aegisGateway.getAddress(), artifacts.BridgeGateway.abi, aegisWallet);
const ethBridge = new Contract(await ethGateway.getAddress(), artifacts.BridgeGateway.abi, ethWallet);
await (await aegisBridge.configureWrapped(await weth.getAddress(), '0x0000000000000000000000000000000000000000')).wait();
await (await ethBridge.configureWrapped(await waeg.getAddress(), '0x0000000000000000000000000000000000000000')).wait();
await (await aegisBridge.configureNativeReturn(await waeg.getAddress())).wait();
await (await ethBridge.configureNativeReturn(await weth.getAddress())).wait();

const out = {
  deployedAt: new Date().toISOString(),
  feeBps: 1,
  operator,
  aegis: {
    chainId: aegis.chainId,
    rpc: aegis.rpc,
    gateway: await aegisGateway.getAddress(),
    weth: await weth.getAddress(),
    deployGatewayTx: aegisGateway.deploymentTransaction().hash,
    deployWrappedTx: weth.deploymentTransaction().hash
  },
  ethereum: {
    chainId: ethereum.chainId,
    rpc: ethereum.rpc,
    gateway: await ethGateway.getAddress(),
    waeg: await waeg.getAddress(),
    deployGatewayTx: ethGateway.deploymentTransaction().hash,
    deployWrappedTx: waeg.deploymentTransaction().hash
  }
};
fs.mkdirSync(path.join(root, 'deployments'), { recursive: true });
fs.writeFileSync(path.join(root, 'deployments', 'eth-bridge-testnet.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
