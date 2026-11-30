# MERIDIAN — 株式投資 × カジノシミュレーター

架空の株式市場とカジノを、共通の所持金（初期100万円）で遊ぶブラウザゲームです。外部サーバー・有料APIは不要で、ビルドすると1枚のHTMLになります。

## 公開版

ビルド済みのゲームは `docs/index.html` にあります（GitHub Pages：Settings → Pages → Branch `main` / `/docs`）。
更新するときは `npm run build` のあと `cp dist/index.html docs/index.html` してコミットしてください。

## GitHub Pages で公開する

ビルド結果は外部サーバー不要の `index.html` 1枚です。GitHub Pages に置けば、どのブラウザ・スマホからでも遊べます（セーブはブラウザの localStorage / IndexedDB に保存）。

### 方法A：自動公開（おすすめ）
1. GitHub で新しいリポジトリを作成（例：`meridian`。Public）。
2. このフォルダの中身をそのリポジトリの `main` ブランチに push。
   ```bash
   git init && git add . && git commit -m "MERIDIAN"
   git branch -M main
   git remote add origin https://github.com/<ユーザー名>/meridian.git
   git push -u origin main
   ```
3. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にする。
4. `.github/workflows/deploy.yml` が動き、テスト → ビルド → 公開まで自動で行われます（数分）。
   公開URL：`https://<ユーザー名>.github.io/meridian/`
5. 以降は `main` に push するたびに自動で更新されます。

### 方法B：ビルド済みファイルだけを置く
1. `npm install && npm run build` で `dist/index.html` を作る（または配布された `index.html` を使う）。
2. 新しいリポジトリに `index.html` をアップロード（GitHub の画面の「Add file → Upload files」で可）。
3. **Settings → Pages** で Source を **Deploy from a branch**、ブランチ `main` / フォルダ `/(root)` にして保存。

※ 公開URLが変わるとセーブデータは引き継がれません（ブラウザのサイトごとに保存されるため）。設定画面の「セーブデータを書き出す／読み込む」で移せます。

## 起動方法

```bash
npm install
npm run dev       # 開発サーバー http://localhost:5173
npm test          # Vitest（エンジン・カジノの大量シミュレーション）
npm run build     # dist/index.html（単一ファイル、静的ホスティング可）
npm run preview   # ビルド結果の確認
```

ブラウザ検証用スクリプト（Python Playwright）：`scripts/e2e.py`（操作テスト）、`scripts/shots.py`（全画面スクリーンショット、`--mobile`でスマホ幅）、`scripts/perf.py`（4倍速での長時間タスク計測）。

## 構成

```
src/engine/   UIに依存しないシミュレーション層
  rng.ts          シード付きPRNG（sfc32・状態保存可）と暗号論的乱数
  data.ts         13セクター・43社・景気8局面・ランク・難易度
  market.ts       株価変動エンジン（理論株価・景気・金利・資源・心理・需給・ニュース）
  news.ts         経済ニュース、景気循環、指標発表（予想→結果）、決算、倒産
  game.ts         共通ウォレット・取引（成行/指値/逆指値）・配当・カジノ精算・実績
  save.ts         IndexedDB保存（localStorageへ自動フォールバック）・チェックサム・移行・バックアップ
src/casino/   抽選と配当（純関数）
  roulette.ts     ヨーロピアン
  slots.ts        5リール20ライン×5テーマ、厳密RTP計算
  cards.ts        ブラックジャック・バカラ・ダイス
src/ui/       Preact + Signals の描画層（12画面＋追加3ゲーム）
tests/        Vitest
```

## 主な技術判断

| 領域 | 採用 | 理由 |
|---|---|---|
| UI | Preact + @preact/signals | React互換APIで約4KB。単一HTMLの容量と再描画コストを抑える |
| チャート | TradingView Lightweight Charts v5（Apache-2.0） | ローソク足・ペイン分割（RSI/MACD）・マーカー・差分更新に対応し軽量。EChartsは汎用性は高いが容量が約10倍 |
| アイコン | Lucide（ISC） | 統一された線画アイコン |
| フォント | Manrope / JetBrains Mono / Cinzel（すべてSIL OFL、ラテン文字サブセットをHTMLに内蔵） | 和文はOS標準（ヒラギノ・游ゴシック・Noto Sans JP）。和文Webフォントは数MBになるため内蔵しない |
| 効果音 | Web Audio APIで合成 | 音源ファイル不要・ライセンス問題なし |
| 保存 | IndexedDB | 株価履歴を含むため localStorage の容量制限を避ける |
| ビルド | Vite + vite-plugin-singlefile | 静的サイト1ファイルで配信可能 |

## 公平性・安全性

- 残高を変える処理はすべて `Game` クラス経由の同期処理。残高不足・不正数量は拒否、同一操作の連打は250msガード。
- 指値買いは現金を拘束、指値・逆指値売りは株数を拘束（二重売却を防止）。
- カジノは「賭け金の引き落とし → 抽選 → 保留記録 → 演出終了で精算」。画面移動や再読み込みで演出が途切れても保留記録から必ず精算される。ブラックジャック中断時は返金。
- 抽選は `crypto.getRandomValues` を使い、勝敗履歴や資産額は参照しない。テストではシード付きPRNGを注入して再現性を確保。
- 即時の売買往復は必ず損になる（スプレッド＋手数料＋スリッページ）ことを全銘柄でテスト。

## 追加機能（v2）：コンビニ経営・ルーレット強化

- `src/engine/conv/` コンビニ経営エンジン（`data.ts` マスターデータ：7店舗タイプ・9エリア・64商品・18設備・6職種、`sim.ts` 需要・在庫・従業員・イベント・自動化・本部、`types.ts`）。`Game` の時間進行に統合し、共通ウォレット（`bizPay/bizSpend/bizIncome`）だけを使う。
- 経済処理は全店舗を統計的（ポアソン近似）に処理し、表示中の1店舗だけ実際の販売結果を来店客のかごに分解して `StoreCanvas`（ドット絵）で描画する。
- 総資産＝現金＋拘束資金＋株式＋店舗評価額（建物・設備の簿価＋在庫原価＋輸送中在庫−未払金）。売却額＝評価額なので二重計上しない。
- ルーレット：`src/casino/roulette.ts`（汎用ベット・全組み合わせ・コールベット）、`src/ui/components/roulette/*`（SVGテーブル・レーストラック・ホイール・チップ・統計）。
- セーブ形式 v4：旧データに `conv`・`rouletteRounds` を追加し、新銘柄4社を既存銘柄に影響なく追加する移行処理あり。
- テスト：`tests/conv.test.ts`、`tests/conv_balance.test.ts`、`tests/roulette.test.ts`、`scripts/e2e_conv.py`、`scripts/e2e_roulette.py`。
- 店舗画面の見出し用に Google Fonts の DotGothic16・Zen Kaku Gothic New（SIL OFL）を読み込む（オフライン時はシステムフォント）。


## 追加機能（v7）：不動産投資・宝くじ・競馬
- 不動産：架空都市「蒼都市」の12地域・12物件タイプ、家賃・入居管理、ローン（固定/変動・審査・繰上返済・借換・延滞と競売）、リフォーム12種、即時売却/売り出し、コンビニとの連動（自社物件への出店・物流倉庫・地域の発展）。`src/engine/estate/`, `src/ui/pages/estate/`
- 宝くじ：11種（通常・ジャンボ・スーパー・ミリオネア・メガ・ミニ・スクラッチ・ナンバーズ3/4・ロト6/7）。抽選・照合・キャリーオーバー・パリミュチュエル払戻、Canvasのスクラッチ、抽選機演出。`src/engine/lottery/`, `src/ui/pages/lottery/`
- 競馬：約200頭・騎手30人・5競馬場・年間番組（G1年14）、区間シミュレーション、全9券種と購入方式、NPC投票によるオッズ、ドット絵の観戦と実況。`src/engine/racing/`, `src/ui/pages/racing/`
- 共通：取引台帳（入出金履歴）、イベントカレンダー、純資産＝資産−負債、収益源別グラフ、モバイルの「投資・事業・娯楽」ナビ。接続規約は `docs/EXT_CONTRACT.md`、バランス検証は `docs/ECONOMY_BALANCE.md`。
- 画像・効果音はすべてコード生成（SVG/Canvas/Web Audio）。外部素材・実在団体のロゴは不使用。
