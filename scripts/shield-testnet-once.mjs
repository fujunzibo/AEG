import fs from 'node:fs';
import path from 'node:path';
import { Contract, JsonRpcProvider, Wallet } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const poolAddress = '0x41E012EaC40cA93DA16A2585eC6429dFE1334C3b';
const lines = fs.readFileSync(path.join(root, 'shielded', 'linux-build', 'shield-testnet.out'), 'utf8').trim().split(/\r?\n/);
const calldata = `0x${lines[0]}`;
const value = BigInt(lines[2]);

const faucet = JSON.parse(fs.readFileSync(path.join(root, 'data', 'testnet', 'faucet.json'), 'utf8'));
const key = faucet.privateKey.startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;
const provider = new JsonRpcProvider('https://rpc-testnet.aegscan.com', 2000251, { staticNetwork: true });
const wallet = new Wallet(key, provider);
const fee = await provider.getFeeData();
const gasPrice = fee.gasPrice ?? 238095238n;

async function send(label, data, txValue) {
  try {
    const tx = await wallet.sendTransaction({
      to: poolAddress,
      data,
      value: txValue,
      gasPrice,
      gasLimit: 3_000_000n
    });
    const receipt = await tx.wait();
    console.log(JSON.stringify({ label, accepted: true, hash: tx.hash, status: receipt?.status ?? null, block: receipt?.blockNumber ?? null }));
  } catch (error) {
    const message = error.shortMessage || error.message || String(error);
    console.log(JSON.stringify({ label, accepted: false, message }));
  }
}

await send('forged', `0xe750872d${'00'.repeat(64)}`, 0n);
await send('shield', calldata, value);

const pool = new Contract(poolAddress, [
  'function root() view returns (bytes32)',
  'function frontier() view returns (bytes)'
], provider);
console.log(JSON.stringify({
  root: await pool.root(),
  frontier: await pool.frontier(),
  poolBalance: (await provider.getBalance(poolAddress)).toString()
}));
