import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { Contract, ContractFactory, JsonRpcProvider, Wallet, parseEther } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const rpc = 'https://rpc-testnet.aegscan.com';
const chainId = 2000251;
const remoteChainId = 11155111;
const feeBps = 1n;
const faucet = JSON.parse(fs.readFileSync(path.join(root, 'data', 'testnet', 'faucet.json'), 'utf8'));
const operator = JSON.parse(fs.readFileSync(path.join(root, 'data', 'bridge', 'operator.json'), 'utf8'));
const faucetKey = faucet.privateKey.startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;
const provider = new JsonRpcProvider(rpc, chainId, { staticNetwork: true });
const wallet = new Wallet(faucetKey, provider);
if (wallet.address.toLowerCase() !== '0x25b4347a654b9577bb4d9baa02ba316df71d6e88') {
  throw new Error('测试网部署账户不匹配');
}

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
const artifacts = compiled.contracts['AegisEthBridge.sol'];

const fee = await provider.getFeeData();
const gasPrice = fee.gasPrice && fee.gasPrice > 238095238n ? fee.gasPrice : 238095238n;
const operatorAddress = new Wallet(operator.privateKey.startsWith('0x') ? operator.privateKey : `0x${operator.privateKey}`).address;
const funded = await wallet.sendTransaction({ to: operatorAddress, value: parseEther('1'), gasPrice });
await funded.wait();

async function deploy(artifact, args) {
  const factory = new ContractFactory(artifact.abi, `0x${artifact.evm.bytecode.object}`, wallet);
  const contract = await factory.deploy(...args, { gasPrice });
  await contract.waitForDeployment();
  return contract;
}

const gateway = await deploy(artifacts.BridgeGateway, [chainId, remoteChainId, operatorAddress, feeBps]);
const weth = await deploy(artifacts.WrappedAsset, ['Wrapped Ether', 'wETH', 18, await gateway.getAddress()]);
const bridge = new Contract(await gateway.getAddress(), artifacts.BridgeGateway.abi, wallet);
await (await bridge.configureWrapped(await weth.getAddress(), '0x0000000000000000000000000000000000000000', { gasPrice })).wait();

const receipt = await gateway.deploymentTransaction().wait();
const partial = {
  deployedAt: new Date().toISOString(),
  feeBps: 1,
  operator: operatorAddress,
  aegis: {
    chainId,
    rpc,
    gateway: await gateway.getAddress(),
    weth: await weth.getAddress(),
    fromBlock: receipt.blockNumber,
    deployGatewayTx: gateway.deploymentTransaction().hash,
    deployWrappedTx: weth.deploymentTransaction().hash,
    fundOperatorTx: funded.hash
  }
};
fs.mkdirSync(path.join(root, 'deployments'), { recursive: true });
fs.writeFileSync(path.join(root, 'deployments', 'eth-bridge-aegis.json'), JSON.stringify(partial, null, 2));
console.log(JSON.stringify(partial, null, 2));
