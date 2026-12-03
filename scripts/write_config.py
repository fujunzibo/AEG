"""Write a QBFT config and a fresh faucet key for one Aegis network."""

import argparse
import json
from pathlib import Path

from eth_account import Account

NETWORKS = {
    "testnet": {
        "chain_id": 2000251,
        "name": "Aegis Testnet",
    },
    "mainnet": {
        "chain_id": 200025,
        "name": "Aegis",
    },
}

# 1,000,000,000 AEG, 18 decimals.
FAUCET_BALANCE = hex(1_000_000_000 * 10**18)
RULES = json.loads((Path(__file__).resolve().parents[1] / "rules.json").read_text(encoding="utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--network", required=True, choices=sorted(NETWORKS))
    parser.add_argument("--config-out", required=True)
    parser.add_argument("--faucet-out", required=True)
    args = parser.parse_args()

    network = NETWORKS[args.network]
    faucet_path = Path(args.faucet_out)
    config_path = Path(args.config_out)
    faucet_path.parent.mkdir(parents=True, exist_ok=True)
    config_path.parent.mkdir(parents=True, exist_ok=True)

    if faucet_path.exists():
        faucet = json.loads(faucet_path.read_text(encoding="utf-8"))
        address = faucet["address"]
    else:
        account = Account.create()
        address = account.address
        faucet_path.write_text(
            json.dumps(
                {
                    "network": args.network,
                    "name": network["name"],
                    "chainId": network["chain_id"],
                    "address": address,
                    "privateKey": account.key.hex(),
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

    config = {
        "genesis": {
            "config": {
                "chainId": network["chain_id"],
                "homesteadBlock": 0,
                "eip150Block": 0,
                "eip155Block": 0,
                "eip158Block": 0,
                "byzantiumBlock": 0,
                "constantinopleBlock": 0,
                "petersburgBlock": 0,
                "istanbulBlock": 0,
                "berlinBlock": 0,
                "londonBlock": 0,
                "shanghaiTime": 0,
                "qbft": {
                    "blockperiodseconds": RULES["blockPeriodSeconds"],
                    "epochlength": RULES["epochLength"],
                    "requesttimeoutseconds": RULES["requestTimeoutSeconds"],
                },
            },
            "nonce": "0x0",
            "timestamp": "0x0",
            "gasLimit": hex(RULES["gasLimit"]),
            "baseFeePerGas": hex(RULES["initialBaseFeeWei"]),
            "difficulty": "0x1",
            "mixHash": "0x63746963616c2062797a616e74696e65206661756c7420746f6c6572616e6365",
            "coinbase": "0x0000000000000000000000000000000000000000",
            "alloc": {
                address: {
                    "balance": FAUCET_BALANCE,
                }
            },
        },
        "blockchain": {
            "nodes": {
                "generate": True,
                "count": 1,
            }
        },
    }
    config_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    print(f"{args.network} chainId={network['chain_id']} faucet={address}")


if __name__ == "__main__":
    main()
