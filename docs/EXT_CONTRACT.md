# 追加システム（不動産・宝くじ・競馬）の実装規約

このプロジェクトは Vite + Preact + @preact/signals + TypeScript。ビルドすると1枚のHTML（vite-plugin-singlefile）。
外部サーバー・外部API・画像ファイルは使わない（画像はSVG/Canvasでコード生成。絵文字で代用しない）。UIテキストはすべて日本語。

## 担当範囲（他の担当者と同時に作業しているので、範囲外のファイルは編集しない）
- 不動産：`src/engine/estate/**`, `src/ui/pages/estate/**`, `src/styles/estate.css`, `tests/estate*.test.ts`
  - 例外として `src/engine/conv/sim.ts` と `src/engine/conv/types.ts` の「店舗の家賃（rentOf）」「客数（trafficMult）」「出店（openStore のオプション）」だけ最小限の変更可
- 宝くじ：`src/engine/lottery/**`, `src/ui/pages/lottery/**`, `src/styles/lottery.css`, `tests/lottery*.test.ts`
- 競馬：`src/engine/racing/**`, `src/ui/pages/racing/**`, `src/styles/racing.css`, `tests/racing*.test.ts`
- 編集禁止（統合担当が編集）：`src/engine/game.ts`, `src/engine/types.ts`, `src/engine/ext.ts`, `src/engine/calendar.ts`, `src/engine/ledger.ts`, `src/ui/App.tsx`, `src/ui/store.ts`, `src/ui/sfx.ts`, `src/styles/main.css`, ダッシュボード等の既存ページ、`package.json`

## 本体との接続（すでに配線済み）
- `src/engine/ext.ts` の `ExtHost`（本体の窓口）と `Extension`（実装するインターフェース）を読むこと。
- 各モジュールの `src/engine/<name>/index.ts` が次をエクスポートする（名前は固定・仮実装を置き換える）：
  - 状態の型：`EstateState` / `LotteryState` / `RacingState`
  - 初期状態：`newEstateState()` / `newLotteryState()` / `newRacingState()`
  - シミュレーション：`class EstateSim` / `LotterySim` / `RacingSim`（`constructor(h: ExtHost)`、`implements Extension`）
    - コンストラクタで `h.s.estate ??= newEstateState()` のように状態を用意する（旧セーブの移行もここで。既存データは消さない）。
    - 状態は `h.s.estate` / `h.s.lottery` / `h.s.racing` に置く（JSONで保存される。Map/Set/クラスは不可、数値と配列とプレーンオブジェクトのみ）。
    - Game が `game.estate` / `game.lottery` / `game.racing` として生成し、毎ティック `stepTick()`、日付が変わるたび `stepDay(day)` を呼ぶ。
    - `assets()` は総資産に含める評価額、`liabilities()` は負債。確定していない賞金は資産に含めない。
- 現金の出し入れは必ず `h.pay(amount, cat, label)` / `h.earn(amount, cat, label)` を使う（共通ウォレットと取引履歴に記録される。残高はマイナスにならない。pay は不足なら false）。
- 乱数：市場や世界のシミュレーションは `h.rng`（シード付き・保存される）、賭けの結果（抽選・スクラッチ・レース結果）は `h.casinoRng`（暗号論的乱数）。結果は確定した瞬間に state に保存し、画面の演出は保存済みの結果を再生するだけにする（リロードで結果が変わらない・二重払いしない）。プレイヤーの資産や購入内容で確率・結果を変えない。
- ニュースは `h.news({ title, body, importance: 1|2|3, tone: 'pos'|'neg'|'neu', sectors: [], companies: [], kind: 'macro' })`。
- 通知は `h.notify(text, tone)`。状態変更後に画面を更新したいときは `h.changed()`。
- 景気などは `h.s.economy`（state: CycleState, rate: 政策金利%, inflation, gdp, sentiment -1〜1, oil）、為替は `h.s.world?.fx`。
- 時間：1ティック＝実時間1.5秒（等倍）、1日＝8ティック、1か月＝20日、1年＝240日、1週＝7日（day%7：0=月…5=土,6=日）。`src/engine/calendar.ts` の `weekdayOf/seasonOf/gameDate/dateLabel/isMonthEnd/isSeasonEnd/CalEvent` を使う。倍速（最大4倍）でも処理漏れ・重複がないよう、日次処理は `stepDay(day)` で冪等に（最後に処理した日を state に保存）。
- `calendar(from, to)` で予定（家賃受取日、ローン返済日、抽選日、レース、G1など）を `CalEvent[]` で返す。route は関連画面のパス。

## 画面
- `src/ui/pages/<name>/index.tsx` が `export function EstateApp({ path })` / `LotteryApp` / `RacingApp` と、サブメニュー `export const ESTATE_NAV` / `LOTTERY_NAV` / `RACING_NAV`（`{ path, label }[]`）をエクスポートする。
  ルーティングは配線済み：URLが `/estate...` で始まると `EstateApp` に `path` が渡る。サブ画面は `path` を見て自分で振り分ける（例 `/estate/p/123`）。ページ内のタブ等で `ESTATE_NAV` を使ってサブ画面に移動できるようにする。
  パスに `-` は使わない（ハッシュ `#estate-p-123` ⇔ パス `/estate/p/123` に変換される）。
- 共通：`import { game, rev, toast, navigate, hrefOf, settings } from '../../store'`。描画関数の先頭で `rev.value;` を読むと状態変更時に再描画される。
  `game.estate` などでシミュレーションにアクセス。`settings.value.reduceMotion` / `skipAnimations` に対応する。
- 部品：`src/ui/components/common.tsx`（Modal, Toggle, Stepper, Empty, CountUp, Spark, Donut, isMobile）、`src/ui/format.ts`（yen, shortYen, signedYen, pct, px, cls, tone, dayLabel, gameDate）、`src/ui/components/charts.tsx`（lightweight-charts）。
- 効果音：`import { sfx } from '../../sfx'`（`sfx.play('coin'|'win'|'bigwin'|'lose'|'chip'|'click'|'error'|'spin'|'reel'|'card'|'tick')`）。新しい音は `sfx.output()` で得た `{ ctx, dest }` に Web Audio でつないで自作する（自分のフォルダ内のファイルで）。
- スタイル：自分のCSSファイルをコンポーネントから `import '../../../styles/estate.css'` する。クラス名は接頭辞付き（`es-` / `lt-` / `rc-`）で、既存のクラス・CSS変数（--panel, --panel-2, --line, --text, --sub, --gold, --up, --down, --mono など。main.css 参照）と共存させる。既存の page-head / panel / btn / tag / grid g-12 span-* なども使ってよい。
- スマホ（幅390px）でも操作できること（タップ領域44px目安、横スクロールで崩れない）。
- フォントは既存（Manrope / JetBrains Mono / Cinzel / Zen Kaku Gothic New / DotGothic16）を優先。必要なら Google Fonts を自分のCSSで @import してよい（読めない環境でも崩れないフォールバック付き）。

## 検証
- 型チェック：`npx tsc --noEmit -p .`（他の担当者の作業中エラーは無視し、自分の担当ファイルのエラーは0に）。
- テスト：`npx vitest run tests/<自分のテスト>`。
- ブラウザ確認：他の担当者とぶつからないよう出力先とポートを分ける。
  `npx vite build --outDir /tmp/build-<name>` → `npx vite preview --outDir /tmp/build-<name> --port <ポート> &`（不動産4181 / 宝くじ4182 / 競馬4183）
  URLに `?debug` を付けると `window.__game` で Game にアクセスできる（時間を進める：`for (let i=0;i<8*N;i++) __game.step(); __game.afterChange()`、資金：`__game.s.cash = 1e9`）。
  Playwright（Python）：`from playwright.sync_api import sync_playwright`、`p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])`。スクリーンショットは `shots/<name>_*.png`。デスクトップ1440x900とスマホ390x844の両方で確認し、画像を見て崩れを直す。
