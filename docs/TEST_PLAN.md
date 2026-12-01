# テスト計画

## 実行方法

```bash
npm test                      # すべてのユニット・シミュレーションテスト（約3分）
npx vitest run tests/wx_long.test.ts    # 世界経済の長期試験（1か月〜100年）→ docs/sim/wx_long.json
npx vitest run tests/wx_shock.test.ts   # 世界経済のショック試験
FUNDS_LONG=1 npx vitest run tests/funds_long.test.ts  # 積立投資の1〜50年（約8分）→ docs/sim/funds_long.json
npx tsc --noEmit -p .         # 型検査
npm run build && npx vite preview --port 4173
python3 scripts/e2e.py        # ブラウザでの総合テスト（Playwright・Chrome）
python3 scripts/e2e_audio.py  # 音（PC・スマホ・オフライン測定）
# 総合監査（v12.3〜）
npx vitest run tests/integrity_random.test.ts tests/audit_regress.test.ts   # 資金の整合（ランダム操作）と監査の再現テスト
RANDOM_LONG=1 npx vitest run tests/integrity_random.test.ts                 # 5シード×720日（約5分）
CENTURY=1 npx vitest run tests/game_century.test.ts                          # ゲーム全体の100年×2シード（約15分）→ docs/sim/game_century.json
python3 scripts/e2e_audit.py http://localhost:4186/ /tmp/audit after         # 全79画面×11サイズのはみ出し・エラー・DOM数
python3 scripts/e2e_audit_flows.py http://localhost:4186/                    # 複数タブ・スロットのオート中の画面移動
python3 scripts/e2e_roulette_flow.py http://localhost:4186/                  # ルーレットの二重スピン・スキップ・再読み込み・画面移動
```

## 構成

| 種類 | ファイル | 内容 |
|---|---|---|
| 投資信託・積立 | `tests/funds.test.ts` | 基準価額＝純資産÷口数、組入比率の合計、1銘柄の上限、購入で基準価額が変わらない・即時売買で資金が増えない、端数口数・平均取得単価・売却損益、信託報酬（純資産から日割り・現金から取らない）、株式分割・倒産・TOB、リバランス、債券の金利感応度、バランス型、分配金（受取・再投資・二重計上なし）、積立日の判定（7種）・配分の検証・端数・二重購入防止（同日再実行・セーブ読み込み後）・高速時の抜けと重複・残高不足3種・最低現金残高・収入連動・個別株・解除後の保有、重複分析・試算・モンテカルロ・一括と積立の比較、v8 セーブからの移行と保存・読み込み |
| 投資信託：長期 | `tests/funds_long.test.ts`（`FUNDS_LONG=1`） | 1・5・10・20・30・50年×2シード、金融危機・ハイパーインフレ・半導体バブル崩壊・強制イベントのシナリオ。年率リターンの範囲、50年で一度は大きく下がる、債券の値動きは株式より小さい、構成銘柄の入れ替わり、一括投資と積立の勝率が0・100%でない |
| 世界経済：長期 | `tests/wx_long.test.ts`・`tests/wx_harness.ts` | 1か月・1年・5年・10年・25年・50年・100年（シード違い）、ゲーム全体での5年×2。範囲・発散・独占・同調・NaN を検査（条件は `docs/ECONOMY_SIM_REPORT.md`） |
| 世界経済：ショック | `tests/wx_shock.test.ts` | 原油・金利・半導体・金融危機・食料・不動産・景気後退・新技術の8種。同じシードの「ショックなし」と比べて方向と時間差を確認 |
| 世界経済：接続 | `tests/world.test.ts` | ニュース（中央銀行・指標の予想と結果）、表示用の為替がエンジンと一致、実在の国名・機関名・通貨記号を使わない |
| 企業データ | `tests/companies_data.test.ts` | 179社のプロフィールの必須項目、ID・ティッカーの重複なし、産業・国の整合 |
| セーブ | `tests/save.test.ts`・`tests/wx_migrate.test.ts`・`tests/corporate.test.ts` | 圧縮・復元、旧形式（非圧縮）の読み込み、チャートの列形式保存の往復、v4 と v7（世界経済の追加前）のセーブからの移行（既存企業の id・株価・保有株・現金が変わらない）、企業 id 重複の修復 |
| 経済バランス | `tests/balance_styles.test.ts` | プレイスタイル別の1年、10年の分散プレイ、セーブ容量（圧縮後 1.6MB 未満） |
| 既存機能 | `tests/engine.test.ts`・`corporate`・`assets`・`conv`・`estate`・`lottery`・`racing`・`casino` など | 株式・IPO・上場廃止・国債・金・コンビニ・不動産・宝くじ・競馬・カジノの各ルール |
| ブラウザ | `scripts/e2e*.py` | 売買・リロード後の資産一致・コンソールエラーなし・音の動作 |
| 共通ウォレット（ランダム操作） | `tests/integrity_random.test.ts`・`tests/random_player.ts` | 株・指値・取消・ファンド・店舗・不動産（ローン）・就職・講座・退職・カジノ・宝くじ・競馬・金・国債をランダムに操作し、毎日「現金＋注文の拘束金の変化＝取引履歴の合計」、現金がマイナスにならない、NaN/Infinity なし、45日ごとに保存→読み込みで現金・総資産・負債が変わらないことを検査。失敗時はシードと直近60件の操作を表示 |
| 監査の再現テスト | `tests/audit_regress.test.ts` | 枠連の不成立返還、同着表示、ローン最終回の延滞（3通り）、退職金、配当落ち、税の徴収順・履歴、合併と分割、ブラックジャックの中断精算、コンビニの未払金の上限、セーブ形式13→14 |
| ゲーム全体の長期 | `tests/game_century.test.ts`（`CENTURY=1`） | ランダム操作のプレイヤーを入れて1日〜100年。資金の整合・NaN・株価指数の発散・セーブ容量・1ティックの処理時間 |
| 画面の総合監査 | `scripts/e2e_audit.py` | 79画面×11サイズ（320〜2560px）。コンソールエラー・横はみ出し・画面外の要素・文字の切れ・DOM数・ヒープ |

## 公平性の確認

- カジノ・宝くじ・競馬の結果は専用の乱数（`casinoRng`）で決まり、世界経済・資産・購入内容は使わない（各テストで分布と還元率を確認）。
- 世界経済は独自の乱数（`s.wx.rs`）を持ち、既存の乱数列を変えない。

## 画面の確認

PC（1440×900）とスマホ（390×844）で世界経済の全画面・株式一覧・海外銘柄の詳細・ニュース・カレンダーを撮影（`shots/world/`）。300日進めたセーブと新規ゲームの両方で、コンソールエラーがないことを確認。
