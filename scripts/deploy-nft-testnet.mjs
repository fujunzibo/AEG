import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { ContractFactory, JsonRpcProvider, Wallet, formatEther } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const networkName = (process.env.AEGIS_NFT_NETWORK || 'testnet').trim().toLowerCase();
const networks = {
  testnet: {
    label: 'testnet',
    rpc: 'https://rpc-testnet.aegscan.com',
    chainId: 2000251,
    explorer: 'https://testnet.aegscan.com',
    deploymentFile: 'nft-testnet.json'
  },
  mainnet: {
    label: 'mainnet',
    rpc: 'https://rpc.aegscan.com',
    chainId: 200025,
    explorer: 'https://aegscan.com',
    deploymentFile: 'nft-mainnet.json'
  }
};

const network = networks[networkName];
if (!network) throw new Error('AEGIS_NFT_NETWORK 只能是 testnet 或 mainnet');

const rawKey = (process.env.AEGIS_PRIVATE_KEY || '').trim();
if (!rawKey) throw new Error('请先设置环境变量 AEGIS_PRIVATE_KEY，使用你要拿来铸造的那个钱包私钥');
const privateKey = rawKey.startsWith('0x') ? rawKey : `0x${rawKey}`;

const tokenName = (process.env.AEGIS_NFT_NAME || 'Aegis Simple NFT').trim();
const tokenSymbol = (process.env.AEGIS_NFT_SYMBOL || 'ASNFT').trim();
if (!tokenName || !tokenSymbol) throw new Error('NFT 名称和符号不能为空');
if (tokenName.toLowerCase() === tokenSymbol.toLowerCase()) throw new Error('NFT 名称和符号不能相同');

const source = fs.readFileSync(path.join(root, 'contracts', 'AegisSimpleNft.sol'), 'utf8');
const compiled = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity',
  sources: { 'AegisSimpleNft.sol': { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'shanghai',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
  }
})));
const errors = (compiled.errors || []).filter((error) => error.severity === 'error');
if (errors.length) throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
const artifact = compiled.contracts['AegisSimpleNft.sol'].AegisSimpleNft;

const provider = new JsonRpcProvider(network.rpc, network.chainId, { staticNetwork: true });
const live = await provider.getNetwork();
if (Number(live.chainId) !== network.chainId) {
  throw new Error(`链 ID 是 ${live.chainId}，不是 ${network.chainId}`);
}

const wallet = new Wallet(privateKey, provider);
const balance = await provider.getBalance(wallet.address);
if (balance === 0n) {
  throw new Error(`${wallet.address} 在 ${network.label} 上没有 AEG，无法支付部署 gas`);
}

const fee = await provider.getFeeData();
const gasPrice = fee.gasPrice && fee.gasPrice > 238095238n ? fee.gasPrice : 238095238n;
const factory = new ContractFactory(artifact.abi, `0x${artifact.evm.bytecode.object}`, wallet);
const contract = await factory.deploy(tokenName, tokenSymbol, { gasPrice });
await contract.waitForDeployment();

const address = await contract.getAddress();
const receipt = await contract.deploymentTransaction().wait();
const result = {
  deployedAt: new Date().toISOString(),
  network: network.label,
  chainId: network.chainId,
  rpc: network.rpc,
  deployer: wallet.address,
  name: tokenName,
  symbol: tokenSymbol,
  contract: address,
  deployTx: contract.deploymentTransaction().hash,
  blockNumber: receipt.blockNumber,
  explorer: `${network.explorer}/#/address/${address}`
};

fs.mkdirSync(path.join(root, 'deployments'), { recursive: true });
fs.writeFileSync(path.join(root, 'deployments', network.deploymentFile), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
console.log(`部署账户余额约 ${formatEther(balance)} AEG`);
console.log('回到钱包 NFT 页，选择对应 Aegis 网络，填入上面的 contract 地址后即可铸造。');
