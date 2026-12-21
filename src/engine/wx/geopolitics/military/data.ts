// 軍事統計と年次の軍事力（v35）の定義・出典・ゲームの調整値。
// ・初期値は ref.ts（公開資料の比較値。推計を含む）。開始後はゲーム内のシミュレーション（架空）。
// ・係数はすべてゲームの調整用の仮値で、現実の評価・発生率ではない。設計と検証は docs/MILITARY_CONFLICT.md。
// ・戦闘・作戦・兵器の性能・配備場所は扱わない（国単位の公開の集計値だけ）。

/** 指標（保存の並び。変えない） */
export const METRICS = ['act', 'res', 'mbt', 'tankG', 'ftr', 'nav', 'nucM', 'nucR'] as const;
export type MetricId = (typeof METRICS)[number];
export const MI: Record<MetricId, number> = { act: 0, res: 1, mbt: 2, tankG: 3, ftr: 4, nav: 5, nucM: 6, nucR: 7 };
export const METRIC_NAME: Record<MetricId, string> = {
  act: '現役兵員', res: '予備役', mbt: '主力戦車', tankG: '戦車（軽戦車等を含む）', ftr: '戦闘機', nav: '艦艇（資料の広義総数）', nucM: '核弾頭（軍用備蓄）', nucR: '核弾頭（退役済み・解体待ち）',
};
export const METRIC_UNIT: Record<MetricId, string> = { act: '人', res: '人', mbt: '両', tankG: '両', ftr: '機', nav: '隻', nucM: '発', nucR: '発' };
/** 集計するもの・混ぜないもの（画面の注記） */
export const METRIC_DEF: Record<MetricId, [string, string]> = {
  act: ['基準日時点の常備軍等の実人数', '予算定員・予備役・警察・準軍事組織'],
  res: ['定義が確認できる登録予備役', '退役者全員・徴兵可能な人口'],
  mbt: ['現役保有の主力戦車（MBT）', '保管車両・歩兵戦闘車・装甲車・発注残・軽戦車'],
  tankG: ['軽戦車等を含む資料の戦車数（GFP）', '主力戦車との合算・差し引き'],
  ftr: ['各軍種の現役の戦闘機・迎撃機・多用途戦闘機', '練習機・輸送機・専用攻撃機・爆撃機・無人機・発注残'],
  nav: ['資料の広義の艦艇数（補助艦・哨戒艇・潜水艦等を含む）', '建造中・退役・民間船・沿岸警備隊。戦闘艦数として指数に入れない'],
  nucM: ['軍用備蓄（配備済みを含む）', '運搬手段の数・他国所有分'],
  nucR: ['退役済みで解体を待つ弾頭', '軍用備蓄（内数の二重計上をしない）'],
};

/** セルの状態
 * r 公開資料の値／e 資料側の推計（「約」）／z 組織なし等の構造上の0／m モデル初期値の0（核の非保有国）／
 * u 不明・欠測・矛盾保留（「—」）／n 対象外／g ゲーム内の年次値（シミュレーション） */
export type CellSt = 'r' | 'e' | 'z' | 'm' | 'u' | 'n' | 'g';
export const CELL_NAME: Record<CellSt, string> = {
  r: '公開資料', e: '資料側の推計', z: '組織なし等（構造上の0）', m: 'モデル初期値（独自保有の推計対象外）', u: '不明・欠測', n: '対象外', g: 'シミュレーション',
};

/** 資料群（指示書 C 節）。年は資料の版の年（各国の原数値の調査年とは限らない） */
export interface MilSource { id: string; title: string; url: string; year: number | null; terms: string; note: string }
export const MIL_SOURCES: Record<string, MilSource> = {
  G: { id: 'G', title: 'Global Firepower 2026', url: 'https://www.globalfirepower.com/', year: 2026, terms: '利用条件の確認前（公開前に要確認）', note: '全体比較用の公表値・推計。現役・予備・戦車（軽戦車を含む）・戦闘機・艦艇（広義）' },
  T: { id: 'T', title: 'GlobalMilitary 主力戦車比較 2026', url: 'https://www.globalmilitary.net/rankings/countries/tanks/', year: 2026, terms: '利用条件の確認前（公開前に要確認）', note: '主力戦車の正の値はすべてこの資料' },
  A: { id: 'A', title: 'GlobalMilitary 現役兵員比較 2026', url: 'https://www.globalmilitary.net/rankings/countries/active-military/', year: 2026, terms: '利用条件の確認前（公開前に要確認）', note: '版年は原数値の調査年とは限らない' },
  M: { id: 'M', title: 'Military Power Rankings 各国ページ', url: 'https://www.militarypowerrankings.com/', year: null, terms: '利用条件の確認前（公開前に要確認）', note: 'IISS 等を引用した過年度値・時点不詳の概数が混在。海上戦力は一系列のみ' },
  N: { id: 'N', title: 'SIPRI Yearbook 2026 Summary（World nuclear forces, January 2026）', url: 'https://www.sipri.org/sites/default/files/2026-06/yb26_summary_en_1.pdf#page=13', year: 2026, terms: 'SIPRI は商用利用に許諾が必要。同梱は国別の推計値9件のみ（公開前に要確認）', note: '2026年1月の推計。確定した実数ではない' },
  Z: { id: 'Z', title: '常備軍を持たない国の比較資料', url: 'https://en.wikipedia.org/wiki/List_of_countries_without_armed_forces', year: null, terms: 'CC BY-SA（組織区分の参照のみ）', note: '組織区分に基づくモデル値の0' },
  P: { id: 'P', title: 'パナマの正規軍と公安部隊の区分', url: 'https://www.thefactbook.org/panama', year: null, terms: '参照のみ', note: '正規軍なし。公安部隊の人員・艇は別範囲として除外' },
  R: { id: 'R', title: '香港基本法第14条・マカオ年鑑', url: 'https://www.basiclaw.gov.hk/', year: null, terms: '参照のみ', note: '独自の国別集計の対象外（中国と二重に数えない）' },
  J: { id: 'J', title: '防衛省「自衛官等の充足・採用状況」（2026年3月31日）', url: 'https://www.mod.go.jp/j/profile/personnel-status/index.html', year: 2026, terms: '政府標準利用規約（出典の記載で利用可）', note: '自衛官の現員（定員とは別）。予備は予備自衛官＋即応予備自衛官、予備自衛官補は除く' },
  W: { id: 'W', title: '兵員の二次比較表（アンティグア・バーブーダの予備役）', url: 'https://en.wikipedia.org/wiki/List_of_countries_by_number_of_military_and_paramilitary_personnel', year: null, terms: 'CC BY-SA', note: '基準年の差あり' },
  K: { id: 'K', title: 'セントクリストファー・ネービス 2024年推定', url: 'https://thefactbook.org/saint-kitts-and-nevis/military-and-security-service-personnel-strengths', year: 2024, terms: '参照のみ', note: '推定値' },
  C: { id: 'C', title: 'モナコ公室 カラビニエ隊（2025）', url: 'https://www.palais.mc/la-compagnie-des-carabiniers', year: 2025, terms: '参照のみ', note: '王宮の一部隊（126人）だけ。常備軍の総数ではない' },
  V: { id: 'V', title: '教皇庁衛兵の編制', url: 'https://www.vatican.va/', year: null, terms: '参照のみ', note: '135人は編制定数で現員ではない。独立の常備軍に含めない' },
  S: { id: 'S', title: 'サンマリノ政府による国連への回答（2025年4月）', url: 'https://digitallibrary.un.org/', year: 2025, terms: '国連文書（参照のみ）', note: '儀礼組織を除外' },
  D: { id: 'D', title: 'Defense Matrix Lab（赤道ギニア・ジブチ）', url: 'https://www.defensematrixlab.com/', year: 2024, terms: '利用条件の確認前（公開前に要確認）', note: '装備区分・異なる集計' },
  F: { id: 'F', title: 'FlightGlobal World Air Forces 2025', url: 'https://www.flightglobal.com/', year: 2025, terms: '利用条件の確認前（公開前に要確認）', note: '専用攻撃機は除外' },
  SIPRI_MILEX: { id: 'SIPRI_MILEX', title: 'SIPRI Trends in World Military Expenditure, 2025（表1）', url: 'https://www.sipri.org/databases/milex', year: 2025, terms: 'SIPRI は商用利用に許諾が必要。データベースの原表は同梱しない（照合用の40か国の金額とGDP比だけ）', note: '当年価格・当年為替。中国・ロシアはSIPRI推計' },
  GAME: { id: 'GAME', title: 'ゲーム内の推計', url: '', year: null, terms: '—', note: '資料がない項目をゲームが補った値。実測ではない' },
};
/** M 単独の値の原年（年を特定できない国は null。版年を観測年として登録しない） */
export const M_YEAR: Record<string, number | null> = { BN: 2024, MV: 2024, TL: 2025, GM: 2025, MT: 2025, FJ: 2025, ST: null, SZ: null, KM: null, TO: null };

/** 軍事支出の照合値（SIPRI Trends in World Military Expenditure 2025 表1：2025年暦年・当年価格・当年為替。十億米ドル・GDP比%）。
 *  v42：上位40件を照合の起点にした（est は資料側の推計＝角括弧）。ほかの国はゲーム推計と表示する。
 *  金額は実績の照合用で、ゲームの予算（GDP比×ゲーム内のGDP）と合算しない。戦時の突出した比率は平時の目標にしない（平時の目標は4%まで） */
export const MILEX_REF: Record<string, { usd: number; pct: number; est: boolean }> = {
  US: { usd: 954, pct: 3.1, est: false }, CN: { usd: 336, pct: 1.7, est: true }, RU: { usd: 190, pct: 7.5, est: true },
  DE: { usd: 114, pct: 2.3, est: false }, IN: { usd: 92.1, pct: 2.3, est: false }, GB: { usd: 89.0, pct: 2.4, est: false },
  UA: { usd: 84.1, pct: 40, est: true }, SA: { usd: 83.2, pct: 6.5, est: true }, FR: { usd: 68.0, pct: 2.0, est: false },
  JP: { usd: 62.2, pct: 1.4, est: false }, IL: { usd: 48.3, pct: 7.8, est: false }, IT: { usd: 48.1, pct: 1.9, est: false },
  KR: { usd: 47.8, pct: 2.6, est: false }, PL: { usd: 46.8, pct: 4.5, est: false }, ES: { usd: 40.2, pct: 2.1, est: false },
  CA: { usd: 37.5, pct: 1.6, est: false }, AU: { usd: 35.3, pct: 1.9, est: false }, TR: { usd: 30.0, pct: 1.9, est: false },
  NL: { usd: 28.9, pct: 2.2, est: false }, DZ: { usd: 25.4, pct: 8.8, est: false }, BR: { usd: 23.9, pct: 1.1, est: false },
  TW: { usd: 18.2, pct: 2.1, est: false }, SG: { usd: 17.4, pct: 3.0, est: false }, NO: { usd: 17.0, pct: 3.3, est: false },
  SE: { usd: 16.5, pct: 2.5, est: false }, ID: { usd: 15.0, pct: 1.0, est: false }, DK: { usd: 14.9, pct: 3.3, est: false },
  BE: { usd: 14.5, pct: 2.0, est: false }, CO: { usd: 14.5, pct: 3.2, est: false }, MX: { usd: 13.6, pct: 0.7, est: false },
  PK: { usd: 11.9, pct: 2.9, est: false }, VN: { usd: 10.5, pct: 2.2, est: false }, RO: { usd: 9.7, pct: 2.3, est: false },
  GR: { usd: 8.4, pct: 3.0, est: false }, KW: { usd: 8.1, pct: 4.7, est: false }, FI: { usd: 8.1, pct: 2.6, est: false },
  CH: { usd: 7.6, pct: 0.8, est: false }, IR: { usd: 7.4, pct: 2.1, est: false }, CZ: { usd: 7.1, pct: 1.8, est: false },
  IQ: { usd: 6.4, pct: 2.4, est: false },
};
/** 欠測の国のGDP比：資料のある全ての国（MILEX_REF の40件）のGDP比の中央値に、人口あたりの現役兵員（中央値との比）の0.4乗を掛ける（0.4〜6%に収める） */
export const MILEX_MEDIAN = 2.3;
/** 照合の資料（v42） */
export const MILEX_SRC = { title: 'SIPRI Trends in World Military Expenditure, 2025（表1）', url: 'https://www.sipri.org/sites/default/files/2026-04/2604_milex_2025.pdf#page=2', db: 'https://www.sipri.org/databases/milex', year: 2025 };

// ======================= 年次の処理（ゲームの調整値） =======================
/** 平時の予算：目標GDP比との差を毎年この割合ずつ縮める */
export const BUDGET_ADJ = 0.25;
/** 装備の耐用年数の目安（年）。年齢構成の概算に使う（実際の機種の寿命ではない） */
export const LIFE: Partial<Record<MetricId, number>> = { mbt: 35, tankG: 35, ftr: 30, nav: 30 };
/** 新規の契約から納入までの年数 [最短, 最長] */
export const LEAD: Partial<Record<MetricId, [number, number]>> = { mbt: [2, 4], tankG: [2, 4], ftr: [3, 6], nav: [4, 8] };
/** 予算（実質）に対する保有規模の弾力性（予算が2倍になっても保有数は2倍にならない） */
export const ELAST: Partial<Record<MetricId, number>> = { act: 0.15, res: 0.1, mbt: 0.5, tankG: 0.5, ftr: 0.55, nav: 0.45 };
/** 保管へ移す割合（退役のうち） */
export const TO_STORE = 0.3;
/** 兵員：年間の退職率・退職者のうち予備役へ移る割合・予備役の年間の除籍率 */
export const ACT_LEAVE = 0.1;
export const ACT_TO_RES = 0.35;
export const RES_AGEOUT = 0.08;
/** 戦時：予備役の動員（年間・予備役に対する割合の上限）と臨時の軍事支出（GDP比%。紛争の段階ごと） */
export const MOBIL: Record<number, number> = { 3: 0.01, 4: 0.03, 5: 0.08, 6: 0.1, 7: 0.15 };
export const WAR_EXTRA: Record<number, number> = { 3: 0.2, 4: 0.6, 5: 2.5, 6: 3.5, 7: 5 };
/** 戦時の装備の除籍損失（年率・保有に対する割合。国単位の架空の集計値。兵器ごとの計算はしない） */
export const EQ_LOSS: Record<number, number> = { 3: 0.005, 4: 0.02, 5: 0.07, 6: 0.09, 7: 0.12 };

/** 核弾頭の政策 */
export type NucPolicy = 'keep' | 'cut' | 'grow' | 'cap';
export const NUC_POLICY_NAME: Record<NucPolicy, string> = { keep: '維持', cut: '縮小', grow: '拡大', cap: '国際合意による制限' };
/** 初期の政策（ゲームの設定。現実の方針の断定ではない） */
export const NUC_POLICY0: Record<string, NucPolicy> = { US: 'cap', RU: 'cap', CN: 'grow', FR: 'keep', GB: 'keep', IN: 'grow', PK: 'grow', IL: 'keep', KP: 'grow' };
/** 年間の変化の上限（軍用備蓄に対する割合）と、解体の速さ（退役済みに対する割合） */
export const NUC_STEP: Record<NucPolicy, number> = { keep: 0, cut: 0.03, grow: 0.04, cap: 0.01 };
export const NUC_DISMANTLE = 0.06;
/** 拡大は初期の備蓄のこの倍数で頭打ち（単年の増加率を永久に複利で続けない） */
export const NUC_CEIL = 1.6;

// ======================= 通常戦力指数（ゲーム独自・仮の重み） =======================
/** 正式な指数の重み（合計100）。就役戦闘艦艇は艦種別の内訳がない国が多いため、現在は全ての国で算出不能 */
export const IDX_W: Record<string, number> = { act: 20, res: 5, mbt: 15, ftr: 20, cship: 15, spend: 15, fisc: 10 };
/** 参考指数：比較可能な共通の項目だけ（全ての国で同じ項目・同じ重み）。正式な指数とは区別して表示する */
export const REF_IDX_KEYS = ['act', 'res', 'mbt', 'ftr', 'spend', 'fisc'] as const;
export const IDX_VER = 1;
