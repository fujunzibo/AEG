import fs from 'node:fs';
import path from 'node:path';
import { Contract, JsonRpcProvider, Wallet, parseEther, formatEther } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const deployment = JSON.parse(fs.readFileSync(path.join(root, 'deployments', 'eth-bridge-testnet.json'), 'utf8'));
const operatorRaw = JSON.parse(fs.readFileSync(path.join(root, 'data', 'bridge', 'operator.json'), 'utf8')).privateKey;
const key = operatorRaw.startsWith('0x') ? operatorRaw : `0x${operatorRaw}`;

const gatewayAbi = [
  'function lockNative(address to) payable returns (uint256)',
  'function burnWrapped(address token, uint256 amount, address to) returns (uint256)'
];
const tokenAbi = ['function balanceOf(address account) view returns (uint256)'];

const aegisProvider = new JsonRpcProvider(deployment.aegis.rpc, deployment.aegis.chainId, { staticNetwork: true, cacheTimeout: -1 });
const ethProvider = new JsonRpcProvider(deployment.ethereum.rpc, deployment.ethereum.chainId, { staticNetwork: true, cacheTimeout: -1 });
const aegisWallet = new Wallet(key, aegisProvider);
const ethWallet = new Wallet(key, ethProvider);
const aegisGateway = new Contract(deployment.aegis.gateway, gatewayAbi, aegisWallet);
const ethGateway = new Contract(deployment.ethereum.gateway, gatewayAbi, ethWallet);
const weth = new Contract(deployment.aegis.weth, tokenAbi, aegisProvider);
const waeg = new Contract(deployment.ethereum.waeg, tokenAbi, ethProvider);

async function waitFor(label, read, minimum, timeoutMs = 180000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await read();
    if (value >= minimum) return value;
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw new Error(`${label} 超时`);
}

const user = aegisWallet.address;
const aegAmount = parseEther('0.02');
const ethAmount = parseEther('0.002');

const waegBefore = await waeg.balanceOf(user);
const lockAeg = await aegisGateway.lockNative(user, { value: aegAmount });
await lockAeg.wait();
const waegAfterMint = await waitFor('wAEG 铸造', () => waeg.balanceOf(user), waegBefore + 1n);
const mintedWaeg = waegAfterMint - waegBefore;

const aegBeforeUnlock = BigInt(await aegisProvider.send('eth_getBalance', [user, 'latest']));
const burnWaeg = await ethGateway.burnWrapped(deployment.ethereum.waeg, mintedWaeg, user);
await burnWaeg.wait();
const aegAfterUnlock = await waitFor('AEG 解锁', async () => BigInt(await aegisProvider.send('eth_getBalance', [user, 'latest'])), aegBeforeUnlock + 1n);

const wethBefore = await weth.balanceOf(user);
const lockEth = await ethGateway.lockNative(user, { value: ethAmount });
await lockEth.wait();
const wethAfterMint = await waitFor('wETH 铸造', () => weth.balanceOf(user), wethBefore + 1n);
const mintedWeth = wethAfterMint - wethBefore;

const ethBeforeUnlock = BigInt(await ethProvider.send('eth_getBalance', [user, 'latest']));
const burnWeth = await aegisGateway.burnWrapped(deployment.aegis.weth, mintedWeth, user);
await burnWeth.wait();
const ethAfterUnlock = await waitFor('ETH 解锁', async () => BigInt(await ethProvider.send('eth_getBalance', [user, 'latest'])), ethBeforeUnlock + 1n);

console.log(JSON.stringify({
  ok: true,
  lockAegTx: lockAeg.hash,
  mintedWaeg: formatEther(mintedWaeg),
  burnWaegTx: burnWaeg.hash,
  unlockedAeg: formatEther(aegAfterUnlock - aegBeforeUnlock),
  lockEthTx: lockEth.hash,
  mintedWeth: formatEther(mintedWeth),
  burnWethTx: burnWeth.hash,
  unlockedEth: formatEther(ethAfterUnlock - ethBeforeUnlock)
}, null, 2));
