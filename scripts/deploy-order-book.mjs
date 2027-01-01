import fs from 'node:fs';
import path from 'node:path';
import { ContractFactory, JsonRpcProvider, Wallet, formatEther } from 'ethers';

const network = process.argv[2];
if (network !== 'testnet' && network !== 'mainnet') {
  throw new Error('用法: node scripts/deploy-order-book.mjs testnet|mainnet');
}

const root = path.resolve(import.meta.dirname, '..');
const walletRoot = 'D:/wallet51.2';
const rpc = network === 'testnet' ? 'https://rpc-testnet.aegscan.com' : 'https://rpc.aegscan.com';
const chainId = network === 'testnet' ? 2000251 : 200025;
const explorerHost = network === 'testnet' ? 'https://testnet.aegscan.com' : 'https://aegscan.com';

const artifact = fs.readFileSync(path.join(walletRoot, 'src', 'services', 'orderBookArtifact.ts'), 'utf8');
const abiMatch = artifact.match(/export const ORDER_BOOK_ABI = (\[[\s\S]*?\]) as const;/);
const bytecodeMatch = artifact.match(/ORDER_BOOK_BYTECODE = "(0x[0-9a-fA-F]+)"/);
if (!abiMatch || !bytecodeMatch) throw new Error('钱包里没有可用的订单合约 ABI 或字节码');
const abi = JSON.parse(abiMatch[1]);
const bytecode = bytecodeMatch[1];
if (!bytecode.includes('736f6c634300081c')) throw new Error('订单字节码不是 solc 0.8.28 编译结果，已停止部署');

const faucet = JSON.parse(fs.readFileSync(path.join(root, 'data', network, 'faucet.json'), 'utf8'));
const privateKey = String(faucet.privateKey || '').startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;

const provider = new JsonRpcProvider(rpc, chainId, { staticNetwork: true });
const live = await provider.getNetwork();
if (Number(live.chainId) !== chainId) throw new Error(`链 ID 是 ${live.chainId}，不是 ${chainId}`);

const wallet = new Wallet(privateKey, provider);
const balance = await provider.getBalance(wallet.address);
if (balance === 0n) throw new Error(`${wallet.address} 上没有 AEG，无法支付部署 gas`);

const fee = await provider.getFeeData();
const gasPrice = fee.gasPrice && fee.gasPrice > 238095238n ? fee.gasPrice : 238095238n;
const factory = new ContractFactory(abi, bytecode, wallet);
const contract = await factory.deploy({ gasPrice });
await contract.waitForDeployment();

const address = await contract.getAddress();
const receipt = await contract.deploymentTransaction().wait();
const code = await provider.getCode(address);
if (!code || code === '0x') throw new Error('部署后链上没有读到合约代码');

const nextOrderId = await contract.nextOrderId(await contract.marketKey('AEG-USDae'));
const result = {
  deployedAt: new Date().toISOString(),
  network,
  chainId,
  rpc,
  deployer: wallet.address,
  contract: address,
  deployTx: contract.deploymentTransaction().hash,
  blockNumber: receipt.blockNumber,
  nextOrderId: nextOrderId.toString(),
  explorer: `${explorerHost}/#/address/${address}`
};

fs.mkdirSync(path.join(root, 'deployments'), { recursive: true });
fs.writeFileSync(path.join(root, 'deployments', `order-book-${network}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
console.log(`部署账户余额约 ${formatEther(balance)} AEG`);
