import fs from 'node:fs';
import path from 'node:path';
import { ContractFactory, JsonRpcProvider, Wallet, formatEther } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const walletRoot = 'D:/wallet51.2';
const rpc = 'https://rpc-testnet.aegscan.com';
const chainId = 2000251;

const walletArtifact = fs.readFileSync(path.join(walletRoot, 'src', 'services', 'nftMarketArtifact.ts'), 'utf8');
const abiMatch = walletArtifact.match(/export const NFT_MARKET_ABI = (\[[\s\S]*?\]) as const;/);
const bytecodeMatch = walletArtifact.match(/NFT_MARKET_BYTECODE = "(0x[0-9a-fA-F]+)"/);
if (!abiMatch || !bytecodeMatch) throw new Error('钱包里没有可用的市场合约 ABI 或字节码');
const abi = JSON.parse(abiMatch[1]);
const bytecode = bytecodeMatch[1];
if (!bytecode.includes('736f6c634300081c')) throw new Error('市场字节码不是 solc 0.8.28 编译结果，已停止部署');

const faucet = JSON.parse(fs.readFileSync(path.join(root, 'data', 'testnet', 'faucet.json'), 'utf8'));
const privateKey = String(faucet.privateKey || '').startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;

const provider = new JsonRpcProvider(rpc, chainId, { staticNetwork: true });
const live = await provider.getNetwork();
if (Number(live.chainId) !== chainId) throw new Error(`链 ID 是 ${live.chainId}，不是 ${chainId}`);

const wallet = new Wallet(privateKey, provider);
const balance = await provider.getBalance(wallet.address);
if (balance === 0n) throw new Error(`${wallet.address} 在测试网上没有 AEG，无法支付部署 gas`);

const fee = await provider.getFeeData();
const gasPrice = fee.gasPrice && fee.gasPrice > 238095238n ? fee.gasPrice : 238095238n;
const factory = new ContractFactory(abi, bytecode, wallet);
const contract = await factory.deploy({ gasPrice });
await contract.waitForDeployment();

const address = await contract.getAddress();
const receipt = await contract.deploymentTransaction().wait();
const code = await provider.getCode(address);
if (!code || code === '0x') throw new Error('部署后链上没有读到合约代码');

const nextId = await contract.nextId();
const result = {
  deployedAt: new Date().toISOString(),
  network: 'testnet',
  chainId,
  rpc,
  deployer: wallet.address,
  contract: address,
  deployTx: contract.deploymentTransaction().hash,
  blockNumber: receipt.blockNumber,
  nextId: nextId.toString(),
  explorer: `https://testnet.aegscan.com/#/address/${address}`
};

fs.mkdirSync(path.join(root, 'deployments'), { recursive: true });
fs.writeFileSync(path.join(root, 'deployments', 'nft-market-testnet.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
console.log(`部署账户余额约 ${formatEther(balance)} AEG`);
