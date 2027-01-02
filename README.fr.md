# Aegis

[中文](README.md) · [English](README.en.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [العربية](README.ar.md)

Aegis est une chaîne publique compatible avec Ethereum. Le jeton natif est AEG, avec 18 décimales. Les comptes et les signatures utilisent secp256k1, l'exécution utilise l'EVM, et le consensus est QBFT.

Ce dépôt contient le contrat du pool privé, les preuves de confidentialité, le plugin de vérification Besu, la documentation du site et les scripts de déploiement. Le portefeuille se trouve dans un autre dépôt : <https://github.com/simonaeg/aegis>.

Documentation publique : <https://www.aegscan.com/docs/>

## Confidentialité

Les transferts privés sont au centre de ce projet. Après avoir déposé des AEG publics dans le pool privé, l'utilisateur peut envoyer un montant vers l'adresse privée ou l'adresse publique d'une autre personne. Lorsque le destinataire est une adresse privée, l'adresse du destinataire et le montant n'apparaissent pas comme un solde public. Le reste revient comme monnaie sur le solde privé de l'expéditeur.

Les preuves sont générées sur l'appareil de l'utilisateur. Le plugin de confidentialité du nœud vérifie la preuve, les signatures et la mise à jour de l'arbre d'engagements. Le contrat du pool privé accepte uniquement un appel direct depuis un compte externe, enregistre les nullifiers et déplace le montant public indiqué dans la preuve.

| Réseau | Chain ID | Pool privé |
| --- | --- | --- |
| Principal | 200025 | `0x2206632CE9899B9D85deDf4fD08033E0a7F6fD99` |
| Test | 2000251 | `0x375A96D51BA7e96628fF052c0b14a207806F93cd` |

Les soldes privés des deux chaînes sont séparés et ne peuvent pas être dépensés d'une chaîne à l'autre.

Code associé :

- `contracts/AegisShieldPool.sol` : le contrat du pool privé.
- `shielded/` : preuves, parcours, transferts d'un montant et monnaie.
- `shielded/plugin/` : le plugin de vérification des transactions Besu.
- `shielded-wasm/` : l'interface WebAssembly utilisée par le portefeuille.
- `www-site/` : le site et la documentation.

Vérifier les preuves en local :

```bash
cd shielded
cargo test
```

Les étapes du portefeuille sont sur <https://www.aegscan.com/docs/#privacy>.

## Réseaux

| | Principal | Test |
| --- | --- | --- |
| RPC | <https://rpc.aegscan.com> | <https://rpc-testnet.aegscan.com> |
| Explorateur | <https://aegscan.com> | <https://testnet.aegscan.com> |
| Robinet | Aucun | <https://faucet.aegscan.com> |

Site et téléchargement du portefeuille : <https://www.aegscan.com>

## Participer

1. Lisez la documentation publique : <https://www.aegscan.com/docs/>.
2. Clonez ce dépôt :

   ```bash
   git clone https://github.com/simonaeg/AEG.git
   ```

3. Pour un problème de portefeuille, clonez le dépôt du portefeuille :

   ```bash
   git clone https://github.com/simonaeg/aegis.git
   ```

4. Ouvrez une [Issue](https://github.com/simonaeg/AEG/issues) dans le dépôt correspondant, en indiquant le symptôme, le réseau et le hash de transaction.
5. Dupliquez le dépôt avant de modifier le code, puis ouvrez une pull request. Les changements de confidentialité doivent inclure le résultat de `cd shielded && cargo test`.

Ne validez pas de clés privées, de phrases mnémoniques, de données de nœud ni de mots de passe de portefeuille. `data/` figure déjà dans `.gitignore`.

Contact : <admin@aegscan.com>
