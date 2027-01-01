const LOCALES = ["en", "zh", "ja", "ko", "de", "fr", "ar"];
const RTL = new Set(["ar"]);
const TEXT = {
  en: {
    language: "Language", contactLabel: "Feedback and suggestions", explorer: "Aegis Explorer", home: "Home", blocks: "Blocks", transactions: "Transactions", faucetNav: "Faucet",
    searchPlaceholder: "Search by address, transaction, block, or token symbol", search: "Search", searching: "Searching…",
    networkTestnet: "Testnet", networkMainnet: "Mainnet", latestBlock: "Latest block", chainId: "Chain ID", indexedTxs: "Transactions", baseFee: "Base fee",
    indexing: "Indexing blocks {indexed} / {latest}. Earlier records appear as indexing finishes.", latestBlocks: "Latest blocks", latestTxs: "Latest transactions", viewAll: "View all",
    block: "Block", time: "Time", txn: "Txn", gasUsed: "Gas used", miner: "Validator", hash: "Hash", from: "From", to: "To", value: "Value", status: "Status", method: "Method",
    success: "Success", failed: "Failed", pending: "Pending", nativeTransfer: "AEG transfer", tokenTransfer: "{symbol} transfer", contractCreation: "Contract creation", noBlocks: "No blocks indexed yet.", noTxs: "No transactions yet.",
    pageLabel: "Page {page} of {pages}", prev: "Previous", next: "Next", notFound: "Nothing found.", offline: "Chain data is temporarily unavailable. The page will try again.",
    overview: "Overview", parentHash: "Parent hash", gasLimit: "Gas limit", gasPrice: "Gas price", txFee: "Transaction fee", nonce: "Nonce", input: "Input data", logs: "Logs", noLogs: "No logs.",
    tokenTransfers: "Token transfers", noTransfers: "No token transfers yet.", balance: "Balance", accountType: "Type", contract: "Contract", eoa: "Address", size: "Size", showAll: "Show all",
    approval: "Approval", transferEvent: "Transfer", token: "Token",
    placed: "Placed", filled: "Filled", cancelled: "Cancelled", leverageSet: "Leverage set", buy: "Buy", sell: "Sell",
    market: "Market", side: "Side", tick: "Price tick", qty: "Quantity", orderId: "Order ID", leverage: "Leverage", decodedCall: "Decoded call",
    tokensHeading: "Tokens", nativeKind: "Native coin", contractKind: "Contract token", decimals: "Decimals", totalSupply: "Total supply", owner: "Owner", tokenContract: "Contract", notDeployed: "Not deployed on this chain.", nativeNote: "AEG pays gas and is transferred as the chain's native coin.",
    label_faucet: "Faucet", label_pool: "Pool", label_book: "Order book", label_bridge: "Bridge", label_tokenA: "Token A", label_tokenB: "Token B", label_wrapped: "Wrapped AEG", label_waeg: "WAEG", label_usdae: "USDae", label_router: "Router",
    intro: "Each address can claim at most twice a day, 1 AEG and 1 USDae each time. Enter the code in the image before claiming. RPC: {url}",
    faucetBalance: "Faucet balance", claimHeading: "Claim test coins", claimHint: "Each address can claim at most twice a day, 1 AEG and 1 USDae each time. Enter the code in the image before claiming.",
    addressPlaceholder: "Recipient address starting with 0x", captchaAlt: "Verification code", refreshCaptcha: "New image", captchaPlaceholder: "Verification code", claimButton: "Claim 1 AEG and 1 USDae",
    captchaLoadFailed: "Could not load the verification code.", sending: "Sending…", claimFailed: "Claim failed.", remaining: "You can claim {n} more time(s) today.", noneLeft: "Both claims for today have been used.",
    submitted: "Submitted {amount} AEG and {tokenAmount} USDae. {left} Transaction {hash}",
    captcha_invalid: "This code is no longer valid. Request a new one.", captcha_expired: "This code has expired. Request a new one.", captcha_too_fast: "Read the code before claiming.", captcha_wrong: "The code is incorrect.",
    address_format: "Enter a 42-character address starting with 0x.", address_hex: "The address contains a non-hexadecimal character.", daily_limit: "This address has already claimed twice today. Try again tomorrow.",
    claim_rejected: "Claim rejected.", node_down: "The transfer was not sent. Make sure the node is running.", node_rejected: "The node rejected the transaction."
  },
  zh: {
    language: "语言", contactLabel: "反馈与建议", explorer: "Aegis 浏览器", home: "首页", blocks: "区块", transactions: "交易", faucetNav: "水龙头",
    searchPlaceholder: "搜索地址、交易哈希、区块或代币符号", search: "搜索", searching: "正在搜索…",
    networkTestnet: "测试网", networkMainnet: "主网", latestBlock: "最新区块", chainId: "链 ID", indexedTxs: "交易数", baseFee: "基础费用",
    indexing: "正在索引区块 {indexed} / {latest}。索引完成后会显示更早的记录。", latestBlocks: "最新区块", latestTxs: "最新交易", viewAll: "查看全部",
    block: "区块", time: "时间", txn: "交易数", gasUsed: "Gas 用量", miner: "验证者", hash: "哈希", from: "发送方", to: "接收方", value: "金额", status: "状态", method: "方法",
    success: "成功", failed: "失败", pending: "待确认", nativeTransfer: "AEG 转账", tokenTransfer: "{symbol} 转账", contractCreation: "创建合约", noBlocks: "还没有索引到区块。", noTxs: "还没有交易。",
    pageLabel: "第 {page} / {pages} 页", prev: "上一页", next: "下一页", notFound: "没有找到。", offline: "暂时没有取到链上数据，页面会自动再试。",
    overview: "概览", parentHash: "父区块哈希", gasLimit: "Gas 上限", gasPrice: "Gas 价格", txFee: "交易费", nonce: "序号", input: "输入数据", logs: "日志", noLogs: "没有日志。",
    tokenTransfers: "代币转账", noTransfers: "还没有代币转账。", balance: "余额", accountType: "类型", contract: "合约", eoa: "普通地址", size: "大小", showAll: "展开",
    approval: "授权", transferEvent: "转账", token: "代币",
    placed: "挂单", filled: "成交", cancelled: "撤单", leverageSet: "设置杠杆", buy: "买入", sell: "卖出",
    market: "市场", side: "方向", tick: "价格档位", qty: "数量", orderId: "订单号", leverage: "杠杆", decodedCall: "解码调用",
    tokensHeading: "代币", nativeKind: "原生代币", contractKind: "合约代币", decimals: "小数位", totalSupply: "总供应量", owner: "所有者", tokenContract: "合约", notDeployed: "这条链上还没有部署。", nativeNote: "AEG 用来支付 gas，并作为这条链的原生币转账。",
    label_faucet: "水龙头", label_pool: "资金池", label_book: "订单簿", label_bridge: "跨链桥", label_tokenA: "代币 A", label_tokenB: "代币 B", label_wrapped: "封装 AEG", label_waeg: "封装 AEG", label_usdae: "USDae", label_router: "路由",
    intro: "每个地址每天最多领取 2 次，每次 1 AEG 和 1 USDae。填写图中的验证码后再领取。RPC：{url}",
    faucetBalance: "水龙头余额", claimHeading: "领取测试币", claimHint: "每个地址每天最多领取 2 次，每次 1 AEG 和 1 USDae。填写图中的验证码后再领取。",
    addressPlaceholder: "接收地址，0x 开头", captchaAlt: "验证码", refreshCaptcha: "换一张", captchaPlaceholder: "验证码", claimButton: "领取 1 AEG 和 1 USDae",
    captchaLoadFailed: "验证码加载失败", sending: "正在转账…", claimFailed: "领取失败", remaining: "今天还可以领取 {n} 次。", noneLeft: "今天的 2 次已经用完。",
    submitted: "已提交 {amount} AEG 和 {tokenAmount} USDae。{left}交易 {hash}",
    captcha_invalid: "验证码已失效，请换一张", captcha_expired: "验证码已过期，请换一张", captcha_too_fast: "请看清验证码后再领取", captcha_wrong: "验证码不正确",
    address_format: "请输入 0x 开头的 42 位地址", address_hex: "地址里含有非十六进制字符", daily_limit: "这个地址今天已经领取 2 次，请明天再来",
    claim_rejected: "领取被拒绝", node_down: "转账没有发出，请确认节点正在运行", node_rejected: "节点拒绝了交易"
  },
  ja: {
    language: "言語", contactLabel: "ご意見・ご提案", explorer: "Aegis エクスプローラー", home: "ホーム", blocks: "ブロック", transactions: "トランザクション", faucetNav: "フォーセット",
    searchPlaceholder: "アドレス、トランザクション、ブロック、トークン記号を検索", search: "検索", searching: "検索しています…",
    networkTestnet: "テストネット", networkMainnet: "メインネット", latestBlock: "最新ブロック", chainId: "チェーン ID", indexedTxs: "トランザクション数", baseFee: "基本手数料",
    indexing: "ブロック {indexed} / {latest} を索引しています。完了すると過去の記録も表示されます。", latestBlocks: "最新ブロック", latestTxs: "最新トランザクション", viewAll: "すべて表示",
    block: "ブロック", time: "時刻", txn: "取引数", gasUsed: "Gas 使用量", miner: "バリデータ", hash: "ハッシュ", from: "送信元", to: "送信先", value: "金額", status: "状態", method: "メソッド",
    success: "成功", failed: "失敗", pending: "保留", nativeTransfer: "AEG 送金", tokenTransfer: "{symbol} 転送", contractCreation: "コントラクト作成", noBlocks: "まだブロックが索引されていません。", noTxs: "トランザクションはまだありません。",
    pageLabel: "{page} / {pages} ページ", prev: "前へ", next: "次へ", notFound: "見つかりません。", offline: "チェーンデータを一時的に取得できません。ページは自動的に再試行します。",
    overview: "概要", parentHash: "親ブロックハッシュ", gasLimit: "Gas 上限", gasPrice: "Gas 価格", txFee: "トランザクション手数料", nonce: "ナンス", input: "入力データ", logs: "ログ", noLogs: "ログはありません。",
    tokenTransfers: "トークン転送", noTransfers: "トークン転送はまだありません。", balance: "残高", accountType: "種類", contract: "コントラクト", eoa: "アドレス", size: "サイズ", showAll: "すべて表示",
    approval: "承認", transferEvent: "転送", token: "トークン",
    tokensHeading: "トークン", nativeKind: "ネイティブコイン", contractKind: "コントラクトトークン", decimals: "小数桁", totalSupply: "総供給量", owner: "所有者", tokenContract: "コントラクト", notDeployed: "このチェーンにはまだデプロイされていません。", nativeNote: "AEG はガスの支払いに使い、チェーンのネイティブコインとして送金します。",
    label_faucet: "フォーセット", label_pool: "プール", label_book: "オーダーブック", label_bridge: "ブリッジ", label_tokenA: "トークン A", label_tokenB: "トークン B", label_wrapped: "ラップド AEG", label_waeg: "ラップド AEG", label_usdae: "USDae", label_router: "ルーター",
    intro: "各アドレスは 1 日 2 回まで、1 回につき 1 AEG と 1 USDae を受け取れます。画像の確認コードを入力してから受け取ってください。RPC: {url}",
    faucetBalance: "フォーセット残高", claimHeading: "テストコインを受け取る", claimHint: "各アドレスは 1 日 2 回まで、1 回につき 1 AEG と 1 USDae を受け取れます。画像の確認コードを入力してから受け取ってください。",
    addressPlaceholder: "受取アドレス（0x で始まる）", captchaAlt: "確認コード", refreshCaptcha: "別の画像", captchaPlaceholder: "確認コード", claimButton: "1 AEG と 1 USDae を受け取る",
    captchaLoadFailed: "確認コードを読み込めませんでした。", sending: "送信しています…", claimFailed: "受け取りに失敗しました。", remaining: "本日あと {n} 回受け取れます。", noneLeft: "本日の 2 回はすでに使い切りました。",
    submitted: "{amount} AEG と {tokenAmount} USDae を送信しました。{left}トランザクション {hash}",
    captcha_invalid: "この確認コードは無効です。別の画像を取得してください。", captcha_expired: "確認コードの期限が切れました。別の画像を取得してください。", captcha_too_fast: "確認コードを読んでから受け取ってください。", captcha_wrong: "確認コードが正しくありません。",
    address_format: "0x で始まる 42 文字のアドレスを入力してください。", address_hex: "アドレスに 16 進数以外の文字が含まれています。", daily_limit: "このアドレスは本日すでに 2 回受け取っています。明日再度お試しください。",
    claim_rejected: "受け取りは拒否されました。", node_down: "送金は送信されませんでした。ノードが起動していることを確認してください。", node_rejected: "ノードがトランザクションを拒否しました。"
  },
  ko: {
    language: "언어", contactLabel: "의견 및 제안", explorer: "Aegis 탐색기", home: "홈", blocks: "블록", transactions: "트랜잭션", faucetNav: "파우셋",
    searchPlaceholder: "주소, 트랜잭션, 블록 또는 토큰 기호 검색", search: "검색", searching: "검색 중…",
    networkTestnet: "테스트넷", networkMainnet: "메인넷", latestBlock: "최신 블록", chainId: "체인 ID", indexedTxs: "트랜잭션 수", baseFee: "기본 수수료",
    indexing: "블록 {indexed} / {latest} 색인 중입니다. 색인이 끝나면 이전 기록이 나타납니다.", latestBlocks: "최신 블록", latestTxs: "최신 트랜잭션", viewAll: "전체 보기",
    block: "블록", time: "시간", txn: "거래 수", gasUsed: "가스 사용량", miner: "검증자", hash: "해시", from: "보낸 주소", to: "받는 주소", value: "금액", status: "상태", method: "메서드",
    success: "성공", failed: "실패", pending: "대기", nativeTransfer: "AEG 전송", tokenTransfer: "{symbol} 전송", contractCreation: "컨트랙트 생성", noBlocks: "아직 색인된 블록이 없습니다.", noTxs: "트랜잭션이 아직 없습니다.",
    pageLabel: "{page} / {pages} 페이지", prev: "이전", next: "다음", notFound: "찾을 수 없습니다.", offline: "체인 데이터를 잠시 가져오지 못했습니다. 페이지가 자동으로 다시 시도합니다.",
    overview: "개요", parentHash: "부모 블록 해시", gasLimit: "가스 한도", gasPrice: "가스 가격", txFee: "트랜잭션 수수료", nonce: "논스", input: "입력 데이터", logs: "로그", noLogs: "로그가 없습니다.",
    tokenTransfers: "토큰 전송", noTransfers: "토큰 전송이 아직 없습니다.", balance: "잔액", accountType: "유형", contract: "컨트랙트", eoa: "주소", size: "크기", showAll: "모두 보기",
    approval: "승인", transferEvent: "전송", token: "토큰",
    tokensHeading: "토큰", nativeKind: "네이티브 코인", contractKind: "컨트랙트 토큰", decimals: "소수 자릿수", totalSupply: "총발행량", owner: "소유자", tokenContract: "컨트랙트", notDeployed: "이 체인에는 아직 배포되지 않았습니다.", nativeNote: "AEG는 가스 결제에 쓰이며 이 체인의 네이티브 코인으로 전송됩니다.",
    label_faucet: "파우셋", label_pool: "풀", label_book: "오더북", label_bridge: "브리지", label_tokenA: "토큰 A", label_tokenB: "토큰 B", label_wrapped: "랩드 AEG", label_waeg: "랩드 AEG", label_usdae: "USDae", label_router: "라우터",
    intro: "주소당 하루에 최대 2회, 회당 1 AEG와 1 USDae를 받을 수 있습니다. 그림의 확인 코드를 입력한 뒤 받으세요. RPC: {url}",
    faucetBalance: "파우셋 잔액", claimHeading: "테스트 코인 받기", claimHint: "주소당 하루에 최대 2회, 회당 1 AEG와 1 USDae를 받을 수 있습니다. 그림의 확인 코드를 입력한 뒤 받으세요.",
    addressPlaceholder: "받는 주소, 0x로 시작", captchaAlt: "확인 코드", refreshCaptcha: "새 이미지", captchaPlaceholder: "확인 코드", claimButton: "1 AEG와 1 USDae 받기",
    captchaLoadFailed: "확인 코드를 불러오지 못했습니다.", sending: "전송 중…", claimFailed: "받기에 실패했습니다.", remaining: "오늘 {n}회 더 받을 수 있습니다.", noneLeft: "오늘의 2회를 모두 사용했습니다.",
    submitted: "{amount} AEG와 {tokenAmount} USDae를 제출했습니다. {left} 트랜잭션 {hash}",
    captcha_invalid: "이 확인 코드는 더 이상 유효하지 않습니다. 새 코드를 받으세요.", captcha_expired: "확인 코드가 만료되었습니다. 새 코드를 받으세요.", captcha_too_fast: "확인 코드를 읽은 뒤 받으세요.", captcha_wrong: "확인 코드가 올바르지 않습니다.",
    address_format: "0x로 시작하는 42자 주소를 입력하세요.", address_hex: "주소에 16진수가 아닌 문자가 있습니다.", daily_limit: "이 주소는 오늘 이미 2회 받았습니다. 내일 다시 시도하세요.",
    claim_rejected: "받기가 거부되었습니다.", node_down: "전송이 보내지지 않았습니다. 노드가 실행 중인지 확인하세요.", node_rejected: "노드가 트랜잭션을 거부했습니다."
  },
  de: {
    language: "Sprache", contactLabel: "Feedback und Vorschläge", explorer: "Aegis Explorer", home: "Start", blocks: "Blöcke", transactions: "Transaktionen", faucetNav: "Faucet",
    searchPlaceholder: "Adresse, Transaktion, Block oder Token-Symbol suchen", search: "Suchen", searching: "Suche…",
    networkTestnet: "Testnetz", networkMainnet: "Hauptnetz", latestBlock: "Neuester Block", chainId: "Chain-ID", indexedTxs: "Transaktionen", baseFee: "Basisgebühr",
    indexing: "Blöcke {indexed} / {latest} werden indexiert. Ältere Einträge erscheinen danach.", latestBlocks: "Neueste Blöcke", latestTxs: "Neueste Transaktionen", viewAll: "Alle anzeigen",
    block: "Block", time: "Zeit", txn: "Tx", gasUsed: "Gas verbraucht", miner: "Validator", hash: "Hash", from: "Von", to: "An", value: "Wert", status: "Status", method: "Methode",
    success: "Erfolg", failed: "Fehlgeschlagen", pending: "Ausstehend", nativeTransfer: "AEG-Überweisung", tokenTransfer: "{symbol}-Transfer", contractCreation: "Vertragserstellung", noBlocks: "Noch keine Blöcke indexiert.", noTxs: "Noch keine Transaktionen.",
    pageLabel: "Seite {page} von {pages}", prev: "Zurück", next: "Weiter", notFound: "Nichts gefunden.", offline: "Die Kettendaten sind vorübergehend nicht verfügbar. Die Seite versucht es erneut.",
    overview: "Übersicht", parentHash: "Eltern-Hash", gasLimit: "Gas-Limit", gasPrice: "Gaspreis", txFee: "Transaktionsgebühr", nonce: "Nonce", input: "Eingabedaten", logs: "Logs", noLogs: "Keine Logs.",
    tokenTransfers: "Token-Transfers", noTransfers: "Noch keine Token-Transfers.", balance: "Guthaben", accountType: "Typ", contract: "Vertrag", eoa: "Adresse", size: "Größe", showAll: "Alles anzeigen",
    approval: "Genehmigung", transferEvent: "Transfer", token: "Token",
    tokensHeading: "Tokens", nativeKind: "Native Münze", contractKind: "Contract-Token", decimals: "Dezimalstellen", totalSupply: "Gesamtmenge", owner: "Inhaber", tokenContract: "Contract", notDeployed: "Auf dieser Chain noch nicht bereitgestellt.", nativeNote: "AEG bezahlt Gas und wird als native Münze dieser Chain übertragen.",
    label_faucet: "Faucet", label_pool: "Pool", label_book: "Orderbuch", label_bridge: "Brücke", label_tokenA: "Token A", label_tokenB: "Token B", label_wrapped: "Wrapped AEG", label_waeg: "WAEG", label_usdae: "USDae", label_router: "Router",
    intro: "Jede Adresse kann höchstens zweimal am Tag je 1 AEG und 1 USDae abholen. Geben Sie den Code aus dem Bild ein. RPC: {url}",
    faucetBalance: "Faucet-Guthaben", claimHeading: "Testmünzen abholen", claimHint: "Jede Adresse kann höchstens zweimal am Tag je 1 AEG und 1 USDae abholen. Geben Sie den Code aus dem Bild ein.",
    addressPlaceholder: "Empfängeradresse, beginnt mit 0x", captchaAlt: "Prüfcode", refreshCaptcha: "Neues Bild", captchaPlaceholder: "Prüfcode", claimButton: "1 AEG und 1 USDae abholen",
    captchaLoadFailed: "Der Prüfcode konnte nicht geladen werden.", sending: "Wird gesendet…", claimFailed: "Abholung fehlgeschlagen.", remaining: "Sie können heute noch {n} Mal abholen.", noneLeft: "Beide Abholungen für heute sind aufgebraucht.",
    submitted: "{amount} AEG und {tokenAmount} USDae übermittelt. {left} Transaktion {hash}",
    captcha_invalid: "Dieser Code ist nicht mehr gültig. Fordern Sie einen neuen an.", captcha_expired: "Dieser Code ist abgelaufen. Fordern Sie einen neuen an.", captcha_too_fast: "Lesen Sie den Code, bevor Sie abholen.", captcha_wrong: "Der Code ist falsch.",
    address_format: "Geben Sie eine 42-stellige Adresse ein, die mit 0x beginnt.", address_hex: "Die Adresse enthält ein Zeichen, das keine Hexadezimalziffer ist.", daily_limit: "Diese Adresse hat heute bereits zweimal abgeholt. Versuchen Sie es morgen erneut.",
    claim_rejected: "Abholung abgelehnt.", node_down: "Die Überweisung wurde nicht gesendet. Stellen Sie sicher, dass der Knoten läuft.", node_rejected: "Der Knoten hat die Transaktion abgelehnt."
  },
  fr: {
    language: "Langue", contactLabel: "Commentaires et suggestions", explorer: "Explorateur Aegis", home: "Accueil", blocks: "Blocs", transactions: "Transactions", faucetNav: "Faucet",
    searchPlaceholder: "Rechercher une adresse, une transaction, un bloc ou un symbole", search: "Rechercher", searching: "Recherche…",
    networkTestnet: "Testnet", networkMainnet: "Réseau principal", latestBlock: "Dernier bloc", chainId: "ID de chaîne", indexedTxs: "Transactions", baseFee: "Frais de base",
    indexing: "Indexation des blocs {indexed} / {latest}. Les enregistrements plus anciens apparaissent ensuite.", latestBlocks: "Derniers blocs", latestTxs: "Dernières transactions", viewAll: "Tout voir",
    block: "Bloc", time: "Heure", txn: "Tx", gasUsed: "Gaz utilisé", miner: "Validateur", hash: "Hachage", from: "De", to: "À", value: "Valeur", status: "État", method: "Méthode",
    success: "Réussite", failed: "Échec", pending: "En attente", nativeTransfer: "Transfert AEG", tokenTransfer: "Transfert {symbol}", contractCreation: "Création de contrat", noBlocks: "Aucun bloc indexé pour le moment.", noTxs: "Aucune transaction pour le moment.",
    pageLabel: "Page {page} sur {pages}", prev: "Précédent", next: "Suivant", notFound: "Aucun résultat.", offline: "Les données de la chaîne sont momentanément indisponibles. La page réessayera.",
    overview: "Aperçu", parentHash: "Hachage parent", gasLimit: "Limite de gaz", gasPrice: "Prix du gaz", txFee: "Frais de transaction", nonce: "Nonce", input: "Données d’entrée", logs: "Journaux", noLogs: "Aucun journal.",
    tokenTransfers: "Transferts de jetons", noTransfers: "Aucun transfert de jeton pour le moment.", balance: "Solde", accountType: "Type", contract: "Contrat", eoa: "Adresse", size: "Taille", showAll: "Tout afficher",
    approval: "Approbation", transferEvent: "Transfert", token: "Jeton",
    tokensHeading: "Jetons", nativeKind: "Pièce native", contractKind: "Jeton de contrat", decimals: "Décimales", totalSupply: "Offre totale", owner: "Propriétaire", tokenContract: "Contrat", notDeployed: "Pas encore déployé sur cette chaîne.", nativeNote: "AEG paie le gaz et se transfère comme pièce native de la chaîne.",
    label_faucet: "Faucet", label_pool: "Pool", label_book: "Carnet d’ordres", label_bridge: "Pont", label_tokenA: "Jeton A", label_tokenB: "Jeton B", label_wrapped: "AEG encapsulé", label_waeg: "AEG encapsulé", label_usdae: "USDae", label_router: "Routeur",
    intro: "Chaque adresse peut recevoir au plus 2 fois par jour, 1 AEG et 1 USDae à chaque fois. Saisissez le code de l’image avant de recevoir. RPC : {url}",
    faucetBalance: "Solde du faucet", claimHeading: "Recevoir des pièces de test", claimHint: "Chaque adresse peut recevoir au plus 2 fois par jour, 1 AEG et 1 USDae à chaque fois. Saisissez le code de l’image avant de recevoir.",
    addressPlaceholder: "Adresse de réception commençant par 0x", captchaAlt: "Code de vérification", refreshCaptcha: "Autre image", captchaPlaceholder: "Code de vérification", claimButton: "Recevoir 1 AEG et 1 USDae",
    captchaLoadFailed: "Impossible de charger le code de vérification.", sending: "Envoi…", claimFailed: "Réception échouée.", remaining: "Vous pouvez encore recevoir {n} fois aujourd’hui.", noneLeft: "Les 2 réceptions du jour sont déjà utilisées.",
    submitted: "{amount} AEG et {tokenAmount} USDae envoyés. {left} Transaction {hash}",
    captcha_invalid: "Ce code n’est plus valable. Demandez-en un nouveau.", captcha_expired: "Ce code a expiré. Demandez-en un nouveau.", captcha_too_fast: "Lisez le code avant de recevoir.", captcha_wrong: "Le code est incorrect.",
    address_format: "Saisissez une adresse de 42 caractères commençant par 0x.", address_hex: "L’adresse contient un caractère qui n’est pas hexadécimal.", daily_limit: "Cette adresse a déjà reçu deux fois aujourd’hui. Réessayez demain.",
    claim_rejected: "Réception refusée.", node_down: "Le transfert n’a pas été envoyé. Vérifiez que le nœud est en cours d’exécution.", node_rejected: "Le nœud a refusé la transaction."
  },
  ar: {
    language: "اللغة", contactLabel: "الملاحظات والاقتراحات", explorer: "مستكشف Aegis", home: "الرئيسية", blocks: "الكتل", transactions: "المعاملات", faucetNav: "الصنبور",
    searchPlaceholder: "ابحث بالعنوان أو المعاملة أو الكتلة أو رمز التوكن", search: "بحث", searching: "جارٍ البحث…",
    networkTestnet: "شبكة تجريبية", networkMainnet: "الشبكة الرئيسية", latestBlock: "أحدث كتلة", chainId: "معرّف السلسلة", indexedTxs: "المعاملات", baseFee: "الرسوم الأساسية",
    indexing: "تجري فهرسة الكتل {indexed} / {latest}. تظهر السجلات الأقدم بعد اكتمال الفهرسة.", latestBlocks: "أحدث الكتل", latestTxs: "أحدث المعاملات", viewAll: "عرض الكل",
    block: "الكتلة", time: "الوقت", txn: "المعاملات", gasUsed: "الغاز المستخدم", miner: "المدقق", hash: "التجزئة", from: "من", to: "إلى", value: "القيمة", status: "الحالة", method: "الأسلوب",
    success: "نجاح", failed: "فشل", pending: "قيد الانتظار", nativeTransfer: "تحويل AEG", tokenTransfer: "تحويل {symbol}", contractCreation: "إنشاء عقد", noBlocks: "لم تُفهرس أي كتلة بعد.", noTxs: "لا توجد معاملات بعد.",
    pageLabel: "صفحة {page} من {pages}", prev: "السابق", next: "التالي", notFound: "لا توجد نتيجة.", offline: "بيانات السلسلة غير متاحة مؤقتاً. ستعيد الصفحة المحاولة.",
    overview: "نظرة عامة", parentHash: "تجزئة الكتلة الأم", gasLimit: "حد الغاز", gasPrice: "سعر الغاز", txFee: "رسوم المعاملة", nonce: "الرقم التسلسلي", input: "بيانات الإدخال", logs: "السجلات", noLogs: "لا توجد سجلات.",
    tokenTransfers: "تحويلات الرموز", noTransfers: "لا توجد تحويلات رموز بعد.", balance: "الرصيد", accountType: "النوع", contract: "عقد", eoa: "عنوان", size: "الحجم", showAll: "عرض الكل",
    approval: "تفويض", transferEvent: "تحويل", token: "الرمز",
    tokensHeading: "الرموز", nativeKind: "عملة أصلية", contractKind: "رمز عقد", decimals: "الخانات العشرية", totalSupply: "المعروض الكلي", owner: "المالك", tokenContract: "العقد", notDeployed: "لم يُنشر على هذه السلسلة بعد.", nativeNote: "يُستخدم AEG لدفع الغاز ويُحوَّل كعملة أصلية لهذه السلسلة.",
    label_faucet: "الصنبور", label_pool: "مجمع السيولة", label_book: "دفتر الأوامر", label_bridge: "الجسر", label_tokenA: "الرمز A", label_tokenB: "الرمز B", label_wrapped: "AEG المغلف", label_waeg: "AEG المغلف", label_usdae: "USDae", label_router: "الموجّه",
    intro: "يمكن لكل عنوان الاستلام مرتين في اليوم كحد أقصى، و1 AEG و1 USDae في كل مرة. أدخل الرمز الظاهر في الصورة قبل الاستلام. RPC: {url}",
    faucetBalance: "رصيد الصنبور", claimHeading: "استلام عملات التجربة", claimHint: "يمكن لكل عنوان الاستلام مرتين في اليوم كحد أقصى، و1 AEG و1 USDae في كل مرة. أدخل الرمز الظاهر في الصورة قبل الاستلام.",
    addressPlaceholder: "عنوان المستلم ويبدأ بـ 0x", captchaAlt: "رمز التحقق", refreshCaptcha: "صورة أخرى", captchaPlaceholder: "رمز التحقق", claimButton: "استلام 1 AEG و1 USDae",
    captchaLoadFailed: "تعذر تحميل رمز التحقق.", sending: "جارٍ الإرسال…", claimFailed: "فشل الاستلام.", remaining: "يمكنك الاستلام {n} مرة أخرى اليوم.", noneLeft: "تم استخدام عمليتي الاستلام لليوم.",
    submitted: "تم إرسال {amount} AEG و{tokenAmount} USDae. {left} المعاملة {hash}",
    captcha_invalid: "لم يعد هذا الرمز صالحًا. اطلب رمزًا جديدًا.", captcha_expired: "انتهت صلاحية هذا الرمز. اطلب رمزًا جديدًا.", captcha_too_fast: "اقرأ الرمز قبل الاستلام.", captcha_wrong: "الرمز غير صحيح.",
    address_format: "أدخل عنوانًا من 42 حرفًا يبدأ بـ 0x.", address_hex: "يحتوي العنوان على حرف ليس سداسيًا عشريًا.", daily_limit: "استلم هذا العنوان مرتين اليوم بالفعل. حاول مرة أخرى غدًا.",
    claim_rejected: "تم رفض الاستلام.", node_down: "لم يُرسل التحويل. تأكد من أن العقدة تعمل.", node_rejected: "رفضت العقدة المعاملة."
  }
};

let lang = "en";
let meta = null;
let renderToken = 0;
let challengeId = "";
let faucetNote = null;

function t(key, vars) {
  const pack = TEXT[lang] || TEXT.en;
  let value = pack[key] || TEXT.en[key] || key;
  if (vars) {
    Object.keys(vars).forEach((name) => {
      value = value.split("{" + name + "}").join(String(vars[name]));
    });
  }
  return value;
}

function locale() {
  return lang === "zh" ? "zh-CN" : lang;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function formatUnits(wei, decimals, symbol) {
  const places = Number.isFinite(Number(decimals)) ? Math.max(0, Math.trunc(Number(decimals))) : 18;
  const raw = String(wei || "0").replace(/^-/, "");
  const negative = String(wei || "").startsWith("-");
  const whole = places === 0 ? (raw || "0") : raw.length > places ? raw.slice(0, -places) : "0";
  const fracFull = places === 0 ? "" : (raw.length > places ? raw.slice(-places) : raw.padStart(places, "0")).replace(/0+$/, "");
  const frac = fracFull.slice(0, 6);
  let grouped;
  try {
    grouped = BigInt(whole).toLocaleString(locale());
  } catch (error) {
    grouped = whole;
  }
  return (negative ? "-" : "") + grouped + (frac ? "." + frac : "") + " " + symbol;
}

function formatAeg(wei) {
  return formatUnits(wei, 18, "AEG");
}

function tokenSymbol(address) {
  if (!address || !meta) return "";
  const key = address.toLowerCase();
  if (meta.usdae && key === meta.usdae.toLowerCase()) return "USDae";
  const label = meta.labels ? meta.labels[key] : "";
  if (label === "usdae") return "USDae";
  if (label === "waeg") return "WAEG";
  return "";
}

function tokenAmount(wei, decimals, symbol) {
  return formatUnits(wei, decimals, symbol || t("token"));
}

function tokenLink(address, symbol) {
  const label = symbol || tokenSymbol(address);
  if (!address) return "—";
  if (!label) return addr(address);
  return `<a class="mono" href="#/token/${address}">${esc(label)}</a>`;
}

function formatGwei(wei) {
  const value = Number(wei || 0);
  if (!Number.isFinite(value)) return esc(wei);
  const gwei = value / 1e9;
  if (gwei >= 0.000001) return gwei.toLocaleString(locale(), { maximumFractionDigits: 6 }) + " Gwei";
  return value.toLocaleString(locale()) + " wei";
}

function formatTime(seconds) {
  return new Date(Number(seconds) * 1000).toLocaleString(locale(), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function num(value) {
  return Number(value || 0).toLocaleString(locale());
}

function methodLabel(name) {
  if (name === "native") return t("nativeTransfer");
  if (name === "create") return t("contractCreation");
  return name || "";
}

function sideLabel(side) {
  return Number(side) === 0 ? t("buy") : t("sell");
}

function orderCallText(call) {
  if (!call) return "";
  if (call.method === "place") {
    return `${methodLabel(call.method)} ${call.market || ""} ${sideLabel(call.side)} ${t("tick")} ${call.tick} ${t("qty")} ${call.qty}`.replace(/\s+/g, " ").trim();
  }
  if (call.method === "cancel") {
    return `${methodLabel(call.method)} ${call.market || ""} #${call.orderId}`;
  }
  if (call.method === "setLeverage") {
    return `${methodLabel(call.method)} ${call.market || ""} ${call.leverage}`;
  }
  return call.method || "";
}

function orderLogCells(log) {
  const decoded = log.decoded || {};
  const market = decoded.marketName || decoded.market || "";
  if (decoded.type === "Placed") {
    return `<tr><td>${addr(log.address)}</td><td>${esc(t("placed"))}</td><td>${addr(decoded.account)}</td><td>${esc(market + " #" + decoded.orderId)}</td><td>${esc(sideLabel(decoded.side) + " · " + t("tick") + " " + decoded.tick + " · " + t("qty") + " " + decoded.qty)}</td></tr>`;
  }
  if (decoded.type === "Filled") {
    return `<tr><td>${addr(log.address)}</td><td>${esc(t("filled"))}</td><td>${esc(market)}</td><td>${esc("#" + decoded.orderId)}</td><td>${esc(t("qty") + " " + decoded.qty)}</td></tr>`;
  }
  if (decoded.type === "Cancelled") {
    return `<tr><td>${addr(log.address)}</td><td>${esc(t("cancelled"))}</td><td>${esc(market)}</td><td>${esc("#" + decoded.orderId)}</td><td>—</td></tr>`;
  }
  if (decoded.type === "LeverageSet") {
    return `<tr><td>${addr(log.address)}</td><td>${esc(t("leverageSet"))}</td><td>${addr(decoded.account)}</td><td>${esc(market)}</td><td>${esc(t("leverage") + " " + decoded.leverage)}</td></tr>`;
  }
  return "";
}

function addr(value, full) {
  if (!value) return esc(t("contractCreation"));
  const labelKey = meta && meta.labels ? meta.labels[value.toLowerCase()] : "";
  const label = labelKey ? ` <span class="tag">${esc(t("label_" + labelKey))}</span>` : "";
  const text = full ? value : value.slice(0, 8) + "…" + value.slice(-6);
  return `<a class="mono" href="#/address/${value}">${esc(text)}</a>${label}`;
}

function hashLink(kind, value, full) {
  if (!value) return "";
  const text = full ? value : value.slice(0, 12) + "…" + value.slice(-6);
  return `<a class="mono" href="#/${kind}/${value}">${esc(text)}</a>`;
}

function statusBadge(status) {
  if (status === 1) return `<span class="badge ok">${esc(t("success"))}</span>`;
  if (status === 0) return `<span class="badge bad">${esc(t("failed"))}</span>`;
  return `<span class="badge">${esc(t("pending"))}</span>`;
}

function banner(data) {
  if (!data || data.indexed == null || data.indexed < data.latest) {
    const indexed = data && data.indexed > 0 ? data.indexed : 0;
    const latest = data && data.latest ? data.latest : 0;
    return `<p class="note">${esc(t("indexing", { indexed, latest }))}</p>`;
  }
  return "";
}

function pager(page, pages, hrefFor) {
  if (!pages || pages <= 1) return "";
  const prev = page > 1 ? `<a href="${hrefFor(page - 1)}">${esc(t("prev"))}</a>` : `<span>${esc(t("prev"))}</span>`;
  const next = page < pages ? `<a href="${hrefFor(page + 1)}">${esc(t("next"))}</a>` : `<span>${esc(t("next"))}</span>`;
  return `<div class="pager">${prev}<strong>${esc(t("pageLabel", { page, pages }))}</strong>${next}</div>`;
}

function blockTable(items) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>${esc(t("block"))}</th><th>${esc(t("time"))}</th><th>${esc(t("txn"))}</th><th>${esc(t("miner"))}</th><th>${esc(t("gasUsed"))}</th></tr></thead>
    <tbody>${items.length ? items.map((block) => `<tr>
      <td><a class="mono" href="#/block/${block.number}">${block.number}</a></td>
      <td>${esc(formatTime(block.timestamp))}</td>
      <td>${num(block.txCount)}</td>
      <td>${addr(block.miner)}</td>
      <td>${num(block.gasUsed)}</td>
    </tr>`).join("") : `<tr><td colspan="5">${esc(t("noBlocks"))}</td></tr>`}</tbody>
  </table></div>`;
}

function presentTx(tx) {
  if (!tx.tokenAmount) return tx;
  const symbol = tx.tokenSymbol || tokenSymbol(tx.token) || t("token");
  const native = String(tx.value) !== "0" ? " + " + formatAeg(tx.value) : "";
  return { ...tx, from: tx.tokenFrom, to: tx.tokenTo, methodText: t("tokenTransfer", { symbol }), valueText: tokenAmount(tx.tokenAmount, tx.tokenDecimals, symbol) + native };
}

function txTable(items) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>${esc(t("hash"))}</th><th>${esc(t("method"))}</th><th>${esc(t("block"))}</th><th>${esc(t("from"))}</th><th>${esc(t("to"))}</th><th>${esc(t("value"))}</th><th>${esc(t("status"))}</th></tr></thead>
    <tbody>${items.length ? items.map((tx) => { tx = presentTx(tx); return `<tr>
      <td>${hashLink("tx", tx.hash)}</td>
      <td>${esc(tx.methodText || methodLabel(tx.method))}</td>
      <td><a class="mono" href="#/block/${tx.blockNumber}">${tx.blockNumber}</a></td>
      <td>${addr(tx.from)}</td>
      <td>${addr(tx.to)}</td>
      <td>${esc(tx.valueText || formatAeg(tx.value))}</td>
      <td>${statusBadge(tx.status)}</td>
    </tr>`; }).join("") : `<tr><td colspan="7">${esc(t("noTxs"))}</td></tr>`}</tbody>
  </table></div>`;
}

function kv(label, valueHtml) {
  return `<div class="kv"><dt>${esc(label)}</dt><dd>${valueHtml}</dd></div>`;
}

function applyLanguage() {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;
  document.documentElement.dir = RTL.has(lang) ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    node.textContent = t(node.getAttribute("data-i18n"));
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
    node.placeholder = t(node.getAttribute("data-i18n-placeholder"));
  });
  const select = document.getElementById("lang");
  select.value = lang;
  select.setAttribute("aria-label", t("language"));
  const network = meta && meta.chainId === 2000251 ? t("networkTestnet") : meta && meta.chainId === 200025 ? t("networkMainnet") : "";
  const title = t("explorer") + (network ? " · " + network : "");
  document.getElementById("brand").textContent = title;
  document.title = title;
  document.querySelectorAll("[data-nav]").forEach((link) => {
    link.classList.toggle("active", link.getAttribute("data-nav") === currentNav());
  });
  const faucetLink = document.querySelector("[data-nav=faucet]");
  if (faucetLink) faucetLink.hidden = !(meta && meta.faucet);
}

function currentNav() {
  const part = (location.hash.replace(/^#\/?/, "").split("/")[0] || "home");
  if (part === "block") return "blocks";
  if (part === "token" || part === "tokens") return "tokens";
  if (part === "tx" || part === "address") return "transactions";
  if (part === "faucet") return "faucet";
  if (part === "txs") return "txs";
  return part === "blocks" ? "blocks" : "home";
}

async function api(path, attempts = 1) {
  let lastError = new Error("offline");
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(path);
      const body = await response.json();
      if (response.ok) return body;
      const error = new Error(body.error || "offline");
      if (body.error === "not_found") throw error;
      lastError = error;
    } catch (error) {
      if (error.message === "not_found") throw error;
      lastError = error;
    }
    if (attempt + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw lastError;
}

async function rpc(method, params) {
  const response = await fetch(location.origin, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  });
  const body = await response.json();
  if (body.error) throw new Error(body.error.message || "node_rejected");
  return body.result;
}

function showError(code) {
  return TEXT.en[code] ? t(code) : (code || t("claimFailed"));
}

function paintFaucet() {
  const result = document.getElementById("faucet-result");
  if (!result || !faucetNote) return;
  result.className = faucetNote.error ? "error" : "";
  if (faucetNote.key === "submitted") {
    const left = faucetNote.remaining > 0 ? t("remaining", { n: faucetNote.remaining }) : t("noneLeft");
    const hash = faucetNote.tokenHash ? faucetNote.hash + " / " + faucetNote.tokenHash : faucetNote.hash;
    result.textContent = t("submitted", { amount: faucetNote.amount, tokenAmount: faucetNote.tokenAmount || "0", left, hash });
    return;
  }
  result.textContent = faucetNote.code ? showError(faucetNote.code) : t(faucetNote.key);
}

async function loadCaptcha() {
  const response = await fetch(location.origin + "/faucet/challenge");
  const body = await response.json();
  challengeId = body.id;
  const image = document.getElementById("captcha");
  if (image) image.src = location.origin + "/faucet/challenge.svg?id=" + encodeURIComponent(body.id) + "&t=" + Date.now();
  const answer = document.getElementById("captcha-answer");
  if (answer) answer.value = "";
}

function renderFaucet() {
  return `<h1>${esc(t("claimHeading"))}</h1>
    <p class="muted">${esc(t("intro", { url: location.origin }))}</p>
    <div class="cards">
      <div class="card"><span>${esc(t("faucetBalance"))}</span><strong id="faucet-balance">…</strong></div>
      <div class="card"><span>USDae</span><strong id="faucet-token">…</strong></div>
    </div>
    <form id="faucet-form">
      <div class="row"><input id="address" placeholder="${esc(t("addressPlaceholder"))}" autocomplete="off" spellcheck="false" /></div>
      <div class="captcha">
        <img id="captcha" alt="${esc(t("captchaAlt"))}" width="160" height="52" />
        <button class="ghost" type="button" id="refresh-captcha">${esc(t("refreshCaptcha"))}</button>
        <input id="captcha-answer" placeholder="${esc(t("captchaPlaceholder"))}" autocomplete="off" spellcheck="false" />
      </div>
      <input id="website" class="hp" tabindex="-1" autocomplete="off" />
      <button type="submit">${esc(t("claimButton"))}</button>
    </form>
    <p id="faucet-result"></p>`;
}

async function fillAddressToken(address) {
  const node = document.getElementById("token-balance");
  if (!node || !meta || !meta.usdae) return;
  try {
    const data = "0x70a08231" + address.slice(2).toLowerCase().padStart(64, "0");
    const raw = await rpc("eth_call", [{ to: meta.usdae, data }, "latest"]);
    if (document.getElementById("token-balance") === node) node.textContent = formatUnits(BigInt(raw).toString(), 18, "USDae");
  } catch (error) {
    if (document.getElementById("token-balance") === node) node.textContent = t("offline");
  }
}

async function fillFaucetBalance() {
  if (!meta || !meta.faucet) return;
  try {
    const balance = await rpc("eth_getBalance", [meta.faucet, "latest"]);
    const node = document.getElementById("faucet-balance");
    if (node) node.textContent = formatAeg(BigInt(balance).toString());
    const tokenNode = document.getElementById("faucet-token");
    if (tokenNode && meta.usdae) {
      const data = "0x70a08231" + meta.faucet.slice(2).toLowerCase().padStart(64, "0");
      const raw = await rpc("eth_call", [{ to: meta.usdae, data }, "latest"]);
      tokenNode.textContent = formatAeg(BigInt(raw).toString()).replace(/ AEG$/, " USDae");
    } else if (tokenNode) {
      tokenNode.textContent = "—";
    }
  } catch (error) {
    const node = document.getElementById("faucet-balance");
    if (node) node.textContent = t("offline");
  }
}

function bindFaucet() {
  const form = document.getElementById("faucet-form");
  if (!form) return;
  paintFaucet();
  loadCaptcha().catch(() => {
    faucetNote = { key: "captchaLoadFailed", error: true };
    paintFaucet();
  });
  fillFaucetBalance();
  document.getElementById("refresh-captcha").addEventListener("click", () => {
    loadCaptcha().catch(() => {
      faucetNote = { key: "captchaLoadFailed", error: true };
      paintFaucet();
    });
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    faucetNote = { key: "sending", error: false };
    paintFaucet();
    try {
      const response = await fetch(location.origin + "/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          address: document.getElementById("address").value.trim(),
          challengeId,
          answer: document.getElementById("captcha-answer").value,
          website: document.getElementById("website").value
        })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "claimFailed");
      faucetNote = { key: "submitted", error: false, amount: body.amount, tokenAmount: body.tokenAmount || "0", remaining: body.remaining, hash: body.txHash, tokenHash: body.tokenTxHash || "" };
      paintFaucet();
      await loadCaptcha();
      fillFaucetBalance();
    } catch (error) {
      faucetNote = { code: error.message, error: true };
      paintFaucet();
      await loadCaptcha().catch(() => {});
    } finally {
      button.disabled = false;
    }
  });
}

function renderTokenCard(token) {
  const kind = token.kind === "native" ? t("nativeKind") : t("contractKind");
  const supply = token.totalSupply != null ? esc(formatUnits(token.totalSupply, token.decimals, token.symbol)) : "—";
  const contract = token.address ? addr(token.address, true) : "—";
  const owner = token.owner ? addr(token.owner, true) : "—";
  const note = token.kind === "native"
    ? `<p class="muted">${esc(t("nativeNote"))}</p>`
    : token.deployed ? "" : `<p class="muted">${esc(t("notDeployed"))}</p>`;
  return `<div class="panel"><h2>${esc(token.symbol)}</h2><dl>
    ${kv(t("token"), esc(token.name + " (" + token.symbol + ")"))}
    ${kv(t("accountType"), esc(kind))}
    ${kv(t("decimals"), num(token.decimals))}
    ${kv(t("totalSupply"), supply)}
    ${kv(t("tokenContract"), contract)}
    ${kv(t("owner"), owner)}
  </dl>${note}</div>`;
}

async function route() {
  const token = ++renderToken;
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const view = document.getElementById("view");
  applyLanguage();
  const section = parts[0] || "home";
  try {
    if (section === "faucet") {
      if (!meta || !meta.faucet) {
        location.replace("#/");
        return;
      }
      view.innerHTML = renderFaucet();
      view.dataset.ready = section;
      bindFaucet();
      return;
    }
    if (section === "blocks") {
      const page = Math.max(1, Number(parts[1] || 1));
      const data = await api("/api/explorer/blocks?page=" + page, 3);
      if (token !== renderToken) return;
      view.innerHTML = `${banner(data)}<h1>${esc(t("blocks"))}</h1>${pager(data.page, data.pages, (n) => "#/blocks/" + n)}${blockTable(data.items)}${pager(data.page, data.pages, (n) => "#/blocks/" + n)}`;
      view.dataset.ready = section;
      return;
    }
    if (section === "txs") {
      const page = Math.max(1, Number(parts[1] || 1));
      const data = await api("/api/explorer/txs?page=" + page, 3);
      if (token !== renderToken) return;
      view.innerHTML = `${banner(data)}<h1>${esc(t("transactions"))}</h1>${pager(data.page, data.pages, (n) => "#/txs/" + n)}${txTable(data.items)}${pager(data.page, data.pages, (n) => "#/txs/" + n)}`;
      view.dataset.ready = section;
      return;
    }
    if (section === "block") {
      const data = await api("/api/explorer/block/" + encodeURIComponent(parts[1] || ""), 3);
      if (token !== renderToken) return;
      const limit = Number(data.gasLimit || 0);
      const pct = limit ? Math.round(Number(data.gasUsed) / limit * 1000) / 10 : 0;
      view.innerHTML = `${banner(data)}<h1>${esc(t("block"))} ${data.number}</h1>
        <div class="panel"><h2>${esc(t("overview"))}</h2><dl>
          ${kv(t("hash"), `<span class="mono">${esc(data.hash)}</span>`)}
          ${kv(t("parentHash"), data.number > 0 ? hashLink("block", String(data.number - 1), true) : `<span class="mono">${esc(data.parentHash)}</span>`)}
          ${kv(t("time"), esc(formatTime(data.timestamp)))}
          ${kv(t("miner"), addr(data.miner, true))}
          ${kv(t("txn"), num(data.txCount))}
          ${kv(t("gasUsed"), esc(num(data.gasUsed) + " / " + num(data.gasLimit) + " (" + pct + "%)"))}
          ${kv(t("baseFee"), esc(formatGwei(data.baseFee)))}
          ${kv(t("size"), esc(num(data.size) + " bytes"))}
        </dl></div>
        <h2>${esc(t("transactions"))}</h2>${txTable(data.transactions || [])}`;
      view.dataset.ready = section;
      return;
    }
    if (section === "tx") {
      const data = await api("/api/explorer/tx/" + encodeURIComponent(parts[1] || ""), 3);
      if (token !== renderToken) return;
      const fee = (BigInt(data.gasUsed || 0) * BigInt(data.gasPrice || 0)).toString();
      const input = data.input && data.input !== "0x" ? data.input : "0x";
      const short = input.length > 180 ? input.slice(0, 180) + "…" : input;
      const logs = (data.logs || []).length ? `<div class="table-wrap"><table><thead><tr><th>${esc(t("token"))}</th><th>${esc(t("method"))}</th><th>${esc(t("from"))}</th><th>${esc(t("to"))}</th><th>${esc(t("value"))}</th></tr></thead><tbody>
        ${data.logs.map((log) => {
          const orderRow = orderLogCells(log);
          if (orderRow) return orderRow;
          if (log.decoded && (log.decoded.type === "Transfer" || log.decoded.type === "Approval")) {
            const kind = log.decoded.type === "Approval" ? t("approval") : t("transferEvent");
            const amount = tokenAmount(log.decoded.amount, log.decimals, log.symbol || tokenSymbol(log.address));
            return `<tr><td>${tokenLink(log.address, log.symbol)}</td><td>${esc(kind)}</td><td>${addr(log.decoded.from)}</td><td>${addr(log.decoded.to)}</td><td>${esc(amount)}</td></tr>`;
          }
          return `<tr><td>${addr(log.address)}</td><td class="mono" colspan="4">${esc((log.topics || []).join(" "))}</td></tr>`;
        }).join("")}
      </tbody></table></div>` : `<p class="muted">${esc(t("noLogs"))}</p>`;
      view.innerHTML = `${banner(data)}<h1>${esc(t("transactions"))}</h1>
        <div class="panel"><h2>${esc(t("overview"))}</h2><dl>
          ${kv(t("hash"), `<span class="mono">${esc(data.hash)}</span>`)}
          ${kv(t("status"), statusBadge(data.status))}
          ${kv(t("block"), `<a class="mono" href="#/block/${data.blockNumber}">${data.blockNumber}</a>`)}
          ${kv(t("time"), esc(formatTime(data.timestamp)))}
          ${kv(t("from"), addr(data.from, true))}
          ${kv(t("to"), addr(data.to, true))}
          ${kv(t("value"), esc(formatAeg(data.value)))}
          ${(data.logs || []).filter((log) => log.decoded && log.decoded.type === "Transfer").map((log) => kv(t("tokenTransfers"), `${addr(log.decoded.from, true)} → ${addr(log.decoded.to, true)} ${esc(tokenAmount(log.decoded.amount, log.decimals, log.symbol || tokenSymbol(log.address)))}`)).join("")}
          ${kv(t("txFee"), esc(formatAeg(fee)))}
          ${kv(t("gasPrice"), esc(formatGwei(data.gasPrice)))}
          ${kv(t("gasUsed"), esc(num(data.gasUsed) + " / " + num(data.gas)))}
          ${kv(t("nonce"), num(data.nonce))}
          ${kv(t("method"), esc(methodLabel(data.method)))}
          ${data.call ? kv(t("decodedCall"), esc(orderCallText(data.call))) : ""}
          ${kv(t("input"), `<details><summary class="mono">${esc(short)}</summary><pre>${esc(input)}</pre></details>`)}
        </dl></div>
        <h2>${esc(t("logs"))}</h2>${logs}`;
      view.dataset.ready = section;
      return;
    }
    if (section === "token" || section === "tokens") {
      const id = section === "token" ? (parts[1] || "aeg") : (parts[1] || "");
      const data = await api("/api/explorer/tokens" + (id ? "/" + encodeURIComponent(id) : ""), 3);
      if (token !== renderToken) return;
      const cards = (data.tokens || []).map(renderTokenCard).join("");
      const heading = !id ? t("tokensHeading") : data.tokens.length === 1 ? data.tokens[0].symbol : id;
      view.innerHTML = `${banner(data)}<h1>${esc(heading)}</h1>${cards}`;
      view.dataset.ready = section;
      return;
    }
    if (section === "address") {
      const txPage = parts[2] === "token" ? 1 : Math.max(1, Number(parts[2] || 1));
      const tokenPage = parts[2] === "token" ? Math.max(1, Number(parts[3] || 1)) : 1;
      const data = await api("/api/explorer/address/" + encodeURIComponent(parts[1] || "") + "?page=" + txPage + "&transferPage=" + tokenPage, 3);
      if (token !== renderToken) return;
      const label = data.label ? ` <span class="tag">${esc(t("label_" + data.label))}</span>` : "";
      const transfers = (data.transfers || []).length ? `<div class="table-wrap"><table><thead><tr><th>${esc(t("hash"))}</th><th>${esc(t("token"))}</th><th>${esc(t("from"))}</th><th>${esc(t("to"))}</th><th>${esc(t("value"))}</th></tr></thead><tbody>
        ${data.transfers.map((item) => `<tr><td>${hashLink("tx", item.hash)}</td><td>${tokenLink(item.token, item.symbol || tokenSymbol(item.token))}</td><td>${addr(item.from)}</td><td>${addr(item.to)}</td><td>${esc(tokenAmount(item.amount, item.decimals, item.symbol || tokenSymbol(item.token)))}</td></tr>`).join("")}
      </tbody></table></div>` : `<p class="muted">${esc(t("noTransfers"))}</p>`;
      view.innerHTML = `${banner(data)}<h1 class="mono">${esc(data.address)}${label}</h1>
        <div class="cards">
          <div class="card"><span>${esc(t("balance"))}</span><strong>${esc(formatAeg(data.balance))}</strong></div>
          <div class="card"><span>${esc(t("accountType"))}</span><strong>${esc(data.isContract ? t("contract") : t("eoa"))}</strong></div>
          <div class="card"><span>${esc(t("nonce"))}</span><strong>${num(data.nonce)}</strong></div>
          <div class="card"><span>${esc(t("transactions"))}</span><strong>${num(data.total)}</strong></div>
          ${meta && meta.usdae ? `<div class="card"><span>USDae</span><strong id="token-balance">…</strong></div>` : ""}
        </div>
        <h2>${esc(t("transactions"))}</h2>
        ${pager(data.page, data.pages, (n) => "#/address/" + data.address + "/" + n)}
        ${txTable(data.transactions || [])}
        <h2>${esc(t("tokenTransfers"))}</h2>
        ${pager(data.transferPage, data.transferPages, (n) => "#/address/" + data.address + "/token/" + n)}
        ${transfers}`;
      view.dataset.ready = section;
      fillAddressToken(data.address);
      return;
    }
    const data = await api("/api/explorer/home", 3);
      if (token !== renderToken) return;
    view.innerHTML = `${banner(data)}
      <div class="cards">
        <div class="card"><span>${esc(t("latestBlock"))}</span><strong>${data.latest ? `<a href="#/block/${data.latest}">${num(data.latest)}</a>` : "…"}</strong></div>
        <div class="card"><span>${esc(t("chainId"))}</span><strong>${data.chainId || "…"}</strong></div>
        <div class="card"><span>${esc(t("indexedTxs"))}</span><strong>${num(data.transactions)}</strong></div>
        <div class="card"><span>${esc(t("baseFee"))}</span><strong>${esc(formatGwei(data.baseFee || 0))}</strong></div>
      </div>
      <div class="lists">
        <section><h2>${esc(t("latestBlocks"))} <a href="#/blocks">${esc(t("viewAll"))}</a></h2>${blockTable(data.blocks || [])}</section>
        <section><h2>${esc(t("latestTxs"))} <a href="#/txs">${esc(t("viewAll"))}</a></h2>${txTable(data.txs || [])}</section>
      </div>`;
    view.dataset.ready = section;
  } catch (error) {
    if (token !== renderToken) return;
    if (error.message !== "not_found" && view.dataset.ready === section) return;
    const message = error.message === "not_found" ? t("notFound") : t("offline");
    delete view.dataset.ready;
    view.innerHTML = `<p class="error">${esc(message)}</p>`;
  }
}

document.getElementById("lang").addEventListener("change", (event) => {
  lang = LOCALES.includes(event.target.value) ? event.target.value : "en";
  localStorage.setItem("aegis.lang", lang);
  route();
});

document.getElementById("search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const box = document.getElementById("search-result");
  const query = document.getElementById("search").value.trim();
  if (!query) return;
  box.className = "muted";
  box.textContent = t("searching");
  try {
    const found = await api("/api/explorer/search?q=" + encodeURIComponent(query), 3);
    box.textContent = "";
    location.hash = "#/" + found.kind + "/" + found.id;
  } catch (error) {
    box.className = "error";
    box.textContent = error.message === "not_found" ? t("notFound") : t("offline");
  }
});

window.addEventListener("hashchange", () => {
  document.getElementById("search-result").textContent = "";
  route();
});

async function boot() {
  const stored = localStorage.getItem("aegis.lang");
  lang = LOCALES.includes(stored) ? stored : "en";
  applyLanguage();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      meta = await api("/api/explorer/meta");
      if (meta.chainId) break;
    } catch (error) {
      meta = null;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  route();
  setInterval(() => {
    const hash = location.hash;
    if (hash === "" || hash === "#" || hash === "#/") route();
  }, 4000);
}

boot();
