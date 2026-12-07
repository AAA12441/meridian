// v20：国・業種・投資スタイル別のETF（約70本）。組入銘柄（詳しい銘柄と標準銘柄）の株価から基準価額を計算する。
// ・1口あたりの組入株数（q）と現金（c）を持ち、基準価額＝c＋Σ q×株価。独自の値動き（乱数）は持たない
// ・配当は日割りでファンド内に再投資、信託報酬は日割りで差し引く。四半期ごとに組入を見直す
// ・プレイヤーの売買は基準価額で行い、購入で基準価額は変わらない。売却代金は1円未満切り捨て
import { SUBINDS, INITIAL_COUNT, lcoDef, type Arch } from './catalog';
import { allStockRows, clearRowCache, type StockRow } from './view';
import { WORLD_MAP } from '../wx/world/registry';
import type { Company, GameState } from '../types';

export type EtfCat = 'country' | 'region' | 'industry' | 'style';
export const ETF_CAT_NAME: Record<EtfCat, string> = { country: '国・地域', region: '地域', industry: '業種', style: '投資スタイル' };
export interface EtfDef {
  id: string; name: string; ticker: string; cat: EtfCat; fee: number; risk: 1 | 2 | 3 | 4 | 5;
  policy: string; max: number; weight: 'cap' | 'equal' | 'div';
  pick: (rows: StockRow[]) => StockRow[];
}

const REGION: [string, string, string[], string][] = [
  ['asia', 'アジア', ['CN', 'HK', 'IN', 'KR', 'TW', 'SG', 'VN', 'ID', 'TH', 'MY', 'PH'], 'ERAS'],
  ['euro', '欧州', ['GB', 'DE', 'FR', 'NL', 'CH', 'NO', 'SE', 'ES', 'IT'], 'EREU'],
  ['latm', '中南米', ['BR', 'MX', 'CL', 'AR'], 'ERLA'],
  ['meaf', '中東・アフリカ', ['SA', 'AE', 'IL', 'QA', 'TR', 'ZA', 'NG', 'EG'], 'ERMA'],
  ['asean', 'ASEAN', ['SG', 'VN', 'ID', 'TH', 'MY', 'PH'], 'ERSN'],
];
const isoCount = (() => { const m: Record<string, number> = {}; for (let i = 0; i < INITIAL_COUNT; i++) { const d = lcoDef(i); m[d.iso] = (m[d.iso] ?? 0) + 1; } return m; })();
const subCount = (() => { const m: Record<string, number> = {}; for (let i = 0; i < INITIAL_COUNT; i++) { const d = lcoDef(i); m[d.sub] = (m[d.sub] ?? 0) + 1; } return m; })();
const ok = (r: StockRow) => !r.distressed;
const tk = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');

function build(): EtfDef[] {
  const out: EtfDef[] = [];
  // 国（日本・アメリカは既存のファンドがあるので中小型だけ）
  for (const [iso, n] of Object.entries(isoCount).sort((a, b) => b[1] - a[1])) {
    if (n < 7 || iso === 'JP' || iso === 'US') continue;
    const nm = WORLD_MAP[iso]?.name ?? iso;
    out.push({ id: `c${iso}`, name: `${nm}株式ETF`, ticker: `E${iso}C`, cat: 'country', fee: 0.3, risk: 4, max: 30, weight: 'cap',
      policy: `${nm}の上場企業から時価総額の大きい順に最大30社へ、時価総額の比率（1社25%まで）で投資します。円換算の値動きは為替の影響も受けます。`,
      pick: (rs) => rs.filter((r) => r.iso === iso && ok(r)) });
  }
  out.push({ id: 'cJPs', name: '日本中小型株ETF', ticker: 'EJPS', cat: 'country', fee: 0.25, risk: 4, max: 30, weight: 'equal', policy: '日本の上場企業のうち時価総額5,000億円未満の企業から最大30社へ均等に投資します。', pick: (rs) => rs.filter((r) => r.iso === 'JP' && r.cap < 5e11 && ok(r)) });
  out.push({ id: 'cUSs', name: 'アメリカ中小型株ETF', ticker: 'EUSS', cat: 'country', fee: 0.2, risk: 4, max: 30, weight: 'equal', policy: 'アメリカの上場企業のうち時価総額1兆円未満の企業から最大30社へ均等に投資します。', pick: (rs) => rs.filter((r) => r.iso === 'US' && r.cap < 1e12 && ok(r)) });
  // 地域
  for (const [rid, nm, isos, ticker] of REGION) {
    out.push({ id: `r${rid}`, name: `${nm}株式ETF`, ticker, cat: 'region', fee: 0.25, risk: 4, max: 30, weight: 'cap',
      policy: `${nm}（${isos.map((i) => WORLD_MAP[i]?.name ?? i).join('・')}）の大型株から最大30社へ、時価総額の比率（1社25%まで）で投資します。`,
      pick: (rs) => rs.filter((r) => isos.includes(r.iso) && ok(r)) });
  }
  // 業種（標準銘柄が8社以上ある業種。詳しい銘柄は同じ産業のものを含める）
  let k = 0;
  for (const s of SUBINDS) {
    if ((subCount[s.id] ?? 0) < 8) continue; // 組入の少ない業種はETFにしない（数社への集中で値動きが極端になる）
    k++;
    out.push({ id: `i${s.id}`, name: `世界${s.name}ETF`, ticker: `EI${k.toString(36).toUpperCase().padStart(2, '0')}`, cat: 'industry', fee: 0.35, risk: s.vk > 1.2 ? 5 : s.vk < 0.85 ? 3 : 4, max: 25, weight: 'cap',
      policy: `世界の${s.name}の企業から時価総額の大きい順に最大25社へ、時価総額の比率（1社25%まで）で投資します。業種の景気に大きく左右されます。`,
      pick: (rs) => rs.filter((r) => ok(r) && (r.arch !== undefined ? r.subName === s.name : r.ind === s.wx)) });
  }
  // 投資スタイル
  const prof = (r: StockRow) => r.m > 0 && r.per !== null;
  const arch = (a: Arch[]) => (r: StockRow) => !!r.arch && a.includes(r.arch);
  const S = (id: string, name: string, ticker: string, risk: EtfDef['risk'], weight: EtfDef['weight'], policy: string, pick: EtfDef['pick'], fee = 0.3): EtfDef => ({ id, name, ticker, cat: 'style', fee, risk, max: 30, weight, policy, pick });
  out.push(
    S('sval', '世界バリュー株ETF', 'ESVA', 3, 'cap', 'PER15倍以下・PBR1.5倍以下の黒字企業から最大30社へ時価総額の比率で投資します。', (rs) => rs.filter((r) => prof(r) && r.per! <= 15 && r.pbr !== null && r.pbr <= 1.5 && ok(r))),
    S('sgro', '世界グロース株ETF', 'ESGR', 5, 'cap', '売上成長率が年12%以上の黒字企業から最大30社へ時価総額の比率で投資します。', (rs) => rs.filter((r) => prof(r) && r.g >= 0.12 && ok(r))),
    S('squa', '世界クオリティ株ETF', 'ESQU', 3, 'cap', 'ROE12%以上・財務の健全度4以上（5段階）の企業から最大30社へ投資します。', (rs) => rs.filter((r) => r.roe !== null && r.roe >= 0.12 && r.health >= 4 && ok(r))),
    S('slow', '世界低ボラティリティ株ETF', 'ESLV', 2, 'equal', '財務が健全で値動きの小さい業種（公益・生活必需品など）の企業から最大30社へ均等に投資します。', (rs) => rs.filter((r) => r.health >= 3 && (r.arch === 'defensive' || r.arch === 'regulated' || r.sector === 'infra' || r.sector === 'food' || r.sector === 'pharma') && ok(r))),
    S('ssml', '世界小型株ETF', 'ESSM', 5, 'equal', '時価総額1,000億円未満の企業から最大30社へ均等に投資します。', (rs) => rs.filter((r) => r.cap < 1e11 && ok(r))),
    S('seqw', '世界均等加重株ETF', 'ESEQ', 4, 'equal', '時価総額の大きい順に100社を選び、うち30社へ均等に投資します（大型株への偏りを抑えます）。', (rs) => [...rs].filter(ok).sort((a, b) => b.cap - a.cap).slice(0, 100)),
    S('shdv', '世界高配当株ETF', 'ESHD', 3, 'div', '配当利回り3.5%以上・黒字の企業から最大30社へ、配当額の比率で投資します。', (rs) => rs.filter((r) => r.yld >= 0.035 && r.yld < 0.1 && prof(r) && ok(r))),
    S('sdgr', '世界連続増配株ETF', 'ESDG', 3, 'cap', '連続増配を続ける企業・増配の方針を持つ企業から最大30社へ投資します。', (rs) => rs.filter((r) => arch(['divgrow'])(r) && ok(r))),
    S('snxt', '次世代成長株ETF', 'ESNX', 5, 'equal', '赤字でも売上が大きく伸びている若い企業から最大30社へ均等に投資します。値動きが非常に大きい商品です。', (rs) => rs.filter((r) => r.g >= 0.18 && ok(r))),
    S('sniche', '世界ニッチトップ株ETF', 'ESNT', 3, 'equal', '特定の市場で大きなシェアを持つ企業から最大30社へ均等に投資します。', (rs) => rs.filter((r) => arch(['niche'])(r) && ok(r))),
    S('scash', '世界キャッシュリッチ株ETF', 'ESCR', 3, 'cap', '借入が少なく現金の多い企業・含み資産の多い企業から最大30社へ投資します。', (rs) => rs.filter((r) => arch(['cashrich', 'asset'])(r) && ok(r))),
    S('sglob', '世界輸出型企業ETF', 'ESGL', 4, 'cap', '海外売上の多い企業から最大30社へ投資します。円安で有利になりやすい商品です。', (rs) => rs.filter((r) => arch(['global'])(r) && ok(r))),
    S('srnd', '世界研究開発型企業ETF', 'ESRD', 4, 'cap', '研究開発に多くを投じる企業から最大30社へ投資します。', (rs) => rs.filter((r) => arch(['rnd'])(r) && ok(r))),
    S('scyc', '世界景気敏感株ETF', 'ESCY', 5, 'cap', '景気の波に業績が大きく左右される企業から最大30社へ投資します。', (rs) => rs.filter((r) => arch(['cyclical'])(r) && ok(r))),
  );
  return out;
}
export const ETF_DEFS: EtfDef[] = build();
export const ETF_MAP: Record<string, EtfDef> = Object.fromEntries(ETF_DEFS.map((d) => [d.id, d]));

export interface EtfF {
  /** 組入：[銘柄id, 1口あたりの株数, 直近の株価] */
  q: [string, number, number][];
  /** 1口あたりの現金 */
  c: number;
  reb: number;
  /** 20日ごとの基準価額（最大60点＝約5年） */
  h: number[];
  /** プレイヤーの口数・取得額 */
  u: number; cost: number;
}
export interface EtfBook { v: 1; last: number; f: Record<string, EtfF> }

const r4 = (x: number) => Number(x.toPrecision(5));
const NAV0 = 10_000;
const REB = 60;

export interface EtfHost {
  s: GameState;
  fxOf(c: Company): number;
  pay(amount: number, label: string): boolean;
  earn(amount: number, label: string): void;
  tax(gain: number): void;
}

let pcache: { key: string; m: Map<string, number> } | null = null;
function prices(s: GameState): Map<string, number> {
  const key = `${s.seed}:${s.tick}:${s.companies.length}:${s.lco?.c.length ?? 0}:${s.lco?.last ?? 0}`;
  if (pcache?.key === key) return pcache.m;
  const m = new Map<string, number>();
  for (const c of s.companies) if (c.status !== 'delisted') m.set(c.id, c.price);
  for (const x of s.lco?.c ?? []) m.set(`L${x.i}`, x.p);
  pcache = { key, m };
  return m;
}
export function etfNav(s: GameState, f: EtfF): number {
  const m = prices(s);
  let v = f.c;
  for (const [id, q, p] of f.q) v += q * (m.get(id) ?? p);
  return v;
}

/** 組入の見直し（基準価額は変えない） */
function rebalance(f: EtfF, d: EtfDef, rows: StockRow[], nav: number, day: number, m: Map<string, number>) {
  // 株価は一覧の記録ではなく、いまの株価（基準価額の計算と同じ値）を使う
  const px = (r: StockRow) => m.get(r.id) ?? 0;
  let pick = d.pick(rows).filter((r) => px(r) >= 20);
  pick = d.weight === 'equal' && d.id !== 'seqw' ? pick.sort((a, b) => b.cap - a.cap || a.id.localeCompare(b.id)).slice(0, d.max)
    : d.id === 'seqw' ? pick.sort((a, b) => a.id.localeCompare(b.id)).filter((_, k) => k % 3 === 0).slice(0, d.max)
      : pick.sort((a, b) => b.cap - a.cap || a.id.localeCompare(b.id)).slice(0, d.max);
  if (!pick.length) { f.reb = day; return; }
  let w = pick.map((r) => (d.weight === 'equal' ? 1 : d.weight === 'div' ? r.cap * r.yld : r.cap));
  // 1社25%まで（社数が少ないときは均等に近づける）。上限を低くすると組み直しのたびに値上がりした銘柄を売ることになり、
  // 値動きの大きい少数の銘柄では「組み直すだけで増える」形になるので、時価総額の比率をなるべく保つ
  const cap = Math.max(0.25, 1 / pick.length);
  for (let it = 0; it < 6; it++) {
    const tot = w.reduce((a, b) => a + b, 0);
    let over = 0, free = 0;
    w = w.map((x) => { const y = x / tot; if (y > cap) { over += y - cap; return cap; } free += y; return y; });
    if (over < 1e-9) break;
    w = w.map((y) => (y < cap ? y + (over * y) / free : y));
  }
  const tot = w.reduce((a, b) => a + b, 0);
  f.q = pick.map((r, k) => [r.id, r4((nav * (w[k] / tot)) / px(r)), r4(px(r))]);
  f.c = nav - f.q.reduce((a, [, q, p]) => a + q * p, 0);
  f.reb = day;
}

export function ensureEtf(s: GameState): EtfBook {
  return (s.etf ??= { v: 1, last: -1, f: {} });
}

/** 1日1回（標準銘柄の値動きの後）：上場廃止の精算・配当の再投資・信託報酬・組入の見直し・記録 */
export function stepEtf(s: GameState, day: number, fxOf: (c: Company) => number) {
  const B = ensureEtf(s);
  if (day <= B.last) return;
  B.last = day;
  const rows = allStockRows(s, fxOf);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const m = prices(s);
  const gone = new Map<string, number>();
  for (const l of s.lco?.log ?? []) gone.set(`L${l.i}`, l.p);
  for (const l of s.delistedLog ?? []) gone.set(l.id, l.price);
  for (const d of ETF_DEFS) {
    let f = B.f[d.id];
    if (!f) { f = B.f[d.id] = { q: [], c: NAV0, reb: -999, h: [], u: 0, cost: 0 }; rebalance(f, d, rows, NAV0, day, m); f.h.push(NAV0); continue; }
    // 上場廃止：買収・合併は最終価格、破綻は0で現金にする
    const keep: EtfF['q'] = [];
    for (const e of f.q) {
      const p = m.get(e[0]);
      if (p === undefined) { f.c += e[1] * (gone.get(e[0]) ?? e[2]); continue; }
      e[2] = r4(p);
      keep.push(e);
    }
    f.q = keep;
    const nav = etfNav(s, f);
    // 配当（日割り）を再投資・信託報酬（日割り）
    let div = 0;
    for (const [id, q, p] of f.q) div += q * p * Math.min(0.12, byId.get(id)?.yld ?? 0) / 240; // 株価が急落した直後の見かけの高利回りは上限で抑える
    f.c += div - nav * (d.fee / 100) / 240;
    // 均等加重とスタイル（割安・成長など）は年1回、そのほかは60日ごと
    if (day - f.reb >= (d.weight === 'equal' || d.cat === 'style' ? 240 : REB) || f.q.length < Math.min(5, d.max / 3)) rebalance(f, d, rows, etfNav(s, f), day, m);
    if (day % 20 === 0) { f.h.push(Math.round(etfNav(s, f))); if (f.h.length > 60) f.h.splice(0, f.h.length - 60); }
  }
  // 日付が変わる処理の途中（このティックの株価が動く前）の値なので、画面用の記録は作り直させる
  pcache = null; clearRowCache();
}

export function etfAssets(s: GameState): number {
  let v = 0;
  for (const [id, f] of Object.entries(s.etf?.f ?? {})) if (f.u > 0 && ETF_MAP[id]) v += f.u * etfNav(s, f);
  return v;
}

export type EtfResult = { ok: true; units: number; amount: number; pl?: number } | { ok: false; error: string };
export function etfBuy(h: EtfHost, id: string, yen: number): EtfResult {
  const f = h.s.etf?.f[id], d = ETF_MAP[id];
  if (!f || !d) return { ok: false, error: 'ETFが見つかりません（翌日から買えます）' };
  const a = Math.floor(yen);
  if (!(a >= 1000)) return { ok: false, error: '1,000円以上で指定してください' };
  const nav = etfNav(h.s, f);
  if (!(nav > 0)) return { ok: false, error: '基準価額を計算できません' };
  if (!h.pay(a, `${d.name}の購入`)) return { ok: false, error: '現金が不足しています' };
  const u = a / nav;
  f.u += u; f.cost += a;
  return { ok: true, units: u, amount: a };
}
export function etfSell(h: EtfHost, id: string, units: number): EtfResult {
  const f = h.s.etf?.f[id], d = ETF_MAP[id];
  if (!f || !d || !(f.u > 0)) return { ok: false, error: '保有していません' };
  const u = Math.min(units, f.u);
  if (!(u > 0)) return { ok: false, error: '口数を指定してください' };
  const nav = etfNav(h.s, f);
  const amt = Math.floor(u * nav);
  const cost = f.cost * (u / f.u);
  f.u -= u; f.cost -= cost;
  if (f.u < 1e-9) { f.u = 0; f.cost = 0; }
  h.earn(amt, `${d.name}の売却`);
  h.tax(amt - cost);
  return { ok: true, units: u, amount: amt, pl: amt - cost };
}
