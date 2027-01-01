import fs from 'node:fs';
import path from 'node:path';
import { Contract, JsonRpcProvider, Wallet } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const poolAddress = '0x41E012EaC40cA93DA16A2585eC6429dFE1334C3b';
const label = process.argv[2];
const file = process.argv[3];
if (!label || !file) throw new Error('用法: node scripts/shield-testnet-move.mjs <label> <proof-file>');

const lines = fs.readFileSync(path.join(root, 'shielded', 'linux-build', file), 'utf8').trim().split(/\r?\n/);
const faucet = JSON.parse(fs.readFileSync(path.join(root, 'data', 'testnet', 'faucet.json'), 'utf8'));
const key = faucet.privateKey.startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;
const provider = new JsonRpcProvider('https://rpc-testnet.aegscan.com', 2000251, { staticNetwork: true });
const wallet = new Wallet(key, provider);
const before = await provider.getBalance(wallet.address);
const tx = await wallet.sendTransaction({
  to: poolAddress,
  data: `0x${lines[0]}`,
  value: 0n,
  gasPrice: 238095238n,
  gasLimit: 3_000_000n
});
const receipt = await tx.wait();
const pool = new Contract(poolAddress, [
  'function root() view returns (bytes32)',
  'function frontier() view returns (bytes)'
], provider);
console.log(JSON.stringify({
  label,
  hash: tx.hash,
  status: receipt?.status ?? null,
  block: receipt?.blockNumber ?? null,
  root: await pool.root(),
  frontier: await pool.frontier(),
  poolBalance: (await provider.getBalance(poolAddress)).toString(),
  payoutDelta: ((await provider.getBalance(wallet.address)) - before).toString()
}, null, 2));
