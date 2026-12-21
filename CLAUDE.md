# CLAUDE.md — MERIDIAN 開発メモ

ブラウザで動く日本語の経済ゲーム（株式投資・起業・不動産・カジノ・宝くじ・競馬・世界経済。コンビニ経営は v20.2、人生モード・国家運営モード・ライバル機能は v38 で終了）。Vite + Preact + @preact/signals + TypeScript、単一 HTML にビルドする。

## コマンド

```bash
npm run dev            # 開発サーバー
npm test               # Vitest（約3分）
npx tsc --noEmit -p .  # 型検査
npm run build          # dist/index.html（単一ファイル）
npx vite preview --port 4173 && python3 scripts/e2e.py   # ブラウザ総合テスト
```

## 構成

- `src/engine/`：UI に依存しないシミュレーション。残高を変える処理はすべて `Game`（`game.ts`）経由
- `src/engine/wx/`：世界経済。`WorldEconomy` が `Game.step()` から呼ばれる（`wx.day()` は国内経済の後、`wx.tick()` は株価の前）。設計は `docs/WORLD_ECONOMY.md`
- `src/engine/wx/macro.ts`：v12 の拡張（支出面のGDP・金利の時間差・銀行・物価の内訳・利回り曲線・人口・財政）。各国の `c.mx`。公表値は `w.pub`、アナリストは `w.analysts`。画面に出すのは公表値（内部の真の値は出さない）
- `src/engine/wx/world/`：v18 の国・地域（199。`data.ts` に1行1か国・基準年2023・出典と品質）。詳細22か国以外は `lite.ts`（独自の乱数 `w.lite.rs`・段階計算）。ユーロ・固定相場 `unions.ts`、国別の出来事 `events.ts`／`run.ts`、22品目の貿易 `trade.ts`、12の国際組織 `orgs.ts`、世界地図の国の形 `geo.ts`（Natural Earth を `scripts/geo_build.py` で変換）。画面に出す値は `game.wx.viewsCached()`。設計は `docs/WORLD_COUNTRIES.md`
- `src/engine/wx/flow/`：v13 のイベント（テンプレート方式・282種。重要度5段階・連鎖・クールダウン・効果の上限）。定義は `t_*.ts` に1件ずつ。状態は `s.wx.flow`、乱数は独立。設計は `docs/EVENT_FLOW.md`
- `src/engine/conv/`：コンビニ経営。収益モデルの係数は `data.ts` の `CONV_MODEL`・`CONTRACTS`（ゲーム独自の設定値）。経費は `DayRecord` の各項目（営業利益は `opProfit`）。店舗イベントは `sim.ts` 末尾の `STORE_EVENTS`・`CHAIN_EVENTS`（独立した乱数 `c.evSeed`）。ダッシュボードの集計は `report.ts`
- `src/engine/lco/`：v20 の標準銘柄（573社・84業種・18性格）・全銘柄の一覧・国／業種／スタイル別ETF（72本）。画面は `ui/pages/stocks/`
- `src/engine/funds/`：投資信託・ETF・積立（`FundSim` は Extension。基準価額は組入企業から計算）。設計は `docs/FUNDS_AND_PLANS.md`
- `src/engine/career/`：仕事・キャリア・学習（`CareerSim` は Extension。独自の乱数 `career.rs`）。設計は `docs/CAREER_SYSTEM.md`
- `src/engine/career/roadmap*.ts`：キャリアロードマップ（v26.4・セーブ v32。`s.career.road`、`CareerSim.road` の `RoadmapSim`）。目標は `roadmap_data.ts` の `ROAD_GOALS` に1行（どの職業も `job:<職業id>` で目標にできる）。計画 `roadmap.ts` の `planRoute` は乱数なし・状態を変えない（仮の自分 `Prof` で講座・学校・資格・実務経験を逆算。6ルート `ROUTE_KINDS`）。実行は `roadmap_sim.ts`（`CareerSim.stepDay` から1日1回。自動受講は既存の `enroll` を通す。資格試験・出願・入学・転職・起業は必ず確認 `ask`。目標は自動で変えず変更案 `prop` を出すだけ）。画面は `ui/pages/career/roadmap.tsx`（`/career/roadmap`・`/career/roadmap/pick`・`/career/roadmap/goal/<id>`）。確認 `npx vitest run tests/roadmap.test.ts`、ブラウザ `node scripts/e2e_roadmap.mjs http://localhost:4173/`
- `src/engine/advisor/`：パーソナルアドバイザー（`AdvisorSim` は Extension。エンジン側は外部AIなし・乱数なし・公開情報だけを読む。助言・通知・売買提案を行う。注文は既存の売買処理で実行する。プレイヤーが確定したとき、または自動運用（`s.advisor.auto.on`。初期値はオフで、プレイヤーがオンにしたときだけ）の1日1回の点検のとき。カジノ・宝くじ・競馬の自動ベットは作らない。提案の追跡と成績は `advisor/trade.ts`）。設計は `docs/ADVISOR_SYSTEM.md`
  - v25 常駐のAIチャット：データを読む共通の入口 `advisor/tools.ts`（読み取り専用。内部の乱数・未公表の値を返さない）、知識ベース `advisor/kb.ts`、質問の読み取りと回答 `advisor/chat/`（`AdvisorSim.chat`）。画面は `ui/chat/`（常駐タブ `Dock`・パネルと確認ダイアログ `Panel`・エンジンの切り替え `engines.ts`。ブラウザ内AI・外部AIは任意で、UI層だけに置く）。操作は必ず確認ダイアログから既存の処理を呼ぶ。会話の履歴はセーブデータに入れず端末に保存。APIキーをソース・セーブ・書き出しに入れない
  - v26.4.2 ブラウザ内AIの iPhone 対応：モデルは軽量（LFM2.5-350M・スマホの標準）と標準（`engines.ts` の `LOCAL_TIERS`）。指示文と資料の形は `ui/chat/localPrompt.ts`。ゲーム専用の軽量モデルの学習は `scripts/train/`（README）、置き場所は `GAME_MODEL_REPO`
- `src/engine/solo/`：小さな個人事業（v26.3・セーブ v31。`SoloSim` は Extension。序盤の稼ぎ口で、コンビニ終了で消えた分を補う。業種は `SOLO_DEFS` に1行。1業種1つ・レベル上限8・費用の伸び1.6倍で後半は頭打ち。独自の乱数 `s.solo.rs`。取引履歴の区分 `solo`）。画面は `ui/pages/Solo.tsx`（`/solo`）。確認 `npx vitest run tests/solo.test.ts`
- `src/engine/bank/`：銀行・金融（v27・セーブ v33。`BankSim` は Extension、`game.bank`。状態 `s.bank`、独自の乱数 `s.bank.rs`）。銀行 `data.ts` の `BANK_DEFS` に1行、NPC銀行の経営 `npc.ts`、金利 `calc.ts`（貸出金利の下限＝預金の最高金利＋1%）、信用スコア `credit.ts`（不動産ローンのスコアと共通）、会社の借入 `corp.ts`（`f.loans` に `bank` 付きで追加）、助言 `advice.ts`。破綻・公的資金・合併は `sim.ts` の `resolve`、判断カード `bankrisk`／`bankfail`／`bankdef`。画面は `ui/pages/bank/`（`/bank`・`/bank/deposit`・`/bank/loan`・`/bank/score`・`/bank/banks`・`/bank/b/<id>`・`/bank/corp`・`/bank/cb`・`/bank/history`）。設計は `docs/BANK_SYSTEM.md`。確認 `npx vitest run tests/bank.test.ts`、ブラウザ `node scripts/e2e_bank.mjs http://localhost:4173/`
- `src/engine/vc/`：ベンチャー投資・未上場株式（v29・セーブ v34。`VentureSim` は Extension、`game.vc`。状態 `s.vc`、独自の乱数 `s.vc.rs`）。1社の計算は `core.ts`（調整値 `TUNE`）、誕生・精算・VCファンドは `sim.ts`、アドバイザーは `advice.ts`（公開情報と調査の結果だけ）。上場すると `Game.listVenture` で株式市場の銘柄になり、株は `s.holdings` へ（ロックアップ `s.vc.lock` は `checkQty` が守る）。判断カードは `decide.ts` の `vc*`。画面は `ui/pages/venture/`（`/venture`…）。設計と結果の分布は `docs/VENTURE_SYSTEM.md`。確認 `npx vitest run tests/vc.test.ts`、分布 `VC_PROBE=1 SEEDS=1,2,3 M=600 npx vitest run tests/vc_probe.test.ts`、ブラウザ `node scripts/e2e_venture.mjs http://localhost:4173/`
- `src/engine/politics/`：選挙・政党・政治（v30・セーブ v35。状態 `s.wx.pol`、独自の乱数 `st.rs`。`WorldEconomy.day` から `polDay`）。初期データ `data_inst.ts`（199か国の制度）・`data_parties.ts`（42か国の政党と議席。2026年12月時点、品質 A/B/E）。議席の配分 `seats.ts`、連立 `coalition.ts`、政策36分野と法案39種 `dims.ts`、日々の処理 `sim.ts`、画面・アドバイザー用の読み取り `view.ts`・`advice.ts`。法案は既存の政府の政策（`c.policies`・`L.pol`）に登録できるものは登録して二重にかけない。公表された支持率（`poll`）とゲーム内の支持率（`sup`）を混ぜない。実在の人物をゲーム内の出来事に出さない。画面は `ui/pages/politics/`（`/politics`…、開票速報 `live.tsx`）。設計は `docs/POLITICS_SYSTEM.md`。確認 `npx vitest run tests/politics.test.ts`、100年 `POL_LONG=1 npx vitest run tests/politics.test.ts -t 100年`、ブラウザ `node scripts/e2e_politics.mjs http://localhost:4173/`
- `src/engine/politics/people/`：政治家・指導者の交代・世代交代（v30.1・セーブ v36。状態 `s.wx.pol.pp`、独自の乱数 `pp.rs`。`polDay` の中で `pplDay` と政治の出来事のフック `pplOn*`）。実在の人物（`s='r'`、基準日の資料 `data_real.ts` に1行1人）に能力・性格・方針を付けない・死亡させない。ゲーム開始後の実在の人物の出来事は「ゲーム内の架空の出来事」と書く。架空の人物（`s='g'`）の名前は `names.ts`、役職・任期・後継の仕組みは `rules.ts`（正式な制度とゲームの設定 `game` を分ける）、交代は `sim.ts`、画面用の読み取り `view.ts`、アドバイザー `advice.ts`、セーブ `pack.ts`。画面は `ui/pages/politics/people.tsx`（`/politics/p/<id>`・国の「人物」タブ `/politics/c/<ISO>/people`・歴代の指導者）と似顔絵 `Avatar.tsx`。設計は `docs/POLITICS_PEOPLE.md`。確認 `npx vitest run tests/people.test.ts`、長期 `PEOPLE_LONG=1 npx vitest run tests/people.test.ts -t 100年`、ブラウザ `node scripts/e2e_people.mjs http://localhost:4173/`
- `src/engine/politics/agenda/`：政党・公約・選挙と経済（v41・セーブ v44。状態 `s.wx.pol.ag`、独自の乱数 `ag.rs`。`polDay` の中で `agDay`・`agEffects`、選挙・組閣・予算・法案・党大会はフック `agOn*`・`agShift`・`agTurnout`）。公約 `Pledge`→連立合意 `Deal`→施策 `Measure`→既存の法案 `Law`（`law.m`）を ID でつなぐ。30政策 `catalog.ts`（`LAW_MAP` に P番号・改廃 `rpP..` を登録。`LAWS` には足さない）、税率などは水準 `c.lv`（施策ごとの内訳・範囲 `LVL_RANGE`）、有権者8集団 `voters.ts`、制度の表と資料 `inst.ts`（表にない国は推定）。市場は予想の値の差だけに反応（`reprice`）。独立した中央銀行は政府の利下げの要求で金利を動かさない。公約はゲームが作ったもの（`src:'gen'`）で、結果は「このセーブ内のシミュレーション」と表示。実在の人物に方針を付けない。画面は `ui/pages/politics/agenda.tsx`（`/politics/cal`・国の `pledge`／`track` タブ・開票速報の組閣）。設計は `docs/POLITICS_AGENDA.md`。確認 `npx vitest run tests/politics_agenda.test.ts`、分布 `AGENDA_PROBE=1 Y=20 SEEDS=1,2,3 OUT=docs/sim/politics_agenda.json npx vitest run tests/politics_agenda_probe.test.ts --silent=false`、ブラウザ `node scripts/e2e_agenda.mjs http://localhost:4173/`
- `src/engine/rivals/`：ライバル・資産家ランキング・人間関係（v31〜v37）。**v38 でユーザーの指示により終了**（`features.ts` の `RIVALS_ENABLED = false`・`rivalsOn()`）。画面（`ui/pages/rivals/`・ホームのカード・`/rivals`）は削除。新しいゲームには人物を作らず、参加の確認も出さない。ライバルのいるセーブは読み込み時に `RivalSim.close` で1回だけ精算（持分・貸付は総資産に数えていた額を現金に、借入は現金から返済、足りない分は負債のまま月1回 `closedDebt`。対決・判断カード `rv*`・会社への提案は取り下げ。純資産は変えない）。`s.rv` とエンジンのコードは旧セーブのために残す。ライバルの実績は解除済みのものだけ表示。試験は先頭で `testFlags.rivals = true`。確認 `npx vitest run tests/rivals_closed.test.ts tests/rivals.test.ts`。設計の記録は `docs/RIVALS_SYSTEM.md`
- `src/engine/wx/geopolitics/`：世界情勢（v32・セーブ v38。状態 `s.wx.geo`、独自の乱数 `g.rs`。`WorldEconomy.day` の `polDay` の後に `geoDay`・`geoEffects`）。社会不安・デモ〜内戦（国内6段階）・外交関係・制裁・紛争〜世界規模の戦争（国際7段階）・和平・復興。調整値は `data.ts`（頻度 `DOM_DIRECT`・`DOM_ESC`・`INTL_DIRECT`・`INTL_ESC`、影響の総額 `DOM_STK`・`INTL_STK`）。世界緊張度は `g.tn`（既存の `w.tension` は使わない）。政権交代は `pol.gq` に依頼を入れ `politics/sim.ts` の `geoRequest` が処理（独自の政権システムを作らない）。置き換えた旧イベントは `replaced.ts`（二重に起こさない）。市場への効果は受け皿（`EvAcc`・軽量国の年率）へだけ足す。判断カード kind `geo`、ライバルAIは `rivals/market.ts` の公開情報だけ。画面は `ui/pages/world/geopolitics/`（`/world/geo`…）と世界地図の表示モード。出来事はすべて架空と表示する。設計は `docs/GEOPOLITICS_SYSTEM.md`。確認 `npx vitest run tests/geopolitics.test.ts`、分布 `GEO_PROBE=1 Y=10 SEEDS=1,2,3 npx vitest run tests/geopolitics_probe.test.ts --silent=false`、ブラウザ `node scripts/e2e_geo.mjs http://localhost:4173/`
- `src/engine/wx/geopolitics/military/`・`geopolitics/armed.ts`：軍事力・紛争の被害と長期化（v35・セーブ v41）。初期データ `military/ref.ts`（199か国。`scripts/mil/build_ref.py` が仕様書の表から生成。「?」不明・「-」対象外を0にしない。資料の利用条件は `data.ts` の `MIL_SOURCES`、確認前の資料を公開ビルドに収録しない）。年次の軍事力 `mil.ts` の `milDay`（240日ごと・全国を計画してから一括反映・独自の乱数 `g.mil.rs`。不明は不明のまま、0は0のまま、最低1台の架空の増加を作らない。核弾頭は退役で総在庫が減らず解体で減る）。通常戦力の参考指数 `indexOf`（欠けた国は順位なし・連合は元の値を合計）。武力紛争（国際 Lv3 以上・内戦）の人的被害・経済損失の台帳と長期化・停戦の段階・違反・再燃・凍結は `armed.ts`（係数はすべてゲームの仮定 `armdata.ts`、独自の乱数 `g.ars`）。終結後は年表の `GeoHist.sum`（終戦報告）。画面 `ui/pages/world/geopolitics/military.tsx`（`/world/geo/mil`・`/world/geo/mil/<ISO>`、出来事の詳細のタブ）。設計は `docs/MILITARY_CONFLICT.md`。確認 `npx vitest run tests/military.test.ts`、分布 `CONFLICT_PROBE=1 N=300 npx vitest run tests/conflict_probe.test.ts --silent=false`、ブラウザ `node scripts/e2e_military.mjs http://localhost:4173/`
- `src/engine/wx/geopolitics/war/`：遠隔参戦・実効戦力・占領と講和・領土台帳（v42・セーブ v45。状態 `s.wx.geo.war`、独自の乱数 `ws.rs`。`geoDay` の中で `warOpen`・`warStep`（5日ごと）・`warEnd`・`warYear`）。距離で交戦を禁止せず、Lv3〜7 は地理の区分（陸上の隣接1・近海0.7・遠隔0.15、`war/geo.ts`。隣接は `war/adj.ts` を `scripts/mil/build_adj.py` で生成）ごとに重みを配る。第三国の役割（仲介・制裁・経済支援・軍事援助・限定参戦・全面参戦）は30日ごとに再評価し、90日は変えない・両陣営に入らない・制裁の同調国は自動で参戦しない。実効戦力 `force.ts`（配分×到着×即応性×継戦能力、欠けた項目は抽象判定に戻す）。国は仮想区画（`ISO-番号`、実在の行政区・係争地ではない）に分け、台帳 `ws.r` は変化した区画だけ。画面の国別の人口・GDP は `viewAll` の最後の `applyTerrViews` で反映（元の値 `CountryView.raw`）。講和 `warEnd` は既定で国境の維持、割譲は1条約1区画・首都と最後の区画は不可・条約 id で二重に実行しない、交換は一括。画面は `ui/pages/world/geopolitics/war.tsx`（出来事の詳細の先頭・`/world/geo/terr`）。設計は `docs/WAR_V5.md`、軍事費の国別の一覧 `docs/MILEX_COVERAGE.md`。確認 `npx vitest run tests/war_v5.test.ts`、分布 `WAR_PROBE=1 Y=50 SEEDS=1,2,3 OUT=docs/sim/war_v5.json npx vitest run tests/war_probe.test.ts --silent=false`、ブラウザ `node scripts/e2e_war.mjs http://localhost:4173/`
- `src/engine/lifetime/`：人生モード（v33〜v37）。**v38 でユーザーの指示により終了**（`features.ts` の `LIFE_ENABLED = false`・`lifeOn()`）。画面（`ui/pages/life/`）と新規開始は削除し、遊び方は無限モードだけ。人生モードのセーブは読み込み時に `Game.closeLifetimeMode`（`LifetimeSim.endMode`）で無限モードに切り替える（1回だけ。子ども時代のセーブは本人の貯金と独立祝いを現金に。生活費の未払い・奨学金は負債のまま月1回返済＝`carryDay`）。エンジンのコードは旧セーブのために残す。人生モードの試験は先頭で `testFlags.life = true`。確認 `npx vitest run tests/lifetime_closed.test.ts tests/lifetime.test.ts tests/lifetime_birth.test.ts tests/lifetime_endless_fp.test.ts`
- 国家運営モード（v36〜v37、`src/engine/nation/`・`ui/nation/`・ルート `/nation`）：**v38 でユーザーの指示により終了し、コードごと削除**。端末の IndexedDB `meridian-nation` に残っている国家のセーブは読まず、消しもしない（本編のセーブとは別）
- `src/engine/themes/`：世界経済100・株式市場100テーマ（v39・セーブ v42。`ThemeSim` は Extension、`game.th`。状態 `s.th`、独自の乱数 `s.th.rs`。無限モードだけ・`testFlags.themesOff` で停止）。1テーマ1件の定義 `defs_w1.ts`（W01〜W50）・`defs_w2.ts`・`defs_s1.ts`・`defs_s2.ts`（段階 `st`／決着 `fin`／分岐 `go`／連鎖 `sp`／判断 `ask`）、一覧と点検 `registry.ts`。進行 `sim.ts`（発生枠：W 年2〜5件・S 月2〜5件、既存イベントの続編は `w.eventLog`・flow の開始を読んで予約し月 W2・S3 まで。調整値 `TH_TUNE`）。世界経済への効果は `WorldEconomy.day` の flow の後に `themeFx` で受け皿へ（上限つき）。企業の株数・権利・お金は `ops.ts` だけを通す（分割・併合・増資・自社株買い・消却・株主割当・分離上場・公開買付けの応募の拘束・現物配当・優待券・外貨配当の保留・残余財産）。企業ごとの状態は `Company.tc`（売買単位 `lot`・呼値 `tick`・スプレッド `spr`・売買停止 `halt`・自己株 `tr` など）で、`checkQty`・`placeOrder`・`processOrders`・`stepPrices`・`spreadRate` が読む。主要指数の見直し `index_rev.ts`。判断カード kind `th`。画面は `ui/pages/themes/`（`/themes`・`/themes/c/<案件id>`・銘柄の詳細の欄 `StockThemePanel`）、ニュースの `th` で案件へ。対応表 `docs/THEMES_200.md`（表は `THEMES_DOC=1 npx vitest run tests/themes_doc.test.ts` で再生成）。確認 `npx vitest run tests/themes.test.ts`、分布 `THEMES_PROBE=1 Y=5 SEEDS=1,2 npx vitest run tests/themes_probe.test.ts --silent=false`
- `src/engine/corp/`：企業グループ・NPC の自律経営（v40・セーブ v43。`CorpSim` は Extension、`game.corp`。状態 `s.corp`、独自の乱数 `s.corp.rs`（経営）・`s.corp.ds`（決済）。無限モードだけ・`testFlags.corpOff` で停止）。法人台帳（E番号）と株主の台帳 `s.corp.own`（株数）、支配＝過半数（子会社の持株も合算）`core.ts` の `computeCtrl`、連結の純関数 `consol.ts`、案件（K番号。検討→公表→応募→審査→決済→統合）`deal.ts`、経営判断 `strategy.ts`、20業種 `ind20.ts`・商品 `products.ts`・供給網 `supply.ts`・技術7分野 `tech.ts`・国の興亡と通貨統合 `nations.ts`。正本は上場 NPC＝`Company`、未上場＝`Ent.p`、プレイヤーの会社＝`Firm`、持株＝`s.holdings`。プレイヤーへの支払いは `Game.corpSellTendered`（ledger `stock`）。流通株を超えて買えない（`checkQty`）。発行済が減ったら `reconcile`。世界経済への効果は `corpFx`（受け皿・上限つき）、通貨統合は `linkCurrencies` の追加の組。判断カード kind `corp`。画面は `ui/pages/groups/`（`/groups`…）と世界地図の表示モード。設計は `docs/CORP_GROUPS.md`。確認 `npx vitest run tests/corp.test.ts`、長期 `CORP_PROBE=1 Y=30 SEEDS=1,2,3 OUT=docs/sim/corp_long.json npx vitest run tests/corp_probe.test.ts --silent=false`、ブラウザ `node scripts/e2e_groups.mjs http://localhost:4173/`
- `src/engine/sns/`：ゲーム内SNS「Z」（v40。`SnsSim` は Extension、`game.sns`。状態 `s.sns`、独自の乱数 `s.sns.rs`・`testFlags.snsOff`）。材料は公表済みのニュース・検討中の案件の噂（本当）・根拠のない噂（誤り）・公開情報からの予想。噂の真偽 `tr` は画面に返さない（`timeline`）。株価への影響は翌日・1社1日±1.5%まで、否定で6割戻る。プレイヤーの投稿は株価を動かさない、公式の投稿は自分が社長の会社だけ。アカウントは架空（ライバルの人物を作らない）。画面は `ui/pages/z/`（`/z`）
- `src/engine/firm/`：起業・企業経営・株式上場（v14。`FirmSim` は Extension。独自の乱数 `s.firm.rs`）。会社の現金 `Firm.cash` と個人の現金は別。上場した会社は株式市場の銘柄（`Company.pf`）になり、プレイヤーの持分は `s.holdings` が正。設計は `docs/FIRM_SYSTEM.md`
- `src/engine/decide.ts`：重要な判断と自動一時停止（v16）。判断カードは既存の一覧（会社の判断・承認・提案・株主の要求・内定・アドバイザー）から毎回作るものと、`s.dq.q` に保存するもの（資金不足・急落・破綻・世界的な危機・昇進・人員削減など。`detectDaily` が乱数なしで点検）。`Game.pausePolicy` が止めるカードがある間は `Game.step()` が何もしない。選択は `Game.decide(key, choice)`（既存の処理を呼ぶだけ・二重に処理しない）。設計は `docs/DECISIONS.md`
- `src/casino/`：カジノの抽選と配当（純関数）
- `src/assets/casino/`：娯楽の画像素材（v26.6。Codex で生成したシートを `scripts/casino_assets.py <元のフォルダ>` で切り分けた WebP。元のシートは `/mnt/project-files/casino/src/` に置き、リポジトリには入れない。指示文は `/mnt/project-files/casino/codex_casino_prompt.md`）。読み込みは `ui/casinoArt.ts` の `art(名前)`（無ければ従来の図に戻る）。絵は見た目だけで、抽選・配当に関わらない。使っていない素材は単一HTMLが重くなるので出力しない。v43.1：スロットの絵柄（H3〜B と クラシック15種・ロビーのテーブルゲームの印 `lb_ico_*`）はユーザー提供の透明背景のシート `slot_symbols_v2.png`（6×9・9行目の4〜6マスは意図的な空白）。筐体の窓の位置は `scripts/casino_windows.py` が `ui/casinoCabinets.ts` に書き出し、ロビーは窓の後ろに絵柄と機種名を置く。読み込みに失敗した絵は `markArtFailed` で従来の図（SVG）に戻す（空白のマスにしない）。クラシックの「空白」(X) は線と◇の印で描く。確認 `npx vitest run tests/casino_art.test.ts`（8機種の理論還元率が変わらないことも）、ブラウザ `node scripts/e2e_slot_art.mjs http://localhost:4173/`
- `src/audio/`：Web Audio による実行時合成の BGM・効果音
- `src/ui/`：画面。ルートはハッシュ（`'/a/b'` ⇔ `'#a-b'`、セグメント内に `-` を使わない）
  - `ui/nav.ts`：画面の分類（v28：ホーム／投資／仕事／世界／メニュー）・下部ナビ・分類ハブ・機能ランチャー・横断検索・サイドバー・戻る先の唯一の定義。画面を足したらここに1行（`tier` 1主要・2ふつう・3専門的、`keys` は検索の別名）。各アプリの中のタブで検索から直接開きたいものは `DEEP_LINKS`
  - v28 UI/UX（設計と測定は `docs/UX_REDESIGN.md`）：分類ハブ・ページバー・メニュー・横断検索・ボトムシートは `components/Launcher.tsx`、ハブの要点は `pages/Hubs.tsx`、横断検索の索引 `ui/search.ts`（ゲームの状態を読むだけ）、お気に入り・最近使った機能・表示の詳しさは `ui/prefs.ts`（端末の `kabu-casino:ui`。セーブには入れない）。シートは `Sheet`（body 直下に出す）。画面を離れても残す絞り込みは `useKept`。確認 `npx vitest run tests/ui_nav.test.ts`
  - v43 画面スタイル（設計と測定は `docs/SIMPLE_VIEW.md`）：シンプル表示／スタンダード表示。セーブ枠ごとに `s.ui.style`（セーブ v46。無い旧セーブはスタンダード）。読み書きは `ui/display.ts`（`dispStyle`・`isSimple()`・`<html data-disp>`）と `store.ts` の `setDisplayStyle`。開始時の選択 `SaveSlots.tsx` の `StylePicker`、設定の「画面スタイル」。シンプル表示の5分類（ホーム／投資／経営／資産／その他）は `nav.ts` の `SIMPLE_SECTIONS`・`simpleSectionOf`・`simpleGroups`（NAV_GROUPS から振り分けるので画面を足しても漏れない）。画面は `pages/simple/`（ホーム・分類ハブ）、詳しい情報の折りたたみ `components/SimpleFold.tsx`（スタンダードでは中身をそのまま出す）、世界経済の要約 `ui/simpleSummary.ts`。CSS は `styles/simple.css`（既存の部品を変える規則は必ず `[data-disp="simple"]` で絞る）。「表示の詳しさ」（`uiPrefs.mode`：機能一覧の説明の量）とは別。確認 `npx vitest run tests/display_style.test.ts`、ブラウザ `node scripts/e2e_simple.mjs http://localhost:4173/`
  - `ui/actions.ts`：ホームの「対応が必要な事項」（緊急／重要／一般）。`ui/notify.ts`：通知の分類・まとめ・通知一覧
  - `ui/components/Decision.tsx`：判断の画面（中央のポップアップ・結果・判断待ちの帯）。`ui/components/Tiles.tsx`：タイル型メニュー（ロック・件数・並べ替え。株式投資のトップなどで使う）。機能の一覧は v28 から `Launcher.tsx` の `FeatureGrid`
  - `ui/components/Advice.tsx`：画面ごとのアドバイザーの提案（公開情報だけ。根拠・メリット・リスク・確からしさを必ず出す）
  - 見た目は `docs/DESIGN_SYSTEM.md`。色は CSS 変数だけを使う（ライトが標準、ダークも同じ変数で動く）。カジノ・宝くじ・競馬は `.scene-dark`。金額は `format.ts` の `yen`／`shortYen`／`signedYen`（「¥」を使わない）
- `tests/`：Vitest。`wx_harness.ts` は世界経済の長期試験用

## 守ること

- **国は実在・企業は架空**（v18でユーザーの指示により変更）：国名・首都・国旗（絵文字）・通貨名は実在のものを使う。企業名・ロゴ・国内の地名は架空のまま。ゲーム内の出来事・ニュース・経済の動きはすべて架空の未来として表示する（開始画面の注意 `SaveSlots.tsx` の `RealNote`）。企業の着想元の対応表は `docs/COMPANY_INSPIRATIONS.md`（開発専用）にだけ書く
- **現実のお金を扱わない**：入金・出金・換金・決済の機能は作らない
- **ギャンブルの公平性**：カジノ・宝くじ・競馬の確率と配当を、世界経済・資産・過去の結果・賭け方で変えない。抽選は `casinoRng`。自動ベットは作らない。差し引きで負けたときに勝ちの音を鳴らさない。ニアミスを強調しない
- **セーブ**：保有していない銘柄の時間足は保存を省く（v25。海外は保存しない、国内は直近80ティック）。3枠（v17。`save.ts` の `setSlot`・`slotInfos`。枠1は従来のキー `main`／`backup`、枠2・3は `main2`／`main3`。クラウド保存は枠1だけ）。開始資金は `s.startCash`（100万・5,000万・3億円。`START_OPTIONS`）。保存の流れ（v30.1.1）：`saveGame` が localStorage（同期・本体だけ）→ IndexedDB（本体と1分ごとの控え）→ クラウド（待たない）。localStorage が満杯でも IndexedDB には必ず新しいデータを書く。確認 `node scripts/e2e_autosave.mjs http://localhost:4173/`（Safari 相当の容量上限）。既存のセーブを勝手に初期化しない。企業 id を変えない。移行は「足りない項目を追加する」だけにする（`save.ts` の `migrate`、`Game` のコンストラクタ）。形式を変えたら `SAVE_VERSION` を上げ、`tests/wx_migrate.test.ts` のような移行テストを足す
- **乱数**：世界経済は独自の乱数（`s.wx.rs`）。既存の乱数列を変える変更は、既存テストの期待値を壊すので避ける
- **未実装を完成済みとして見せない**：準備中の機能はラベルで明示する
- **共通ウォレット**：現金を動かす処理は必ず取引履歴（`ledger`）に同じ額を記録する（`payCash`／`earnCash`／`ledger`）。コンビニは `bizPay`・`bizSpend`・`bizIncome` が日次でまとめて記録する。`tests/integrity_random.test.ts` が「現金＋注文の拘束金の変化＝履歴の合計」を毎日検査する
- **画面を離れたら止める**：画面で予約したタイマー・アニメーション・連続音は、アンマウント時に必ず止める（画面外で賭け・処理が続かないように）。中断したラウンドの精算額は常に最新に保つ（保留記録を更新）
- **複数タブ**：同じセーブを同時に進めない（`store.ts` の `claimTab`）。保存・時間の進行は `tabInactive` のときは行わない
- **ゲーム時間**：1ティック＝3時間（1日8ティック）、1か月20日、1年240日。速さは停止・1・2・5・10・20倍（1倍＝1ティック1.5秒。20倍は幅440px以下では設定の画面から）。上部の「翌月」（`store.ts` の `skipToNextMonth`）は次の月の1日までまとめて進め、判断待ちで止まる

## AIチャットアドバイザーを変えるとき（v25）

- 回答を足す：必要な数字を `advisor/tools.ts`（読み取りだけ）に、回答を `advisor/chat/reply.ts` の関数と `route()` の1行に。用語は `advisor/kb.ts` に1件（id は変えない）
- 回答からお金・会社を動かさない。出せるのはボタン（`ChatAction`）だけで、実行は `ui/chat/Panel.tsx` の確認ダイアログが既存の処理を呼ぶ（売買の処理を新しく書かない・二重に実行しない）
- 将来の株価を断定しない・利益を保証しない・カジノの勝ち方を出さない・存在しない銘柄を作らない。範囲外の質問は「答えられない」
- 外部AIへの送信は `settings.chat.extOk` が true のときだけ。キーや許可がなければ通信せずに内蔵型が答える
- 確認：`npx vitest run tests/advisor_chat.test.ts`、ブラウザ `npx vite preview --port 4173 & node scripts/e2e_chat.mjs http://localhost:4173/`

## 重要な判断・自動一時停止を変えるとき（v16）

- 判断カードを足すときは `decide.ts` の `detectDaily`（保存する出来事）か `collectDecisions`（既存の一覧から作る）に1つ足し、`crisisCard`／`runCrisis` に選択肢と処理を書く。処理は既存のお金の処理（`payCash`・会社の `borrow`・`raise`・`marketOrder` など）を通す
- 期限切れの自動処理（`dflt`）は「何もしない」側にする（資産を使う判断を勝手に実行しない）
- 世界全体の出来事でも、プレイヤーへの影響が小さいときはカードにしない
- 試験・長期シミュレーションは `decisionsOn=false`（従来どおり）。止める動作は `pausePolicy` を設定した試験で確認する
- 確認：`npx vitest run tests/decide.test.ts`、ブラウザ `python3 scripts/e2e_decide.py http://localhost:4173/`。ほかのブラウザ確認は止めない設定で動かす

## 総合監査（バグ探し）をするとき

- 資金の整合：`npx vitest run tests/integrity_random.test.ts`（長い版は `RANDOM_LONG=1`）。失敗時はシードと直近の操作が表示される
- 再現テスト：見つけた不具合は `tests/audit_regress.test.ts` に修正前に失敗するテストとして足す
- ゲーム全体の長期：`CENTURY=1 npx vitest run tests/game_century.test.ts`（約15分）→ `docs/sim/game_century.json`
- 画面：`python3 scripts/e2e_audit.py http://localhost:4186/ /tmp/audit after`（79画面×11サイズ）、`scripts/e2e_audit_flows.py`、`scripts/e2e_roulette_flow.py`
- 記録：`docs/BUG_REPORT.md`・`docs/TEST_RESULTS.md`・`docs/PERFORMANCE_REPORT.md`・`docs/SAVE_DATA_SPEC.md`
- v24：往復売買・会社の繰り返し操作・境界値・二重処理の検査は `tests/audit_v24.test.ts`。ランダム操作は `tests/random_player.ts` の `setExtended(true)` で新しい操作（標準銘柄・ETF・判断カード・会社の上場/人員/新規事業・クラシック・自己制限）も混ぜる（`integrity_random.test.ts` のシード71・83〜）
- 開発者専用のデバッグパネル（v24）：`npm run dev` のときだけ画面左下に「DEV」。時間の早送り・資金・景気・世界の出来事・株価の暴落/急騰・会社の状態・上場条件・ジャックポット・エラーログ・データ・性能・自動検査（複製で30日）・結果の出力。`src/ui/debug/`（App.tsx で `import.meta.env.DEV` のときだけ読み込むので、公開ビルドには含まれない。`dist/index.html` に「開発ビルドだけ」の文字がないことで確認）。ブラウザ確認 `npx vite --port 5175 & python3 scripts/e2e_devpanel.py`

## 世界経済を調整するとき

1. `npx vitest run tests/wx_shock.test.ts tests/wx_shock12.test.ts tests/wx_macro.test.ts tests/wx_long.test.ts` を回す（長期は約40秒、`docs/sim/wx_long.json` を更新。表は `python3 scripts/wx_report_table.py --write`）
   - 分布の比較：`MACRO_PROBE=1 Y=50 SEEDS=1,2,3 OUT=/tmp/p.json npx vitest run tests/wx_macro_probe.test.ts -t 分布`（成長・物価・金利・景気後退の頻度と間隔・逆イールドの割合・処理時間）
   - 1国の内訳の推移：`MACRO_TRACE=1 C=armelia Y=20 npx vitest run tests/wx_macro_probe.test.ts -t 内訳`（/tmp/trace.tsv）
2. 結果の表と経緯を `docs/ECONOMY_SIM_REPORT.md` に反映
3. 値は `soft()`／`clamp()` で範囲を決め、イベントの効果は日々の受け皿に足す（状態に直接積み上げない）

## ファンド・積立を変えるとき

- ファンドに独自の値動き（乱数）を足さない。世界経済の効果は企業の株価を通して届く（二重にかけない）
- 売買・分配で資金が増えないこと（購入で基準価額が変わらない、売却は切り捨て）を `tests/funds.test.ts` で確認する
- 積立は日付が変わるときに1日1回。二重購入の防止はプランの `lastDay` と実行ID（`プランID@日`）
- 長期の検証：`FUNDS_LONG=1 npx vitest run tests/funds_long.test.ts`（約8分）→ `docs/sim/funds_long.json`

## 配当を変えるとき

- 配当は `src/engine/dividends.ts`（企業の `c.dv`）。株価に対する固定利回りで払わない（年1回、利益・CF・方針で年間DPSを決め直す）。設計は `docs/DIVIDENDS.md`
- 支払いは `Game.stepDividends`：権利落ち日に権利を `divEnt` に確定、支払日に `ledger('dividend')` と同額を現金に。二重払いは `divBook.paidKeys` で防ぐ
- 権利落ち日の株価調整を外さない（無料の利益が出る。`tests/audit_regress.test.ts`「配当落ち」）
- 画面の予想と実績を混ぜない（`divview.ts`）。安全性スコアは「推定値」と表示する
- 確認：`npx vitest run tests/dividends.test.ts`、戦略比較 `STRAT_LONG=1 npx vitest run tests/strategy_long.test.ts`（約8分）→ `docs/sim/strategy_long.json`、ブラウザ `python3 scripts/e2e_dividend.py http://localhost:4186/`

## 標準銘柄・ETFを変えるとき（v20）

- 標準銘柄（約570社）は `src/engine/lco/`。会社の設定は `catalog.ts` の `lcoDef(通し番号)` から作り直す（乱数のシードは固定）。`SUBINDS`・`ADD_BY_ISO`・性格の並びを変えると既存セーブの会社が別物になるので、追加は末尾だけ
- 日々の動きは `sim.ts` の `stepLco`（`Game.stepLco` が日付の変わり目に前日分を1回）。乱数は銘柄×日のハッシュ（`mkRng`）で、メイン・世界経済の乱数を使わない
- 売買するときは `Game.promoteLco` で詳しい銘柄（id `L番号`・`c.lidx`）にする。元には戻さない。国内なら株価指数の基準を合わせる
- 一覧・スクリーナー・ランキングは `view.ts` の `allStockRows`（詳しい銘柄と同じ形の行）。財務の健全度は1〜5
- ETF（72本）は `etf.ts`。基準価額＝1口あたりの現金＋Σ株数×株価。分割（`splitLco`・`splitStock`）では組入株数も直す
- 企業ロゴ（v20.1）：素材は `src/engine/logo/motifs.ts`（図柄・枠）、判別は `classify.ts` の `logoFor`（細かい業種→社名→産業→セクター）。業種を足したら `SUB_RULES`・`IND_RULES`・`FIRM_RULES` にも1行（`tests/logo.test.ts` が全業種の対応を検査）
- 版を上げたら `vite.config.ts` の `APP_VERSION` も変える（画面の「その他」「設定」に出る）
- 確認：`npx vitest run tests/lco.test.ts`、長期 `LCO_LONG=1 npx vitest run tests/lco_long.test.ts` → `docs/sim/lco_long.json`、ブラウザ `python3 scripts/e2e_stocks.py http://localhost:4173/`

## 株価の動き方を変えるとき（v19）

- 統計と出典は `src/engine/market_stats.ts`、モデルの部品は `src/engine/pricemodel.ts`。設計と検証結果は `docs/MARKET_MODEL.md`
- その日の衝撃は `dayDraws`（シードと日から作る別の乱数）で1日1回。メインの乱数・世界経済の乱数を余計に使わない（使うと世界経済のテストの道筋が変わる）
- 確認：`npx vitest run tests/pricemodel.test.ts`、測定 `MKT_PROBE=1 Y=10 SEEDS=1,2 npx vitest run tests/market_real.test.ts -t 測定`、長期 `MKT_LONG=1 Y=50 SEEDS=1,2,3 npx vitest run tests/market_real.test.ts -t 長期`（約10分）→ `docs/sim/market_real.json`

## 国・地域を変えるとき（v18）

- 国の追加・修正は `src/engine/wx/world/data.ts` に1行。ISO は変えない（セーブに保存される）。統計の値には品質（A/B/E）を付け、推定値は画面で「推定」と表示する
- 国別の出来事は `world/events.ts` に1件。名前だけ言い換えた水増しはしない（`tests/world_real.test.ts` が題名の重複を検査）
- 確認：`npx vitest run tests/world_real.test.ts`、長期 `WORLD_LONG=1 npx vitest run tests/world_real.test.ts -t 長期`（約3分）→ `docs/sim/world_long.json`、ブラウザ `python3 scripts/e2e_world_real.py http://localhost:4173/`

## 企業・国を追加するとき

- 企業：`src/engine/wx/companies.ts`（海外は `FOREIGN_SEEDS`、国内は `HOME_PROFILES`）。id は海外 `w<ティッカー>`、ティッカーは一意。既存の id は変えない
- 国内企業の追加は `data.ts` の `COMPANY_SEEDS_EXTRA`（本表に足すと新規ゲームの id c0.. がずれる）。高配当企業は `wx/companies_div.ts`
- 国：`src/engine/wx/countries.ts`（`CountryId` 型にも追加）。旧セーブには `WorldEconomy.ensure()` が自動で補う

## 仕事・キャリアを変えるとき

- 職業・スキル・講座・資格・学校はデータ定義（`src/engine/career/*.ts`）に1行足せば増える。id は変えない（セーブに保存される）
- 日次処理は `stepDay` で前日分を1回だけ（`lastDay`）。給与・経験値の二重加算がないことを `tests/career.test.ts` で確認
- スキルの事業効果は上限付き。投資・ギャンブルの結果をスキルで変えない
- 長期の検証：`CAREER_LONG=1 npx vitest run tests/career_long.test.ts`（約10分）→ `docs/sim/career_long.json`、結果は `docs/CAREER_SIM_REPORT.md`
- ブラウザ確認：`python3 scripts/e2e_career.py http://localhost:4185/`

## コンビニ経営の終了（v20.2）

- ユーザーの指示でコンビニ経営は終了した。`src/engine/features.ts` の `CONV_ENABLED = false`（画面）と `convOn()`（エンジン）。コードは残しているが、画面には出さず、`openStore` は失敗する
- 店舗のあるセーブは `Game.closeConvBusiness()`（コンストラクタから）で全店を売却して現金に。2回目以降は何もしない
- 起業の「コンビニ」業種は `convLinked()` が false なので、普通の業種として動く
- `s.conv` の物価・賃金の水準（`priceLevel`・`wageLevel`）はほかの機能が使うので、日々の締め（`closeDay`）は動かし続ける（乱数の使い方も変えない）
- コンビニの試験（`tests/conv*.test.ts` など）は先頭で `testFlags.conv = true` にして、残っている処理を確かめる。終了の動作は `tests/conv_closed.test.ts`

## コンビニ経営・世界経済イベントを変えるとき（v13）

- コンビニの調整：`npx vitest run tests/conv_balance.test.ts --silent=false`（店舗タイプ×立地の日販と月間営業利益の一覧）→ `tests/conv_long.test.ts`（1年・5年・10年。約2分）
- 目安：日販は小型40万・標準60〜70万・大型100万・都市型150万円前後、月間営業利益（20日）は標準で20〜60万円。本部負担（光熱費・廃棄）は純額だけ計上する（二重に数えない）
- 経費を足すときは `DayRecord` に項目を足し、`extraCosts`・`DAY_KEYS`・`report.ts` の `COST_ITEMS` に入れる（旧セーブは0として扱う）
- イベントの追加：`src/engine/wx/flow/t_*.ts` に1件足す → `npx vitest run tests/flow_events.test.ts tests/wx_long.test.ts`。`fx.conv` は景気・物価・原材料・原油を通らない経路だけ
- 長期の世界経済が従来の範囲に収まるよう、効果は `SEV_SCALE`（重要度ごとの係数）・`CAP`（1日の上限）・`BALANCE`（好材料と悪材料の釣り合い）で調整する。頻度（`FLOW_RATE`）とは別

## カジノ・ジャックポットを変えるとき（v21・v22）

- ジャックポットは `src/engine/jackpot.ts`（`s.jp`）。3種類の初期額・積立率・定数Kは `JP_TIERS`。1回の当選確率は「賭け金÷K」で、プレイヤーとNPCで同じ。資産・損益・過去の結果で変えない
- NPCは `stepJp`（`Game.step()` から1ティック1回、`last` で二重処理を防ぐ）。賭け金の合計を景気・失業率・賃金・観光客・時間帯から決める。乱数は独自の `s.jp.rs`（当たり・外れで使う数を変えない）。メイン・カジノの乱数を使わない
- プレイヤーの抽選は `playerSpinJp`（`casinoRng`）。当たるのは一番高い種類の1つだけ。お金の動きは既存の `casinoSettle`（ledger）を通す
- ゲームごとの成績は `s.cstats`（`casinoSettle` で更新）
- v22：カジノの世界（NPC）は `src/engine/casinoWorld.ts`（`s.cw`。`stepJp` の直後に1ティック1回。スロットのNPCの賭け金 `s.jp.turnover` から割合でゲームごとの売上・利用者を出す。乱数は独自の `s.cw.rs`。プレイヤーのお金は動かさない）
- v22：プレイヤーの記録と自己制限は `src/engine/casinoPlay.ts`（`s.cplay`）。賭けを断るのは `Game.casinoDebit`（理由は `casinoDenied`）。画面は `components/casino.tsx` の `casinoBet` を使う（直接 `casinoDebit` を呼ばない）。連続プレイ時間は `ui/casinoSession.ts`
- v22：テーブルの上限は `src/casino/tables.ts`（確率・配当はテーブルで変えない）。クラシックスロットは `src/casino/classic.ts`（RTPは `computeClassic` の数え上げ。配当を変えたら `tests/classic_slots.test.ts`）
- 確認：`npx vitest run tests/jackpot.test.ts tests/casino_world.test.ts tests/classic_slots.test.ts tests/integrity_random.test.ts`、ブラウザ `python3 scripts/e2e_casino_v21.py http://localhost:4173/`・`scripts/e2e_casino_v22.py`

## 起業・企業経営を変えるとき（v14）

- 会社から個人へのお金は役員報酬（`exec`）・配当（`dividend`）・株式の売却（`firm`）だけ。必ず `host.pay`／`host.earn` を通す
- 総資産に足すのは非上場株の評価額×直接の持分だけ（`FirmSim.assets()`）。上場株は保有株、子会社は親会社の評価額に含める（二重に数えない）
- 増資は `issueMath`、買収代金は買い手の会社の現金・借入・新株から。無からお金・株を作らない
- プレイヤーの会社の銘柄（`c.pf`）は NPC の上場廃止・経営危機・配当の対象から外す。財務は `syncListed` で毎日同期
- 業種は `industries.ts` に1行、イベントは `events.ts` に1件足せば増える（id は変えない）
- 経営アシスト（v23）は `src/engine/firm/assist.ts`（`analyzeFirm`：乱数なし・会社の状態を変えない。設定と閉じた提案は `firm.assist`）。画面は `ui/pages/firm/Assist.tsx`（概要の上部の `AssistPanel`、ほかのタブの `AssistMini`、用語の `Q`）。提案を足すときは、実行できる条件（解放・現金）と向き（`dir`）・組（`group`）を必ず付ける（矛盾する提案を同時に出さない）。確認 `npx vitest run tests/firm_assist.test.ts`、ブラウザ `python3 scripts/e2e_firm_assist.py http://localhost:4173/`
- 拠点の建設の見積もり（v26.1）は `firm/unitquote.ts` の `unitQuote`（乱数なし・状態を変えない。建設費は `FirmSim.unitCost` で `buildUnit` と同じ額）。画面は `ui/pages/firm/UnitBuild.tsx`（確認中は `store.ts` の `holdTime` で時間を止める）。v26.0 の施設（`s.fac`）は廃止し、旧セーブは `save.ts` の `dropFacilities` で帳簿価額を会社の現金に戻す。確認 `npx vitest run tests/firm_unitquote.test.ts`、ブラウザ `node scripts/e2e_unitbuild.mjs http://localhost:4173/`
- 会社の清算の見積もり（v26.2）は `firm/liquidquote.ts` の `liquidationQuote`（`windUp` と同じ順番・率 `LIQ_RATE`。乱数なし・状態を変えない）。画面は `ui/pages/firm/Liquidate.tsx`（資金調達の画面から。確認中は時間を止める）。上場中の会社は清算できない。確認 `npx vitest run tests/firm_liquidquote.test.ts`、ブラウザ `node scripts/e2e_liquidate.mjs http://localhost:4173/`
- 確認：`npx vitest run tests/firm_core.test.ts tests/integrity_random.test.ts`、長期 `FIRM_LONG=1 npx vitest run tests/firm_long.test.ts`（約20分）→ `docs/sim/firm_long.json`、ブラウザ `python3 scripts/e2e_firm.py http://localhost:4173/`
