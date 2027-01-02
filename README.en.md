# Aegis

[中文](README.md) · [English](README.en.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [العربية](README.ar.md)

Aegis is an Ethereum-compatible public chain. The native token is AEG, with 18 decimals. Accounts and signatures use secp256k1, execution uses the EVM, and consensus is QBFT.

This repository contains the privacy pool contract, privacy proofs, the Besu verification plugin, the website documentation, and deployment scripts. The wallet is in another repository: <https://github.com/simonaeg/aegis>.

Public documentation: <https://www.aegscan.com/docs/>

## Privacy

Private transfers are the focus of this project. After a user deposits public AEG into the privacy pool, they can send an amount to another person's privacy address or public address. When the recipient is a privacy address, the recipient address and the amount do not appear as a public balance. Any remainder returns as change to the sender's own privacy balance.

Proofs are generated on the user's own device. The privacy plugin on the node checks the proof, the signatures, and the commitment-tree update. The privacy pool contract accepts only a direct call from an externally owned account, records nullifiers, and moves the public amount named in the proof.

| Network | Chain ID | Privacy pool |
| --- | --- | --- |
| Mainnet | 200025 | `0x2206632CE9899B9D85deDf4fD08033E0a7F6fD99` |
| Testnet | 2000251 | `0x375A96D51BA7e96628fF052c0b14a207806F93cd` |

Privacy balances on the two chains are separate and cannot be spent across chains.

Related code:

- `contracts/AegisShieldPool.sol`: the privacy pool contract.
- `shielded/`: proofs, scanning, amount transfers, and change.
- `shielded/plugin/`: the Besu transaction verification plugin.
- `shielded-wasm/`: the WebAssembly interface used by the wallet.
- `www-site/`: the website and documentation.

Check the proofs locally:

```bash
cd shielded
cargo test
```

Wallet steps are at <https://www.aegscan.com/docs/#privacy>.

## Networks

| | Mainnet | Testnet |
| --- | --- | --- |
| RPC | <https://rpc.aegscan.com> | <https://rpc-testnet.aegscan.com> |
| Explorer | <https://aegscan.com> | <https://testnet.aegscan.com> |
| Faucet | None | <https://faucet.aegscan.com> |

Website and wallet downloads: <https://www.aegscan.com>

## Participate

1. Read the public documentation: <https://www.aegscan.com/docs/>.
2. Clone this repository:

   ```bash
   git clone https://github.com/simonaeg/AEG.git
   ```

3. For wallet issues, clone the wallet repository:

   ```bash
   git clone https://github.com/simonaeg/aegis.git
   ```

4. Open an [Issue](https://github.com/simonaeg/AEG/issues) in the matching repository, and include the symptom, the network, and the transaction hash.
5. Fork the repository before changing code, then open a pull request. Privacy changes should include the result of `cd shielded && cargo test`.

Do not commit private keys, mnemonics, node data, or wallet passwords. `data/` is already listed in `.gitignore`.

Contact: <admin@aegscan.com>
