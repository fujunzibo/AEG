import fs from 'node:fs';
import path from 'node:path';
import { Contract, JsonRpcProvider, Wallet, formatEther } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const record = JSON.parse(fs.readFileSync(path.join(root, 'deployments', 'shield-mainnet.json'), 'utf8'));
const faucet = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mainnet', 'faucet.json'), 'utf8'));
const key = faucet.privateKey.startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;
const provider = new JsonRpcProvider('https://rpc.aegscan.com', 200025, { staticNetwork: true });
const wallet = new Wallet(key, provider);
const pool = new Contract(record.shieldPool, [
  'function root() view returns (bytes32)',
  'function frontier() view returns (bytes)'
], provider);

const code = await provider.getCode(record.shieldPool);
const balance = await provider.getBalance(record.shieldPool);
const rootNow = await pool.root();
const frontierNow = await pool.frontier();

let forged;
try {
  const fee = await provider.getFeeData();
  const gasPrice = fee.gasPrice && fee.gasPrice > 238095238n ? fee.gasPrice : 238095238n;
  const tx = await wallet.sendTransaction({
    to: record.shieldPool,
    data: `0xe750872d${'00'.repeat(64)}`,
    value: 0n,
    gasPrice,
    gasLimit: 500000n
  });
  const receipt = await tx.wait();
  forged = { accepted: true, hash: tx.hash, status: receipt?.status ?? null };
} catch (error) {
  forged = { accepted: false, message: error.shortMessage || error.message || String(error) };
}

const rootAfter = await pool.root();
console.log(JSON.stringify({
  pool: record.shieldPool,
  codeBytes: (code.length - 2) / 2,
  balanceAeg: formatEther(balance),
  root: rootNow,
  frontier: frontierNow,
  forged,
  rootUnchanged: rootAfter.toLowerCase() === rootNow.toLowerCase()
}, null, 2));
