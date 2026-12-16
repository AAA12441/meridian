// ライバルが見る市場の情報（1日1回だけ作って全員で使い回す）。
// 使うのは画面にも出ている公開の情報だけ：株価と過去の値動き・直近の決算（lastEps）・売上の成長率・利益率・財務の健全度・配当・業種・景気の局面・金利・業界の段階・地域の地価と空室率。
// 未来の株価・未発表の決算・これから起きる出来事・株価モデルの内部の値（alpha・pendingShock など）は読まない
import { CYCLES, SECTOR_MAP, SECTORS } from '../data';
import { isHome, liquidity, marketCap, marketIndex } from '../market';
import type { Company, CycleState, SectorId } from '../types';
import type { Game } from '../game';
import type { Factor } from './types';
import { isoOfCompany } from '../wx/geopolitics/exposure';

export interface Cand {
  cid: string;
  sec: SectorId;
  home: boolean;
  /** 評価項目（候補の中での順位を0〜1にしたもの。1が良い） */
  f: Record<Factor, number>;
  /** 1日の売買代金の目安（円） */
  liq: number;
  /** 直近60日の騰落率・高値からの下落率・配当利回り（表示と判断の理由に使う） */
  r60: number; dd: number; dy: number; per: number;
  /** v32：会社の国で起きている世界情勢の重大な出来事（0〜1。世界情勢の画面に出ている公開の情報） */
  geo?: number;
}
export interface MktView {
  day: number;
  cands: Cand[];
  byId: Map<string, Cand>;
  /** 業種ごとの直近20日・60日の平均騰落率 */
  sec20: Record<string, number>;
  sec60: Record<string, number>;
  /** 国内株の指数・世界の株価指数（投資信託の基準価額に使う） */
  idxJp: number; idxWd: number;
  /** 政策金利・景気の局面（-1 悪い〜1 良い）・10年国債の利回り */
  rate: number; cyc: number; state: CycleState; y10: number;
  /** 地域の地価指数と空室率 */
  land: Record<string, { land: number; vac: number; name: string }>;
  /** 国内の名目の成長の目安（%） */
  gdp: number;
  /** v32：世界緊張度（0〜100。世界情勢の画面に出ている値） */
  tn: number;
}

/** 世界情勢：国ごとの重大な出来事の強さ（公開の情報だけ。発生中の出来事の規模） */
function geoHot(g: Game): { tn: number; hot: Record<string, number> } {
  const geo = g.wx?.ready ? g.wx.w.geo : undefined;
  const hot: Record<string, number> = {};
  if (!geo) return { tn: 0, hot };
  for (const e of geo.ev) {
    if (e.d1 !== null) continue;
    if (e.t === 'd') { if (e.lv >= 4) hot[e.iso] = Math.max(hot[e.iso] ?? 0, e.lv >= 5 ? 0.6 : 0.3); continue; }
    if (e.lv < 3) continue;
    const k = Math.min(1, 0.25 + (e.lv - 3) * 0.2) * (e.ph === 'ceasefire' ? 0.5 : 1);
    for (const i of [...e.a, ...e.b]) hot[i] = Math.max(hot[i] ?? 0, k);
  }
  return { tn: Math.round(geo.tn * 100), hot };
}

const PHASE: Record<CycleState, number> = { recovery: 0.6, expansion: 0.8, boom: 1, bubble: 0.6, bust: -0.9, slowdown: -0.2, recession: -0.7, crisis: -1 };
const STAGE: Record<string, number> = { surge: 1, growth: 0.6, regrowth: 0.5, mature: 0, normal: 0, glut: -0.6, decline: -0.9 };

/** 候補にする銘柄の数（時価総額の大きい順） */
export const N_CANDS = 220;

function back(c: Company, n: number): number {
  const k = c.candles;
  if (!k.length) return c.price;
  const i = Math.max(0, k.length - 1 - n);
  return k[i].c || c.price;
}

export function buildView(g: Game): MktView {
  const s = g.s, e = s.economy, day = g.day;
  const list = s.companies.filter((c) => c.status === 'listed' && !c.pf && !c.action && c.price > 0 && c.candles.length >= 21);
  list.sort((a, b) => marketCap(b) - marketCap(a));
  const pick = list.slice(0, N_CANDS);
  // 業種ごとに最低5社は候補に入れる（好きな業種の会社が見つからないことがないように）
  const have = new Set(pick.map((c) => c.id));
  for (const sd of SECTORS) {
    const n = pick.filter((c) => c.sector === sd.id).length;
    if (n >= 5) continue;
    for (const c of list) { if (c.sector !== sd.id || have.has(c.id)) continue; pick.push(c); have.add(c.id); if (pick.filter((x) => x.sector === sd.id).length >= 5) break; }
  }
  // 業種の騰落率（全上場銘柄から）
  const acc20: Record<string, [number, number]> = {}, acc60: Record<string, [number, number]> = {};
  for (const c of list) {
    const a = (acc20[c.sector] ??= [0, 0]); a[0] += c.price / back(c, 20) - 1; a[1]++;
    const b = (acc60[c.sector] ??= [0, 0]); b[0] += c.price / back(c, 60) - 1; b[1]++;
  }
  const sec20: Record<string, number> = {}, sec60: Record<string, number> = {};
  for (const k of Object.keys(acc20)) sec20[k] = acc20[k][0] / Math.max(1, acc20[k][1]);
  for (const k of Object.keys(acc60)) sec60[k] = acc60[k][0] / Math.max(1, acc60[k][1]);
  const w = g.wx?.ready ? g.wx.w : null;
  const indStage = (id?: string) => (id && w ? STAGE[w.inds.find((x) => x.id === id)?.stage ?? 'normal'] ?? 0 : 0);
  const cyc = PHASE[e.state] ?? 0;
  const raw = pick.map((c) => {
    const fx = g.fxOf(c);
    const sd = SECTOR_MAP[c.sector];
    const eps = c.lastEps > 0 ? c.lastEps * fx : 0;
    const per = eps > 0 ? c.price / eps : 999;
    const dps = c.dv ? c.dv.dps * fx : 0;
    const dy = c.price > 0 ? dps / c.price : 0;
    const r60 = c.price / back(c, 60) - 1;
    let hi = 0;
    for (let i = Math.max(0, c.candles.length - 120); i < c.candles.length; i++) hi = Math.max(hi, c.candles[i].c);
    const dd = hi > 0 ? c.price / hi - 1 : 0;
    const pbr = c.equity && c.equity > 0 ? (c.price * c.shares) / c.equity : 2;
    return {
      c, per, dy, r60, dd,
      v: {
        val: (sd?.basePE ?? 15) / Math.max(3, per) + 0.3 / Math.max(0.3, pbr),
        gro: c.growth,
        prof: c.margin,
        hlth: c.health,
        div: dy,
        trend: r60 * 0.6 + (c.price / back(c, 20) - 1) * 0.4,
        cyc: (sd?.cycleBeta ?? 1) * cyc - (sd?.rateSens ?? 0.5) * (e.rate - 2) * 0.15,
        ind: indStage(c.ind) + (sec60[c.sector] ?? 0),
        safe: -(c.risk + c.vol * 50),
        liq: Math.log(liquidity(c)),
        dd: -dd,
        rec: c.health * 0.5 + (dd < -0.15 ? 1 : 0) + (c.margin > 0 ? 0.5 : 0),
      } as Record<Factor, number>,
    };
  });
  // 順位を0〜1に
  const keys = Object.keys(raw[0]?.v ?? {}) as Factor[];
  const pr: Record<string, Record<Factor, number>> = {};
  for (const x of raw) pr[x.c.id] = {} as Record<Factor, number>;
  const n = raw.length;
  for (const k of keys) {
    const ord = [...raw].sort((a, b) => a.v[k] - b.v[k]);
    ord.forEach((x, i) => { pr[x.c.id][k] = n > 1 ? i / (n - 1) : 0.5; });
  }
  const gh = geoHot(g);
  const cands: Cand[] = raw.map((x) => ({ cid: x.c.id, sec: x.c.sector, home: isHome(x.c), f: pr[x.c.id], liq: liquidity(x.c), r60: x.r60, dd: x.dd, dy: x.dy, per: x.per, geo: gh.hot[isoOfCompany(x.c as never)] }));
  const land: MktView['land'] = {};
  for (const r of s.estate?.regions ?? []) {
    const last = r.hist[r.hist.length - 1];
    land[r.id] = { land: r.land, vac: last?.vac ?? 0.08, name: r.id };
  }
  let y10 = 1.5;
  try { y10 = g.bondYield(10); } catch { /* 国債の状態がない旧データ */ }
  return {
    day, cands, byId: new Map(cands.map((c) => [c.cid, c])), sec20, sec60,
    idxJp: marketIndex(s), idxWd: w?.world.stk ?? 1000,
    rate: e.rate, cyc, state: e.state, y10, land, gdp: e.gdp, tn: gh.tn,
  };
}

/** 銘柄の評価（重い部分）はそのままに、指数・金利・景気・地価だけを今日の値にする（5日ごとの全体の作り直しの間に使う） */
export function refreshView(g: Game, v: MktView): MktView {
  const s = g.s, e = s.economy;
  const w = g.wx?.ready ? g.wx.w : null;
  const land: MktView['land'] = {};
  for (const r of s.estate?.regions ?? []) { const last = r.hist[r.hist.length - 1]; land[r.id] = { land: r.land, vac: last?.vac ?? 0.08, name: r.id }; }
  let y10 = v.y10;
  try { y10 = g.bondYield(10); } catch { /* 旧データ */ }
  // 上場廃止・買収中になった銘柄は候補から外す
  const cands = v.cands.filter((c) => { const x = g.company(c.cid); return !!x && x.status === 'listed' && !x.action; });
  return { ...v, day: g.day, cands, byId: cands.length === v.cands.length ? v.byId : new Map(cands.map((c) => [c.cid, c])), idxJp: marketIndex(s), idxWd: w?.world.stk ?? v.idxWd, rate: e.rate, cyc: PHASE[e.state] ?? 0, state: e.state, y10, land, gdp: e.gdp, tn: geoHot(g).tn };
}

/** 景気の局面の名前（ニュース・判断の理由に使う） */
export const cycleName = (st: CycleState) => CYCLES[st]?.name ?? st;
