import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { ContractFactory, JsonRpcProvider, Wallet } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const rpc = 'https://rpc-testnet.aegscan.com';
const chainId = 2000251;
const expect = '0x25b4347A654b9577Bb4d9BaA02BA316DF71d6e88';
const emptyRoot = '0xae2935f1dfd8a24aed7c70df7de3a668eb7a49b1319880dde2bbd9031ae5d82f';
const emptyFrontier = '0x00';

const source = fs.readFileSync(path.join(root, 'contracts', 'AegisShieldPool.sol'), 'utf8');
const compiled = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity',
  sources: { 'AegisShieldPool.sol': { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'shanghai',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
  }
})));
const errors = (compiled.errors || []).filter((error) => error.severity === 'error');
if (errors.length) throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
const artifact = compiled.contracts['AegisShieldPool.sol'].AegisShieldPool;

const faucet = JSON.parse(fs.readFileSync(path.join(root, 'data', 'testnet', 'faucet.json'), 'utf8'));
const key = faucet.privateKey.startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;
const provider = new JsonRpcProvider(rpc, chainId, { staticNetwork: true });
const network = await provider.getNetwork();
if (Number(network.chainId) !== chainId) throw new Error(`链 ID 不是 ${chainId}`);
const wallet = new Wallet(key, provider);
if (wallet.address.toLowerCase() !== expect.toLowerCase()) throw new Error('测试网部署账户不匹配');

const fee = await provider.getFeeData();
const gasPrice = fee.gasPrice ?? 238095238n;
const factory = new ContractFactory(artifact.abi, `0x${artifact.evm.bytecode.object}`, wallet);
const pool = await factory.deploy(emptyRoot, emptyFrontier, { gasPrice });
const receipt = await pool.deploymentTransaction().wait();
if (!receipt || receipt.status !== 1) throw new Error('屏蔽池部署失败');
const address = await pool.getAddress();
const deployedRoot = await pool.root();
const deployedFrontier = await pool.frontier();
if (deployedRoot.toLowerCase() !== emptyRoot) throw new Error('部署后的根和空树不一致');
if (deployedFrontier.toLowerCase() !== emptyFrontier) throw new Error('部署后的前沿和空树不一致');

const record = {
  deployedAt: new Date().toISOString(),
  label: 'testnet',
  chainId,
  shieldPool: address,
  deployTx: receipt.hash,
  blockNumber: receipt.blockNumber,
  root: deployedRoot,
  frontier: deployedFrontier
};
const output = path.join(root, 'deployments', 'shield-testnet.json');
fs.writeFileSync(output, `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify(record, null, 2));
