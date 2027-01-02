# Aegis

[中文](README.md) · [English](README.en.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [العربية](README.ar.md)

Aegis는 이더리움과 호환되는 퍼블릭 체인입니다. 네이티브 토큰은 AEG이며 소수점은 18자리입니다. 계정과 서명은 secp256k1을 사용하고, 실행 환경은 EVM이며, 합의는 QBFT입니다.

이 저장소에는 프라이버시 풀 컨트랙트, 프라이버시 증명, Besu 검증 플러그인, 웹사이트 설명, 배포 스크립트가 들어 있습니다. 지갑은 다른 저장소에 있습니다: <https://github.com/simonaeg/aegis>.

공개 문서: <https://www.aegscan.com/docs/>

## 프라이버시 기능

프라이빗 전송이 이 프로젝트의 중심입니다. 공개 AEG를 프라이버시 풀에 예치한 뒤, 금액을 지정해 상대의 프라이버시 주소 또는 공개 주소로 보낼 수 있습니다. 받는 쪽이 프라이버시 주소이면 수신 주소와 금액이 공개 잔액으로 나타나지 않습니다. 남은 금액은 거스름돈으로 보내는 사람의 프라이버시 잔액에 돌아갑니다.

증명은 사용자 자신의 기기에서 생성됩니다. 노드의 프라이버시 플러그인이 증명, 서명, 커밋먼트 트리 갱신을 확인합니다. 프라이버시 풀 컨트랙트는 외부 소유 계정의 직접 호출만 받고, 사용 완료 기록을 남기며, 증명에 적힌 공개 금액을 이동합니다.

| 네트워크 | Chain ID | 프라이버시 풀 |
| --- | --- | --- |
| 메인넷 | 200025 | `0x2206632CE9899B9D85deDf4fD08033E0a7F6fD99` |
| 테스트넷 | 2000251 | `0x375A96D51BA7e96628fF052c0b14a207806F93cd` |

두 체인의 프라이버시 잔액은 분리되어 있으며 서로 사용할 수 없습니다.

관련 코드:

- `contracts/AegisShieldPool.sol`: 프라이버시 풀 컨트랙트.
- `shielded/`: 증명, 스캔, 금액 전송, 거스름돈.
- `shielded/plugin/`: Besu 트랜잭션 검증 플러그인.
- `shielded-wasm/`: 지갑이 사용하는 WebAssembly 인터페이스.
- `www-site/`: 웹사이트와 설명 문서.

증명을 로컬에서 확인하기:

```bash
cd shielded
cargo test
```

지갑 사용 절차는 <https://www.aegscan.com/docs/#privacy>를 보세요.

## 네트워크

| | 메인넷 | 테스트넷 |
| --- | --- | --- |
| RPC | <https://rpc.aegscan.com> | <https://rpc-testnet.aegscan.com> |
| 익스플로러 | <https://aegscan.com> | <https://testnet.aegscan.com> |
| 수도꼭지 | 없음 | <https://faucet.aegscan.com> |

웹사이트와 지갑 다운로드: <https://www.aegscan.com>

## 참여

1. 공개 문서를 읽으세요: <https://www.aegscan.com/docs/>.
2. 이 저장소를 클론합니다:

   ```bash
   git clone https://github.com/simonaeg/AEG.git
   ```

3. 지갑 문제는 지갑 저장소를 클론합니다:

   ```bash
   git clone https://github.com/simonaeg/aegis.git
   ```

4. 해당 저장소에 [Issue](https://github.com/simonaeg/AEG/issues)를 열고, 증상과 네트워크와 트랜잭션 해시를 적어 주세요.
5. 코드를 바꾸기 전에 저장소를 Fork한 다음 Pull Request를 열어 주세요. 프라이버시 관련 변경에는 `cd shielded && cargo test` 결과를 첨부해 주세요.

개인 키, 니모닉, 노드 데이터, 지갑 비밀번호는 커밋하지 마세요. `data/`는 이미 `.gitignore`에 있습니다.

연락처: <admin@aegscan.com>
