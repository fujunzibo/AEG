import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { Contract, ContractFactory, HDNodeWallet, JsonRpcProvider, Wallet, parseEther, formatEther } from 'ethers';

const root = path.resolve(import.meta.dirname, '..');
const ZERO = '0x0000000000000000000000000000000000000000';
const feeBps = 1n;
const mnemonic = 'test test test test test test test test test test test junk';

function compile() {
  const source = fs.readFileSync(path.join(root, 'contracts', 'AegisEthBridge.sol'), 'utf8');
  const compiled = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'AegisEthBridge.sol': { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'shanghai',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
    }
  })));
  const errors = (compiled.errors || []).filter((error) => error.severity === 'error');
  if (errors.length) throw new Error(errors.map((error) => error.formattedMessage).join('\n'));
  return compiled.contracts['AegisEthBridge.sol'];
}

async function deploy(wallet, artifact, args) {
  const factory = new ContractFactory(artifact.abi, `0x${artifact.evm.bytecode.object}`, wallet);
  const contract = await factory.deploy(...args);
  await contract.waitForDeployment();
  return contract;
}

function afterFee(amount) {
  return amount * (10_000n - feeBps) / 10_000n;
}

function eventFrom(receipt, contract, name) {
  for (const log of receipt.logs) {
    try {
      const parsed = contract.interface.parseLog(log);
      if (parsed?.name === name) return parsed;
    } catch {
      // Token transfer logs are ignored.
    }
  }
  throw new Error(`没有找到 ${name} 事件`);
}

const artifacts = compile();
const aegisProvider = new JsonRpcProvider('http://127.0.0.1:18545', 2000251, { staticNetwork: true, cacheTimeout: -1 });
const ethProvider = new JsonRpcProvider('http://127.0.0.1:18546', 11155111, { staticNetwork: true, cacheTimeout: -1 });
const aegisOwner = Wallet.fromPhrase(mnemonic).connect(aegisProvider);
const ethOwner = Wallet.fromPhrase(mnemonic).connect(ethProvider);
const user = HDNodeWallet.fromPhrase(mnemonic, undefined, "m/44'/60'/0'/0/1");
const aegisUser = user.connect(aegisProvider);
const ethUser = user.connect(ethProvider);
await (await aegisOwner.sendTransaction({ to: user.address, value: parseEther('10') })).wait();
await (await ethOwner.sendTransaction({ to: user.address, value: parseEther('10') })).wait();

const aegisGateway = await deploy(aegisOwner, artifacts.BridgeGateway, [2000251, 11155111, aegisOwner.address, feeBps]);
const weth = await deploy(aegisOwner, artifacts.WrappedAsset, ['Wrapped Ether', 'wETH', 18, await aegisGateway.getAddress()]);
const ethGateway = await deploy(ethOwner, artifacts.BridgeGateway, [11155111, 2000251, ethOwner.address, feeBps]);
const waeg = await deploy(ethOwner, artifacts.WrappedAsset, ['Wrapped AEG', 'wAEG', 18, await ethGateway.getAddress()]);

const aegisBridge = new Contract(await aegisGateway.getAddress(), artifacts.BridgeGateway.abi, aegisOwner);
const ethBridge = new Contract(await ethGateway.getAddress(), artifacts.BridgeGateway.abi, ethOwner);
await (await aegisBridge.configureWrapped(await weth.getAddress(), ZERO)).wait();
await (await ethBridge.configureWrapped(await waeg.getAddress(), ZERO)).wait();
await (await aegisBridge.configureNativeReturn(await waeg.getAddress())).wait();
await (await ethBridge.configureNativeReturn(await weth.getAddress())).wait();

const aegisUserBridge = new Contract(await aegisGateway.getAddress(), artifacts.BridgeGateway.abi, aegisUser);
const ethUserBridge = new Contract(await ethGateway.getAddress(), artifacts.BridgeGateway.abi, ethUser);
const wethToken = new Contract(await weth.getAddress(), artifacts.WrappedAsset.abi, aegisProvider);
const waegToken = new Contract(await waeg.getAddress(), artifacts.WrappedAsset.abi, ethProvider);

const lockEth = parseEther('1');
const ethLockTx = await ethUserBridge.lockNative(user.address, { value: lockEth });
const ethLockReceipt = await ethLockTx.wait();
const ethLocked = eventFrom(ethLockReceipt, ethBridge, 'Locked');
await (await aegisBridge.mintWrapped(ZERO, await weth.getAddress(), user.address, ethLocked.args.amount, ethLocked.args.nonce)).wait();
const wethBal = await wethToken.balanceOf(user.address);
if (wethBal !== afterFee(lockEth)) throw new Error(`wETH 铸造数量不对 ${formatEther(wethBal)}`);

const burnWeth = await aegisUserBridge.burnWrapped(await weth.getAddress(), wethBal, user.address);
const burnWethReceipt = await burnWeth.wait();
const burnedWeth = eventFrom(burnWethReceipt, aegisBridge, 'Burned');
const ethBefore = BigInt(await ethProvider.send('eth_getBalance', [user.address, 'latest']));
await (await ethBridge.unlockNative(await weth.getAddress(), user.address, burnedWeth.args.amount, burnedWeth.args.nonce)).wait();
const ethAfter = BigInt(await ethProvider.send('eth_getBalance', [user.address, 'latest']));
if (ethAfter - ethBefore !== burnedWeth.args.amount) throw new Error('ETH 解锁数量不对');

const lockAeg = parseEther('2');
const aegLockTx = await aegisUserBridge.lockNative(user.address, { value: lockAeg });
const aegLockReceipt = await aegLockTx.wait();
const aegLocked = eventFrom(aegLockReceipt, aegisBridge, 'Locked');
await (await ethBridge.mintWrapped(ZERO, await waeg.getAddress(), user.address, aegLocked.args.amount, aegLocked.args.nonce)).wait();
const waegBal = await waegToken.balanceOf(user.address);
if (waegBal !== afterFee(lockAeg)) throw new Error(`wAEG 铸造数量不对 ${formatEther(waegBal)}`);

const burnWaeg = await ethUserBridge.burnWrapped(await waeg.getAddress(), waegBal, user.address);
const burnWaegReceipt = await burnWaeg.wait();
const burnedWaeg = eventFrom(burnWaegReceipt, ethBridge, 'Burned');
const aegBefore = BigInt(await aegisProvider.send('eth_getBalance', [user.address, 'latest']));
await (await aegisBridge.unlockNative(await waeg.getAddress(), user.address, burnedWaeg.args.amount, burnedWaeg.args.nonce)).wait();
const aegAfter = BigInt(await aegisProvider.send('eth_getBalance', [user.address, 'latest']));
if (aegAfter - aegBefore !== burnedWaeg.args.amount) throw new Error('AEG 解锁数量不对');

let replayBlocked = false;
try {
  await (await aegisBridge.mintWrapped(ZERO, await weth.getAddress(), user.address, ethLocked.args.amount, ethLocked.args.nonce)).wait();
} catch {
  replayBlocked = true;
}
if (!replayBlocked) throw new Error('重复铸造没有被拦住');

console.log(JSON.stringify({
  ok: true,
  wethMinted: formatEther(wethBal),
  ethUnlocked: formatEther(burnedWeth.args.amount),
  waegMinted: formatEther(waegBal),
  aegUnlocked: formatEther(burnedWaeg.args.amount),
  replayBlocked
}, null, 2));
