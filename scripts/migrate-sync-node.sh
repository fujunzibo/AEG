#!/bin/bash
set -euo pipefail
if [ ! -f /opt/aegis/mainnet/key ]; then
  openssl rand -hex 32 > /opt/aegis/mainnet/key
  chmod 600 /opt/aegis/mainnet/key
fi
cat > /etc/systemd/system/aegis-mainnet.service << 'EOF'
[Unit]
Description=Aegis mainnet validator
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
Environment="BESU_OPTS=-Xms256m -Xmx768m -Dbesu.plugins.dir=/opt/aegis/shield-plugin"
ExecStart=/opt/aegis/besu-26.11.3/bin/besu --data-path=/opt/aegis/mainnet/node --genesis-file=/opt/aegis/mainnet/genesis.json --node-private-key-file=/opt/aegis/mainnet/key --rpc-http-enabled --rpc-http-host=127.0.0.1 --rpc-http-port=18547 --rpc-http-api=ETH,NET,WEB3,QBFT,TXPOOL --host-allowlist=* --rpc-http-cors-origins=all --p2p-port=30304 --p2p-host=8.140.232.243 --bootnodes=enode://21260c4165da4db38c12d59bba037506c5cc10e9bc261d6ba538180bd4dfd18c26e7da0eba6dcc6435eb16ec03cc5095837eb5a20576d597f54a4d64bd278047@198.84.113.254:30304,enode://db2c3f050059904926b6f4aac647de2e430f6dfa4fe470f5227e3b01f015721921aea61238a261b3387dd01849e79182121319b21a2940ceb5afa0b9b3ae58b8@43.251.101.116:30304,enode://526973fca4744ac7a9b263d82cb2a6f9bc3631a4de033d038ef5a8e20892399b6bb09e009db0ec0cf55b7302cff48dc8a1e1917ffd738eb116550ebdb5daddb0@103.82.55.229:30304,enode://ee20f39f75c787f823c0be7e7ebe169f6b3cae0a0bd15858c56dda136f63c17c98f25476a52bfd2b212c0ccd64d2ac9f1e645499a49cff9bcd0b520527c9126a@103.82.55.166:30304 --min-gas-price=238095238 --sync-mode=FULL
Restart=on-failure
RestartSec=10
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now aegis-mainnet
sleep 8
systemctl is-active aegis-mainnet
curl -s -H 'Content-Type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' http://127.0.0.1:18547
echo
curl -s -H 'Content-Type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"net_peerCount","params":[]}' http://127.0.0.1:18547
echo
