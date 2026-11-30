# テスト計画

## 実行方法

```bash
npm test                      # すべてのユニット・シミュレーションテスト（約3分）
npx vitest run tests/wx_long.test.ts    # 世界経済の長期試験（1か月〜100年）→ docs/sim/wx_long.json
npx vitest run tests/wx_shock.test.ts   # 世界経済のショック試験
npx tsc --noEmit -p .         # 型検査
npm run build && npx vite preview --port 4173
python3 scripts/e2e.py        # ブラウザでの総合テスト（Playwright・Chrome）
python3 scripts/e2e_audio.py  # 音（PC・スマホ・オフライン測定）
```

## 構成

| 種類 | ファイル | 内容 |
|---|---|---|
| 世界経済：長期 | `tests/wx_long.test.ts`・`tests/wx_harness.ts` | 1か月・1年・5年・10年・25年・50年・100年（シード違い）、ゲーム全体での5年×2。範囲・発散・独占・同調・NaN を検査（条件は `docs/ECONOMY_SIM_REPORT.md`） |
| 世界経済：ショック | `tests/wx_shock.test.ts` | 原油・金利・半導体・金融危機・食料・不動産・景気後退・新技術の8種。同じシードの「ショックなし」と比べて方向と時間差を確認 |
| 世界経済：接続 | `tests/world.test.ts` | ニュース（中央銀行・指標の予想と結果）、表示用の為替がエンジンと一致、実在の国名・機関名・通貨記号を使わない |
| 企業データ | `tests/companies_data.test.ts` | 179社のプロフィールの必須項目、ID・ティッカーの重複なし、産業・国の整合 |
| セーブ | `tests/save.test.ts`・`tests/wx_migrate.test.ts`・`tests/corporate.test.ts` | 圧縮・復元、旧形式（非圧縮）の読み込み、チャートの列形式保存の往復、v4 と v7（世界経済の追加前）のセーブからの移行（既存企業の id・株価・保有株・現金が変わらない）、企業 id 重複の修復 |
| 経済バランス | `tests/balance_styles.test.ts` | プレイスタイル別の1年、10年の分散プレイ、セーブ容量（圧縮後 1.6MB 未満） |
| 既存機能 | `tests/engine.test.ts`・`corporate`・`assets`・`conv`・`estate`・`lottery`・`racing`・`casino` など | 株式・IPO・上場廃止・国債・金・コンビニ・不動産・宝くじ・競馬・カジノの各ルール |
| ブラウザ | `scripts/e2e*.py` | 売買・リロード後の資産一致・コンソールエラーなし・音の動作 |

## 公平性の確認

- カジノ・宝くじ・競馬の結果は専用の乱数（`casinoRng`）で決まり、世界経済・資産・購入内容は使わない（各テストで分布と還元率を確認）。
- 世界経済は独自の乱数（`s.wx.rs`）を持ち、既存の乱数列を変えない。

## 画面の確認

PC（1440×900）とスマホ（390×844）で世界経済の全画面・株式一覧・海外銘柄の詳細・ニュース・カレンダーを撮影（`shots/world/`）。300日進めたセーブと新規ゲームの両方で、コンソールエラーがないことを確認。
