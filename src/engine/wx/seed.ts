// 企業データの移行と海外企業の追加。既存企業の id・ティッカー・株価・保有株は一切変えない（所属国・産業だけを付与）。
import { EPOCH, SECTOR_MAP, TICKS_PER_DAY } from '../data';
import { liquidity, makeCompany, marketCap } from '../market';
import { gauss, pick, type Rng } from '../rng';
import type { Company, GameState, SectorId } from '../types';
import { ALL_PROFILES, FOREIGN_SEEDS } from './companies';
import type { CompanyProfile } from './companyTypes';
import { COUNTRY_MAP, HOME } from './countries';
import { INDUSTRY_MAP } from './industries';
import type { CountryId, IndustryId } from './types';

/** セクターから産業の既定値（プロフィールがない新規上場企業など） */
const SECTOR_IND: Record<SectorId, IndustryId> = {
  infra: 'power', food: 'foodmfg', pharma: 'pharma', finance: 'bank', realestate: 'realestate', energy: 'oilgas', cyber: 'cyber', semi: 'chipdesign',
  ai: 'ai', robotics: 'robotics', biotech: 'biotech', space: 'space', startup: 'software', auto: 'auto', industrial: 'defense', consumer: 'retail',
  materials: 'mining', logistics: 'logistics', telecom: 'network',
};

/** 既存の企業に所属国・産業・財務を付与（なければ） */
export function tagCompanies(s: GameState) {
  for (const c of s.companies) tagCompany(c);
  for (const i of s.ipos ?? []) if (i.company) tagCompany(i.company);
}
export function tagCompany(c: Company) {
  const p = ALL_PROFILES[c.ticker];
  if (!c.ind) c.ind = p?.ind ?? SECTOR_IND[c.sector] ?? 'software';
  if (p && p.cty !== HOME && !c.cty) c.cty = p.cty;
  if (c.revenue && c.cash === undefined) {
    c.cash = Math.round(c.revenue * (0.08 + c.health * 0.04));
    c.debt = Math.round(c.revenue * Math.max(0.05, 0.5 - c.health * 0.08));
    c.equity = Math.round(Math.max(c.revenue * 0.1, c.revenue * (0.3 + c.health * 0.1)));
  }
}

/** 海外企業を追加する（まだない銘柄のみ）。株価は「現地通貨の初期株価 × 現在の為替」で円換算 */
export function addForeignCompanies(s: GameState, r: Rng, fx: (c: CountryId) => number, warmDays = 60): Company[] {
  warmDays = Math.min(warmDays, 120);
  const have = new Set(s.companies.map((c) => c.ticker).concat((s.delistedLog ?? []).map((d) => d.ticker)));
  const day = Math.floor(s.tick / TICKS_PER_DAY);
  const out: Company[] = [];
  for (const seed of FOREIGN_SEEDS) {
    if (have.has(seed.ticker)) continue;
    const yen = seed.price * fx(seed.cty);
    // id は国内企業（c0〜）や新規上場（c+連番）と衝突しないよう「w＋ティッカー」にする
    const c = makeCompany(`w${seed.ticker}`, seed.sector, seed.ticker, seed.name, seed.desc, yen, seed.rev, seed.margin, seed.growth, seed.div, seed.health, r, s.economy);
    c.cty = seed.cty; c.ind = seed.ind;
    c.earningsDay = day + 5 + Math.floor(r.next() * 55);
    // 過去の値動き（現在値で終わる系列）
    const closes: number[] = [c.price];
    let p = c.price;
    for (let d = 1; d < warmDays; d++) { p = Math.max(1, p / Math.exp(c.vol * gauss(r))); closes.unshift(p); }
    const r2 = (x: number) => Math.round(x * 100) / 100;
    c.candles = closes.map((close, i) => { const o = i ? closes[i - 1] : close; return { t: EPOCH + (day - warmDays + 1 + i) * 86400, o: r2(o), h: r2(Math.max(o, close) * (1 + c.vol * 0.3)), l: r2(Math.min(o, close) * (1 - c.vol * 0.3)), c: r2(close), v: Math.round(liquidity(c) / close) }; });
    c.candles[c.candles.length - 1] = { t: EPOCH + day * 86400, o: c.price, h: c.price, l: c.price, c: c.price, v: 0 };
    c.prevClose = closes[closes.length - 2] ?? c.price;
    tagCompany(c);
    s.companies.push(c);
    out.push(c);
  }
  return out;
}

/** 国の文化に合わせた社名の部品（新規上場用・すべて架空） */
const NAME_PARTS: Record<CountryId, [string[], string[]]> = {
  mizuho: [['ミナト', 'ハヤテ', 'アオイ'], ['ホールディングス', 'テクノロジーズ']],
  armelia: [['ノヴァ', 'リッジ', 'ブライト', 'クレスト', 'ヴァンガード', 'サミット'], ['テック', 'システムズ', 'インダストリーズ', 'グループ', 'ラボ']],
  huaron: [['華星', '龍騰', '天海', '金竜', '瑞龍', '新華'], ['科技', '集団', '控股', '実業']],
  eisen: [['ハルト', 'ベルク', 'シュタイン', 'ヴァルト', 'フェルス'], ['ヴェルケ', 'テヒニク', 'AG']],
  albion: [['ソーンベリー', 'アッシュフォード', 'キングスゲート', 'ブライトウォーター'], ['ホールディングス', 'グループ', 'PLC']],
  lumiere: [['ベルヴィル', 'モンテール', 'クレール', 'ソレイユ'], ['グループ', 'インダストリー', 'SA']],
  indra: [['アディティア', 'スーリヤ', 'ガンガ', 'ヴィクラム'], ['インダストリーズ', 'テック', 'リミテッド']],
  hanseong: [['ハンビッ', 'ソラ', 'ミリネ', 'ヌリ'], ['電子', '産業', 'テック']],
  suikai: [['翠晶', '海峰', '光華', '宏達'], ['電子', '科技', '精密']],
  volga: [['セヴェル', 'ウラル', 'タイガ', 'ボルガ'], ['ネフチ', 'メタル', 'プロム']],
  alzahra: [['ザフラ', 'ナジュム', 'ラマル', 'ハリジ'], ['ホールディング', 'インダストリーズ']],
  ocia: [['サザンクロス', 'レッドアース', 'コーラル', 'ユーカリ'], ['リソーシズ', 'グループ', 'リミテッド']],
  maplia: [['ノースウッド', 'レイクランド', 'ハドソン', 'ポラリス'], ['エナジー', 'リソーシズ', 'ファイナンシャル']],
  verde: [['アマゾニア', 'セラード', 'パラナ', 'リオ'], ['アグロ', 'ミネラソン', 'SA']],
  meridia: [['ストレイツ', 'ハーバー', 'ラフルズ', 'マリーナ'], ['ホールディングス', 'キャピタル', 'ロジスティクス']],
  hekinan: [['碧海', '紅河', '南龍', '長山'], ['集団', '工業', '貿易']],
  nusalia: [['ガルーダ', 'メラピ', 'ヌサンタラ', 'バリ'], ['インダストリ', 'タンバン', 'グループ']],
  alpina: [['アルペン', 'エーデル', 'ラウテン', 'ゼーヴァルト'], ['ファルマ', 'グループ', 'AG']],
  nederia: [['デルタ', 'オラニエ', 'ポルダー', 'ハーフェン'], ['グループ', 'テクニーク', 'NV']],
  norvia: [['フィヨルド', 'ノルド', 'スヴァル', 'オーロラ'], ['エナジー', 'シッピング', 'ASA']],
  kalahari: [['ンギラ', 'ドラケン', 'カルー', 'ウブントゥ'], ['マイニング', 'リソーシズ', 'ホールディングス']],
  aztelia: [['ケツァル', 'ソノラ', 'シエラ', 'プエブロ'], ['グルーポ', 'インドゥストリアス', 'SAB']],
};

/** 海外市場の新規上場（名前は国の文化に合わせて生成） */
export function makeForeignListing(s: GameState, r: Rng, cty: CountryId, ind: IndustryId, fx: number): Company | null {
  const used = new Set(s.companies.map((c) => c.ticker).concat((s.delistedLog ?? []).map((d) => d.ticker), (s.ipos ?? []).map((i) => i.company.ticker)));
  const usedN = new Set(s.companies.map((c) => c.name));
  const [stems, sufs] = NAME_PARTS[cty];
  for (let k = 0; k < 30; k++) {
    const name = pick(r, stems) + pick(r, sufs);
    const letters = 'ABCDEFGHIJKLMNOPRSTUVWXYZ';
    const ticker = COUNTRY_MAP[cty].ccy.code.slice(0, 1) + Array.from({ length: 3 }, () => letters[Math.floor(r.next() * letters.length)]).join('');
    if (used.has(ticker) || usedN.has(name)) continue;
    const sector = INDUSTRY_MAP[ind].sector;
    const sec = SECTOR_MAP[sector];
    const yen = Math.round(800 + r.next() * 4000);
    const c = makeCompany(`w${ticker}`, sector, ticker, name, `${COUNTRY_MAP[cty].short}の${INDUSTRY_MAP[ind].name}企業。${INDUSTRY_MAP[ind].desc}`, yen, Math.round(80 + r.next() * 900), sec.growth * 0.5 + 0.02 + r.next() * 0.08, sec.growth + r.next() * 0.1, r.next() < 0.5 ? 0 : 0.015, 3, r, s.economy);
    c.cty = cty; c.ind = ind; c.listedDay = Math.floor(s.tick / TICKS_PER_DAY);
    c.earningsDay = c.listedDay + 30;
    c.candles = [{ t: EPOCH + c.listedDay * 86400, o: c.price, h: c.price, l: c.price, c: c.price, v: 0 }];
    tagCompany(c);
    void fx; void marketCap;
    s.companies.push(c);
    return c;
  }
  return null;
}

export function profileOf(c: Pick<Company, 'ticker'>): CompanyProfile | undefined { return ALL_PROFILES[c.ticker]; }
