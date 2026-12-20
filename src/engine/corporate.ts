// 新規上場（IPO）と上場廃止（TOB・MBO・経営統合・上場基準割れ）のイベント
import { CYCLES, SECTOR_MAP, SECTORS } from './data';
import { fairValue, makeCompany, marketCap } from './market';
import { pushNews } from './news';
import { gauss, pick, type Rng } from './rng';
import type { Company, CorpAction, DelistReason, GameState, Ipo, SectorId } from './types';

export const MAX_LISTED = 62;
export const MIN_LISTED = 40;
export const IPO_LOT = 100;

export const REASON_NAME: Record<DelistReason, string> = {
  bankrupt: '経営破綻', tob: 'TOB（株式公開買付け）', mbo: 'MBO（経営陣による買収）', merger: '経営統合', standards: '上場維持基準の未達',
};
export const REASON_SHORT: Record<DelistReason, string> = { bankrupt: '破綻', tob: 'TOB', mbo: 'MBO', merger: '統合', standards: '整理銘柄' };

// 社名は「語幹＋語尾」で組み立てる（すべて架空）
const STEMS: Record<SectorId, [string, string][]> = {
  infra: [['ミナト', 'MN'], ['ヒカリ', 'HK'], ['アオゾラ', 'AZ'], ['トワ', 'TW']],
  food: [['サクラ', 'SK'], ['ミノリ', 'MR'], ['ハルカ', 'HR'], ['ヤマブキ', 'YB']],
  pharma: [['セイメイ', 'SM'], ['アステル', 'AS'], ['リブラ', 'LB'], ['ユウキ', 'YK']],
  finance: [['ソウエイ', 'SE'], ['ハヤテ', 'HY'], ['クレスト', 'CR'], ['フォルテ', 'FT']],
  realestate: [['ランドマーク', 'LM'], ['ソラマチ', 'SR'], ['エストリア', 'ES'], ['ベイサイド', 'BS']],
  energy: [['ルミナ', 'LU'], ['ソレイユ', 'SL'], ['カゼノ', 'KZ'], ['テラワット', 'TR']],
  cyber: [['イージス', 'AG'], ['ファイアウォール', 'FW'], ['トラスト', 'TS'], ['ガーディア', 'GD']],
  semi: [['シリカ', 'SC'], ['ナノゲート', 'NG'], ['リソグラ', 'LG'], ['クォーツ', 'QZ']],
  ai: [['ニューラル', 'NU'], ['コグニ', 'CG'], ['ディープ', 'DP'], ['セマンティック', 'SE']],
  robotics: [['メカノ', 'MC'], ['アーム', 'AR'], ['オートマ', 'AT'], ['サーボ', 'SV']],
  biotech: [['ゲノミクス', 'GN'], ['セルテック', 'CT'], ['プロテオ', 'PR'], ['ミトコ', 'MT']],
  space: [['ルナ', 'LN'], ['オリオン', 'OR'], ['コメット', 'CM'], ['アストロ', 'AO']],
  startup: [['スマイル', 'SM'], ['ポケット', 'PK'], ['ワンダー', 'WD'], ['リンク', 'LK']],
  auto: [['ハヤブサ', 'HB'], ['ツバサ', 'TB'], ['ミライ', 'MI'], ['ヴォルテ', 'VT']],
  industrial: [['イワオ', 'IW'], ['ハガネ', 'HG'], ['テツジン', 'TJ'], ['アトラス', 'AL']],
  consumer: [['マルシェ', 'MS'], ['ヒナタ', 'HN'], ['ココロ', 'KK'], ['ミセ', 'ME']],
  materials: [['アカツキ', 'AK'], ['コウザン', 'KO'], ['テラ', 'TE'], ['ミネラ', 'MA']],
  logistics: [['ハコブ', 'HO'], ['カイウン', 'KU'], ['ソウコ', 'SO'], ['ビン', 'BN']],
  telecom: [['ツナグ', 'TN'], ['コネクト', 'CN'], ['ファイバ', 'FB'], ['ネッツ', 'NZ']],
};
const SUFFIX: [string, string][] = [['ホールディングス', 'HD'], ['テクノロジーズ', 'TC'], ['ラボ', 'LB'], ['システムズ', 'SY'], ['ワークス', 'WK'], ['インダストリー', 'IN']];
const DESC: Record<SectorId, string[]> = {
  infra: ['地方都市の送電網と蓄電設備を運営する。', '上下水道の保守管理を自治体から受託する。'],
  food: ['冷凍弁当の定期宅配を手がける。', '地域ブランドの菓子とパンを製造する。'],
  pharma: ['希少疾患向けの治療薬を開発する。', 'ジェネリック医薬品の受託製造を行う。'],
  finance: ['中小企業向けのオンライン融資を提供する。', '個人向けの資産運用アプリを運営する。'],
  realestate: ['駅前の複合ビルを開発・賃貸する。', 'シェアオフィスを全国に展開する。'],
  energy: ['洋上風力発電所を建設・運営する。', '家庭用蓄電池と太陽光パネルを販売する。'],
  cyber: ['中小企業向けのセキュリティ監視を提供する。', 'パスワード不要の認証基盤を開発する。'],
  semi: ['パワー半導体の設計と製造を行う。', '半導体検査装置の部品を供給する。'],
  ai: ['法人向けの生成AIアシスタントを開発する。', '医療画像を解析するAIを提供する。'],
  robotics: ['倉庫向けの自律搬送ロボットを製造する。', '飲食店向けの調理ロボットを開発する。'],
  biotech: ['遺伝子検査サービスを提供する。', '培養肉の量産技術を開発する。'],
  space: ['衛星画像の解析サービスを提供する。', '小型衛星の部品を製造する。'],
  startup: ['副業マッチングのアプリを運営する。', '中古家電のサブスクリプションを手がける。'],
  auto: ['軽自動車向けの電動化部品を製造する。', '自動運転のバス運行サービスを手がける。'],
  industrial: ['工場向けの省エネ設備を設計・施工する。', '建設機械のレンタルを全国で展開する。'],
  consumer: ['地方発のカフェチェーンを運営する。', 'アウトドア用品の専門店を展開する。'],
  materials: ['電池向けの高純度素材を精製する。', '都市鉱山から金属を回収する。'],
  logistics: ['冷凍食品の共同配送網を運営する。', '中古船の売買と運航管理を行う。'],
  telecom: ['地方向けの光回線サービスを提供する。', '工場向けの専用無線網を構築する。'],
};

/** 既存の企業・IPO予定と重ならない企業id（以前は通し番号が小さいうちに国内企業の id と重なることがあった） */
export function freshCompanyId(s: GameState): string {
  const used = new Set(s.companies.map((c) => c.id).concat((s.ipos ?? []).map((i) => i.company.id), (s.delistedLog ?? []).map((d) => d.id)));
  let id = `c${s.nextId++}`;
  while (used.has(id)) id = `c${s.nextId++}`;
  return id;
}

const listedCos = (s: GameState) => s.companies.filter((c) => c.status === 'listed' && !c.action);

export function newName(s: GameState, r: Rng, sector: SectorId): { ticker: string; name: string; desc: string } {
  const used = new Set(s.companies.map((c) => c.ticker).concat(s.delistedLog.map((d) => d.ticker), s.ipos.map((i) => i.company.ticker)));
  const usedName = new Set(s.companies.map((c) => c.name).concat(s.ipos.map((i) => i.company.name)));
  for (let k = 0; k < 40; k++) {
    const [stem, st] = pick(r, STEMS[sector]);
    const [suf, sf] = pick(r, SUFFIX);
    const ticker = st + sf;
    const name = stem + suf;
    if (!used.has(ticker) && !usedName.has(name)) return { ticker, name, desc: pick(r, DESC[sector]) };
  }
  const n = s.nextId;
  return { ticker: `N${String(n % 1000).padStart(3, '0')}`, name: `ネクスト${n % 1000}`, desc: pick(r, DESC[sector]) };
}

/** IPOの告知（7日後に上場。申込は前日まで） */
export function announceIpo(s: GameState, r: Rng, day: number): Ipo {
  const e = s.economy;
  const cyc = CYCLES[e.state];
  // 景気が強いセクターほど上場が多い
  const weights = SECTORS.map((sec) => ({ sec, w: Math.max(0.2, 1 + (cyc.bias[sec.id] ?? 0) * 800 + (sec.growth > 0.15 ? 0.6 : 0)) }));
  let x = r.next() * weights.reduce((a, b) => a + b.w, 0);
  let sector = weights[0].sec;
  for (const w of weights) { x -= w.w; if (x < 0) { sector = w.sec; break; } }
  const { ticker, name, desc } = newName(s, r, sector.id);
  const growth = sector.growth + 0.08 + r.next() * 0.3;
  const margin = growth > 0.35 ? -0.15 + r.next() * 0.2 : 0.02 + r.next() * 0.15;
  const price = Math.round((600 + r.next() * 3400) / 10) * 10;
  const revenue = 120 + r.next() * 900;
  const health = margin < 0 ? 2 : 3;
  const c = makeCompany(freshCompanyId(s), sector.id, ticker, name, desc, price, revenue, margin, growth, r.next() < 0.25 ? 0.005 + r.next() * 0.01 : 0, health, r, e);
  // 公募価格は理論株価より少し安く設定される（IPOディスカウント）
  const offer = Math.max(100, Math.round((fairValue(c, e) * (0.78 + r.next() * 0.14)) / 10) * 10);
  c.price = offer; c.prevClose = offer; c.dayOpen = c.dayHigh = c.dayLow = offer;
  const hype = Math.max(0.02, Math.min(0.98, 0.3 + e.sentiment * 0.3 + (growth - 0.25) * 1.2 + (r.next() - 0.5) * 0.5));
  const ipo: Ipo = {
    id: s.nextId++, status: 'upcoming', announceDay: day, listDay: day + 7, offer, hype,
    offered: Math.round((marketCap(c) * (0.12 + r.next() * 0.1)) / offer / IPO_LOT) * IPO_LOT, company: c,
  };
  s.ipos.push(ipo);
  pushNews(s, {
    title: `【新規上場】${name}（${ticker}）が7日後に上場、公募価格${offer.toLocaleString()}円`,
    body: `${SECTOR_MAP[sector.id].name}セクター。${desc}抽選の申込は上場前日まで。人気度は${hype > 0.66 ? '高い' : hype > 0.33 ? '普通' : '低い'}見込み。`,
    importance: 2, tone: 'pos', sectors: [sector.id], companies: [], kind: 'company',
  });
  return ipo;
}

/** 上場日の初値（公募価格に対する騰落率） */
export function firstDayPop(ipo: Ipo, s: GameState, r: Rng): number {
  const mean = -0.06 + ipo.hype * 0.55 + s.economy.sentiment * 0.1;
  return Math.max(-0.45, Math.min(2.5, Math.exp(mean + gauss(r) * 0.22) - 1));
}

/** 抽選の当選確率（100株単位ごと） */
export const allotRate = (hype: number) => Math.max(0.08, Math.min(0.85, 0.78 - hype * 0.68));

/** TOB・MBO・経営統合・上場基準割れの発生判定（日次） */
export function maybeStartDelisting(s: GameState, r: Rng, day: number, list: Company[]): { c: Company; action: CorpAction } | null {
  // 国内市場の上場数で判定（海外企業は世界経済エンジンが新規上場を補う）
  const active = s.companies.filter((c) => c.status !== 'delisted' && (!c.cty || c.cty === 'mizuho')).length;
  // 上場基準割れ：時価総額が小さく赤字の会社
  for (const c of list) {
    if (c.action || c.status !== 'listed') continue;
    if ((c.listedDay ?? -999) > day - 40) continue;
    if (marketCap(c) < 60e8 && c.margin < -0.05 && r.next() < 0.01) {
      return { c, action: { kind: 'standards', announceDay: day, endDay: day + 20 } };
    }
  }
  const rate = active > MAX_LISTED - 4 ? 1 / 22 : active < MIN_LISTED + 4 ? 1 / 120 : 1 / 45;
  if (r.next() > rate) return null;
  const cands = list.filter((c) => !c.action && c.status === 'listed' && (c.listedDay ?? -999) < day - 30);
  if (!cands.length) return null;
  // 割安な会社ほど買収されやすい
  const e = s.economy;
  // v19：規模が大きいほど買収・非公開化は起きにくい（国内最大の非公開化でも約2兆円。超大型株が買収で消えて市場が数社に偏らないように）
  const sizeW = (cap: number) => cap < 3000e8 ? 1.5 : cap < 1e12 ? 0.6 : cap < 3e12 ? 0.12 : 0.01;
  const scored = cands.map((c) => ({ c, w: Math.max(0.05, 1.4 - c.price / fairValue(c, e)) * sizeW(marketCap(c)) }));
  let x = r.next() * scored.reduce((a, b) => a + b.w, 0);
  let target = scored[0].c;
  for (const sc of scored) { x -= sc.w; if (x < 0) { target = sc.c; break; } }
  const roll = r.next();
  const big = marketCap(target) >= 2e12; // 投資ファンド・経営陣による買収は2兆円未満の会社だけ
  if (roll < 0.5) {
    const buyers = list.filter((c) => c !== target && marketCap(c) > marketCap(target) * 2 && !c.action);
    if (big && !buyers.length) return null;
    const acquirer = buyers.length && (big || r.next() < 0.6) ? pick(r, buyers).name : pick(r, ['ブルーオーシャン・キャピタル', '北辰パートナーズ', 'アトラス投資ファンド', 'グローバル・バイアウト・ファンド']);
    const premium = 0.25 + r.next() * 0.3;
    return { c: target, action: { kind: 'tob', announceDay: day, endDay: day + 12, price: round10(target.price * (1 + premium)), acquirer } };
  }
  if (roll < 0.72) {
    if (big) return null;
    const premium = 0.15 + r.next() * 0.2;
    return { c: target, action: { kind: 'mbo', announceDay: day, endDay: day + 12, price: round10(target.price * (1 + premium)), acquirer: `${target.name}経営陣` } };
  }
  const peers = list.filter((c) => c !== target && c.sector === target.sector && marketCap(c) > marketCap(target) && !c.action);
  if (!peers.length) return null;
  const into = pick(r, peers);
  const premium = 0.1 + r.next() * 0.2;
  const ratio = Math.round(((target.price * (1 + premium)) / into.price) * 1000) / 1000;
  return { c: target, action: { kind: 'merger', announceDay: day, endDay: day + 15, intoId: into.id, acquirer: into.name, ratio } };
}

const round10 = (x: number) => Math.round(x / (x >= 1000 ? 10 : 1)) * (x >= 1000 ? 10 : 1);

export function announceDelisting(s: GameState, c: Company, a: CorpAction) {
  c.action = a;
  const left = a.endDay - a.announceDay;
  if (a.kind === 'tob' || a.kind === 'mbo') {
    c.pendingShock += Math.log((a.price! * 0.985) / c.price);
    pushNews(s, {
      title: `${a.acquirer}が${c.name}に${a.kind === 'mbo' ? 'MBO' : 'TOB'}、1株${a.price!.toLocaleString()}円（プレミアム${Math.round((a.price! / c.price - 1) * 100)}%）`,
      body: `成立後、${c.name}は${left}日後に上場廃止となります。保有株は買付価格で現金化されます。`,
      importance: 3, tone: 'pos', sectors: [c.sector], companies: [c.id], kind: 'company',
    });
  } else if (a.kind === 'merger') {
    pushNews(s, {
      title: `${a.acquirer}と${c.name}が経営統合、${c.name}株1株に${a.acquirer}株${a.ratio}株を割当`,
      body: `${c.name}は${left}日後に上場廃止となり、保有株は${a.acquirer}の株式に交換されます（端数は現金で精算）。`,
      importance: 3, tone: 'pos', sectors: [c.sector], companies: [c.id, a.intoId!], kind: 'company',
    });
  } else if (a.kind === 'standards') {
    c.pendingShock -= 0.28;
    pushNews(s, {
      title: `${c.name}が上場維持基準を満たせず整理銘柄に、${left}日後に上場廃止`,
      body: '上場廃止までは売買できます。上場廃止時点の株価で保有株は現金化されます。',
      importance: 2, tone: 'neg', sectors: [c.sector], companies: [c.id], kind: 'company',
    });
  }
}

