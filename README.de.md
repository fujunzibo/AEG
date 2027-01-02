# Aegis

[中文](README.md) · [English](README.en.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [العربية](README.ar.md)

Aegis ist eine öffentliche Chain, die mit Ethereum kompatibel ist. Der native Token ist AEG mit 18 Dezimalstellen. Konten und Signaturen verwenden secp256k1, die Ausführung verwendet die EVM, und der Konsens ist QBFT.

Dieses Repository enthält den Vertrag des Datenschutz-Pools, Datenschutznachweise, das Besu-Prüfplugin, die Website-Dokumentation und Deploy-Skripte. Die Wallet liegt in einem anderen Repository: <https://github.com/simonaeg/aegis>.

Öffentliche Dokumentation: <https://www.aegscan.com/docs/>

## Datenschutz

Private Überweisungen sind der Schwerpunkt dieses Projekts. Nachdem jemand öffentliche AEG in den Datenschutz-Pool eingezahlt hat, kann ein Betrag an die Datenschutzadresse oder die öffentliche Adresse einer anderen Person gesendet werden. Ist der Empfänger eine Datenschutzadresse, erscheinen Empfängeradresse und Betrag nicht als öffentliches Guthaben. Der Rest geht als Wechselgeld zurück auf das eigene Datenschutzguthaben des Senders.

Nachweise werden auf dem eigenen Gerät der Nutzerin oder des Nutzers erzeugt. Das Datenschutz-Plugin auf dem Knoten prüft den Nachweis, die Signaturen und die Aktualisierung des Commitment-Baums. Der Vertrag des Datenschutz-Pools akzeptiert nur einen direkten Aufruf von einem externen Konto, speichert Nullifier und verschiebt den im Nachweis genannten öffentlichen Betrag.

| Netz | Chain ID | Datenschutz-Pool |
| --- | --- | --- |
| Hauptnetz | 200025 | `0x2206632CE9899B9D85deDf4fD08033E0a7F6fD99` |
| Testnetz | 2000251 | `0x375A96D51BA7e96628fF052c0b14a207806F93cd` |

Die Datenschutzguthaben der beiden Chains sind getrennt und können nicht kettenübergreifend ausgegeben werden.

Zugehöriger Code:

- `contracts/AegisShieldPool.sol`: der Vertrag des Datenschutz-Pools.
- `shielded/`: Nachweise, Suche, Betragsüberweisungen und Wechselgeld.
- `shielded/plugin/`: das Besu-Plugin zur Transaktionsprüfung.
- `shielded-wasm/`: die WebAssembly-Schnittstelle der Wallet.
- `www-site/`: Website und Dokumentation.

Nachweise lokal prüfen:

```bash
cd shielded
cargo test
```

Die Schritte in der Wallet stehen unter <https://www.aegscan.com/docs/#privacy>.

## Netze

| | Hauptnetz | Testnetz |
| --- | --- | --- |
| RPC | <https://rpc.aegscan.com> | <https://rpc-testnet.aegscan.com> |
| Explorer | <https://aegscan.com> | <https://testnet.aegscan.com> |
| Faucet | Keiner | <https://faucet.aegscan.com> |

Website und Wallet-Download: <https://www.aegscan.com>

## Mitwirken

1. Lesen Sie die öffentliche Dokumentation: <https://www.aegscan.com/docs/>.
2. Klonen Sie dieses Repository:

   ```bash
   git clone https://github.com/simonaeg/AEG.git
   ```

3. Bei Wallet-Problemen klonen Sie das Wallet-Repository:

   ```bash
   git clone https://github.com/simonaeg/aegis.git
   ```

4. Öffnen Sie im passenden Repository ein [Issue](https://github.com/simonaeg/AEG/issues) und nennen Sie das Symptom, das Netz und den Transaktionshash.
5. Forken Sie das Repository, bevor Sie Code ändern, und öffnen Sie danach einen Pull Request. Änderungen am Datenschutz sollten das Ergebnis von `cd shielded && cargo test` enthalten.

Committen Sie keine privaten Schlüssel, Mnemonics, Knotendaten oder Wallet-Passwörter. `data/` steht bereits in `.gitignore`.

Kontakt: <admin@aegscan.com>
