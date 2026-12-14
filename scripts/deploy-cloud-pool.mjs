import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { ContractFactory, JsonRpcProvider, Wallet } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const feeBps = 1n;
const chains = [
  {
    label: 'testnet',
    rpc: 'https://rpc-testnet.aegscan.com',
    chainId: 2000251,
    keyFile: path.join(root, 'data', 'testnet', 'faucet.json'),
    expect: '0x25b4347A654b9577Bb4d9BaA02BA316DF71d6e88',
    waeg: '0x675a5aEc23154820a4209304871Bb83134CEDA40',
    usdae: '0x6581d1271509AcA5Ff340c3Cf486C0C2f2993ec9'
  },
  {
    label: 'mainnet',
    rpc: 'https://rpc.aegscan.com',
    chainId: 200025,
    keyFile: path.join(root, 'data', 'mainnet', 'faucet.json'),
    expect: '0x0D00C81B1deeeCfad12685c4e084Cc25F6D3242D',
    waeg: '0xE5ebC5bA8245A3a560a4Ad2448Ee1dc4A93d0f4a',
    usdae: '0x8DccAcBdCb784D72AEC6914DA0cdCa4AEBbDfc47'
  }
];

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
const contracts = compiled.contracts['AegisExchange.sol'];

async function deployChain(chain) {
  const faucet = JSON.parse(fs.readFileSync(chain.keyFile, 'utf8'));
  const key = faucet.privateKey.startsWith('0x') ? faucet.privateKey : `0x${faucet.privateKey}`;
  const provider = new JsonRpcProvider(chain.rpc, chain.chainId, { staticNetwork: true });
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== chain.chainId) throw new Error(`${chain.label} 链 ID 不是 ${chain.chainId}`);
  const wallet = new Wallet(key, provider);
  if (wallet.address.toLowerCase() !== chain.expect.toLowerCase()) {
    throw new Error(`${chain.label} 签名账户不是创世账户`);
  }
  const fee = await provider.getFeeData();
  const gasPrice = fee.gasPrice && fee.gasPrice > 238095238n ? fee.gasPrice : 238095238n;
  const poolFactory = new ContractFactory(contracts.AegisPool.abi, `0x${contracts.AegisPool.evm.bytecode.object}`, wallet);
  const pool = await poolFactory.deploy(feeBps, { gasPrice });
  await pool.waitForDeployment();
  const poolAddress = await pool.getAddress();
  const routerFactory = new ContractFactory(contracts.AegisRouter.abi, `0x${contracts.AegisRouter.evm.bytecode.object}`, wallet);
  const router = await routerFactory.deploy(chain.waeg, poolAddress, { gasPrice });
  await router.waitForDeployment();
  const routerAddress = await router.getAddress();
  const [onChainFee, routerPool, routerWaeg] = await Promise.all([
    pool.feeBps(),
    router.pool(),
    router.waeg()
  ]);
  if (onChainFee !== feeBps) throw new Error(`${chain.label} 手续费不是 1`);
  if (routerPool.toLowerCase() !== poolAddress.toLowerCase()) throw new Error(`${chain.label} 路由没有指向新池子`);
  if (routerWaeg.toLowerCase() !== chain.waeg.toLowerCase()) throw new Error(`${chain.label} 路由没有指向 WAEG`);
  return {
    label: chain.label,
    chainId: chain.chainId,
    pool: poolAddress,
    router: routerAddress,
    waeg: chain.waeg,
    usdae: chain.usdae,
    feeBps: 1,
    poolTx: pool.deploymentTransaction().hash,
    routerTx: router.deploymentTransaction().hash
  };
}

const deployed = [];
const failures = [];
for (const chain of chains) {
  try {
    deployed.push(await deployChain(chain));
  } catch (error) {
    failures.push({ label: chain.label, error: error instanceof Error ? error.message : String(error) });
  }
}
const output = path.join(root, 'deployments', 'cloud.json');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify({ deployedAt: new Date().toISOString(), chains: deployed }, null, 2));
console.log(JSON.stringify({ deployed, failures }, null, 2));
if (failures.length) process.exitCode = 1;
