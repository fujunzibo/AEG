# Aegis

[中文](README.md) · [English](README.en.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [العربية](README.ar.md)

Aegis は Ethereum 互換のパブリックチェーンです。ネイティブトークンは AEG で、小数点以下は 18 桁です。アカウントと署名は secp256k1、実行環境は EVM、コンセンサスは QBFT です。

このリポジトリには、プライバシプールのコントラクト、プライバシー証明、Besu の検証プラグイン、サイトの説明、デプロイ用スクリプトが含まれます。ウォレットは別のリポジトリにあります：<https://github.com/simonaeg/aegis>。

公開ドキュメント：<https://www.aegscan.com/docs/>

## プライバシー機能

プライベート送金がこのプロジェクトの重点です。公開の AEG をプライバシプールへ預けたあと、金額を指定して相手のプライバシーアドレスまたは公開アドレスへ送れます。受取先がプライバシーアドレスの場合、受取アドレスと金額は公開残高として表示されません。残額はお釣りとして送信者自身のプライバシー残高に戻ります。

証明は利用者自身の端末で生成されます。ノード上のプライバシプラグインが、証明、署名、コミットメントツリーの更新を確認します。プライバシプールのコントラクトは外部所有アカウントからの直接呼び出しだけを受け付け、無効化記録を残し、証明に記された公開金額を移動します。

| ネットワーク | Chain ID | プライバシプール |
| --- | --- | --- |
| メインネット | 200025 | `0x2206632CE9899B9D85deDf4fD08033E0a7F6fD99` |
| テストネット | 2000251 | `0x375A96D51BA7e96628fF052c0b14a207806F93cd` |

2 つのチェーンのプライバシー残高は分かれており、相互に使うことはできません。

関連コード：

- `contracts/AegisShieldPool.sol`：プライバシプールのコントラクト。
- `shielded/`：証明、走査、金額指定の送金、お釣り。
- `shielded/plugin/`：Besu のトランザクション検証プラグイン。
- `shielded-wasm/`：ウォレットが使う WebAssembly インターフェース。
- `www-site/`：サイトと説明ドキュメント。

証明をローカルで確認する：

```bash
cd shielded
cargo test
```

ウォレットでの操作手順は <https://www.aegscan.com/docs/#privacy> を参照してください。

## ネットワーク

| | メインネット | テストネット |
| --- | --- | --- |
| RPC | <https://rpc.aegscan.com> | <https://rpc-testnet.aegscan.com> |
| エクスプローラー | <https://aegscan.com> | <https://testnet.aegscan.com> |
| フォーセット | なし | <https://faucet.aegscan.com> |

サイトとウォレットのダウンロード：<https://www.aegscan.com>

## 参加する

1. 公開ドキュメントを読んでください：<https://www.aegscan.com/docs/>。
2. このリポジトリをクローンします：

   ```bash
   git clone https://github.com/simonaeg/AEG.git
   ```

3. ウォレットの問題では、ウォレットのリポジトリをクローンします：

   ```bash
   git clone https://github.com/simonaeg/aegis.git
   ```

4. 該当するリポジトリで [Issue](https://github.com/simonaeg/AEG/issues) を作成し、症状、ネットワーク、トランザクションハッシュを書いてください。
5. コードを変更する前にリポジトリを Fork し、その後 Pull Request を作成してください。プライバシー関連の変更には `cd shielded && cargo test` の結果を添えてください。

秘密鍵、ニーモニック、ノードデータ、ウォレットのパスワードはコミットしないでください。`data/` はすでに `.gitignore` に含まれています。

連絡先：<admin@aegscan.com>
