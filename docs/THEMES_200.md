# 世界経済100・株式市場100テーマ（v39・セーブ v42）

仕様書「MERIDIAN 無限モード拡張｜世界経済と株式市場」（W01〜W100・S01〜S100）の実装の記録。コードは `src/engine/themes/`、画面は `src/ui/pages/themes/`。

## しくみ

- **案件**：発生した1件を案件（`ThCase`）として、予兆・噂・初報・確定 → 続報・延期・撤回 → 決着 を同じ案件IDで追う。ニュースは `NewsItem.th` で案件につながり、画面 `/themes/c/<id>` に経過・連鎖・関連ニュースを出す。画面に出すのは公表された見出しと次の確認の目安だけで、結果・乱数・売買の正解は出さない。
- **乱数**：テーマは独自の乱数 `s.th.rs` だけを使う。メイン・世界経済・flow・カジノ・標準銘柄の乱数は使わない。既存イベント（`events.ts` の48種・flow のテンプレート）の抽選・候補は変えていない。
- **発生枠**：W は年ごと、S は月ごとに目標件数（2〜5件）を先に決め、残り件数÷残り日数の確率で1件ずつ選ぶ（テーマの数を増やしても頻度は比例して増えない）。続報・連鎖・権利処理・指数の見直しは枠に数えない。既存イベントの続編は月に W2件・S3件まで。
- **既存の拡張**：既存イベントの開始（`w.eventLog`・flow のイベント）を毎日読み、拡張テーマの続編を時間差で予約する。旧セーブは読み込み時点から読むので、過去の出来事の続編を一括で起こさない。同じ連鎖で同じテーマを繰り返さない（親子の循環の防止）。連鎖の深さは5まで、1日に始める続報は6件まで。
- **クールダウン**：同じテーマ・同じ対象は既定で W 960日・S 180日。重大な危機（`grave`）は6年。S12 は極端な条件（指数が10日で12%超の下落かつ世界の金融不安が高い）だけで、既存の同時株安・世界金融危機と同時のときは下落を上乗せしない。
- **世界経済への効果**：`WorldEconomy.day` の flow の後に `themeFx` で受け皿（`EvAcc`）へ足す。国ごと・チャンネルごとに1日の上限（`TH_TUNE.cap`、flow の半分程度）。段階の最初の10日で立ち上がり、最後の2割で弱まる。長期金利は国債の利回りの衝撃へ。
- **企業への効果**：需給（flow）は毎日、売上・利益率・成長・財務・株価の衝撃は段階に入ったとき1回。対象企業が上場廃止になった案件は続報を出さずに終える。
- **お金と株**：株数・権利・お金を動かす処理は `ops.ts` だけ。プレイヤーの現金は `payCash`／`earnCash`（取引履歴と同じ額）、税は `applyTax`、約定履歴は `pushTrade`。分割・併合ではプレイヤー・投信・ETF・注文・拘束・配当・チャート・アドバイザー・ロックアップをあわせて直し、単元にならない注文は理由を通知して取り消す。
- **判断**：既存の判断カード（kind `th`）。保有者（または議決権の条件を満たす株主）だけに出し、期限切れ・無回答は何もしない側（棄権・行使しない・現金で受け取る・応募しない）。
- **市場の制度**：売買単位 `Company.tc.lot`（v39 以降の超大型IPOは100株、S64 で引下げ。既定は従来どおり1株）、呼値の細分化 `tc.tick`（細分化した銘柄は注文の値段を刻みにそろえる）、スプレッドの倍率 `tc.spr`、売買停止 `tc.halt`・市場全体の停止 `s.th.hall`（停止中は約定せず、値動きは再開後に織り込む。乱数の使い方は変えない）。
- **主要指数**：MERIDIAN コア30（時価総額×浮動株比率の上位30社）を120日ごとに見直し、15日前に予告（S19・S20）。浮動株比率の修正（S70）。

## 削除した機能の読み替え（v38）

- 人生モードでは発生しない：`ThemeSim.on()` は `Game.mode === 'endless'` のときだけ動く。人生モードは v38 で終了したので、試験は `testFlags.life` で人生モードの状態を作って非発生を確かめる。
- ライバルの保有の調整：ライバル機能は v38 で終了したので作らない。企業行動の調整の対象はプレイヤー・NPC（株数）・投信・ETF。
- 国家運営モード：v38 でコードごと削除したので対象外。

## 調整値（`TH_TUNE`）

| 項目 | 値 | 意味 |
|---|---|---|
| wPerYear | 2〜5 | 新しい世界テーマの年間の目標件数 |
| sPerMonth | 2〜5 | 新しい株式テーマの月間の目標件数（市場全体） |
| extP | 0.35 | 既存イベントからの続編の既定の確率（テーマごとに上書き） |
| extPerMonth | W2・S3 | 既存イベントからの続編の1か月の上限 |
| sevK | 3:0.25・4:0.55・5:0.9 | 世界経済への効果の重要度ごとの係数 |
| cap | gap 0.015・infl 0.0025・stk 0.002 ほか | 1日の効果の上限（国ごと・チャンネルごと） |
| maxDepth・maxPerDay | 5・6 | 連鎖の深さ・1日に始める続報の数 |
| keepDays・keepMax | 480日・260件 | 終わった案件を残す期間と件数（無制限に増えない） |
| graveCool | 1,440日 | 重大な危機の再発まで |

## 対応表

区分（新規／拡張）・既存のID・発生方式・発生条件・効果・結末・連鎖先・実装・試験。表は `THEMES_DOC=1 npx vitest run tests/themes_doc.test.ts` で定義から作り直す。

<!-- table -->
| ID | テーマ | 区分 | 既存のID | 発生方式 | 発生条件・背景 | 効果 | 結末 | 連鎖先 | 実装 | 試験 |
|---|---|---|---|---|---|---|---|---|---|---|
| W01 | AI産業革命 | 拡張 | ai_revolution, tec_m_ai_boom, tec_l_ai_break | 先行イベントの結果 | AI革命の後、各国の企業がAIの設備投資に資金を集中させています。 | 業界・景気・生産性・株価・心理 | 生産性改善／電力不足と雇用悪化 | W15 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W01（続編の予約・電力不足の分岐→W15） |
| W02 | 世界同時金融危機 | 拡張 | global_crisis, fin_l_bank_run | 先行イベントの結果 | 既存の金融危機の後、複数の国で銀行の経営が同時に悪化しています。 | 金融不安・景気・世界心理・住宅・業界 | 協調支援で回復／不動産・設備投資へ波及 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W02（協調支援の有無で分岐） |
| W03 | 第三次石油危機 | 拡張 | oil_shortage, ene_l_oil_shock | 先行イベントの結果 | 原油の供給不足が長期化しています。 | 資源の供給・物価・世界心理・業界 | 備蓄放出で緩和／長期化と省エネ投資 | W32 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W03（備蓄放出／長期化→W32） |
| W04 | 宇宙開発競争 | 拡張 | space_boom, tec_m_space_invest | 先行イベントの結果 | 宇宙産業の拡大を受けて、複数の国が宇宙開発の予算を増やしています。 | 業界 | 打上げ成功／打上げ失敗 | S26 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W04（打上げ成功／失敗→S26） |
| W05 | 世界食料危機 | 拡張 | food_spike, crop_fail, dis_m_crop_fail | 先行イベントの結果 | 食料価格の高騰と穀物輸出国の不作が重なっています。 | 資源の供給・物価・業界 | 代替調達で解消／長期化 | W33 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W05（代替調達／長期化→W33） |
| W06 | 核融合の商用化 | 拡張 | fusion, ene_h_fusion | 先行イベントの結果 | 核融合技術の進展の後、実証設備が完成しました。商用化の成否が焦点です（技術の進展そのものは既存の出来事）。 | 業界・生産性・資源の需要・景気 | 商用化に成功／延期 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W06（成功／延期） |
| W07 | 新興国の経済大国化 | 拡張 | em_boom, fin_h_super_cycle | 先行イベントの結果 | 高い成長が複数年にわたって続いた新興国です。 | 為替・景気・株価・生産性・物価 | 大国化／インフラ不足で反落 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W07（インフラ不足で通貨反落） |
| W08 | 人口減少時代 | 拡張 | aging, soc_m_aging | 先行イベントの結果 | 高齢化と労働力の不足が長く続いています。 | 住宅・業界・景気 | 移住で緩和／自動化の加速 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W08（移民の流入で緩和） |
| W09 | 超低金利時代 | 拡張 | fin_l_qe | 条件付き抽選 | 物価が低いまま、中央銀行が利下げを続けています。 | 住宅・株価・業界・長期金利 | 出口 | W36 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W09（出口→W36） |
| W10 | 基軸通貨の交代 | 新規 | — | 条件付き抽選 | 主要通貨の信用が低下し、貿易決済で別の通貨の存在感が増しています。 | 為替・物価・株価 | 移行／移行の頓挫 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W10（段階的な移行／頓挫） |
| W11 | 週休3日制 | 新規 | — | 条件付き抽選 | 人手不足の国で、週休3日制の試験導入が始まります。 | 観光・業界・心理・景気 | 普及／撤回 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W11（普及／撤回） |
| W12 | 不老化技術の発見 | 拡張 | drug_success | 条件付き抽選 | 先端医療の研究で、健康寿命を延ばす治療の候補が見つかりました。 | 業界 | 承認／臨床試験で失敗 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W12（承認／失敗） |
| W13 | 主要運河の閉鎖 | 拡張 | logistics_chaos, int_m_logistics_chaos | 条件付き抽選 | 海運が集中する運河で事故が起き、通航が止まりました（突発）。 | 業界・資源の需要・物価 | 再開と運賃反落 | S31・W14 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W13（迂回→再開で運賃反落・S31） |
| W14 | 海運の供給過剰 | 拡張 | ene_l_oil_glut | 先行イベントの結果 | 高い運賃の後、新しく造った船が一斉に完成しています。 | 業界 | 減便で均衡 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W14（減便で均衡） |
| W15 | 送電網の限界 | 拡張 | power_short, ene_m_power_short | 条件付き抽選 | 電力需要が供給能力の限界に近づいています。 | 景気・業界 | 増強完了／電力不足の再燃 | S30 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W15（増強／再燃→S30） |
| W16 | 水資源の争奪 | 拡張 | drought, dis_m_drought | 条件付き抽選 | 雨の少ない地域に工場が集中し、水の奪い合いが起きています。 | 業界・景気 | 再利用設備で回復／長期化 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W16 |
| W17 | 炭素国境税 | 拡張 | ene_m_carbon_tax, dis_m_env_rule | 日程・契約満了 | 大きな市場が、排出の多い輸入品に課税すると予告しました。 | 業界・資源の需要 | 発効 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W17（予告→駆け込み→発効） |
| W18 | レアメタル再資源化 | 拡張 | rareearth_short, ene_m_rare_ctrl | 先行イベントの結果 | 資源価格の高止まりで、使用済み製品から金属を回収する技術に注目が集まっています。 | 業界・資源の供給 | 量産成功／量産でつまずく | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W18 |
| W19 | 大規模な債務再編 | 拡張 | fin_h_debt_crisis, currency_crisis | 先行イベントの結果 | 債務の多い国で、利払いの負担が限界に近づいています。 | 金融不安・業界・為替・株価 | 合意／決裂 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W19（合意／決裂） |
| W20 | 協調為替介入 | 新規 | — | 条件付き抽選 | 複数の国の為替相場が急に大きく動いています。 | 為替・世界心理・業界 | 変動縮小／金利差で反転 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W20（金利差で反転） |
| W21 | 金融引き締めの時差 | 新規 | — | 条件付き抽選 | 主要国の金融政策が逆の方向に動いています。 | 為替・株価 | 巻き戻し | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W21 |
| W22 | 預金流出と信用収縮 | 拡張 | bank_failure, fin_m_credit_worry | 先行イベントの結果 | 銀行への不安が広がり、預金金利の差も開いています。 | 金融不安・業界・景気 | 流動性支援で沈静化／投資の縮小 | W02 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W22（流動性支援→沈静化／遅れ→W02） |
| W23 | 保険の引受危機 | 拡張 | typhoon, flood, dis_l_superstorm, dis_l_megaquake, dis_m_quake | 先行イベントの結果 | 同じ地域に災害が集中しています。 | 物価・業界・住宅・景気 | 公的補償／撤退 | S99 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W23（公的補償／撤退） |
| W24 | 国際スポーツ大会 | 新規 | — | 日程・契約満了 | 大きな国際スポーツ大会の開催地が決まりました。 | 業界・景気・観光 | 観光定着／施設過剰 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W24（建設→開催→施設過剰／観光定着） |
| W25 | 観光公害と入国制限 | 拡張 | tourism_boom, soc_m_inbound_up | 先行イベントの結果 | 観光ブームが長く続き、住民の生活に影響が出ています。 | 観光・業界 | 規制緩和／長期化 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W25 |
| W26 | 巨大都市の家賃危機 | 新規 | — | 条件付き抽選 | 大都市の住宅費が所得よりも速く上がっています。 | 心理・業界・住宅 | 供給増で緩和／郊外移転 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W26 |
| W27 | 技術者の大移動 | 新規 | — | 条件付き抽選 | 国同士の賃金の差が広がっています。 | 生産性・住宅・物価 | 流出国の賃上げ／流出国で開発延期 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W27 |
| W28 | 製造業の国内回帰 | 拡張 | int_m_relocate | 条件付き抽選 | 関税と輸送費の高止まりで、工場を国内に戻す動きが出ています。 | 業界・景気 | 稼働／計画縮小 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W28 |
| W29 | 貿易圏の分裂 | 拡張 | int_h_bloc_split, export_control, int_l_trade_war | 先行イベントの結果 | 輸出規制が続き、貿易圏が分かれ始めています。 | 景気・業界・世界心理 | 中継需要の定着 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W29 |
| W30 | 海底通信網の断絶 | 新規 | — | 条件付き抽選 | 通信回線が集中する海域で設備の事故が起きました（突発）。 | 景気・業界 | 迂回回線／長期の復旧 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W30 |
| W31 | データセンター空室問題 | 拡張 | tec_m_dc_invest, tec_m_ai_winter, tec_m_chip_glut | 先行イベントの結果 | AI投資の後、データセンターの需要の伸びが鈍っています。 | 業界 | 用途転換／減損 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W31 |
| W32 | 肥料価格の急騰 | 拡張 | gas_spike, ene_m_gas_short | 先行イベントの結果 | 天然ガスの高騰と作付けの時期が重なっています。 | 業界・資源の供給・物価 | 回避／食料高 | W05 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W32（補助金・豊作で回避／W05） |
| W33 | 豊作による価格崩壊 | 拡張 | dis_m_bumper | 条件付き抽選 | 複数の農産国で供給が余っています。 | 資源の供給・業界 | 翌期の減産 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W33 |
| W34 | 賃金と物価の連鎖 | 新規 | — | 条件付き抽選 | 物価が高く、失業率も低い状態が続いています。 | 物価・心理・景気・業界・長期金利・株価 | 消費回復／追加利上げ | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W34 |
| W35 | デフレ心理の定着 | 拡張 | fin_m_deflation | 条件付き抽選 | 物価の下落と消費の不振が続いています。 | 景気・業界・物価 | 需要刺激で反転／値下げ競争 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W35 |
| W36 | 住宅ローン更新の波 | 拡張 | soc_m_mortgage_up | 先行イベントの結果 | 低金利の時期から数年後、金利が急に上がっています。 | 心理・住宅・業界・金融不安 | 借換支援で抑制／延滞の増加 | W22・S39 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W36（借換支援で延滞抑制／W22・S39へ） |
| W37 | 廃炉・発電所更新 | 新規 | — | 条件付き抽選 | 電力の供給余力が小さい国で、古い発電所の更新が始まります。 | 資源の需要・業界・物価 | 予定どおり再稼働／工期延長 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W37 |
| W38 | 国際復興基金 | 拡張 | rebuild, dis_m_rebuild, dis_l_megaquake | 先行イベントの結果 | 大きな災害の後、複数の国が復興を支援しています。 | 業界・資源の需要・景気・物価 | 順調／資材高の長期化 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W38 |
| W39 | 世界的な在庫調整 | 拡張 | chip_glut, tec_m_chip_glut, logistics_chaos | 先行イベントの結果 | 供給不足が解消した後も、多めの発注が残っています。 | 景気・業界 | 補充需要 | S76 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W39（→S76） |
| W40 | 平和配当 | 拡張 | detente, int_l_detente, int_m_ceasefire | 先行イベントの結果 | 長い緊張状態の後に関係が改善しました。 | 業界・世界心理・景気 | インフラ投資／合意破綻で凍結 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W40（合意破綻で凍結） |
| W41 | 国債入札の不調 | 拡張 | fin_d_bond | 条件付き抽選 | 国債の大量発行が続き、買い手が不足しています。 | 長期金利・株価・金融不安・景気 | 再入札成功／社債調達の悪化 | W36 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W41（再入札成功／社債調達の悪化→W36） |
| W42 | 中央銀行の独立性を巡る対立 | 新規 | — | 条件付き抽選 | 物価が高い中、政府が中央銀行に利下げを求めています。 | 為替・株価・物価 | 据置きで収束／圧力に屈する | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W42（据置き／屈服） |
| W43 | 外貨準備の積み増し | 新規 | — | 条件付き抽選 | 輸出で稼ぐ国に外貨が集まっています。 | 為替・物価・住宅 | 資金吸収で安定／物価上昇 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W43 |
| W44 | 資本規制の導入 | 新規 | — | 条件付き抽選 | 急な資金の流出で外貨準備が減っています。 | 株価・景気・為替 | 解除 | S49 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W44（解除時に為替変動） |
| W45 | 通貨統合の国民投票 | 新規 | — | 日程・契約満了 | 経済圏の中で物価と金利が近づいています。既存の保有通貨の単位は変えません。 | 株価・業界・為替 | 可決／否決 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W45（可決／否決） |
| W46 | 国債の主要指数採用 | 新規 | — | 条件付き抽選 | 新興国で市場の開放と信用の改善が進んでいます。 | 為替・長期金利・株価 | 採用／延期 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W46 |
| W47 | 中央銀行の保有債券圧縮 | 新規 | — | 条件付き抽選 | 物価が落ち着き、金融緩和を終える段階です。 | 長期金利・住宅・業界 | 影響は限定的／住宅ローン金利の上昇 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W47 |
| W48 | 銀行の自己資本規制強化 | 新規 | — | 条件付き抽選 | 好景気の中で銀行の融資が急に増えています。 | 業界・金融不安・景気 | 安全性改善／融資圧縮 | S14 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W48（→S14→S13） |
| W49 | 預金保護上限の拡大 | 新規 | — | 条件付き抽選 | 小さな銀行から大手へ預金が移っています。 | 金融不安・業界・景気 | 安定／貸出金利の上昇 | — | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W49 |
| W50 | 決済通貨の不足 | 新規 | — | 条件付き抽選 | 外貨建ての輸入代金の支払いが集中しています。 | 景気・為替 | 融通協定で収束／減産 | S49・W20 | src/engine/themes/defs_w1.ts | tests/themes_w.test.ts W50（→S49→W20） |
| W51 | 消費税率の引上げ予告 | 拡張 | soc_m_tax_up | 日程・契約満了 | 財政赤字が長く続いています。 | 景気・業界・物価 | 施行と反動 | W39 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W51（予告→駆け込み→施行後の反動・W39） |
| W52 | 臨時の家計給付 | 新規 | — | 条件付き抽選 | 景気後退と実質所得の減少が重なっています。プレイヤーの現金には直接加えません。 | 心理・景気・業界 | 消費に回る／預金に回る | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W52（心理で分岐・プレイヤーへの加算なし） |
| W53 | 公共予算の執行停止 | 新規 | — | 日程・契約満了 | 予算の合意が期限を過ぎています。 | 景気・業界 | 合意して精算／工事中断 | S80 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W53（→S80→S79） |
| W54 | 法人税の国際最低税率 | 新規 | — | 日程・契約満了 | 税率の低い国に利益が集まっています。 | 株価・景気 | 発効 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W54 |
| W55 | 設備投資の即時償却枠 | 新規 | — | 日程・契約満了 | 景気が低迷する国で、投資を促す税制が成立しました。 | 景気・業界・生産性 | 期限終了と反動 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W55（期限前の発注→反動） |
| W56 | 燃料補助金の打切り | 新規 | — | 条件付き抽選 | 財政の余力が減り、原油価格も落ち着いています。 | 物価・心理・業界・長期金利 | 定着／一部復活 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W56（原油の再高騰で一部復活） |
| W57 | 年金基金の運用方針変更 | 新規 | — | 日程・契約満了 | 高齢化で年金の給付の負担が増えています。 | 株価・長期金利・為替 | 移行完了 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W57（移行完了で買いが消える） |
| W58 | 定年延長の段階導入 | 新規 | — | 日程・契約満了 | 働く人の数が減り、求人が埋まりにくくなっています。 | 生産性・業界・心理 | 雇用が安定／若年雇用の悪化 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W58 |
| W59 | 保育制度の拡充 | 拡張 | soc_m_childcare | 日程・契約満了 | 人手不足なのに、働く人の割合が伸び悩んでいます。 | 業界・生産性・景気 | 労働供給の増加／開所の延期 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W59 |
| W60 | 全国規模の賃金交渉決裂 | 拡張 | soc_s_strike, int_s_strike_port | 条件付き抽選 | 生活費の上昇が賃上げを上回っています。 | 景気・業界・為替 | 妥結と振替生産／輸出契約の喪失 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W60 |
| W61 | 国際送金コストの低下 | 新規 | — | 条件付き抽選 | 出稼ぎの人が多い2つの国の間で、新しい送金網が開通しました。 | 景気・心理・業界 | 普及／利用低迷 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W61 |
| W62 | 越境通販の免税枠廃止 | 新規 | — | 日程・契約満了 | 小口の輸入が急に増えています。 | 業界 | 国内小売へ回帰／現地倉庫 | S83 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W62（→S83→S93） |
| W63 | 原産地証明の厳格化 | 新規 | — | 日程・契約満了 | 第三国を経由した迂回輸出が急に増えた貿易圏です。 | 景気・業界 | 現地調達で回復 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W63 |
| W64 | 国際規格の相互承認 | 新規 | — | 条件付き抽選 | 規格の違う市場の間で交渉が進んでいます。 | 景気・株価 | 競争の激化 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W64 |
| W65 | 漁業権交渉の決裂 | 新規 | — | 日程・契約満了 | 水産資源が減り、漁期が近づいています。 | 物価・業界 | 合意／養殖へ移行 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W65 |
| W66 | 穀物備蓄の一斉放出 | 新規 | — | 条件付き抽選 | 在庫は十分あるのに、食品価格が高止まりしています。 | 資源の供給・物価 | 落ち着く／高値再燃 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W66（不作なら高値再燃） |
| W67 | 家畜伝染病による禁輸 | 新規 | — | 条件付き抽選 | 畜産の輸出国で家畜の伝染病が見つかりました（突発）。 | 業界・景気 | 検疫解除 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W67 |
| W68 | 冷蔵物流網の開通 | 新規 | — | 条件付き抽選 | 生鮮食品の廃棄が多い地域で、冷蔵の物流設備が完成しました。 | 景気・業界・物価 | 定着／利用低迷 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W68 |
| W69 | 海水淡水化の普及 | 新規 | — | 条件付き抽選 | 水が足りない沿岸の国で、電力に余裕が出ています。 | 景気・資源の需要・業界 | 普及／操業抑制 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W69 |
| W70 | 河川の水位低下 | 拡張 | drought, dis_s_heat, heatwave | 条件付き抽選 | 内陸の水運に頼る工業地帯で雨が少なくなっています。 | 景気・業界 | 降雨で解消 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W70 |
| W71 | 国際連系線の開通 | 新規 | — | 日程・契約満了 | 隣の国との電力価格の差が続いています。 | 景気・業界 | 価格差縮小／上限で差が残る | S91 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W71（→S91→S29） |
| W72 | 再エネ余剰と出力抑制 | 新規 | — | 条件付き抽選 | 電力需要の少ない時期に発電が集中しています。 | 業界 | 蓄電設備／余剰の廃棄 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W72 |
| W73 | 容量市場の創設 | 新規 | — | 日程・契約満了 | 需要の山の時期に予備の電力が足りません。 | 業界・物価 | 予備力の確保／追加調達で料金上昇 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W73 |
| W74 | 長期ガス契約の更新 | 新規 | — | 日程・契約満了 | 主要な輸入国の固定価格の契約が満期を迎えます。 | 物価・業界・資源の需要 | 高値で更新／安値で更新／交渉決裂 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W74 |
| W75 | 産油国の減産協定崩壊 | 拡張 | ene_d_opec | 条件付き抽選 | 産油国の間で生産枠の争いが起きています。 | 資源の供給・物価・業界 | 反発 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W75 |
| W76 | 鉱山権益の国有化 | 拡張 | int_m_regime | 条件付き抽選 | 資源価格が高い産出国で政権が交代しました。 | 株価・業界・資源の供給 | 補償合意／紛争で供給減 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W76 |
| W77 | 鉱石の国内精錬義務 | 新規 | — | 日程・契約満了 | 産出国が加工産業を育てることを決めました。 | 資源の供給・景気 | 加工品輸出の増加／在庫増 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W77 |
| W78 | 代替電池への規格転換 | 新規 | — | 条件付き抽選 | 希少な金属が高く、新しい方式の電池の採用が広がっています。 | 資源の需要・業界 | 改修期間の不足 | S87 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W78（→S87→S76） |
| W79 | 廃棄物の越境移動禁止 | 新規 | — | 日程・契約満了 | 廃棄物を受け入れてきた国の処理能力が限界です。 | 物価・業界・景気 | 再利用設備／稼働率低下 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W79 |
| W80 | 排出枠の初回競売 | 拡張 | ene_m_carbon_tax | 日程・契約満了 | 国内の排出量の上限が決まりました。 | 業界・物価 | 高値で落札／安値で落札 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W80（落札価格で原価が変わる） |
| W81 | 国際航空路線の自由化 | 新規 | — | 日程・契約満了 | 観光需要が強いのに、航空の運航枠が足りません。 | 観光・業界 | 空港小売の成長／航空会社の撤退 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W81 |
| W82 | 高速鉄道の全線開通 | 新規 | — | 日程・契約満了 | 近い都市の間で航空の利用が多かった区間です。 | 業界・景気 | 沿線の消費増／宿泊需要の減少 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W82 |
| W83 | 港湾の自動化移行 | 新規 | — | 日程・契約満了 | 港の混雑と人手不足が続いています。 | 景気・業界 | 習熟／延期 | S30 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W83（→S30→S86） |
| W84 | 首都機能の分散 | 新規 | — | 日程・契約満了 | 過密になった首都から官庁を移すことが決まりました。 | 業界・景気・住宅 | 定着／空室が残る | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W84 |
| W85 | オフィスの住宅転用解禁 | 新規 | — | 日程・契約満了 | オフィスの空室が多いのに、住宅は足りません。 | 業界・住宅 | 家賃上昇の鈍化／改修の中断 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W85 |
| W86 | 建築耐震基準の改定 | 拡張 | dis_m_quake, dis_l_megaquake | 日程・契約満了 | 古い建物の多い地域で法律が変わります。 | 業界・住宅 | 改修完了／売却集中 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W86 |
| W87 | 不動産の海外購入制限 | 新規 | — | 日程・契約満了 | 海外からの資金で、住宅価格が所得とかけ離れています。 | 住宅・為替 | 下落は限定的／価格調整 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W87 |
| W88 | 医薬品の共同調達 | 新規 | — | 日程・契約満了 | 複数の国で医療費の抑制策が成立しました。 | 業界 | 医療費の抑制／欠品 | S26 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W88（→S26→S90） |
| W89 | 公的医療の給付対象拡大 | 新規 | — | 日程・契約満了 | 新しい治療の有効性が確かめられ、財源も確保されました。 | 業界 | 普及／普及の鈍化 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W89 |
| W90 | 観光ビザの相互免除 | 新規 | — | 日程・契約満了 | 所得の差がある2つの国が、行き来を緩和します。 | 観光・業界・物価 | 旅行客の増加／宿泊費の上昇 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W90 |
| W91 | 通信周波数の大型入札 | 新規 | — | 日程・契約満了 | 通信量の増加で、古い回線が混雑しています。 | 業界 | 高額落札／妥当な落札 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W91 |
| W92 | データの国内保管義務 | 新規 | — | 日程・契約満了 | 海外のクラウドに頼ってきた国で規制が成立しました。 | 業界 | 共同利用／小規模サービスの撤退 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W92 |
| W93 | デジタル市場の相互接続義務 | 新規 | — | 日程・契約満了 | 巨大なプラットフォームに取引が集中しています。 | 業界 | 新規参入の増加／大手のシェア維持 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W93 |
| W94 | 衛星測位サービスの障害 | 新規 | — | 条件付き抽選 | 広い地域で位置測定の精度が一時的に落ちました（突発）。 | 景気・業界 | 早期回復／復旧の長期化 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W94 |
| W95 | 現金決済の縮小 | 新規 | — | 条件付き抽選 | 電子決済の利用率が一定の水準を超えました。 | 業界 | 決済会社の増益／手数料規制 | S95 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W95（→S95→S32） |
| W96 | 国際研究施設の誘致競争 | 新規 | — | 日程・契約満了 | 複数の国に研究投資の余力があります。 | 生産性・業界 | {c}に決定／{c2}に決定 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W96 |
| W97 | 特許の国際共同利用協定 | 新規 | — | 条件付き抽選 | 互換性の低い技術が乱立しています。 | 生産性・業界 | 件数で補う／研究費の削減 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W97 |
| W98 | 統計の大幅な遡及改定 | 新規 | — | 条件付き抽選 | 速報値と確報値の差が積み重なっています。過去の約定・決算・資産の履歴は書き換えません。 | 株価・長期金利・心理・企業行動・権利の処理 | 上方改定／下方改定 | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W98（履歴を書き換えない） |
| W99 | 地下資源収入の国民基金化 | 新規 | — | 日程・契約満了 | 資源の輸出で黒字が数年続いています。 | 為替・景気 | 積み上がる／資源安の下支え | — | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W99 |
| W100 | 世界同時の設備更新期 | 新規 | — | 日程・契約満了 | 過去の投資ブームで入れた設備の更新時期が重なっています。 | 業界・景気 | 一巡／延命修理へ | S100 | src/engine/themes/defs_w2.ts | tests/themes_w.test.ts W100（→S100→S84） |
| S01 | 伝説のテンバガー | 新規 | — | 条件付き抽選 | 小さな企業が独自技術を実証しました。受注・増産・黒字化を追います。 | 企業の株価・企業の需給・企業の成長・企業の利益率・企業の売上・企業行動・権利の処理 | 量産定着／量産失敗 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S01（分割調整後10倍で称号・量産失敗も） |
| S02 | ミーム株 | 新規 | — | 条件付き抽選 | 流通する株が少ない銘柄に、個人投資家の注目が集まっています。 | 企業の需給・企業の株価・企業行動・権利の処理 | 熱狂の崩壊 | S03 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S02（→S03） |
| S03 | 踏み上げ相場 | 新規 | — | 先行イベントの結果 | 売り持ちが集中した企業に好材料が出ました。NPC の買い戻しが連鎖します（プレイヤーの空売りはありません）。 | 企業の需給・企業の株価・企業行動・権利の処理 | 売り残の解消と反落 | S40 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S03（売り残があるときだけ・→S40） |
| S04 | 巨大企業の解体 | 拡張 | corp_m_antitrust | 企業の決議・権利 | 市場の支配力が強い企業に分割の命令が出ました。 | 企業の株価・企業の成長・企業の利益率・企業行動・権利の処理 | 独立成長／規模の利益の喪失 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S04（分離の前後で合計の価値が同じ） |
| S05 | 創業者の復帰 | 拡張 | corp_s_ceo | 条件付き抽選 | 業績の低迷が数期続いています。 | 企業の利益率・企業の株価・企業の成長 | 粗利改善／再建失敗 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S05（次の決算で判定） |
| S06 | 世紀の粉飾決算 | 拡張 | corp_m_fraud | 先行イベントの結果 | 利益と資金繰りが合っていません。 | 企業の株価・企業の利益率・企業の純資産・企業行動・権利の処理 | 訂正して取引再開／疑惑が晴れる／上場廃止 | S10・S39 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S06（調査→訂正→再開／上場廃止／疑惑が晴れる・→S10/S39） |
| S07 | 超大型IPO | 新規 | — | 日程・契約満了 | 大型の上場候補が上場の準備を進めています。 | 企業行動・権利の処理 | 上場／中止と返金 | S21 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S07（一部当選・延期・中止の返金・→S21） |
| S08 | 大株主への招待 | 新規 | — | 企業の決議・権利 | 株主総会で会社の方針を投票で決めます。基準日に一定の議決権（0.05%以上または1,000万円以上）を持つ株主は投票できます。 | 企業の成長・企業の利益率・企業の負債・企業の現金・企業行動・権利の処理・判断カード | 増配／研究開発／債務返済 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S08（持分で集計・後日の結果） |
| S09 | 株主優待の導入 | 新規 | — | 企業の決議・権利 | 消費者向けの企業が、長く持つ株主を増やすために優待を始めます。 | 企業の需給・企業の株価・企業行動・権利の処理 | 継続／廃止 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S09（権利確定日の保有判定・期限・二重使用なし・廃止） |
| S10 | 国家救済 | 新規 | — | 先行イベントの結果 | 経済に重要な企業が資金難に陥っています。 | 企業の株価・企業行動・権利の処理 | 資本注入で存続／交渉決裂で破綻 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S10（資本注入で希薄化／決裂で既存の破綻処理。S39 と排他） |
| S11 | 伝説の投資家が大量購入 | 新規 | — | 条件付き抽選 | 割安な企業の大量保有が報告されました（過去の保有の報告で、今の保有ではありません）。 | 企業の需給・企業の株価 | 買い増し／売却 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S11（報告時の追随・次の報告） |
| S12 | 100年に一度の大暴落 | 新規 | — | 条件付き抽選 | 市場の過熱と流動性の低下が重なった極端な局面です。既存の同時株安と同時のときは下落を上乗せしません。 | 企業行動・権利の処理 | 急反発／長期低迷 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S12（極端な条件だけ・売買停止と再開） |
| S13 | 自社株買いの未達 | 拡張 | corp_s_buyback | 企業の決議・権利 | 現金の多い企業が自社株買いの枠を公表しました。実際に買った分だけ現金と流通株に反映します。 | 企業の需給・企業の株価・企業行動・権利の処理 | 実行／中断 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S13（実行分だけ） |
| S14 | 公募増資 | 新規 | — | 企業の決議・権利 | 成長企業が大型の投資を計画しています。 | 企業の株価・企業の成長・企業の利益率・企業行動・権利の処理 | 投資の成果／成果の遅れ | S13 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S14（新株で希薄化・新工場の稼働／遅延・→S13） |
| S15 | 株式分割 | 拡張 | corp_s_split | 企業の決議・権利 | 株価が高くなり、最低購入額が上がっています。分割だけでは資産額は変わりません。 | 企業の需給・企業行動・権利の処理 | 分割の実施 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S15（100株×3,000円→300株×1,000円・平均取得800円） |
| S16 | 株式併合 | 新規 | — | 企業の決議・権利 | 株価の低い企業が上場を維持するため、株式の併合を発表しました。端株は基準価格で精算します。 | 企業の利益率・企業行動・権利の処理 | 再建の進展／再建の停滞 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S16（端株の精算・注文の取消） |
| S17 | 特別配当 | 拡張 | corp_s_div_up | 企業の決議・権利 | 主力でない事業の売却益が出ました。一時的な配当で、翌期の予想配当には加えません。 | 企業の需給・企業の現金・企業行動・権利の処理 | 一時配当 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S17（権利落ち・恒久加算しない） |
| S18 | 連続増配の終焉 | 拡張 | corp_s_div_dn | 企業の決議・権利 | 配当の負担が利益を上回っています。 | 企業の需給・企業の株価・企業の利益率・企業行動・権利の処理 | 再評価／売りが続く | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S18 |
| S19 | 指数への新規採用 | 新規 | — | 日程・契約満了 | 時価総額と流動性の順位が上がり、主要指数（MERIDIAN コア30）の定期見直しで採用されます。 | 企業の需給 | 反動 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S19（予告→組入日→反動） |
| S20 | 指数からの除外 | 新規 | — | 日程・契約満了 | 定期見直しで順位が下がり、主要指数から外れます。 | 企業の需給 | 売り一巡 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S20 |
| S21 | 大株主の売却解禁 | 新規 | — | 日程・契約満了 | 上場から一定の期間が過ぎ、上場前からの大株主が株を売れるようになります。 | 企業の需給・企業の株価・企業行動・権利の処理 | 実売却／継続保有 | S11 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S21（→S11） |
| S22 | 公開買付け競争 | 拡張 | corp_m_ma | 企業の決議・権利 | 買収の候補に、別の買い手が名乗りを上げました。 | 企業行動・権利の処理・判断カード | 成立／不成立 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S22（応募の拘束1回・撤回／不成立で解除） |
| S23 | 経営陣による非公開化 | 新規 | — | 企業の決議・権利 | 割安で安定した黒字の企業で、経営陣が株式の買い取りを提案しました。 | 企業行動・権利の処理・判断カード | 成立／否決 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S23（成立で精算・否決で独立継続） |
| S24 | 物言う株主の参入 | 拡張 | corp_s_activist | 企業の決議・権利 | 現金が多く、資本の効率が低い企業です。 | 企業の需給・企業の株価・企業の成長・企業の現金・企業行動・権利の処理・判断カード | 還元強化／再投資 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S24（総会の結果で配当方針と設備投資） |
| S25 | 主力特許の期限切れ | 新規 | — | 日程・契約満了 | 利益率の高い製品の独占期間の終わりが近づいています。 | 企業の株価・企業の利益率・企業の成長 | 後継製品の成功／後継製品の不振 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S25 |
| S26 | 独占供給契約 | 拡張 | corp_s_contract, corp_d_award | 企業の決議・権利 | 大口の顧客が、部品や製品の調達先を一社にまとめます。 | 企業の売上・企業の成長・企業の株価 | 順調／依存のリスク | S01・S90・S27 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S26（受注先と競合・→S01/S27/S90） |
| S27 | 最大顧客の離脱 | 新規 | — | 先行イベントの結果 | 最大の顧客が内製に切り替えるか、経営破綻しました。 | 企業の売上・企業の利益率・企業の株価・企業の純資産 | 代替顧客の確保／減損 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S27 |
| S28 | リコール | 拡張 | corp_s_recall | 先行イベントの結果 | 急に売れた製品に不具合の報告があります。 | 企業の現金・企業の利益率・企業の株価・企業の売上 | 信頼回復／回収の拡大 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S28 |
| S29 | 工場の歩留まり改善 | 新規 | — | 条件付き抽選 | 量産を始めた後、品質の改善が進んでいます。 | 企業の利益率・企業の売上 | 値下げでシェア拡大／利益率の改善 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S29（S91 からの連鎖は品質改善に成功したときだけ） |
| S30 | 新工場の稼働延期 | 拡張 | corp_s_plant | 先行イベントの結果 | 設備投資の途中で、資材高や電力不足が起きています。 | 企業の売上・企業の現金・企業の株価・企業の利益率 | 代替生産で緩和／さらに遅延 | S32・S86 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S30（W15・W83 から・→S32/S86） |
| S31 | 受注残の落とし穴 | 新規 | — | 先行イベントの結果 | 受注が急に増える一方で、原価も上がっています。 | 企業の利益率・企業の株価 | 再交渉成功／再交渉失敗 | W14 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S31（W13 から・→W14） |
| S32 | 決算前の期待過熱 | 拡張 | corp_d_beat | 先行イベントの結果 | 好決算の予想で株価が先に上がっています。 | 企業の需給・企業の株価・企業の成長・企業行動・権利の処理 | 予想未達／予想超過 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S32（予想を引き上げ→実際の決算で答え合わせ） |
| S33 | 黒字倒産の危機 | 新規 | — | 条件付き抽選 | 利益は黒字なのに、売掛金の回収が遅れて手元の現金が足りません。 | 企業の株価・企業の現金・企業の負債・企業行動・権利の処理 | つなぎ融資／支払い不能 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S33（実際の現金で判定） |
| S34 | 社債の格下げ | 新規 | — | 条件付き抽選 | 債務の多い企業の借換えの時期に、金利が上がっています。 | 企業の利益率・企業の株価・企業の負債・企業の売上・企業行動・権利の処理 | 資産売却で回復／追加格下げ | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S34 |
| S35 | 為替予約の期限切れ | 新規 | — | 日程・契約満了 | 為替が急に動いたとき、輸出入企業の為替予約の期限が切れました。輸出型と輸入型で向きが逆になります。 | 企業行動・権利の処理 | 為替の影響 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S35 |
| S36 | 親子上場の解消 | 新規 | — | 企業の決議・権利 | 親会社と上場子会社の利害がぶつかっています。 | 企業行動・権利の処理 | 株式交換／現金買収 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S36（株式交換・現金買収） |
| S37 | 監査意見の保留 | 新規 | — | 条件付き抽選 | 決算の発表が遅れています。 | 企業の株価・企業の需給・企業行動・権利の処理 | 適正意見／不正の発覚 | S06 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S37（→S06） |
| S38 | 人材流出と新興企業の台頭 | 新規 | — | 条件付き抽選 | 研究開発企業で、報酬の差が開いています。 | 企業の成長・企業の株価・企業の利益率・企業の売上 | 引き留め／開発の遅れ | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S38 |
| S39 | 競合倒産の余波 | 拡張 | corp_m_default, corp_l_bankruptcy | 先行イベントの結果 | 同じ業種の企業の破綻が確定しました。 | 企業の売上・企業の株価・企業の現金・企業の成長 | 顧客の引継ぎ | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S39（実際に破綻したときだけ・S10 と排他） |
| S40 | 大型ファンドの解約売り | 拡張 | fin_d_flow_out, global_selloff, fin_m_stock_slide | 先行イベントの結果 | 同じ銘柄群に資金が集まり、市場が急に下がっています。 | 企業の需給・企業行動・権利の処理 | 割安修正／流動性の悪化 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S40（S03 から・優良株にも波及） |
| S41 | 株主割当増資 | 新規 | — | 企業の決議・権利 | 設備の資金が必要な企業が、既存の株主に新株を買う権利を割り当てます。行使した分だけ払込みと株の受け取りがあり、失効した分に請求はありません。 | 企業行動・権利の処理・判断カード | 払込み | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S41（100株・5株につき1株・800円：全行使で120株と現金16,000円減／失効で100株・支払ゼロ） |
| S42 | 転換社債の株式転換 | 新規 | — | 企業の決議・権利 | 企業が転換社債を発行し、転換できる期間に入ります。NPC の債権者が株に転換すると負債が減り、株式が希薄化します。 | 企業行動・権利の処理 | 株式転換／満期償還 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S42（発行の入口・転換・満期償還） |
| S43 | 従業員向け株式報酬の権利確定 | 新規 | — | 日程・契約満了 | 株式報酬の契約の勤務期間と業績の条件を判定します。自己株を使う分と新株を発行する分を分けて数えます。 | 企業行動・権利の処理 | 権利確定／条件未達で失効 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S43 |
| S44 | 自己株式の消却 | 新規 | — | 企業の決議・権利 | 企業が買い戻した自己株式を持っています。消却は発行済と自己株を同時に減らし、流通株は変わりません（買い需要や1株利益の増加は生じません）。 | 企業行動・権利の処理 | 消却 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S44（発行済1,000・自己株100→60株消却→940・40、外部保有900） |
| S45 | 持ち合い株の解消 | 新規 | — | 企業の決議・権利 | 事業の提携を終えた2社が、互いに持つ株を手放します。 | 企業行動・権利の処理 | 市場売却／相対譲渡 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S45（市場売却か相対で需給が変わる） |
| S46 | 第三者割当による資本提携 | 新規 | — | 企業の決議・権利 | 資金の苦しい企業に、同じ業種の会社が出資を提案しました。 | 企業の株価・企業行動・権利の処理 | 出資完了／審査で中止 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S46（支配比率の変化・審査で否決） |
| S47 | 現物配当 | 新規 | — | 企業の決議・権利 | 他社の株を持つ企業が、その株を株主に分配します（子会社以外の投資株）。端株は現金で精算します。 | 企業行動・権利の処理 | 現物配当 | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S47 |
| S48 | 配当の受取方法選択 | 新規 | — | 企業の決議・権利 | 資金を手元に残したい黒字企業が、次の配当を現金か株式かで選べるようにしました。答えなければ現金です。 | 企業行動・権利の処理・判断カード | 支払い | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S48（無回答は現金・交付価格と端株） |
| S49 | 外貨建て配当の送金遅延 | 新規 | — | 先行イベントの結果 | 海外の企業の配当の支払い時に、決済の制限がかかっています。受け取れなかった配当は原通貨で記録し、解除されたときに1回だけ換算して入金します。 | 企業行動・権利の処理 | 送金再開 | W20 | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S49（原通貨で記録・解除で1回だけ入金・権利を再判定しない・→W20） |
| S50 | 企業清算後の残余財産 | 新規 | — | 先行イベントの結果 | 上場廃止した企業の資産の売却が終わりました。債務と清算の費用を引いた残りだけを、旧株主に株数で分けます。 | 企業行動・権利の処理 | 残余財産の分配／残額ゼロ | — | src/engine/themes/defs_s1.ts | tests/themes_s.test.ts S50（残額ゼロなら支払いなし） |
| S51 | 合併審査の条件付き承認 | 拡張 | corp_m_merger, corp_l_megamerger | 企業の決議・権利 | 同じ業種の大手同士の統合が、競争当局の審査を受けています。 | 企業の株価・企業の売上・企業の利益率・企業の現金 | 条件付き承認／白紙撤回 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S51（事業の一部売却・白紙撤回で統合費用） |
| S52 | 対等合併の文化摩擦 | 新規 | — | 先行イベントの結果 | 規模の近い2社が統合した後、組織の文化が合わず摩擦が起きています。 | 企業の利益率・企業の成長 | 固定費の削減／人材流出 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S52 |
| S53 | 共同事業会社の設立 | 新規 | — | 企業の決議・権利 | 2社が新しい分野に共同で出資します。出資と損益は出資比率で分けます。 | 企業の現金・企業の純資産・企業行動・権利の処理 | 黒字化／縮小／中止 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S53（出資比率で配分・縮小／中止） |
| S54 | 不採算部門の売却 | 新規 | — | 企業の決議・権利 | 一部の事業が赤字を続けています。 | 企業の純資産・企業の株価・企業の売上・企業の利益率・企業の現金 | 売却完了／閉鎖 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S54 |
| S55 | ブランド使用権の供与 | 新規 | — | 企業の決議・権利 | 海外に自ら進出するのが難しいブランドを、現地企業に使わせます。 | 企業の売上・企業の利益率・企業の株価 | 安定収入／品質問題で終了 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S55 |
| S56 | 買収のれんの減損 | 新規 | — | 先行イベントの結果 | 過去に買収した事業が計画に届いていません。のれんの減損は帳簿上の損失で、現金は動きません。 | 企業の純資産・企業の株価・企業の利益率 | 減損の処理 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S56（純資産だけ減り現金は不変） |
| S57 | 後継者を巡る委任状争奪戦 | 新規 | — | 企業の決議・権利 | 創業者の退任で、後継の経営陣を株主の投票で選びます。投票は持株比率で集計し、棄権もできます。 | 企業の成長・企業の利益率・企業行動・権利の処理・判断カード | 会社案／株主提案 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S57（持分で集計・勝者の方針） |
| S58 | 取締役の兼任解消 | 新規 | — | 条件付き抽選 | 取引先の役員を兼ねる取締役がいて、利益相反が指摘されました。 | 企業の利益率・企業の現金・企業の売上 | 調達費の上昇／解約費 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S58 |
| S59 | 業績連動報酬の見直し | 新規 | — | 企業の決議・権利 | 資本の効率が悪化し、経営陣の報酬を利益率に連動させます。 | 企業の成長・企業の利益率 | 利益率重視 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S59 |
| S60 | 創業家の相続による議決権分散 | 新規 | — | 条件付き抽選 | 創業家が大株主の企業で相続が起き、株が複数の相続人に分かれます。 | 企業の需給・企業行動・権利の処理 | 一部売却／安定 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S60 |
| S61 | 監理銘柄からの復帰審査 | 新規 | — | 日程・契約満了 | 上場の基準を下回った企業に、改善の期間が与えられます。国家救済（S10）の対象とは重ねません。 | 企業の需給・企業の株価・企業行動・権利の処理 | 指定解除／上場廃止 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S61（解除／既存の上場廃止の処理・S10 と排他） |
| S62 | 上位市場への昇格 | 新規 | — | 日程・契約満了 | 利益と流通株の規模が上位市場の基準を満たしました。主要指数への採用（S19）とは別の手続きです。 | 企業の需給・企業の利益率・企業行動・権利の処理 | 昇格 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S62 |
| S63 | 海外市場への重複上場 | 新規 | — | 企業の決議・権利 | 海外の売上が大きい企業が、海外の取引所にも上場します。時価総額は二重に数えません。 | 企業の需給・企業の利益率・企業行動・権利の処理 | 重複上場 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S63（時価総額は1回だけ） |
| S64 | 売買単位の引下げ | 新規 | — | 企業の決議・権利 | 最低購入額が高い銘柄の売買単位（最小注文の株数）を引き下げます。既存の注文は新しい単位で検証します。 | 企業行動・権利の処理 | 単位の引下げ | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S64（最小注文の株数・既存の注文の検証） |
| S65 | 呼値単位の細分化 | 新規 | — | 企業の決議・権利 | 取引所が値段の刻み（呼値）を細かくします。刻みに合わない注文の値段は近い刻みに直し、理由を表示します。 | 企業行動・権利の処理 | 細分化 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S65（注文できる値段・スプレッドの下限） |
| S66 | マーケットメーカーの撤退 | 新規 | — | 条件付き抽選 | 売買の少ない銘柄で、値段を出していた業者が撤退します。 | 企業行動・権利の処理 | 後任で回復／薄商いが続く | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S66（スプレッドと価格への影響・後任で回復） |
| S67 | 個別銘柄の特別気配 | 新規 | — | 先行イベントの結果 | 重要な開示の直後に、売り買いの注文が一方に偏りました。売買を一時保留し、釣り合う値段で再開します。 | 企業行動・権利の処理 | 再開 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S67（保留中は約定しない・指値の再確認） |
| S68 | 大口の立会外取引 | 新規 | — | 条件付き抽選 | 大株主が、取引時間外にまとめて株を売る相手を探しています。 | 企業の需給・企業の株価 | 成立／不成立 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S68 |
| S69 | 貸株の一斉返却要請 | 新規 | — | 日程・契約満了 | NPC の売り残がある銘柄で、貸し手が株の返却を求めます（S03 と共通の売り残）。 | 企業の需給・企業行動・権利の処理 | 買い戻し | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S69 |
| S70 | 浮動株比率の定期修正 | 新規 | — | 日程・契約満了 | 主要指数の構成銘柄の浮動株比率を定期的に見直します。連動資金が差の分だけ売買します。 | 企業行動・権利の処理 | 反映 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S70 |
| S71 | アナリストの新規調査開始 | 新規 | — | 条件付き抽選 | 調べる人のいなかった中型株に、アナリストが調査を始めました。 | 企業の需給・企業行動・権利の処理 | 再評価 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S71（初回の決算で再評価） |
| S72 | 会社予想の撤回 | 新規 | — | 先行イベントの結果 | 大きな契約の条件が決まらず、会社が業績予想を出せなくなりました。 | 企業の需給・企業の株価 | 予想の再開 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S72（予想の幅が広がる・再開） |
| S73 | 決算期変更による変則決算 | 新規 | — | 企業の決議・権利 | 決算の締めの月を変えるため、1回だけ短い期間の決算になります。 | 企業行動・権利の処理 | 変則決算 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S73（月数の調整） |
| S74 | 売上認識基準の移行 | 新規 | — | 企業の決議・権利 | 代理で売る取引の売上を、手数料の分だけで数える基準に変えます。表示の売上は減り利益率は上がりますが、実際の利益と現金は変わりません。 | 企業行動・権利の処理 | 基準の移行 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S74（利益と現金は不変） |
| S75 | 返品引当金の積み増し | 新規 | — | 先行イベントの結果 | 販売が急に増えた商品で、返品が見込まれます。 | 企業の利益率 | 消し込み／戻し入れ | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S75（引当→消し込み・戻し入れ） |
| S76 | 棚卸資産の評価損 | 新規 | — | 先行イベントの結果 | 新しい型の発売や規格の変更で、古い在庫の価値が下がりました。評価損は1回だけ計上します。 | 企業の純資産・企業の利益率・企業の株価 | 在庫の正常化 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S76（二重に計上しない・W39/S87 から） |
| S77 | 税務上の繰越欠損の利用 | 新規 | — | 日程・契約満了 | 赤字から黒字に戻った企業は、過去の赤字の分だけ税の負担が軽くなります。控除を使い切ると元に戻ります。 | 企業の利益率 | 控除の終了 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S77（使い切りで正常化） |
| S78 | 退職給付債務の再評価 | 新規 | — | 条件付き抽選 | 長期金利が大きく動き、将来の退職金の見積もりが変わりました。 | 企業の純資産・企業の現金・企業の利益率 | 分割拠出 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S78（積立不足は分割で拠出） |
| S79 | 財務制限条項への抵触 | 新規 | — | 先行イベントの結果 | 利益が下がり、借入の契約の条件（財務の基準）を割りました。 | 企業の株価・企業の現金・企業の負債・企業行動・権利の処理 | 期限前返済／制限の解除 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S79（配当制限か期限前の返済・解消で解除） |
| S80 | つなぎ資金の債権売却 | 新規 | — | 先行イベントの結果 | 代金の入金を待つ企業が、売掛金を割り引いて売り、先に現金を受け取ります。受け取った額が現金に入り、割引分は費用です。後で同じ代金を回収しません。 | 企業行動・権利の処理 | 売却済み | S79 | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S80（額面100万を97万で売却→現金+97万・費用3万・再回収なし・→S79） |
| S81 | 月額課金への全面移行 | 新規 | — | 企業の決議・権利 | 売り切りの製品を月額の課金に切り替えます。短い間は売上が減り、続けて入る収入が増えます。 | 企業の売上・企業の株価・企業の成長・企業の利益率 | 継続収入の増加／解約率が高い | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S81 |
| S82 | 無料利用者の有料化 | 新規 | — | 企業の決議・権利 | 無料の利用者が多いサービスが、一部の機能を有料にします。 | 企業の売上・企業の利益率・企業の成長・企業行動・権利の処理 | 転換率が高い／転換率が低い | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S82（転換率で分岐） |
| S83 | 直販サイトの開設 | 新規 | — | 企業の決議・権利 | 卸売の手数料を払ってきた企業が、直接売るサイトを開きます。 | 企業の利益率・企業の売上 | 直販の拡大／代理店の反発 | S93 | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S83（W62 から・→S93） |
| S84 | 競合との値下げ合戦 | 拡張 | corp_m_price_war | 先行イベントの結果 | 同じ業種の2社が値下げで顧客を奪い合います。数量は増えても粗利は減ります。 | 企業の売上・企業の利益率・企業の株価 | 一方の撤退／長期化 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S84（S100 から・撤退後に回復） |
| S85 | 高級路線への転換 | 新規 | — | 企業の決議・権利 | 販売数量が頭打ちの企業が、高い価格の商品に切り替えます。 | 企業の売上・企業の利益率 | 定着／値引き処分 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S85 |
| S86 | 大型入札の次点繰上げ | 拡張 | corp_d_award | 先行イベントの結果 | 大型の契約を落札した企業が納期を守れず、次点の企業に仕事が移ります。 | 企業の株価・企業の売上 | 次点へ移管／分割発注 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S86（S30 から・分割発注） |
| S87 | 製品規格の採用争い | 新規 | — | 先行イベントの結果 | 2つの方式が業界の標準を争っています。 | 企業の売上・企業の株価・企業の現金 | {co}の方式が採用／{co2}の方式が採用 | S76 | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S87（W78 から・→S76） |
| S88 | 試験結果の再現に失敗 | 拡張 | drug_success, corp_m_breakthrough | 先行イベントの結果 | 成功と発表された試験の結果を、別の試験で再現できませんでした。 | 企業の株価・企業の成長・企業の純資産 | 再試験成功／開発中止 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S88（再試験成功／中止） |
| S89 | 創薬ライセンスの段階報酬 | 新規 | — | 日程・契約満了 | 開発中の薬を他社に導出した企業が、開発の節目ごとに一時金を受け取ります。一時金は毎年の売上には加えません。 | 企業の現金・企業の純資産・企業の株価 | 一時金／導出先の中止 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S89（一時金を経常の売上にしない） |
| S90 | 部品の二社購買化 | 新規 | — | 先行イベントの結果 | 供給の不安から、顧客が部品を2社から買うようにします。独占の契約が終わってから切り替えます。 | 企業の売上・企業の株価 | 受注の分散 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S90（S26 から） |
| S91 | 長期電力購入契約の締結 | 新規 | — | 企業の決議・権利 | 電力を多く使う企業が、長期間の固定単価で電力を買う契約を結びます。電力が値上がりするほど得になります。 | 企業の利益率・企業行動・権利の処理 | 固定単価の恩恵／割高な契約 | S29 | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S91（W71 から・→S29） |
| S92 | 遊休不動産の賃貸転換 | 新規 | — | 企業の決議・権利 | 使っていない旧工場を改装して貸し出します。 | 企業の現金・企業の売上・企業の利益率 | 賃料収入／空室 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S92 |
| S93 | 物流拠点の統廃合 | 新規 | — | 企業の決議・権利 | 配送網の拠点が重なっています。 | 企業の現金・企業の利益率・企業の売上 | 配送費の削減／納期の悪化 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S93（S83 から） |
| S94 | 熟練職の大量退職 | 新規 | — | 日程・契約満了 | 同じ世代の熟練の職人がまとめて定年を迎えます。 | 企業の利益率・企業の売上 | 賃金負担の減少／不良率の上昇 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S94 |
| S95 | 決済手数料の新契約 | 新規 | — | 日程・契約満了 | 大手の加盟店と決済会社の手数料の契約が更新されます。 | 企業の利益率・企業の売上 | 手数料の削減 | S32 | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S95（W95 から・→S32） |
| S96 | 独占放映権の獲得 | 新規 | — | 日程・契約満了 | 人気の番組や競技の放映権の契約が満了します。権利料と会員の増加は契約の期間に合わせて計上します。 | 企業の売上・企業の利益率・企業の株価 | 更新／更新見送り | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S96（期間に合わせる・更新見送り） |
| S97 | 保証期間の延長競争 | 新規 | — | 企業の決議・権利 | 同じ業種の企業が製品の保証期間を延ばし合っています。 | 企業の売上・企業の利益率 | 修理費の増加 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S97（販売の増加と数期後の修理費） |
| S98 | 資産売却後のリースバック | 新規 | — | 企業の決議・権利 | 工場を持つ企業が、工場を売ってそのまま借りて使います。 | 企業の現金・企業の純資産・企業の利益率 | 賃借料 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S98（売却代金→賃借料） |
| S99 | 災害保険金の査定決着 | 拡張 | dis_m_quake, dis_l_megaquake, dis_s_typhoon, dis_s_flood, flood, typhoon | 先行イベントの結果 | 災害で被害を受けた企業の保険金の請求の査定が終わります。認められた額を1回だけ受け取ります。 | 企業の現金・企業の純資産・企業行動・権利の処理 | 保険金の受け取り／否認 | — | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S99（1回だけ入金・否認で自己負担。W23 から） |
| S100 | 長期保守契約の更新集中 | 新規 | — | 日程・契約満了 | 過去に売った設備の保守契約が、同じ時期にまとめて更新を迎えます。 | 企業の利益率・企業の売上・企業行動・権利の処理 | 更新が多い／契約を失う | S84 | src/engine/themes/defs_s2.ts | tests/themes_s.test.ts S100（W100 から・→S84） |
<!-- /table -->
