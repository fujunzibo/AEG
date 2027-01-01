#!/bin/bash
set -eu
cd /mnt/d/aegisChain/aegis/shielded-wasm
unset RUSTFLAGS || true
export CARGO_BUILD_JOBS=2
if ! command -v wasm-bindgen >/dev/null 2>&1; then
  cargo install wasm-bindgen-cli --version 0.2.100 --locked --config 'source.crates-io.replace-with="rsproxy-sparse"' --config 'source.rsproxy-sparse.registry="sparse+https://rsproxy.cn/index/"'
fi
cargo build --release --target wasm32-unknown-unknown
/home/lab/.cargo/bin/wasm-bindgen --target web --out-dir /mnt/d/wallet51.2/src/shield/pkg \
  target/wasm32-unknown-unknown/release/aegis_shield_wasm.wasm
ls -l /mnt/d/wallet51.2/src/shield/pkg
