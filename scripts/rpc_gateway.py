"""Serve the testnet page on the public RPC port and forward JSON-RPC to Besu."""

import utils.net
import utils.clients
import utils.http_session
import utils.transport
import utils.session
import argparse
from datetime import datetime, timedelta, timezone
import html
import json
import secrets
import ssl
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from eth_account import Account

from explorer import Explorer, NotFound
from token_rules import TokenRejected, release_labels, review_raw_transaction

DRIP_WEI = 10**18
TOKEN_GAS = 80000
DAILY_LIMIT = 2
CHALLENGE_TTL_SECONDS = 180
CHALLENGE_MIN_SECONDS = 1
CAPTCHA_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
SHANGHAI = timezone(timedelta(hours=8))
_send_lock = threading.Lock()
_challenges: dict[str, dict] = {}


def rpc(upstream: str, method: str, params: list) -> object:
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    request = urllib.request.Request(
        upstream,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = json.loads(response.read().decode())
    if "error" in payload:
        message = payload["error"].get("message", "node_rejected")
        raise RuntimeError(message)
    return payload["result"]


def today_key() -> str:
    return datetime.now(SHANGHAI).date().isoformat()


def load_claims(path: Path) -> dict:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def save_claims(path: Path, claims: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(claims, indent=2), encoding="utf-8")
    temporary.replace(path)


def new_challenge() -> tuple[str, str]:
    answer = "".join(secrets.choice(CAPTCHA_ALPHABET) for _ in range(5))
    challenge_id = secrets.token_urlsafe(18)
    now = time.time()
    expired = [key for key, item in _challenges.items() if item["expires"] < now]
    for key in expired:
        _challenges.pop(key, None)
    _challenges[challenge_id] = {"answer": answer, "created": now, "expires": now + CHALLENGE_TTL_SECONDS}
    return challenge_id, answer


def captcha_svg(answer: str) -> bytes:
    letters = []
    for index, character in enumerate(answer):
        x = 18 + index * 28
        y = 34 + (index % 3) * 4
        rotate = -18 + index * 8
        letters.append(
            f'<text x="{x}" y="{y}" transform="rotate({rotate} {x} {y})" '
            f'font-size="28" font-family="Verdana, sans-serif" fill="#175cd3">{html.escape(character)}</text>'
        )
    noise = []
    for index in range(6):
        y = 8 + index * 8
        noise.append(f'<path d="M0 {y} C 40 {y - 6}, 80 {y + 8}, 160 {y}" stroke="#98a2b3" fill="none"/>')
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="52" viewBox="0 0 160 52">'
        '<rect width="160" height="52" rx="8" fill="#f8fafc"/>'
        + "".join(noise)
        + "".join(letters)
        + "</svg>"
    )
    return svg.encode()


def check_challenge(challenge_id: str, answer: str) -> None:
    item = _challenges.get(challenge_id)
    if item is None:
        raise ValueError("captcha_invalid")
    now = time.time()
    if item["expires"] < now:
        _challenges.pop(challenge_id, None)
        raise ValueError("captcha_expired")
    if now - item["created"] < CHALLENGE_MIN_SECONDS:
        raise ValueError("captcha_too_fast")
    if answer.strip().upper() != item["answer"]:
        raise ValueError("captcha_wrong")
    _challenges.pop(challenge_id, None)


def encode_transfer(receiver: str, amount: int) -> str:
    return "0xa9059cbb" + receiver[2:].lower().zfill(64) + f"{amount:064x}"


def send_eip1559(upstream: str, account, chain_id: int, nonce: int, to: str, value: int, gas: int, max_fee: int, data: str = "") -> str:
    tx = {
        "chainId": chain_id,
        "nonce": nonce,
        "to": to,
        "value": value,
        "gas": gas,
        "maxFeePerGas": max_fee,
        "maxPriorityFeePerGas": min(1_000_000_000, max_fee),
        "type": 2,
    }
    if data:
        tx["data"] = data
    signed = account.sign_transaction(tx)
    raw = signed.raw_transaction.hex()
    if not raw.startswith("0x"):
        raw = "0x" + raw
    return rpc(upstream, "eth_sendRawTransaction", [raw])


def claim(upstream: str, account, claims_path: Path, address: str, challenge_id: str, answer: str, token: str = "") -> tuple[str, str, int]:
    if not address.startswith("0x") or len(address) != 42:
        raise ValueError("address_format")
    try:
        int(address[2:], 16)
    except ValueError as error:
        raise ValueError("address_hex") from error

    key = address.lower()
    with _send_lock:
        claims = load_claims(claims_path)
        day = today_key()
        used = int(claims.get(day, {}).get(key, 0))
        if used >= DAILY_LIMIT:
            raise RuntimeError("daily_limit")
        check_challenge(challenge_id, answer)

        block = rpc(upstream, "eth_getBlockByNumber", ["latest", False])
        base_fee = int(block.get("baseFeePerGas") or "0x0", 16)
        max_fee = max(base_fee * 2, 1_000_000_000)
        nonce = int(rpc(upstream, "eth_getTransactionCount", [account.address, "pending"]), 16)
        chain_id = int(rpc(upstream, "eth_chainId", []), 16)
        token_hash = ""
        if token:
            token_hash = send_eip1559(
                upstream, account, chain_id, nonce, token, 0, TOKEN_GAS, max_fee, encode_transfer(address, DRIP_WEI)
            )
            nonce += 1
        tx_hash = send_eip1559(upstream, account, chain_id, nonce, address, DRIP_WEI, 21000, max_fee)
        day_claims = claims.setdefault(day, {})
        day_claims[key] = used + 1
        save_claims(claims_path, {day: day_claims})
        return tx_hash, token_hash, DAILY_LIMIT - (used + 1)


def _screen_submissions(upstream: str, explorer, body: bytes):
    try:
        parsed = json.loads(body.decode() or "null")
    except (UnicodeDecodeError, json.JSONDecodeError):
        return []
    calls = [parsed] if isinstance(parsed, dict) else parsed if isinstance(parsed, list) else []
    reserved = []
    request_id = parsed.get("id") if isinstance(parsed, dict) else None
    try:
        for item in calls:
            if not isinstance(item, dict) or item.get("method") != "eth_sendRawTransaction":
                continue
            params = item.get("params") or []
            if not params or not isinstance(params[0], str):
                continue
            reserved.append(review_raw_transaction(upstream, explorer, params[0]))
    except TokenRejected as error:
        for names, symbols in reserved:
            release_labels(names, symbols)
        return json.dumps({
            "jsonrpc": "2.0",
            "id": request_id,
            "error": {"code": -32000, "message": error.message},
        }).encode()
    except Exception as error:
        print(f"token rule skipped: {error}", flush=True)
        for names, symbols in reserved:
            release_labels(names, symbols)
        return []
    return reserved


def _submission_failed(payload: bytes) -> bool:
    try:
        parsed = json.loads(payload.decode() or "null")
    except (UnicodeDecodeError, json.JSONDecodeError):
        return True
    return isinstance(parsed, dict) and "error" in parsed


def require_ecdsa_key(path: Path) -> None:
    result = subprocess.run(
        ["openssl", "pkey", "-in", str(path), "-noout", "-text"],
        capture_output=True,
        text=True,
    )
    detail = (result.stdout or "") + (result.stderr or "")
    if result.returncode != 0 or not any(name in detail for name in ("prime256v1", "secp384r1", "secp521r1")):
        raise SystemExit("HTTPS key must be ECDSA (P-256, P-384, or P-521).")


class GatewayServer(ThreadingHTTPServer):
    """Accept TCP immediately and finish TLS inside the request thread.

    Wrapping the listening socket makes Python do the handshake inside accept().
    One client that connects and never finishes TLS then blocks every later
    request, and nginx reports 504 while the process is still running.
    """

    daemon_threads = True

    def __init__(self, server_address, handler, ssl_context=None):
        super().__init__(server_address, handler)
        self.ssl_context = ssl_context

    def process_request(self, request, client_address):
        threading.Thread(
            target=self._serve_connection,
            args=(request, client_address),
            daemon=True,
        ).start()

    def _serve_connection(self, request, client_address):
        try:
            if self.ssl_context is not None:
                request.settimeout(10)
                request = self.ssl_context.wrap_socket(request, server_side=True)
            request.settimeout(120)
            self.finish_request(request, client_address)
        except (ssl.SSLError, TimeoutError, ConnectionError):
            pass
        except Exception:
            self.handle_error(request, client_address)
        finally:
            try:
                self.shutdown_request(request)
            except Exception:
                pass


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--upstream", required=True)
    parser.add_argument("--html", required=True)
    parser.add_argument("--data", required=True)
    parser.add_argument("--faucet", default="")
    parser.add_argument("--usdae", default="")
    parser.add_argument("--tls-cert", default="")
    parser.add_argument("--tls-key", default="")
    args = parser.parse_args()
    html_path = Path(args.html)
    data_path = Path(args.data)
    account = None
    claims_path = data_path / "faucet-claims.json"
    faucet_address = ""
    token = args.usdae.strip()
    if token and (not token.startswith("0x") or len(token) != 42):
        raise SystemExit("USDae address must be a 42-character 0x address.")
    if args.faucet:
        faucet = json.loads(Path(args.faucet).read_text(encoding="utf-8"))
        account = Account.from_key(faucet["privateKey"])
        faucet_address = faucet["address"]
    explorer = Explorer(
        args.upstream,
        data_path / "explorer.sqlite",
        html_path.resolve().parents[1],
        faucet_address,
        token,
    )

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *log_args) -> None:
            return

        def _cors(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "content-type")

        def _write(self, status: int, payload: bytes, content_type: str) -> None:
            self.send_response(status)
            self._cors()
            self.send_header("Content-Type", content_type)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:
            path = self.path.split("?", 1)[0]
            if path == "/api/explorer" or path.startswith("/api/explorer/"):
                self._explorer()
                return
            if path in ("/favicon.png", "/favicon.ico"):
                icon = html_path.with_name("favicon.png")
                self._write(200, icon.read_bytes(), "image/png")
                return
            if path == "/explorer.js":
                script = html_path.with_name("explorer.js")
                self._write(200, script.read_bytes(), "text/javascript; charset=utf-8")
                return
            if account is not None and path == "/faucet/challenge":
                challenge_id, _answer = new_challenge()
                payload = json.dumps({"id": challenge_id}).encode()
                self._write(200, payload, "application/json")
                return
            if account is not None and path == "/faucet/challenge.svg":
                query = self.path.split("?", 1)[1] if "?" in self.path else ""
                challenge_id = ""
                for part in query.split("&"):
                    if part.startswith("id="):
                        challenge_id = urllib.request.unquote(part[3:])
                item = _challenges.get(challenge_id)
                if item is None:
                    self.send_error(404)
                    return
                self._write(200, captcha_svg(item["answer"]), "image/svg+xml")
                return
            if path not in ("/", "/index.html"):
                self.send_error(404)
                return
            self._write(200, html_path.read_bytes(), "text/html; charset=utf-8")

        def _explorer(self) -> None:
            parsed = urllib.parse.urlsplit(self.path)
            parts = [part for part in parsed.path.split("/") if part][2:]
            query = urllib.parse.parse_qs(parsed.query)
            try:
                payload = json.dumps(explorer.handle(parts, query)).encode()
                self._write(200, payload, "application/json")
            except NotFound:
                self._write(404, json.dumps({"error": "not_found"}).encode(), "application/json")
            except Exception:
                self._write(502, json.dumps({"error": "node_down"}).encode(), "application/json")

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            path = self.path.split("?", 1)[0]
            if path == "/faucet":
                if account is None:
                    self._write(404, json.dumps({"error": "not_found"}).encode(), "application/json")
                    return
                self._faucet(body)
                return
            self._proxy(body)

        def _faucet(self, body: bytes) -> None:
            try:
                request = json.loads(body.decode() or "{}")
                if str(request.get("website", "")).strip():
                    raise ValueError("claim_rejected")
                address = str(request.get("address", "")).strip()
                tx_hash, token_hash, remaining = claim(
                    args.upstream,
                    account,
                    claims_path,
                    address,
                    str(request.get("challengeId", "")).strip(),
                    str(request.get("answer", "")),
                    token,
                )
            except (ValueError, RuntimeError) as error:
                payload = json.dumps({"error": str(error)}).encode()
                self._write(400, payload, "application/json")
                return
            except Exception:
                payload = json.dumps({"error": "node_down"}).encode()
                self._write(502, payload, "application/json")
                return
            payload = json.dumps({
                "txHash": tx_hash,
                "tokenTxHash": token_hash,
                "amount": "1",
                "tokenAmount": "1" if token else "0",
                "remaining": remaining,
            }).encode()
            self._write(200, payload, "application/json")

        def _proxy(self, body: bytes) -> None:
            reserved = _screen_submissions(args.upstream, explorer, body)
            if isinstance(reserved, bytes):
                self._write(200, reserved, "application/json")
                return
            request = urllib.request.Request(
                args.upstream,
                data=body,
                headers={"Content-Type": self.headers.get("Content-Type", "application/json")},
                method="POST",
            )
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    payload = response.read()
                    status = response.status
                    content_type = response.headers.get("Content-Type", "application/json")
            except urllib.error.HTTPError as error:
                payload = error.read()
                status = error.code
                content_type = error.headers.get("Content-Type", "application/json")
            except Exception as error:
                message = str(error).replace('"', "'")
                payload = f'{{"jsonrpc":"2.0","error":{{"code":-32000,"message":"{message}"}},"id":null}}'.encode()
                status = 502
                content_type = "application/json"
            if reserved and _submission_failed(payload):
                for names, symbols in reserved:
                    release_labels(names, symbols)
            self._write(status, payload, content_type)

    if bool(args.tls_cert) != bool(args.tls_key):
        raise SystemExit("HTTPS needs both --tls-cert and --tls-key.")
    context = None
    scheme = "http"
    if args.tls_cert:
        require_ecdsa_key(Path(args.tls_key))
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(certfile=args.tls_cert, keyfile=args.tls_key)
        scheme = "https"
    server = GatewayServer((args.host, args.port), Handler, context)
    print(f"Aegis explorer and RPC listening on {scheme}://{args.host}:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
