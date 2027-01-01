"""Index Aegis blocks and answer explorer queries."""

import json
import sqlite3
import threading
import time
import urllib.request
from pathlib import Path

TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"
APPROVAL_TOPIC = "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925"
PAGE_SIZE = 20

try:
    from eth_utils import keccak
except ImportError:
    keccak = None


def _selector_map() -> dict[str, str]:
    signatures = {
        "setOwner(address)": "setOwner",
        "mint(address,uint256)": "mint",
        "approve(address,uint256)": "approve",
        "transfer(address,uint256)": "transfer",
        "transferFrom(address,address,uint256)": "transferFrom",
        "createPair(address,address)": "createPair",
        "addLiquidity(address,address,uint256,uint256)": "addLiquidity",
        "addLiquidity(address,address,uint256,uint256,uint256)": "addLiquidity",
        "removeLiquidity(address,address,uint256,uint256,uint256)": "removeLiquidity",
        "swap(address,address,uint256,uint256)": "swap",
        "place(address,address,uint256,uint256)": "place",
        "place(string,uint8,uint64,uint64)": "place",
        "fill(uint256,uint256)": "fill",
        "cancel(uint256)": "cancel",
        "cancel(string,uint256)": "cancel",
        "setLeverage(string,uint256)": "setLeverage",
        "lock(address,uint256,uint256,address)": "lock",
        "release(uint256,address,address,address,uint256,uint256)": "release",
        "deposit()": "deposit",
        "withdraw(uint256)": "withdraw",
        "swapAegForToken(address,uint256)": "swapAegForToken",
        "swapTokenForAeg(address,uint256,uint256)": "swapTokenForAeg",
    }
    if keccak is None:
        return {}
    return {"0x" + keccak(text=signature)[:4].hex(): name for signature, name in signatures.items()}


SELECTORS = _selector_map()
SELECTORS.update({
    "0xed6fc26e": "place",
    "0x06909f69": "cancel",
    "0x95512d59": "setLeverage",
})

PLACED_TOPIC = "0x176e63add3b3d6121102819590c3a17a198f6bc8255d5e10de7f615d150ba4b5"
FILLED_TOPIC = "0xe25418ea71ddbbc3ba11234b5c40ed008adb12ecfead0347e9eab26158b9be4a"
CANCELLED_TOPIC = "0x9a07783c26ba1161617a3713cf36578795b21ea2c22643a1e3875722f3f0413b"
LEVERAGE_TOPIC = "0x14c1ce431bda9bd47ce2c59d0ce8caa0752e7f3a22b7554ec5be3798de981ac7"
MARKET_NAMES = {
    "0xd66be17901695a51e4dbc149c3b66ca0e37a8d6e7d28dcb1755de84b1f943691": "AEG-USDae",
}
ORDER_BOOKS = {
    2000251: "0x64aa8574c6dc92b942937b25f8f85987df73d789",
    200025: "0x9f7da790a371f0aa79d46b9e2d384780b6ed1ee7",
}


class NotFound(LookupError):
    pass


class Reorg(RuntimeError):
    pass


def rpc_call(upstream: str, method: str, params: list, timeout: int = 30):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    request = urllib.request.Request(upstream, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        payload = json.loads(response.read().decode())
    if "error" in payload:
        raise RuntimeError(payload["error"].get("message", "node_rejected"))
    return payload.get("result")


def rpc_batch(upstream: str, calls: list[tuple[str, list]], timeout: int = 60) -> list:
    if not calls:
        return []
    body = json.dumps(
        [{"jsonrpc": "2.0", "id": index, "method": method, "params": params} for index, (method, params) in enumerate(calls)]
    ).encode()
    request = urllib.request.Request(upstream, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        payload = json.loads(response.read().decode())
    if isinstance(payload, dict):
        raise RuntimeError(payload.get("error", {}).get("message", "node_rejected"))
    by_id = {item.get("id"): item for item in payload}
    results = []
    for index in range(len(calls)):
        item = by_id.get(index)
        if item is None or "error" in item:
            message = "node_rejected" if item is None else item["error"].get("message", "node_rejected")
            raise RuntimeError(message)
        results.append(item.get("result"))
    return results


def rpc_batch_soft(upstream: str, calls: list[tuple[str, list]], timeout: int = 60) -> list:
    """Like rpc_batch, but a reverted call becomes None instead of failing the batch."""
    if not calls:
        return []
    body = json.dumps(
        [{"jsonrpc": "2.0", "id": index, "method": method, "params": params} for index, (method, params) in enumerate(calls)]
    ).encode()
    request = urllib.request.Request(upstream, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        payload = json.loads(response.read().decode())
    if isinstance(payload, dict):
        raise RuntimeError(payload.get("error", {}).get("message", "node_rejected"))
    by_id = {item.get("id"): item for item in payload}
    results = []
    for index in range(len(calls)):
        item = by_id.get(index)
        if item is None or "error" in item:
            results.append(None)
        else:
            results.append(item.get("result"))
    return results


NAME_SELECTOR = "0x06fdde03"
SYMBOL_SELECTOR = "0x95d89b41"
DECIMALS_SELECTOR = "0x313ce567"
SUPPLY_SELECTOR = "0x18160ddd"
OWNER_SELECTOR = "0x8da5cb5b"
NATIVE_TOKEN = {
    "symbol": "AEG",
    "name": "Aegis",
    "decimals": 18,
    "kind": "native",
    "deployed": True,
    "totalSupply": None,
    "owner": "",
    "address": "",
}


def abi_word(data: str, index: int) -> bytes | None:
    raw = data[2:] if str(data).startswith("0x") else str(data or "")
    start = index * 64
    if len(raw) < start + 64:
        return None
    try:
        return bytes.fromhex(raw[start:start + 64])
    except ValueError:
        return None


def abi_uint(data: str) -> int | None:
    word = abi_word(data, 0)
    if word is None:
        return None
    return int.from_bytes(word, "big")


def abi_address(data: str) -> str:
    word = abi_word(data, 0)
    if word is None:
        return ""
    return "0x" + word[-20:].hex()


def abi_string(data: str) -> str:
    raw = data[2:] if str(data).startswith("0x") else str(data or "")
    if len(raw) < 128:
        return ""
    try:
        blob = bytes.fromhex(raw)
    except ValueError:
        return ""
    offset = int.from_bytes(blob[:32], "big")
    if offset + 32 > len(blob):
        return ""
    length = int.from_bytes(blob[offset:offset + 32], "big")
    end = offset + 32 + length
    if length > 256 or end > len(blob):
        return ""
    return blob[offset + 32:end].decode("utf-8", "replace")


def abi_text(data: str) -> str:
    """Decode an ABI string, or a bytes32 symbol used by some ERC-20 contracts."""
    raw = data[2:] if str(data).startswith("0x") else str(data or "")
    if len(raw) >= 128:
        text = abi_string(data).replace("\x00", "").strip()
        if text:
            return text
    if len(raw) < 64:
        return ""
    try:
        blob = bytes.fromhex(raw[:64]).rstrip(b"\x00")
    except ValueError:
        return ""
    if not blob or any(byte < 32 or byte >= 127 for byte in blob):
        return ""
    return blob.decode("ascii")


def normalize_label(value: str) -> str:
    chars = []
    for char in str(value or "").strip(" "):
        if "A" <= char <= "Z":
            chars.append(chr(ord(char) + 32))
        else:
            chars.append(char)
    return "".join(chars)


def clean_token_text(value: str, limit: int) -> str:
    text = "".join(ch for ch in value if ch.isprintable()).strip()
    return text[:limit]


def read_erc20(upstream: str, address: str):
    """Return token metadata, False when the contract is not an ERC-20, or None when it should be retried."""
    if not (address.startswith("0x") and len(address) == 42):
        return False
    try:
        code = rpc_call(upstream, "eth_getCode", [address, "latest"]) or "0x"
    except Exception:
        return None
    if code in ("0x", "0x0"):
        return None

    def call(selector: str) -> str:
        return rpc_call(upstream, "eth_call", [{"to": address, "data": selector}, "latest"]) or "0x"

    try:
        name = clean_token_text(abi_text(call(NAME_SELECTOR)), 64)
        symbol = clean_token_text(abi_text(call(SYMBOL_SELECTOR)), 32)
        decimals = abi_uint(call(DECIMALS_SELECTOR))
    except RuntimeError:
        return False
    except Exception:
        return None
    if not symbol or decimals is None or decimals > 255:
        return False
    return {
        "symbol": symbol,
        "name": name or symbol,
        "decimals": int(decimals),
        "kind": "contract",
        "address": address.lower(),
        "deployed": True,
        "totalSupply": None,
        "owner": "",
    }


def hex_int(value) -> int:
    if value is None:
        return 0
    if isinstance(value, int):
        return value
    return int(value, 16)


def method_name(tx_input: str, to_addr: str) -> str:
    if not tx_input or tx_input == "0x":
        return "create" if not to_addr else "native"
    return SELECTORS.get(tx_input[:10].lower(), tx_input[:10].lower())


def topic_address(topic: str) -> str:
    return "0x" + topic[-40:].lower()


def topic_uint(topic: str) -> str:
    return str(int(topic, 16))


def data_uint(data: str, index: int) -> str:
    word = abi_word(data, index)
    if word is None:
        return "0"
    return str(int.from_bytes(word, "big"))


def market_name(key: str) -> str:
    return MARKET_NAMES.get((key or "").lower(), key or "")


def decode_order_call(tx_input: str) -> dict | None:
    if not tx_input or len(tx_input) < 10:
        return None
    selector = tx_input[:10].lower()
    body = "0x" + tx_input[10:]
    if selector == "0xed6fc26e":
        side = abi_word(body, 1)
        if side is None:
            return None
        return {
            "method": "place",
            "market": abi_string(body),
            "side": int.from_bytes(side, "big"),
            "tick": data_uint(body, 2),
            "qty": data_uint(body, 3),
        }
    if selector == "0x06909f69":
        return {
            "method": "cancel",
            "market": abi_string(body),
            "orderId": data_uint(body, 1),
        }
    if selector == "0x95512d59":
        return {
            "method": "setLeverage",
            "market": abi_string(body),
            "leverage": data_uint(body, 1),
        }
    return None


def load_labels(root: Path, chain_id: int, faucet: str) -> dict[str, str]:
    labels = {}
    if faucet:
        labels[faucet.lower()] = "faucet"
    path = root / "deployments" / "latest.json"
    if not path.exists():
        return labels
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return labels
    for section in ("testnet", "mainnet"):
        network = document.get(section) or {}
        if network.get("chainId") != chain_id:
            continue
        for key in ("pool", "book", "bridge", "tokenA", "tokenB", "wrapped", "waeg", "usdae", "router"):
            address = network.get(key)
            if isinstance(address, str) and address.startswith("0x"):
                labels[address.lower()] = key
    return labels


class Explorer:
    def __init__(self, upstream: str, database: Path, root: Path, faucet: str, usdae: str = "") -> None:
        self.upstream = upstream
        self.root = root
        self.faucet = faucet
        self.usdae = usdae
        self.chain_id = None
        self.labels: dict[str, str] = {}
        self.head = 0
        database.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(database, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.lock = threading.Lock()
        self._watch_next = None
        self._init_db()
        threading.Thread(target=self._loop, name="aegis-explorer", daemon=True).start()

    def _init_db(self) -> None:
        with self.lock:
            self.db.executescript(
                """
                CREATE TABLE IF NOT EXISTS blocks (
                    number INTEGER PRIMARY KEY,
                    hash TEXT NOT NULL,
                    parent_hash TEXT NOT NULL,
                    timestamp INTEGER NOT NULL,
                    miner TEXT NOT NULL,
                    gas_used INTEGER NOT NULL,
                    gas_limit INTEGER NOT NULL,
                    base_fee TEXT NOT NULL,
                    tx_count INTEGER NOT NULL,
                    size INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS txs (
                    hash TEXT PRIMARY KEY,
                    block_number INTEGER NOT NULL,
                    tx_index INTEGER NOT NULL,
                    from_addr TEXT NOT NULL,
                    to_addr TEXT NOT NULL,
                    value TEXT NOT NULL,
                    nonce INTEGER NOT NULL,
                    gas_limit INTEGER NOT NULL,
                    gas_used INTEGER NOT NULL,
                    gas_price TEXT NOT NULL,
                    status INTEGER,
                    input TEXT NOT NULL,
                    timestamp INTEGER NOT NULL,
                    method TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS logs (
                    tx_hash TEXT NOT NULL,
                    log_index INTEGER NOT NULL,
                    block_number INTEGER NOT NULL,
                    address TEXT NOT NULL,
                    topic0 TEXT,
                    topic1 TEXT,
                    topic2 TEXT,
                    topic3 TEXT,
                    data TEXT NOT NULL,
                    PRIMARY KEY (tx_hash, log_index)
                );
                CREATE TABLE IF NOT EXISTS tokens (
                    address TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    symbol TEXT NOT NULL,
                    decimals INTEGER NOT NULL,
                    first_block INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS token_seen (
                    address TEXT PRIMARY KEY,
                    block_number INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS token_checked (
                    address TEXT PRIMARY KEY
                );
                CREATE INDEX IF NOT EXISTS idx_tx_from ON txs(from_addr, block_number);
                CREATE INDEX IF NOT EXISTS idx_tx_to ON txs(to_addr, block_number);
                CREATE INDEX IF NOT EXISTS idx_tx_block ON txs(block_number);
                CREATE INDEX IF NOT EXISTS idx_log_topic1 ON logs(topic0, topic1);
                CREATE INDEX IF NOT EXISTS idx_log_topic2 ON logs(topic0, topic2);
                CREATE INDEX IF NOT EXISTS idx_tokens_symbol ON tokens(symbol);
                """
            )
            self.db.commit()

    def _loop(self) -> None:
        seeded = False
        while True:
            try:
                self._ensure_chain()
                if not seeded:
                    self._seed_token_seen()
                    if self.usdae:
                        self._remember_token(self.usdae, force=True)
                    seeded = True
                self._watch_recent_tokens()
                self._discover_tokens(30)
                self._catch_up()
                self._discover_tokens(30)
            except Exception as error:
                print(f"explorer index: {error}", flush=True)
                time.sleep(2)
            time.sleep(1)

    def _ensure_chain(self) -> None:
        if self.chain_id is not None:
            return
        chain_id = hex_int(rpc_call(self.upstream, "eth_chainId", []))
        self.chain_id = chain_id
        labels = load_labels(self.root, chain_id, self.faucet)
        kept = {}
        for address, name in labels.items():
            if name == "faucet":
                kept[address] = name
                continue
            code = rpc_call(self.upstream, "eth_getCode", [address, "latest"]) or "0x"
            if code not in ("0x", "0x0"):
                kept[address] = name
        book = ORDER_BOOKS.get(chain_id)
        if book:
            code = rpc_call(self.upstream, "eth_getCode", [book, "latest"]) or "0x"
            if code not in ("0x", "0x0"):
                kept[book] = "book"
        self.labels = kept

    def _catch_up(self) -> None:
        head = hex_int(rpc_call(self.upstream, "eth_blockNumber", []))
        with self.lock:
            self.head = head
            row = self.db.execute("SELECT MAX(number) AS n FROM blocks").fetchone()
            start = 0 if row["n"] is None else int(row["n"]) + 1
        while start <= head:
            end = min(head, start + 31)
            numbers = list(range(start, end + 1))
            blocks = rpc_batch(self.upstream, [("eth_getBlockByNumber", [hex(number), True]) for number in numbers])
            if any(block is None for block in blocks):
                return
            receipt_calls = []
            receipt_keys = []
            for block in blocks:
                for tx in block.get("transactions") or []:
                    receipt_keys.append(tx["hash"])
                    receipt_calls.append(("eth_getTransactionReceipt", [tx["hash"]]))
            receipts = {}
            if receipt_calls:
                for key, receipt in zip(receipt_keys, rpc_batch(self.upstream, receipt_calls)):
                    receipts[key.lower()] = receipt
            try:
                self._store(blocks, receipts)
            except Reorg:
                continue
            print(f"explorer indexed {end}/{head}", flush=True)
            start = end + 1
            head = hex_int(rpc_call(self.upstream, "eth_blockNumber", []))
            with self.lock:
                self.head = head

    def _store(self, blocks: list, receipts: dict) -> None:
        with self.lock:
            for block in blocks:
                number = hex_int(block["number"])
                parent = block["parentHash"].lower()
                if number > 0:
                    previous = self.db.execute("SELECT hash FROM blocks WHERE number = ?", (number - 1,)).fetchone()
                    if previous is not None and previous["hash"] != parent:
                        self.db.execute(
                            "DELETE FROM token_checked WHERE address IN (SELECT address FROM tokens WHERE first_block >= ?)",
                            (number - 1,),
                        )
                        self.db.execute("DELETE FROM tokens WHERE first_block >= ?", (number - 1,))
                        self.db.execute("DELETE FROM token_seen WHERE block_number >= ?", (number - 1,))
                        self.db.execute("DELETE FROM logs WHERE block_number >= ?", (number - 1,))
                        self.db.execute("DELETE FROM txs WHERE block_number >= ?", (number - 1,))
                        self.db.execute("DELETE FROM blocks WHERE number >= ?", (number - 1,))
                        self.db.commit()
                        raise Reorg(f"reorg at {number}")
                self.db.execute("DELETE FROM logs WHERE block_number = ?", (number,))
                self.db.execute("DELETE FROM txs WHERE block_number = ?", (number,))
                timestamp = hex_int(block["timestamp"])
                self.db.execute(
                    """
                    INSERT OR REPLACE INTO blocks
                    (number, hash, parent_hash, timestamp, miner, gas_used, gas_limit, base_fee, tx_count, size)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        number,
                        block["hash"].lower(),
                        parent,
                        timestamp,
                        (block.get("miner") or "0x").lower(),
                        hex_int(block.get("gasUsed")),
                        hex_int(block.get("gasLimit")),
                        str(hex_int(block.get("baseFeePerGas"))),
                        len(block.get("transactions") or []),
                        hex_int(block.get("size")),
                    ),
                )
                for tx in block.get("transactions") or []:
                    receipt = receipts.get(tx["hash"].lower()) or {}
                    to_addr = (tx.get("to") or "").lower()
                    created = (receipt.get("contractAddress") or "").lower()
                    if created.startswith("0x") and len(created) == 42:
                        self._note_token(created, number)
                    self.db.execute(
                        """
                        INSERT OR REPLACE INTO txs
                        (hash, block_number, tx_index, from_addr, to_addr, value, nonce, gas_limit, gas_used, gas_price, status, input, timestamp, method)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            tx["hash"].lower(),
                            number,
                            hex_int(tx.get("transactionIndex")),
                            tx["from"].lower(),
                            to_addr,
                            str(hex_int(tx.get("value"))),
                            hex_int(tx.get("nonce")),
                            hex_int(tx.get("gas")),
                            hex_int(receipt.get("gasUsed")),
                            str(hex_int(receipt.get("effectiveGasPrice") or tx.get("gasPrice") or tx.get("maxFeePerGas"))),
                            None if receipt.get("status") is None else hex_int(receipt.get("status")),
                            tx.get("input") or "0x",
                            timestamp,
                            method_name(tx.get("input") or "0x", to_addr),
                        ),
                    )
                    for log in receipt.get("logs") or []:
                        topics = list(log.get("topics") or [])
                        while len(topics) < 4:
                            topics.append(None)
                        log_address = (log.get("address") or "").lower()
                        if topics[0] and topics[0].lower() == TRANSFER_TOPIC and log_address.startswith("0x") and len(log_address) == 42:
                            self._note_token(log_address, number)
                        self.db.execute(
                            """
                            INSERT OR REPLACE INTO logs
                            (tx_hash, log_index, block_number, address, topic0, topic1, topic2, topic3, data)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                tx["hash"].lower(),
                                hex_int(log.get("logIndex")),
                                number,
                                log_address,
                                topics[0].lower() if topics[0] else None,
                                topics[1].lower() if topics[1] else None,
                                topics[2].lower() if topics[2] else None,
                                topics[3].lower() if topics[3] else None,
                                log.get("data") or "0x",
                            ),
                        )
            self.db.commit()

    def _progress(self) -> dict:
        row = self.db.execute("SELECT MAX(number) AS n FROM blocks").fetchone()
        txs = self.db.execute("SELECT COUNT(*) AS c FROM txs").fetchone()["c"]
        indexed = -1 if row["n"] is None else int(row["n"])
        return {"latest": self.head, "indexed": indexed, "transactions": txs, "chainId": self.chain_id}

    def meta(self) -> dict:
        with self.lock:
            progress = self._progress()
        return {
            "chainId": self.chain_id,
            "faucet": self.faucet,
            "usdae": self.usdae,
            "labels": self.labels,
            "symbol": "AEG",
            **progress,
        }

    def home(self) -> dict:
        with self.lock:
            progress = self._progress()
            blocks = self.db.execute("SELECT * FROM blocks ORDER BY number DESC LIMIT 10").fetchall()
            txs = self.db.execute("SELECT * FROM txs ORDER BY block_number DESC, tx_index DESC LIMIT 10").fetchall()
        base_fee = blocks[0]["base_fee"] if blocks else "0"
        return {**progress, "baseFee": base_fee, "blocks": [self._block_row(row) for row in blocks], "txs": [self._tx_row(row) for row in txs]}

    def blocks(self, page: int) -> dict:
        page = max(1, page)
        with self.lock:
            progress = self._progress()
            total = self.db.execute("SELECT COUNT(*) AS c FROM blocks").fetchone()["c"]
            rows = self.db.execute(
                "SELECT * FROM blocks ORDER BY number DESC LIMIT ? OFFSET ?",
                (PAGE_SIZE, (page - 1) * PAGE_SIZE),
            ).fetchall()
        return {**progress, "page": page, "pages": max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE), "total": total, "items": [self._block_row(row) for row in rows]}

    def transactions(self, page: int) -> dict:
        page = max(1, page)
        with self.lock:
            progress = self._progress()
            total = progress["transactions"]
            rows = self.db.execute(
                "SELECT * FROM txs ORDER BY block_number DESC, tx_index DESC LIMIT ? OFFSET ?",
                (PAGE_SIZE, (page - 1) * PAGE_SIZE),
            ).fetchall()
        return {**progress, "page": page, "pages": max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE), "total": total, "items": [self._tx_row(row) for row in rows]}

    def block(self, key: str) -> dict:
        with self.lock:
            progress = self._progress()
            if key.startswith("0x") and len(key) == 66:
                row = self.db.execute("SELECT * FROM blocks WHERE hash = ?", (key.lower(),)).fetchone()
            elif key.isdigit() or (key.startswith("0x") and len(key) < 66):
                try:
                    number = int(key, 0)
                except ValueError:
                    number = None
                row = None if number is None else self.db.execute("SELECT * FROM blocks WHERE number = ?", (number,)).fetchone()
            else:
                row = None
            txs = []
            if row is not None:
                txs = self.db.execute("SELECT * FROM txs WHERE block_number = ? ORDER BY tx_index", (row["number"],)).fetchall()
        if row is None:
            return self._block_live(key, progress)
        payload = self._block_row(row)
        payload.update(progress)
        payload["transactions"] = [self._tx_row(item) for item in txs]
        return payload

    def transaction(self, tx_hash: str) -> dict:
        if not (tx_hash.startswith("0x") and len(tx_hash) == 66):
            raise NotFound()
        with self.lock:
            progress = self._progress()
            row = self.db.execute("SELECT * FROM txs WHERE hash = ?", (tx_hash.lower(),)).fetchone()
            logs = []
            if row is not None:
                logs = self.db.execute("SELECT * FROM logs WHERE tx_hash = ? ORDER BY log_index", (tx_hash.lower(),)).fetchall()
        if row is None:
            return self._tx_live(tx_hash, progress)
        payload = self._tx_row(row)
        payload.update(progress)
        payload["input"] = row["input"]
        payload["call"] = decode_order_call(row["input"] or "")
        payload["logs"] = [self._log_row(item) for item in logs]
        return payload

    def _tx_payload(self, tx: dict, receipt: dict, timestamp: int) -> dict:
        to_addr = (tx.get("to") or "").lower()
        number = hex_int(tx.get("blockNumber"))
        return {
            "hash": tx["hash"].lower(),
            "blockNumber": number,
            "index": hex_int(tx.get("transactionIndex")),
            "from": tx["from"].lower(),
            "to": to_addr,
            "value": str(hex_int(tx.get("value"))),
            "nonce": hex_int(tx.get("nonce")),
            "gas": hex_int(tx.get("gas")),
            "gasUsed": hex_int((receipt or {}).get("gasUsed")),
            "gasPrice": str(hex_int((receipt or {}).get("effectiveGasPrice") or tx.get("gasPrice") or tx.get("maxFeePerGas"))),
            "status": None if not receipt or receipt.get("status") is None else hex_int(receipt.get("status")),
            "timestamp": timestamp,
            "method": method_name(tx.get("input") or "0x", to_addr),
            "input": tx.get("input") or "0x",
        }

    def _block_live(self, key: str, progress: dict) -> dict:
        try:
            if key.startswith("0x") and len(key) == 66:
                block = rpc_call(self.upstream, "eth_getBlockByHash", [key, True])
            else:
                block = rpc_call(self.upstream, "eth_getBlockByNumber", [hex(int(key, 0)), True])
        except (ValueError, RuntimeError) as error:
            raise NotFound() from error
        if not block:
            raise NotFound()
        txs = []
        for tx in block.get("transactions") or []:
            receipt = rpc_call(self.upstream, "eth_getTransactionReceipt", [tx["hash"]]) or {}
            item = self._tx_payload(tx, receipt, hex_int(block["timestamp"]))
            item.pop("input", None)
            txs.append(item)
        payload = {
            "number": hex_int(block["number"]),
            "hash": block["hash"].lower(),
            "parentHash": block["parentHash"].lower(),
            "timestamp": hex_int(block["timestamp"]),
            "miner": (block.get("miner") or "0x").lower(),
            "gasUsed": hex_int(block.get("gasUsed")),
            "gasLimit": hex_int(block.get("gasLimit")),
            "baseFee": str(hex_int(block.get("baseFeePerGas"))),
            "txCount": len(block.get("transactions") or []),
            "size": hex_int(block.get("size")),
            "transactions": txs,
        }
        payload.update(progress)
        return payload

    def _tx_live(self, tx_hash: str, progress: dict) -> dict:
        tx = rpc_call(self.upstream, "eth_getTransactionByHash", [tx_hash])
        if not tx or tx.get("blockNumber") is None:
            raise NotFound()
        receipt = rpc_call(self.upstream, "eth_getTransactionReceipt", [tx_hash]) or {}
        block = rpc_call(self.upstream, "eth_getBlockByNumber", [tx["blockNumber"], False]) or {}
        payload = self._tx_payload(tx, receipt, hex_int(block.get("timestamp")))
        logs = []
        for log in receipt.get("logs") or []:
            topics = list(log.get("topics") or [])
            while len(topics) < 4:
                topics.append(None)
            logs.append(
                self._log_row(
                    {
                        "address": (log.get("address") or "").lower(),
                        "topic0": topics[0].lower() if topics[0] else None,
                        "topic1": topics[1].lower() if topics[1] else None,
                        "topic2": topics[2].lower() if topics[2] else None,
                        "topic3": topics[3].lower() if topics[3] else None,
                        "data": log.get("data") or "0x",
                    }
                )
            )
        payload["logs"] = logs
        payload["call"] = decode_order_call(payload.get("input") or "")
        payload.update(progress)
        return payload

    def address(self, address: str, page: int, transfer_page: int) -> dict:
        if not (address.startswith("0x") and len(address) == 42):
            raise NotFound()
        try:
            int(address[2:], 16)
        except ValueError as error:
            raise NotFound() from error
        page = max(1, page)
        transfer_page = max(1, transfer_page)
        key = address.lower()
        padded = "0x" + key[2:].zfill(64)
        balance = str(hex_int(rpc_call(self.upstream, "eth_getBalance", [key, "latest"])))
        nonce = hex_int(rpc_call(self.upstream, "eth_getTransactionCount", [key, "latest"]))
        code = rpc_call(self.upstream, "eth_getCode", [key, "latest"]) or "0x"
        with self.lock:
            progress = self._progress()
            match = """
                hash IN (
                    SELECT hash FROM txs WHERE from_addr = ? OR to_addr = ?
                    UNION
                    SELECT tx_hash FROM logs
                    WHERE topic0 = ? AND (topic1 = ? OR topic2 = ?)
                )
            """
            match_args = (key, key, TRANSFER_TOPIC, padded, padded)
            total = self.db.execute(
                f"SELECT COUNT(*) AS c FROM txs WHERE {match}",
                match_args,
            ).fetchone()["c"]
            rows = self.db.execute(
                f"""
                SELECT * FROM txs WHERE {match}
                ORDER BY block_number DESC, tx_index DESC LIMIT ? OFFSET ?
                """,
                (*match_args, PAGE_SIZE, (page - 1) * PAGE_SIZE),
            ).fetchall()
            transfer_total = self.db.execute(
                """
                SELECT COUNT(*) AS c FROM logs
                WHERE topic0 = ? AND (topic1 = ? OR topic2 = ?)
                """,
                (TRANSFER_TOPIC, padded, padded),
            ).fetchone()["c"]
            transfers = self.db.execute(
                """
                SELECT logs.*, txs.timestamp FROM logs
                JOIN txs ON txs.hash = logs.tx_hash
                WHERE logs.topic0 = ? AND (logs.topic1 = ? OR logs.topic2 = ?)
                ORDER BY logs.block_number DESC, logs.log_index DESC
                LIMIT ? OFFSET ?
                """,
                (TRANSFER_TOPIC, padded, padded, PAGE_SIZE, (transfer_page - 1) * PAGE_SIZE),
            ).fetchall()
            moves = {}
            hashes = [row["hash"] for row in rows]
            if hashes:
                placeholders = ",".join("?" * len(hashes))
                for log in self.db.execute(
                    f"""
                    SELECT * FROM logs
                    WHERE tx_hash IN ({placeholders}) AND topic0 = ? AND (topic1 = ? OR topic2 = ?)
                    ORDER BY log_index
                    """,
                    (*hashes, TRANSFER_TOPIC, padded, padded),
                ):
                    moves.setdefault(log["tx_hash"], log)
        transactions = []
        for row in rows:
            item = self._tx_row(row)
            log = moves.get(row["hash"])
            if log is not None:
                decoded = self._log_row(log)["decoded"] or {}
                item["token"] = log["address"]
                item["tokenFrom"] = decoded.get("from", "")
                item["tokenTo"] = decoded.get("to", "")
                item["tokenAmount"] = decoded.get("amount", "0")
            transactions.append(item)
        return {
            **progress,
            "address": key,
            "label": self.labels.get(key, ""),
            "balance": balance,
            "nonce": nonce,
            "isContract": code not in ("0x", "0x0"),
            "page": page,
            "pages": max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE),
            "transferPage": transfer_page,
            "total": total,
            "transactions": transactions,
            "transferTotal": transfer_total,
            "transferPages": max(1, (transfer_total + PAGE_SIZE - 1) // PAGE_SIZE),
            "transfers": [self._transfer_row(row) for row in transfers],
        }

    def _note_token(self, address: str, block_number: int) -> None:
        self.db.execute(
            "INSERT OR IGNORE INTO token_seen (address, block_number) VALUES (?, ?)",
            (address.lower(), int(block_number)),
        )

    def _seed_token_seen(self) -> None:
        with self.lock:
            self.db.execute(
                """
                INSERT OR IGNORE INTO token_seen (address, block_number)
                SELECT address, MIN(block_number)
                FROM logs
                WHERE topic0 = ? AND length(address) = 42
                GROUP BY address
                """,
                (TRANSFER_TOPIC,),
            )
            self.db.commit()

    def _watch_recent_tokens(self) -> None:
        """Record token contracts near the chain head without waiting for a full reindex."""
        try:
            head = hex_int(rpc_call(self.upstream, "eth_blockNumber", []))
            with self.lock:
                row = self.db.execute("SELECT MAX(number) AS n FROM blocks").fetchone()
                indexed = -1 if row["n"] is None else int(row["n"])
            if self._watch_next is None:
                self._watch_next = max(indexed + 1, head - 8191)
            if head < self._watch_next:
                self._watch_next = head
            start = self._watch_next
            if start > head:
                return
            end = min(head, start + 63)
            numbers = list(range(start, end + 1))
            blocks = rpc_batch(self.upstream, [("eth_getBlockByNumber", [hex(number), True]) for number in numbers])
            if any(block is None for block in blocks):
                return
            receipt_calls = []
            receipt_keys = []
            for block in blocks:
                if not block:
                    continue
                for tx in block.get("transactions") or []:
                    receipt_keys.append((hex_int(block["number"]), tx["hash"]))
                    receipt_calls.append(("eth_getTransactionReceipt", [tx["hash"]]))
            receipts = []
            if receipt_calls:
                receipts = rpc_batch(self.upstream, receipt_calls)
            noted = []
            for (number, _tx_hash), receipt in zip(receipt_keys, receipts):
                if not receipt:
                    continue
                created = (receipt.get("contractAddress") or "").lower()
                if created.startswith("0x") and len(created) == 42:
                    noted.append((created, number))
                for log in receipt.get("logs") or []:
                    topics = log.get("topics") or []
                    if not topics or topics[0].lower() != TRANSFER_TOPIC:
                        continue
                    log_address = (log.get("address") or "").lower()
                    if log_address.startswith("0x") and len(log_address) == 42:
                        noted.append((log_address, number))
            with self.lock:
                for address, number in noted:
                    self._note_token(address, number)
                self.db.commit()
            self._watch_next = end + 1
        except Exception as error:
            print(f"explorer tokens: {error}", flush=True)

    def _discover_tokens(self, limit: int) -> None:
        with self.lock:
            rows = self.db.execute(
                """
                SELECT address, block_number FROM token_seen
                WHERE address NOT IN (SELECT address FROM tokens)
                  AND address NOT IN (SELECT address FROM token_checked)
                ORDER BY block_number DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        for row in rows:
            try:
                self._remember_token(row["address"], int(row["block_number"]))
            except Exception as error:
                print(f"explorer token {row['address']}: {error}", flush=True)

    def _remember_token(self, address: str, first_block: int = 0, force: bool = False) -> bool:
        key = (address or "").lower()
        if not (key.startswith("0x") and len(key) == 42):
            return False
        with self.lock:
            if self.db.execute("SELECT 1 FROM tokens WHERE address = ?", (key,)).fetchone():
                return True
            if not force and self.db.execute("SELECT 1 FROM token_checked WHERE address = ?", (key,)).fetchone():
                return False
        info = read_erc20(self.upstream, key)
        with self.lock:
            if info is None:
                return False
            if info is False:
                self.db.execute("INSERT OR IGNORE INTO token_checked (address) VALUES (?)", (key,))
                self.db.commit()
                return False
            if first_block <= 0:
                seen = self.db.execute("SELECT block_number FROM token_seen WHERE address = ?", (key,)).fetchone()
                first_block = int(seen["block_number"]) if seen else 0
            self.db.execute(
                """
                INSERT OR REPLACE INTO tokens (address, name, symbol, decimals, first_block)
                VALUES (?, ?, ?, ?, ?)
                """,
                (key, info["name"], info["symbol"], int(info["decimals"]), int(first_block)),
            )
            self.db.execute("DELETE FROM token_checked WHERE address = ?", (key,))
            self.db.commit()
            return True

    def _token_meta(self, address: str):
        if not address:
            return None
        with self.lock:
            return self.db.execute(
                "SELECT symbol, decimals FROM tokens WHERE address = ?",
                (address.lower(),),
            ).fetchone()

    def _token_cards(self, rows: list) -> list[dict]:
        if not rows:
            return []
        calls = []
        for row in rows:
            calls.append(("eth_call", [{"to": row["address"], "data": SUPPLY_SELECTOR}, "latest"]))
            calls.append(("eth_call", [{"to": row["address"], "data": OWNER_SELECTOR}, "latest"]))
        try:
            results = rpc_batch_soft(self.upstream, calls)
        except Exception:
            results = [None] * (len(rows) * 2)
        cards = []
        for index, row in enumerate(rows):
            supply_raw = results[index * 2]
            owner_raw = results[index * 2 + 1]
            supply = abi_uint(supply_raw) if supply_raw else None
            owner = abi_address(owner_raw) if owner_raw else ""
            if owner and int(owner, 16) == 0:
                owner = ""
            cards.append({
                "symbol": row["symbol"],
                "name": row["name"],
                "decimals": row["decimals"],
                "kind": "contract",
                "address": row["address"],
                "deployed": True,
                "totalSupply": None if supply is None else str(supply),
                "owner": owner,
            })
        return cards

    def used_token_labels(self) -> tuple[set[str], set[str]]:
        with self.lock:
            rows = self.db.execute("SELECT name, symbol FROM tokens").fetchall()
        names = set()
        symbols = set()
        for row in rows:
            name = normalize_label(row["name"])
            symbol = normalize_label(row["symbol"])
            if name:
                names.add(name)
            if symbol:
                symbols.add(symbol)
        names.add("aegis")
        symbols.add("aeg")
        return names, symbols

    def tokens(self, key: str = "") -> dict:
        text = (key or "").strip()
        lowered = text.lower()
        with self.lock:
            progress = self._progress()
            if lowered.startswith("0x") and len(lowered) == 42:
                rows = self.db.execute("SELECT * FROM tokens WHERE address = ?", (lowered,)).fetchall()
                include_native = False
            elif lowered in ("",):
                rows = self.db.execute("SELECT * FROM tokens ORDER BY symbol COLLATE NOCASE, address").fetchall()
                include_native = True
            elif lowered in ("aeg", "aegis"):
                rows = self.db.execute("SELECT * FROM tokens WHERE lower(symbol) = 'aeg' ORDER BY address").fetchall()
                include_native = True
            else:
                rows = self.db.execute(
                    "SELECT * FROM tokens WHERE lower(symbol) = ? ORDER BY address",
                    (lowered,),
                ).fetchall()
                include_native = False
        if lowered.startswith("0x") and len(lowered) == 42 and not rows:
            if self._remember_token(lowered):
                with self.lock:
                    rows = self.db.execute("SELECT * FROM tokens WHERE address = ?", (lowered,)).fetchall()
        cards = self._token_cards(rows)
        if include_native:
            cards.insert(0, dict(NATIVE_TOKEN))
        if text and not cards:
            raise NotFound()
        return {**progress, "tokens": cards}

    def search(self, query: str) -> dict:
        text = (query or "").strip()
        if self._is_symbol_query(text):
            return self._search_symbol(text)
        if text.startswith("0x") and len(text) == 66 and all(c in "0123456789abcdefABCDEF" for c in text[2:]):
            lowered = text.lower()
            with self.lock:
                tx = self.db.execute("SELECT hash FROM txs WHERE hash = ?", (lowered,)).fetchone()
                block = self.db.execute("SELECT number FROM blocks WHERE hash = ?", (lowered,)).fetchone()
            if tx is not None:
                return {"kind": "tx", "id": tx["hash"]}
            if block is not None:
                return {"kind": "block", "id": str(block["number"])}
            live_tx = rpc_call(self.upstream, "eth_getTransactionByHash", [lowered])
            if live_tx:
                return {"kind": "tx", "id": lowered}
            live_block = rpc_call(self.upstream, "eth_getBlockByHash", [lowered, False])
            if live_block:
                return {"kind": "block", "id": str(hex_int(live_block["number"]))}
            raise NotFound()
        if text.startswith("0x") and len(text) == 42:
            try:
                int(text[2:], 16)
            except ValueError as error:
                raise NotFound() from error
            if self._remember_token(text):
                return {"kind": "token", "id": text.lower()}
            return {"kind": "address", "id": text.lower()}
        if text.isdigit() or (text.startswith("0x") and all(c in "0123456789abcdefABCDEF" for c in text[2:])):
            try:
                number = int(text, 0)
            except ValueError as error:
                raise NotFound() from error
            if number < 0:
                raise NotFound()
            return {"kind": "block", "id": str(number)}
        raise NotFound()

    def _is_symbol_query(self, text: str) -> bool:
        if not text or len(text) > 32 or text.startswith("0x") or text.isdigit():
            return False
        return all(ch.isalnum() or ch in "._-$" for ch in text)

    def _search_symbol(self, text: str) -> dict:
        key = text.lower()
        with self.lock:
            rows = self.db.execute(
                "SELECT address FROM tokens WHERE lower(symbol) = ? ORDER BY address",
                ("aeg" if key == "aegis" else key,),
            ).fetchall()
        if key in ("aeg", "aegis"):
            if not rows:
                return {"kind": "token", "id": "aeg"}
            return {"kind": "tokens", "id": "aeg"}
        if len(rows) == 1:
            return {"kind": "token", "id": rows[0]["address"]}
        if len(rows) > 1:
            return {"kind": "tokens", "id": text}
        raise NotFound()

    def handle(self, parts: list[str], query: dict) -> dict:
        def page_of(key: str) -> int:
            try:
                return max(1, int((query.get(key) or ["1"])[0] or "1"))
            except ValueError:
                return 1

        page = page_of("page")
        if not parts or parts == ["home"]:
            return self.home()
        if parts == ["meta"]:
            return self.meta()
        if parts == ["blocks"]:
            return self.blocks(page)
        if parts == ["txs"]:
            return self.transactions(page)
        if len(parts) == 2 and parts[0] == "block":
            return self.block(parts[1])
        if len(parts) == 2 and parts[0] == "tx":
            return self.transaction(parts[1])
        if len(parts) == 2 and parts[0] == "address":
            return self.address(parts[1], page, page_of("transferPage"))
        if parts == ["search"]:
            return self.search((query.get("q") or [""])[0])
        if parts[0] in ("token", "tokens") and len(parts) <= 2:
            return self.tokens(parts[1] if len(parts) == 2 else "")
        raise NotFound()

    def _block_row(self, row: sqlite3.Row) -> dict:
        return {
            "number": row["number"],
            "hash": row["hash"],
            "parentHash": row["parent_hash"],
            "timestamp": row["timestamp"],
            "miner": row["miner"],
            "gasUsed": row["gas_used"],
            "gasLimit": row["gas_limit"],
            "baseFee": row["base_fee"],
            "txCount": row["tx_count"],
            "size": row["size"],
        }

    def _tx_row(self, row: sqlite3.Row) -> dict:
        return {
            "hash": row["hash"],
            "blockNumber": row["block_number"],
            "index": row["tx_index"],
            "from": row["from_addr"],
            "to": row["to_addr"],
            "value": row["value"],
            "nonce": row["nonce"],
            "gas": row["gas_limit"],
            "gasUsed": row["gas_used"],
            "gasPrice": row["gas_price"],
            "status": row["status"],
            "timestamp": row["timestamp"],
            "method": method_name(row["input"] or "0x", row["to_addr"] or ""),
            **self._token_fields(row),
        }

    def _token_fields(self, row: sqlite3.Row) -> dict:
        data = row["input"] or ""
        token = (row["to_addr"] or "").lower()
        if not token or not data.startswith("0xa9059cbb") or len(data) < 138:
            return {}
        meta = self._token_meta(token)
        if meta is None:
            return {}
        try:
            amount = str(int(data[74:138], 16))
            receiver = "0x" + data[34:74]
            int(receiver[2:], 16)
        except ValueError:
            return {}
        return {
            "token": token,
            "tokenSymbol": meta["symbol"],
            "tokenDecimals": meta["decimals"],
            "tokenFrom": row["from_addr"],
            "tokenTo": receiver,
            "tokenAmount": amount,
        }

    def _log_row(self, row: sqlite3.Row) -> dict:
        topics = [topic for topic in (row["topic0"], row["topic1"], row["topic2"], row["topic3"]) if topic]
        decoded = None
        if row["topic0"] == TRANSFER_TOPIC and row["topic1"] and row["topic2"]:
            decoded = {
                "type": "Transfer",
                "from": topic_address(row["topic1"]),
                "to": topic_address(row["topic2"]),
                "amount": str(hex_int(row["data"])),
            }
        elif row["topic0"] == APPROVAL_TOPIC and row["topic1"] and row["topic2"]:
            decoded = {
                "type": "Approval",
                "from": topic_address(row["topic1"]),
                "to": topic_address(row["topic2"]),
                "amount": str(hex_int(row["data"])),
            }
        elif row["topic0"] == PLACED_TOPIC and row["topic1"] and row["topic2"] and row["topic3"]:
            decoded = {
                "type": "Placed",
                "market": row["topic1"],
                "marketName": market_name(row["topic1"]),
                "orderId": topic_uint(row["topic2"]),
                "account": topic_address(row["topic3"]),
                "side": int(data_uint(row["data"], 0)),
                "tick": data_uint(row["data"], 1),
                "qty": data_uint(row["data"], 2),
            }
        elif row["topic0"] == FILLED_TOPIC and row["topic1"] and row["topic2"]:
            decoded = {
                "type": "Filled",
                "market": row["topic1"],
                "marketName": market_name(row["topic1"]),
                "orderId": topic_uint(row["topic2"]),
                "qty": data_uint(row["data"], 0),
            }
        elif row["topic0"] == CANCELLED_TOPIC and row["topic1"] and row["topic2"]:
            decoded = {
                "type": "Cancelled",
                "market": row["topic1"],
                "marketName": market_name(row["topic1"]),
                "orderId": topic_uint(row["topic2"]),
            }
        elif row["topic0"] == LEVERAGE_TOPIC and row["topic1"] and row["topic2"]:
            decoded = {
                "type": "LeverageSet",
                "account": topic_address(row["topic1"]),
                "market": row["topic2"],
                "marketName": market_name(row["topic2"]),
                "leverage": data_uint(row["data"], 0),
            }
        payload = {"address": row["address"], "topics": topics, "data": row["data"], "decoded": decoded, "symbol": "", "decimals": None}
        meta = self._token_meta(row["address"] or "")
        if meta is not None:
            payload["symbol"] = meta["symbol"]
            payload["decimals"] = meta["decimals"]
        return payload

    def _transfer_row(self, row: sqlite3.Row) -> dict:
        log = self._log_row(row)
        decoded = log["decoded"] or {}
        return {
            "hash": row["tx_hash"],
            "blockNumber": row["block_number"],
            "timestamp": row["timestamp"],
            "token": row["address"],
            "symbol": log.get("symbol", ""),
            "decimals": log.get("decimals"),
            "from": decoded.get("from", ""),
            "to": decoded.get("to", ""),
            "amount": decoded.get("amount", "0"),
        }
