import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { ContractFactory, JsonRpcProvider, Wallet } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const rpc = 'https://rpc.aegscan.com';
const chainId = 200025;
const supply = 1_000_000n * 10n ** 18n;

const source = fs.readFileSync(path.join(root, 'contracts', 'AegisExchange.sol'), 'utf8');
const compiled = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity',
  sources: { 'AegisExchange.sol': { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'shanghai',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
  }
})));
const errors = (compiled.errors || []).filter((error) => error.severity === 'error');
if (errors.length) throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
const artifact = compiled.contracts['AegisExchange.sol'].AegisToken;

const faucet = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mainnet', 'faucet.json'), 'utf8'));
const key = faucet.privateKey.startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;
const provider = new JsonRpcProvider(rpc, chainId, { staticNetwork: true });
const network = await provider.getNetwork();
if (Number(network.chainId) !== chainId) throw new Error(`链 ID 不是 ${chainId}`);

const wallet = new Wallet(key, provider);
if (wallet.address.toLowerCase() !== '0x0d00c81b1deeecfad12685c4e084cc25f6d3242d') {
  throw new Error(`签名账户是 ${wallet.address}，不是创世账户`);
}

const tokenName = 'Aegis USD';
const tokenSymbol = 'USDae';
if (tokenName.trim().toLowerCase() === tokenSymbol.trim().toLowerCase()) {
  throw new Error('代币名字和符号不能相同');
}
const contract = await new ContractFactory(artifact.abi, `0x${artifact.evm.bytecode.object}`, wallet)
  .deploy(tokenName, tokenSymbol, supply, wallet.address);
await contract.waitForDeployment();
const address = await contract.getAddress();
const [name, symbol, total, balance, owner] = await Promise.all([
  contract.name(),
  contract.symbol(),
  contract.totalSupply(),
  contract.balanceOf(wallet.address),
  contract.owner()
]);
console.log(JSON.stringify({ address, name, symbol, total: total.toString(), balance: balance.toString(), owner }, null, 2));