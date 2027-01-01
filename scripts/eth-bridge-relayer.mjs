import fs from 'node:fs';
import path from 'node:path';
import { Contract, JsonRpcProvider, Wallet, keccak256, AbiCoder } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const deploymentFile = process.env.BRIDGE_DEPLOYMENT || 'eth-bridge-testnet.json';
const deployment = JSON.parse(fs.readFileSync(path.join(root, 'deployments', deploymentFile), 'utf8'));
const operator = JSON.parse(fs.readFileSync(path.join(root, 'data', 'bridge', 'operator.json'), 'utf8'));
const key = operator.privateKey.startsWith('0x') ? operator.privateKey : `0x${operator.privateKey}`;
const ZERO = '0x0000000000000000000000000000000000000000';
const coder = AbiCoder.defaultAbiCoder();

const gatewayAbi = [
  'event Locked(uint256 indexed nonce, address indexed token, address indexed from, address to, uint256 amount)',
  'event Burned(uint256 indexed nonce, address indexed token, address indexed from, address to, uint256 amount)',
  'function mintWrapped(address srcToken, address localToken, address to, uint256 amount, uint256 nonce)',
  'function unlockNative(address srcToken, address to, uint256 amount, uint256 nonce)',
  'function unlockToken(address srcToken, address localToken, address to, uint256 amount, uint256 nonce)',
  'function processed(bytes32 id) view returns (bool)'
];

if (!deployment.aegis?.fromBlock || !deployment.ethereum?.fromBlock) {
  throw new Error('部署文件缺少 fromBlock');
}

const aegisProvider = new JsonRpcProvider(deployment.aegis.rpc, deployment.aegis.chainId, { staticNetwork: true });
const ethProvider = new JsonRpcProvider(deployment.ethereum.rpc, deployment.ethereum.chainId, { staticNetwork: true });
const aegisWallet = new Wallet(key, aegisProvider);
const ethWallet = new Wallet(key, ethProvider);
const aegisGateway = new Contract(deployment.aegis.gateway, gatewayAbi, aegisWallet);
const ethGateway = new Contract(deployment.ethereum.gateway, gatewayAbi, ethWallet);
const aegisReader = new Contract(deployment.aegis.gateway, gatewayAbi, aegisProvider);
const ethReader = new Contract(deployment.ethereum.gateway, gatewayAbi, ethProvider);

const stables = deployment.stables;
const stablesReady = Boolean(
  stables?.aegis?.gateway && stables?.ethereum?.gateway && stables?.aegis?.fromBlock && stables?.ethereum?.fromBlock
);
const sameAegisGateway = stablesReady && stables.aegis.gateway.toLowerCase() === deployment.aegis.gateway.toLowerCase();
const sameEthGateway = stablesReady && stables.ethereum.gateway.toLowerCase() === deployment.ethereum.gateway.toLowerCase();
const aegisStableGateway = stablesReady ? new Contract(stables.aegis.gateway, gatewayAbi, aegisWallet) : null;
const ethStableGateway = stablesReady ? new Contract(stables.ethereum.gateway, gatewayAbi, ethWallet) : null;
const aegisStableReader = stablesReady ? new Contract(stables.aegis.gateway, gatewayAbi, aegisProvider) : null;
const ethStableReader = stablesReady ? new Contract(stables.ethereum.gateway, gatewayAbi, ethProvider) : null;

const stateFile = path.join(
  root,
  'data',
  'bridge',
  process.env.BRIDGE_STATE || (deploymentFile.includes('mainnet') ? 'relayer-state-mainnet.json' : 'relayer-state.json')
);
const state = fs.existsSync(stateFile)
  ? JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  : { aegis: Number(deployment.aegis.fromBlock), ethereum: Number(deployment.ethereum.fromBlock) };
if (stablesReady) {
  if (!state.stablesAegis) state.stablesAegis = Number(stables.aegis.fromBlock);
  if (!state.stablesEthereum) state.stablesEthereum = Number(stables.ethereum.fromBlock);
}

function saveState() {
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

function bridgeId(remoteChainId, srcToken, localToken, to, amount, nonce) {
  return keccak256(coder.encode(
    ['uint256', 'address', 'address', 'address', 'uint256', 'uint256'],
    [remoteChainId, srcToken, localToken, to, amount, nonce]
  ));
}

function same(a, b) {
  return Boolean(a && b) && a.toLowerCase() === b.toLowerCase();
}

function stablePairs() {
  if (!stablesReady) return [];
  return ['usdc', 'usdt']
    .map((symbol) => ({
      symbol,
      official: stables.ethereum[symbol],
      wrapped: stables.aegis[symbol]
    }))
    .filter((pair) => pair.official && pair.wrapped);
}

async function confirmedHead(provider, confirmations) {
  const latest = await provider.getBlockNumber();
  return Math.max(0, latest - confirmations);
}

async function queryRange(gateway, fromBlock, head) {
  const events = [];
  for (let start = fromBlock; start <= head; start += 2000) {
    const end = Math.min(head, start + 1999);
    const locked = await gateway.queryFilter(gateway.filters.Locked(), start, end);
    const burned = await gateway.queryFilter(gateway.filters.Burned(), start, end);
    events.push(...locked, ...burned);
  }
  return events.sort((a, b) => (a.blockNumber - b.blockNumber) || ((a.index ?? 0) - (b.index ?? 0)));
}

async function sendIfNew(label, destGateway, remoteChainId, srcToken, localToken, to, amount, nonce, send) {
  const id = bridgeId(remoteChainId, srcToken, localToken, to, amount, nonce);
  if (await destGateway.processed(id)) {
    console.log(JSON.stringify({ action: 'skip', label, nonce: nonce.toString() }));
    return;
  }
  const tx = await send();
  await tx.wait();
  console.log(JSON.stringify({ action: label, nonce: nonce.toString(), tx: tx.hash }));
}

async function handleChain(provider, reader, fromBlock, confirmations, onLocked, onBurned) {
  const head = await confirmedHead(provider, confirmations);
  if (head < fromBlock) return fromBlock - 1;
  const events = await queryRange(reader, fromBlock, head);
  for (const event of events) {
    if (event.fragment?.name === 'Locked') await onLocked(event);
    if (event.fragment?.name === 'Burned') await onBurned(event);
  }
  return head;
}

async function mintOnAegis(event) {
  const { nonce, token, to, amount } = event.args;
  if (token !== ZERO) return;
  await sendIfNew(
    'mint-weth',
    aegisGateway,
    deployment.ethereum.chainId,
    ZERO,
    deployment.aegis.weth,
    to,
    amount,
    nonce,
    () => aegisGateway.mintWrapped(ZERO, deployment.aegis.weth, to, amount, nonce)
  );
}

async function unlockEth(event) {
  const { nonce, token, to, amount } = event.args;
  if (token.toLowerCase() !== deployment.aegis.weth.toLowerCase()) return;
  await sendIfNew(
    'unlock-eth',
    ethGateway,
    deployment.aegis.chainId,
    deployment.aegis.weth,
    ZERO,
    to,
    amount,
    nonce,
    () => ethGateway.unlockNative(deployment.aegis.weth, to, amount, nonce)
  );
}

async function mintOnEth(event) {
  const { nonce, token, to, amount } = event.args;
  if (token !== ZERO) return;
  await sendIfNew(
    'mint-waeg',
    ethGateway,
    deployment.aegis.chainId,
    ZERO,
    deployment.ethereum.waeg,
    to,
    amount,
    nonce,
    () => ethGateway.mintWrapped(ZERO, deployment.ethereum.waeg, to, amount, nonce)
  );
}

async function unlockAeg(event) {
  const { nonce, token, to, amount } = event.args;
  if (token.toLowerCase() !== deployment.ethereum.waeg.toLowerCase()) return;
  await sendIfNew(
    'unlock-aeg',
    aegisGateway,
    deployment.ethereum.chainId,
    deployment.ethereum.waeg,
    ZERO,
    to,
    amount,
    nonce,
    () => aegisGateway.unlockNative(deployment.ethereum.waeg, to, amount, nonce)
  );
}

async function mintStableOnAegis(event) {
  const { nonce, token, to, amount } = event.args;
  const pair = stablePairs().find((item) => same(item.official, token));
  if (!pair) return;
  await sendIfNew(
    `mint-${pair.symbol}`,
    aegisStableGateway,
    deployment.ethereum.chainId,
    pair.official,
    pair.wrapped,
    to,
    amount,
    nonce,
    () => aegisStableGateway.mintWrapped(pair.official, pair.wrapped, to, amount, nonce)
  );
}

async function unlockStableOnEth(event) {
  const { nonce, token, to, amount } = event.args;
  const pair = stablePairs().find((item) => same(item.wrapped, token));
  if (!pair) return;
  await sendIfNew(
    `unlock-${pair.symbol}`,
    ethStableGateway,
    deployment.aegis.chainId,
    pair.wrapped,
    pair.official,
    to,
    amount,
    nonce,
    () => ethStableGateway.unlockToken(pair.wrapped, pair.official, to, amount, nonce)
  );
}

async function onEthLocked(event) {
  await mintOnAegis(event);
  if (sameEthGateway) await mintStableOnAegis(event);
}

async function onAegisBurned(event) {
  await unlockEth(event);
  if (sameAegisGateway) await unlockStableOnEth(event);
}

async function tick() {
  const aegisHead = await handleChain(aegisProvider, aegisReader, state.aegis, 1, mintOnEth, onAegisBurned);
  if (aegisHead >= state.aegis) state.aegis = aegisHead + 1;
  const ethConfirmations = Number(deployment.ethereum.chainId) === 1 ? 12 : 2;
  const ethHead = await handleChain(ethProvider, ethReader, state.ethereum, ethConfirmations, onEthLocked, unlockAeg);
  if (ethHead >= state.ethereum) state.ethereum = ethHead + 1;
  if (stablesReady && !sameAegisGateway) {
    const stablesAegisHead = await handleChain(aegisProvider, aegisStableReader, state.stablesAegis, 1, async () => {}, unlockStableOnEth);
    if (stablesAegisHead >= state.stablesAegis) state.stablesAegis = stablesAegisHead + 1;
  }
  if (stablesReady && !sameEthGateway) {
    const stablesEthHead = await handleChain(ethProvider, ethStableReader, state.stablesEthereum, ethConfirmations, mintStableOnAegis, async () => {});
    if (stablesEthHead >= state.stablesEthereum) state.stablesEthereum = stablesEthHead + 1;
  }
  saveState();
}

saveState();
console.log(JSON.stringify({
  relayer: aegisWallet.address,
  aegisFrom: state.aegis,
  ethereumFrom: state.ethereum,
  stables: stablesReady
}));

for (;;) {
  try {
    await tick();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
  }
  await new Promise((resolve) => setTimeout(resolve, 8000));
}
