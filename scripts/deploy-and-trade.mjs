import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { ContractFactory, JsonRpcProvider, Wallet } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const rules = JSON.parse(fs.readFileSync(path.join(root, 'rules.json'), 'utf8'));
const unit = 10n ** 18n;
const maxApproval = (1n << 256n) - 1n;

function compile() {
  const source = fs.readFileSync(path.join(root, 'contracts', 'AegisExchange.sol'), 'utf8');
  const input = {
    language: 'Solidity',
    sources: { 'AegisExchange.sol': { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'shanghai',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
    }
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (output.errors || []).filter((error) => error.severity === 'error');
  if (errors.length) {
    throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
  }
  return output.contracts['AegisExchange.sol'];
}

function loadKey(file) {
  const faucet = JSON.parse(fs.readFileSync(file, 'utf8'));
  const key = faucet.privateKey;
  return key.startsWith('0x') ? key : `0x${key}`;
}

async function providerFor(url, chainId) {
  const provider = new JsonRpcProvider(url, chainId, { staticNetwork: true });
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const network = await provider.getNetwork();
      if (Number(network.chainId) === chainId) return provider;
    } catch {
      // Node or gateway is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`节点没有起来: ${url}`);
}

function assertDistinctTokenName(args) {
  if (args.length < 2 || typeof args[0] !== "string" || typeof args[1] !== "string") return;
  if (args[0].trim().toLowerCase() === args[1].trim().toLowerCase()) {
    throw new Error("代币名字和符号不能相同");
  }
}

async function deploy(wallet, artifact, args) {
  assertDistinctTokenName(args);
  const created = await new ContractFactory(artifact.abi, `0x${artifact.evm.bytecode.object}`, wallet).deploy(...args);
  await created.waitForDeployment();
  return created;
}

async function send(tx) {
  const started = Date.now();
  const response = await tx;
  const receipt = await response.wait();
  const fee = receipt.gasUsed * (receipt.gasPrice ?? 0n);
  return {
    hash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    gasUsed: receipt.gasUsed.toString(),
    feeWei: fee.toString(),
    ms: Date.now() - started
  };
}

async function measureBlock(provider) {
  const first = await provider.getBlock('latest');
  const started = Date.now();
  let next = first;
  while (next.number === first.number && Date.now() - started < 8000) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    next = await provider.getBlock('latest');
  }
  return {
    from: Number(first.number),
    to: Number(next.number),
    blockMs: (Number(next.timestamp) - Number(first.timestamp)) * 1000,
    waitedMs: Date.now() - started
  };
}

async function setupChain(label, url, chainId, keyFile, artifacts) {
  const provider = await providerFor(url, chainId);
  const wallet = new Wallet(loadKey(keyFile), provider);
  const fee = BigInt(rules.poolFeeBps);
  const tokenA = await deploy(wallet, artifacts.AegisToken, ['Aegis Test', 'AGT', 1_000_000n * unit, wallet.address]);
  const usdae = await deploy(wallet, artifacts.AegisToken, ['Aegis USD', 'USDae', 1_000_000n * unit, wallet.address]);
  const pool = await deploy(wallet, artifacts.AegisPool, [fee]);
  const book = await deploy(wallet, artifacts.AegisBook, [BigInt(rules.orderFeeBps)]);
  const bridge = await deploy(wallet, artifacts.AegisBridge, [wallet.address, BigInt(rules.bridgeFeeBps)]);
  const wrapped = await deploy(wallet, artifacts.AegisToken, ['Wrapped AGT', 'wAGT', 0n, wallet.address]);
  const waeg = await deploy(wallet, artifacts.WrappedAEG, []);
  const router = await deploy(wallet, artifacts.AegisRouter, [await waeg.getAddress(), await pool.getAddress()]);
  await (await wrapped.setOwner(await bridge.getAddress())).wait();
  await (await tokenA.approve(await bridge.getAddress(), maxApproval)).wait();
  await (await usdae.approve(await pool.getAddress(), maxApproval)).wait();
  await (await usdae.approve(await book.getAddress(), maxApproval)).wait();
  await (await waeg.deposit({ value: 100_000n * unit })).wait();
  await (await waeg.approve(await pool.getAddress(), maxApproval)).wait();
  await (await pool.createPair(await waeg.getAddress(), await usdae.getAddress())).wait();
  await (await pool.addLiquidity(
    await waeg.getAddress(),
    await usdae.getAddress(),
    100_000n * unit,
    100_000n * unit,
    0n
  )).wait();
  return { label, provider, wallet, tokenA, tokenB: usdae, usdae, pool, book, bridge, wrapped, waeg, router };
}

async function tradeOn(chain) {
  const waegAddress = await chain.waeg.getAddress();
  const usdaeAddress = await chain.usdae.getAddress();
  const beforeWrap = await chain.provider.getBalance(chain.wallet.address);
  const deposited = await send(chain.waeg.deposit({ value: unit }));
  const withdrawn = await send(chain.waeg.withdraw(unit));
  const afterWrap = await chain.provider.getBalance(chain.wallet.address);
  const wrapGas = BigInt(deposited.feeWei) + BigInt(withdrawn.feeWei);
  if (beforeWrap - afterWrap !== wrapGas) throw new Error(`${chain.label} WAEG 没有按 1:1 换回 AEG`);

  await (await chain.waeg.deposit({ value: 20_000n * unit })).wait();
  await (await chain.waeg.approve(await chain.pool.getAddress(), maxApproval)).wait();
  const swap = await send(chain.pool.swap(waegAddress, usdaeAddress, 1_000n * unit, 1n));
  const quoted = await chain.pool.quote(waegAddress, usdaeAddress, 1_000n * unit);
  if (quoted <= 0n) throw new Error(`${chain.label} 资金池报价为 0`);

  const takerKey = Wallet.createRandom();
  const taker = takerKey.connect(chain.provider);
  await (await chain.wallet.sendTransaction({ to: taker.address, value: 110n * unit })).wait();
  await (await chain.waeg.connect(taker).deposit({ value: 100n * unit })).wait();
  const place = await send(chain.book.place(usdaeAddress, waegAddress, 1_000n * unit, 1_000n * unit));
  const takerBook = chain.book.connect(taker);
  await (await chain.waeg.connect(taker).approve(await chain.book.getAddress(), maxApproval)).wait();
  const before = await chain.usdae.balanceOf(taker.address);
  const fill = await send(takerBook.fill(1n, 100n * unit));
  const after = await chain.usdae.balanceOf(taker.address);
  if (after <= before) throw new Error(`${chain.label} 挂单成交没有把代币付给对手`);

  const usdaeBefore = await chain.usdae.balanceOf(chain.wallet.address);
  const aegBefore = await chain.provider.getBalance(chain.wallet.address);
  const buy = await send(chain.router.swapAegForToken(usdaeAddress, 1n, { value: 100n * unit }));
  const usdaeAfter = await chain.usdae.balanceOf(chain.wallet.address);
  const bought = usdaeAfter - usdaeBefore;
  if (bought <= 0n) throw new Error(`${chain.label} 用 AEG 没有买到 USDae`);
  await (await chain.usdae.approve(await chain.router.getAddress(), maxApproval)).wait();
  const sell = await send(chain.router.swapTokenForAeg(usdaeAddress, bought, 1n));
  const aegAfter = await chain.provider.getBalance(chain.wallet.address);
  if (aegAfter + BigInt(sell.feeWei) <= aegBefore - 100n * unit) {
    throw new Error(`${chain.label} 卖出 USDae 没有换回 AEG`);
  }

  const samples = [];
  for (let i = 0; i < 8; i += 1) {
    samples.push(await send(chain.pool.swap(waegAddress, usdaeAddress, unit, 1n)));
  }
  return { swap, quoted: quoted.toString(), place, fill, buy, sell, samples };
}

async function bridge(from, to) {
  const amount = 10n * unit;
  const started = Date.now();
  const response = await from.bridge.lock(
    await from.tokenA.getAddress(),
    amount,
    rules.mainnet.chainId,
    from.wallet.address
  );
  const receipt = await response.wait();
  const locked = receipt.logs
    .map((log) => {
      try { return from.bridge.interface.parseLog(log); } catch { return null; }
    })
    .find((log) => log?.name === 'Locked');
  if (!locked) throw new Error('没有找到锁仓事件');
  const release = await send(to.bridge.release(
    rules.testnet.chainId,
    await from.tokenA.getAddress(),
    await to.wrapped.getAddress(),
    from.wallet.address,
    locked.args.amount,
    locked.args.nonce
  ));
  const balance = await to.wrapped.balanceOf(from.wallet.address);
  if (balance !== locked.args.amount) throw new Error('跨链到账数量不对');
  return {
    locked: locked.args.amount.toString(),
    nonce: locked.args.nonce.toString(),
    release,
    ms: Date.now() - started
  };
}

function addressOf(contract) {
  return contract.target;
}

function summarize(samples) {
  const times = samples.map((sample) => sample.ms).sort((a, b) => a - b);
  const fees = samples.map((sample) => BigInt(sample.feeWei));
  const mid = times[Math.floor(times.length / 2)];
  return {
    count: times.length,
    medianInclusionMs: mid,
    minInclusionMs: times[0],
    maxInclusionMs: times[times.length - 1],
    maxFeeWei: fees.reduce((max, fee) => fee > max ? fee : max, 0n).toString()
  };
}

const artifacts = compile();
const testnet = await setupChain(
  'testnet',
  rules.testnet.rpc,
  rules.testnet.chainId,
  path.join(root, 'data', 'testnet', 'faucet.json'),
  artifacts
);
const testnetTrade = await tradeOn(testnet);
const testnetBlock = await measureBlock(testnet.provider);

const mainnet = await setupChain(
  'mainnet',
  rules.mainnet.rpc,
  rules.mainnet.chainId,
  path.join(root, 'data', 'mainnet', 'faucet.json'),
  artifacts
);
const mainnetTrade = await tradeOn(mainnet);
const mainnetBlock = await measureBlock(mainnet.provider);
const crossed = await bridge(testnet, mainnet);

const report = {
  rules: {
    poolFeeBps: rules.poolFeeBps,
    orderFeeBps: rules.orderFeeBps,
    bridgeFeeBps: rules.bridgeFeeBps,
    minGasPriceWei: rules.minGasPriceWei
  },
  testnet: {
    chainId: rules.testnet.chainId,
    rpc: rules.testnet.rpc,
    pool: addressOf(testnet.pool),
    book: addressOf(testnet.book),
    bridge: addressOf(testnet.bridge),
    tokenA: addressOf(testnet.tokenA),
    tokenB: addressOf(testnet.tokenB),
    usdae: addressOf(testnet.usdae),
    waeg: addressOf(testnet.waeg),
    router: addressOf(testnet.router),
    wrapped: addressOf(testnet.wrapped),
    block: testnetBlock,
    swapMs: testnetTrade.swap.ms,
    orderMs: testnetTrade.fill.ms,
    samples: summarize(testnetTrade.samples)
  },
  mainnet: {
    chainId: rules.mainnet.chainId,
    rpc: rules.mainnet.rpc,
    pool: addressOf(mainnet.pool),
    book: addressOf(mainnet.book),
    bridge: addressOf(mainnet.bridge),
    tokenA: addressOf(mainnet.tokenA),
    tokenB: addressOf(mainnet.tokenB),
    usdae: addressOf(mainnet.usdae),
    waeg: addressOf(mainnet.waeg),
    router: addressOf(mainnet.router),
    wrapped: addressOf(mainnet.wrapped),
    block: mainnetBlock,
    swapMs: mainnetTrade.swap.ms,
    orderMs: mainnetTrade.fill.ms,
    samples: summarize(mainnetTrade.samples)
  },
  bridge: crossed
};

fs.mkdirSync(path.join(root, 'deployments'), { recursive: true });
fs.writeFileSync(path.join(root, 'deployments', 'latest.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
