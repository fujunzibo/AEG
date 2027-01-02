# Aegis

[中文](README.md) · [English](README.en.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [العربية](README.ar.md)

Aegis 是一条兼容以太坊的公链。原生代币是 AEG，18 位小数。账户和签名使用 secp256k1，执行环境是 EVM，共识是 QBFT。

这个仓库包含隐私池合约、隐私证明、Besu 校验插件、官网说明和部署脚本。钱包在另一个仓库：<https://github.com/simonaeg/aegis>。

公开说明：<https://www.aegscan.com/docs/>

## 隐私功能

隐私转账是这个项目的重点。用户把公开的 AEG 存入隐私池后，可以按金额转给对方的隐私地址或公开地址。转给隐私地址时，收款地址和金额不会作为公开余额出现。多出的部分作为找零回到发送者自己的隐私余额。

证明在用户自己的设备上生成。节点上的隐私插件核对证明、签名和承诺树更新。隐私池合约只接受外部账户的直接调用，记录作废标记并转移证明中写明的公开金额。

| 网络 | Chain ID | 隐私池 |
| --- | --- | --- |
| 主网 | 200025 | `0x2206632CE9899B9D85deDf4fD08033E0a7F6fD99` |
| 测试网 | 2000251 | `0x375A96D51BA7e96628fF052c0b14a207806F93cd` |

两条链的隐私余额分开，不能互相花费。

相关代码：

- `contracts/AegisShieldPool.sol`：隐私池合约。
- `shielded/`：证明、扫描、按金额转账和找零。
- `shielded/plugin/`：Besu 交易校验插件。
- `shielded-wasm/`：提供给钱包的 WebAssembly 接口。
- `www-site/`：官网和说明文档。

本地检查证明：

```bash
cd shielded
cargo test
```

钱包里的操作说明见 <https://www.aegscan.com/docs/#privacy>。

## 网络

| | 主网 | 测试网 |
| --- | --- | --- |
| RPC | <https://rpc.aegscan.com> | <https://rpc-testnet.aegscan.com> |
| 浏览器 | <https://aegscan.com> | <https://testnet.aegscan.com> |
| 水龙头 | 无 | <https://faucet.aegscan.com> |

官网和钱包下载：<https://www.aegscan.com>

## 参与

1. 先看公开说明：<https://www.aegscan.com/docs/>。
2. 克隆本仓库：

   ```bash
   git clone https://github.com/simonaeg/AEG.git
   ```

3. 钱包的问题克隆钱包仓库：

   ```bash
   git clone https://github.com/simonaeg/aegis.git
   ```

4. 在对应仓库提交 [Issue](https://github.com/simonaeg/AEG/issues)，说明现象、网络和交易哈希。
5. 修改代码时请先 Fork，再提交 Pull Request。隐私相关改动请附上 `cd shielded && cargo test` 的结果。

不要提交私钥、助记词、节点数据或钱包口令。`data/` 已在 `.gitignore` 中。

联系：<admin@aegscan.com>
