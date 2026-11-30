# 企業データベース（開発者向け資料）

世界経済エンジン（`src/engine/wx/`）で使う架空企業のマスターデータについてまとめる。

## 概要

| ファイル | 内容 |
| --- | --- |
| `src/engine/wx/companyTypes.ts` | 型定義（`CompanyProfile` / `CompanySeed` / `LogoSpec`） |
| `src/engine/wx/companies.ts` | データ本体 |
| `tests/companies_data.test.ts` | データ整合性テスト |
| `docs/COMPANY_INSPIRATIONS.md` | 着想元の対応表（開発専用・ゲーム内非表示） |

`companies.ts` がエクスポートするもの：

- `FOREIGN_SEEDS: CompanySeed[]` — 海外企業 124 社。株価・売上・利益率などの初期値とプロフィールを持つ。
- `HOME_PROFILES: Record<string, CompanyProfile>` — 瑞穂国の既存企業 47 社（`data.ts` の `COMPANY_SEEDS`）と再上場候補 8 社（`IPO_NAMES`）のプロフィール。株価などの数値は従来どおり `data.ts` 側で持つ。
- `ALL_PROFILES: Record<string, CompanyProfile>` — 上の二つを合わせ、ティッカーで引けるようにしたもの（179 社）。

数値の単位：

- `price` … 現地通貨建ての初期株価。円換算（`price × fx0`）はおおむね ¥800〜¥60,000、一部の大型株は最大 ¥150,000 程度。
- `rev` … 年間売上高（億円換算）。
- `margin` / `growth` / `div` … 営業利益率・売上成長率・配当利回り（小数）。
- `share` … 所属産業における世界シェア（%）の目安。

## 国別の社数

| 国 | 社数 |
| --- | --- |
| 瑞穂国（mizuho） | 55（既存47＋再上場候補8） |
| アルメリア連邦（armelia） | 35 |
| 華龍人民共和国（huaron） | 14 |
| アイゼン共和国（eisen） | 8 |
| アルビオン王国（albion） | 6 |
| リュミエール共和国（lumiere） | 6 |
| インドラ連邦（indra） | 6 |
| ハンソン共和国（hanseong） | 5 |
| 翠海共和国（suikai） | 4 |
| ヴォルガ連邦（volga） | 4 |
| アルザハラ王国（alzahra） | 3 |
| オーシア連邦（ocia） | 4 |
| メープリア連邦（maplia） | 4 |
| ヴェルデ共和国（verde） | 4 |
| メリディアン都市共和国（meridia） | 3 |
| 碧南共和国（hekinan） | 2 |
| ヌサリア共和国（nusalia） | 2 |
| アルピナ連邦（alpina） | 4 |
| ネーデリア王国（nederia） | 3 |
| ノルヴィア王国（norvia） | 2 |
| カラハリ共和国（kalahari） | 2 |
| アズテリア連邦（aztelia） | 3 |
| **合計** | **179**（海外124） |

## 産業別の社数

| 産業 | 社数 | ティッカー |
| --- | --- | --- |
| AI（ai） | 6 | SYNP, VISN, KOTO, QNVA, VKRS, SDAI |
| 半導体設計（chipdesign） | 4 | NRFG, APXM, QDSL, JSKJ |
| 半導体製造（foundry） | 4 | NMIC, HLWS, HJWF, JDFY |
| 半導体製造装置（semiequip） | 3 | KSTL, PHTN, LTHR |
| メモリ（memory） | 3 | MEMO, HNEL, NXMM |
| データセンター（datacenter） | 4 | QNTM, CLDK, SKPR, HBCD |
| クラウド（cloud） | 2 | OMSF, NMBS |
| ソフトウェア（software） | 8 | MIKR, HIVE, ZENB, SCLS, AURD, NSSW, BGIT, STLF |
| ネットワーク（network） | 5 | GRDL, NTAX, HPFB, LWNT, SVMB |
| 光通信（optical） | 2 | CLWV, CGOE |
| サイバーセキュリティ（cyber） | 4 | SHLD, KAGI, ZERO, EGSH |
| ロボティクス（robotics） | 5 | AXIS, HANA, RKTC, KINE, KNAU |
| 自動車（auto） | 5 | GRLK, RHMO, STWG, VAYU, HBMT |
| 電気自動車（ev） | 5 | FLUX, SORA, VLTR, DRVM, HNBT |
| 宇宙開発（space） | 4 | ORBT, STLR, TSKI, SFAR |
| 航空（aero） | 4 | SKWA, ARKE, CNAR, JDAW |
| 防衛・重工業（defense） | 4 | SNBS, SWWK, CSGD, SVDF |
| 電力（power） | 2 | AQPW, MRDX |
| 原子力（nuclear） | 3 | LNUC, PLNC, SPKF |
| 石油・天然ガス（oilgas） | 10 | ORIX, KAIR, TRFL, BWPT, GALX, VSPI, VLNG, ZHPT, BRLS, OCPF |
| 再生可能エネルギー（renew） | 3 | HLIO, QYSL, NVWD |
| 鉱業（mining） | 8 | BLRE, URMN, TTOR, RDEM, LTSC, RVMN, SBNK, AURX |
| 農業（agri） | 3 | TERA, HRTA, CFZL |
| 食品（foodmfg） | 4 | HKNM, ALPH, CPFT, BKDR |
| 飲料（beverage） | 5 | SIRB, RBFZ, CHVM, VHBR, CVGD |
| 医薬品（pharma） | 8 | SEIK, MIRA, HKRI, VTNV, OSCP, TNBY, AYUS, ZRPH |
| バイオテクノロジー（biotech） | 5 | GENE, CELL, NOVA, BLOO, HLXA |
| 銀行・金融（bank） | 15 | TKGN, NXSC, QPAY, PAYZ, HVFN, STCR, OBSD, HLGB, LCHB, MMCB, GUBK, CNBK, MPCB, STPB, MLTB |
| 保険（insurance） | 5 | KRSN, HRTH, FLSV, HBGI, GLCR |
| 不動産（realestate） | 5 | SKYT, HBRR, LGPK, NZRE, NGGR |
| 建設（construction） | 4 | MOSS, HLCC, NMDV, CMMT |
| 物流（logistics） | 6 | HAYA, DRON, AERP, BLTZ, HFTM, SWBR |
| 海運（shipping） | 3 | HJSP, PSNS, BGTK |
| 小売（retail） | 6 | KOMY, NEKO, SVCM, GRMT, JNSH, ORSO |
| コンビニ（conv） | 2 | AOBA, SLRA |
| 外食（restaurant） | 2 | GDBT, JCTF |
| ホテル（hotel） | 2 | GHVN, HTSL |
| エンターテインメント（entertainment） | 6 | METV, GRVT, SLFT, RLCS, TQNT, BYBT |

## 設計ルール

1. **すべて架空**。企業・人物・製品・ブランドは創作であり、実在の企業・団体・個人とは一切関係がない。実在企業の名前・ロゴ・製品名・経営者名を使わない（音の似た言い換えや一文字違いも不可）。
2. **業態は現実の産業構造を参考にする**。どの業態を参考にしたかは `COMPANY_INSPIRATIONS.md` でのみ管理し、ゲーム内のテキストには絶対に出さない。
3. **同じ産業でも性格を変える**。首位企業・挑戦者・ニッチ企業で利益率・成長率・財務健全性・配当を変え、投資判断に違いが出るようにする。
4. **国の特徴と合わせる**。`countries.ts` の `ind`（産業の強さ）と `share` が大きく矛盾しないようにする。本社 `hq` はその国の `cities` から選ぶ。
5. **サプライチェーンを一貫させる**。`customers` / `suppliers` / `competitors` は実在するティッカーのみを指定する（各0〜4件）。例：露光装置（LTHR）→ 受託製造（JDFY, NMIC）→ AIチップ設計（NRFG）→ クラウド（OMSF, NMBS）。
6. **セクター**は `INDUSTRY_MAP[ind].sector` と一致させる。創業直後の高リスク企業のみ `'startup'` を許す。
7. **ロゴ**は `mark`（0〜15）と2色で描く。有名ロゴの「色＋形」の組み合わせ（赤黄のアーチ、緑白の円、青白の球など）は避け、同業種の企業同士で図形を変える。
8. 文言はすべて自然な日本語で書く。現実のお金や実在の金融商品とは結び付けない。

## 企業の追加方法

1. `companies.ts` の `FOREIGN_SEEDS`（海外）または `HOME_PROFILES`（国内）に1件追加する。国内企業は `data.ts` の `COMPANY_SEEDS` にも行を足す必要がある。
2. ティッカーは英大文字3〜5文字。既存のティッカー・`IPO_NAMES`・有名な実在銘柄コードと重複しないものにする。
3. `price × fx0` が ¥300〜¥200,000 の範囲になるよう現地通貨建て株価を決める（`fx0` が小さい国＝ハンソン・碧南・ヌサリア・インドラなどは現地価格が大きくなる）。
4. `segments` と `regions` は合計100にする。`regions` のキーは `CountryId` か `'other'`。
5. 取引先・競合に新しいティッカーを入れるなら、相手側にも必要に応じて追記する。
6. `COMPANY_INSPIRATIONS.md` に着想元の行を追加する。
7. 次のコマンドで検証する。

```bash
npx tsc --noEmit -p .
npx vitest run tests/companies_data.test.ts
```

テストでは、ティッカーの一意性・参照先の存在・構成比の合計・全産業2社以上・セクター整合・円換算株価の範囲・本社都市を確認している。
