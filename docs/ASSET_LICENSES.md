# 素材とライセンス（MERIDIAN）

ゲーム内の素材はすべてこのゲームのためのオリジナル、またはオープンソースのライセンスで同梱・読み込みが許されたものです。有料素材・有料 API・実在の企業ロゴ・実在の国旗は使っていません。

## 世界経済（v9 で追加）

| 素材 | 作り方 | ライセンス |
|---|---|---|
| 世界地図 | `src/ui/components/wx/mapgen.ts` が乱数を使わない決定的な手順で架空の5大陸と22か国の領域を生成し、Canvas に点描で描く。実在の地形・地図データ・地図 API は使っていない | 本体と同じ |
| 国旗（22か国） | `Flag.tsx` が模様・3色・紋章の組み合わせから SVG を生成。実在の国旗と同じ配色・模様にならないよう配色を選んでいる | 本体と同じ |
| 企業ロゴ（約180社） | `CompanyLogo.tsx` の16種の幾何学マークとティッカーの頭文字から SVG を生成。実在企業のロゴ・商標・書体は使っていない | 本体と同じ |
| 国名・都市名・通貨名・中央銀行名・企業名・人物 | すべて創作。通貨記号も実在の通貨記号（$・€・£・₹・₩ など）を避け、独自の記号・略号にしている（テストで確認） | 本体と同じ |
| 経済メディア「メリディアン・エコノミック・タイムズ（MET）」 | 架空のメディア。実在の新聞・通信社の題字・書体・紙面は模倣していない | 本体と同じ |
| 世界経済の BGM（3曲）・効果音（中央銀行・危機・技術・IPO・政府の5種） | 既存の音と同じく Web Audio API による実行時合成のオリジナル（`AUDIO_LICENSES.md`） | 本体と同じ |

現実の国・企業との着想の対応表は開発資料（`docs/COUNTRY_DATABASE.md`、`docs/COMPANY_INSPIRATIONS.md`）だけにあり、ゲーム画面には表示しません。社名・ロゴ・事業説明は実在企業と混同されないように作っていますが、商標の網羅的な調査（各国の商標データベースでの照合）は行っていません。公開・販売の前には専門家による確認を推奨します。

## フォント

| フォント | 入手元 | ライセンス |
|---|---|---|
| Manrope / JetBrains Mono / Cinzel | npm `@fontsource/*`（同梱） | SIL Open Font License 1.1 |
| Zen Kaku Gothic New / DotGothic16 / Noto Serif JP | Google Fonts（読み込み） | SIL Open Font License 1.1 |

## ライブラリ

| ライブラリ | 用途 | ライセンス |
|---|---|---|
| preact / @preact/signals | 画面 | MIT |
| lightweight-charts | チャート | Apache-2.0（チャート内に TradingView の表記が出る） |
| lucide-preact | アイコン | ISC |
| fflate | セーブデータの圧縮 | MIT |
| vite / vite-plugin-singlefile / @preact/preset-vite / vitest / typescript | ビルド・テスト（開発時のみ） | MIT / Apache-2.0 |

世界経済の追加では新しいライブラリは加えていません（地図は Canvas、供給網の図は SVG を直接描画）。

## 音

`AUDIO_LICENSES.md` を参照（すべて実行時合成のオリジナル）。
