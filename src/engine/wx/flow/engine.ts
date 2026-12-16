import { geoReplaces } from '../geopolitics/replaced';
// 世界経済イベントの発生・連鎖・効果（テンプレート方式）。
// - 重要度ごとに発生件数を決め、テンプレートを重み付きで選ぶ（重みは世界情勢・景気局面・季節で変わる）
// - 効果は「毎日の受け皿」に足すだけ。重要度ごとの係数（SEV_SCALE）と、1日あたりの上限（CAP）で、
//   件数が増えても株価・物価が動きすぎないようにする（頻度と影響度は別々に調整できる）
// - 同じ原因（grp）のイベントは同じ国で同時に効かせない。連鎖は深さと「同じ連鎖で起きた種類」で止まる（無限ループしない）
import { COUNTRY_DEFS, COUNTRY_MAP, HOME } from '../countries';
import { COMMODITY_MAP, INDUSTRY_IDS, INDUSTRY_MAP } from '../industries';
import { accAdd, clamp, nominalGdp } from '../model';
import type { EvAcc } from '../events';
import type { CommodityId, CountryId, IndustryId, WxState } from '../types';
import { INDUSTRY_FX, TEMPLATES, TPL_MAP } from './templates';
import { FLOW_CAT_NAME, newFlow, type ArchNews, type FlowEv, type FlowState, type Fx, type Sev, type Tpl } from './types';

/** 重要度ごとの効果の係数（テンプレートの fx は重要度4の大きさで書いてある） */
export const SEV_SCALE: Record<Sev, number> = { 1: 0.04, 2: 0.12, 3: 0.32, 4: 0.85, 5: 1.35 };
/** 1日あたりの発生件数（平均）。日常・小規模は範囲、中規模以上は期待値（世界情勢で増減） */
export const FLOW_RATE = {
  daily: [3, 8] as [number, number],
  small: [1, 3] as [number, number],
  /** 中規模：ランダムな発生は1日0.27件。連鎖で起きる分と既存の大型イベントの「中」を合わせて 2〜5件／週になる */
  medium: 0.27,
  /** 大規模：1か月（20日）に約1.3件の抽選（再発までの間隔で減る分と、既存の大型イベントを合わせて 1〜3件／月） */
  large: 0.14,
  /** 歴史的：約3年に1回（既存の歴史的イベントと合わせて 1〜5年に1回） */
  historic: 1 / 760,
};
/** 連鎖の深さの上限 */
export const MAX_CHAIN_DEPTH = 7;
/** テンプレート方式のイベントが1日に与えられる効果の上限（国ごと・チャンネルごと） */
const CAP = { gap: 0.03, infl: 0.005, stk: 0.004, fx: 0.003, senti: 0.35, stress: 0.004, hpi: 0.002, tourism: 0.25, ind: 12, com: 12, wSenti: 0.3, tension: 0.0015, gold: 0.0012 };
/**
 * 景気・株価・心理への効果の釣り合い。災害や紛争は悪材料に偏るので、そのままでは世界経済を下に引っぱり続ける。
 * 長期の平均がイベントなしのときと変わらないよう、好材料と悪材料の効きを別々に調整する（tests/flow_events.test.ts で検査）
 */
export const BALANCE = { pos: 1.15, neg: 0.66 };
const EMERGING: CountryId[] = ['indra', 'hekinan', 'nusalia', 'verde', 'aztelia', 'kalahari', 'huaron'];

export interface FlowCompany { id: string; name: string; cty: CountryId; ind?: IndustryId; cap: number }
export interface FlowHost {
  companies(): FlowCompany[];
  shockCompany(id: string, x: number): void;
  /** 企業の業績そのものを少し変える（売上の割合・利益率のポイント・成長率のポイント） */
  tweakCompany(id: string, d: { rev?: number; margin?: number; growth?: number }): void;
}

/** 発生したイベント（ニュースにする材料） */
export interface FlowStart {
  ev: FlowEv; tpl: Tpl; title: string; body: string; cause: string;
  countries: CountryId[]; inds: IndustryId[]; companies: string[];
  /** 連鎖の親イベントの見出し */
  parent?: string;
}

/** コンビニへの直接の影響（国内・世界全体のイベントの合計） */
export interface FlowConvFx { traffic: number; tourist: number; cost: number; notes: { label: string; pct: number; kind: 'traffic' | 'tourist' | 'cost' }[] }

const rnd = (f: FlowState) => { let x = f.rs | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; f.rs = x >>> 0 || 1; return (f.rs % 1_000_003) / 1_000_003; };
const poisson = (f: FlowState, lambda: number) => { const L = Math.exp(-lambda); let k = 0, p = 1; do { k++; p *= rnd(f); } while (p > L && k < 12); return k - 1; };
const season = (day: number) => Math.floor((((day % 240) + 240) % 240) / 60);
const cName = (id?: CountryId | null) => (id ? COUNTRY_MAP[id].short : '世界');
function wpick<T>(f: FlowState, xs: T[], w: (x: T) => number): T | null {
  let t = 0;
  const ws = xs.map((x) => { const v = Math.max(0, w(x)); t += v; return v; });
  if (t <= 0) return null;
  let k = rnd(f) * t;
  for (let i = 0; i < xs.length; i++) { k -= ws[i]; if (k < 0) return xs[i]; }
  return xs[xs.length - 1];
}

interface WorldView { tension: number; stress: number; gap: number; infl: number; sea: number }
function view(w: WxState, day: number): WorldView {
  let stress = 0, gap = 0, infl = 0, t = 0;
  for (const c of w.countries) { const g = nominalGdp(c); stress += c.stress * g; gap += c.gap * g; infl += c.infl * g; t += g; }
  return { tension: w.tension, stress: stress / t, gap: gap / t, infl: infl / t, sea: season(day) };
}

/** 世界情勢による「イベントの起きやすさ」（中規模以上の件数に掛ける。0.7〜1.7） */
export function activity(w: WxState, day: number): number {
  const v = view(w, day);
  return clamp(0.8 + v.tension * 0.7 + v.stress * 1.2 + Math.abs(v.gap) * 0.06, 0.7, 1.7);
}

function tplWeight(t: Tpl, w: WxState, v: WorldView): number {
  if (geoReplaces(t.id)) return 0;
  let x = t.w;
  const c = t.when;
  if (!c) return x;
  if (c.sea && !c.sea.includes(v.sea)) return 0;
  if (c.ten) x *= clamp(1 + c.ten * (v.tension - 0.25) * 1.6, 0.3, 2.2);
  if (c.stress) x *= clamp(1 + c.stress * v.stress * 4, 0.3, 2.5);
  if (c.hot) x *= Math.max(0.2, 1 + c.hot * v.gap * 0.5);
  if (c.cold) x *= Math.max(0.2, 1 - c.cold * v.gap * 0.5);
  if (c.infl) x *= Math.max(0.2, 1 + c.infl * (v.infl - 3) * 0.35);
  if (c.defl) x *= Math.max(0.2, 1 - c.defl * (v.infl - 2) * 0.35);
  if (c.ph && t.scope !== 'country') { const n = w.countries.filter((k) => c.ph!.includes(k.phase)).length; x *= 0.4 + n * 0.35; }
  return x;
}

function pickCountry(f: FlowState, w: WxState, t: Tpl): CountryId | null {
  const p = t.pick ?? 'gdp';
  if (p === 'home') return HOME;
  const ph = t.when?.ph;
  const base = (c: WxState['countries'][number]): number => {
    const d = COUNTRY_MAP[c.id];
    let x: number;
    if (p === 'gdp') x = Math.sqrt(nominalGdp(c));
    else if (p === 'big') x = nominalGdp(c) > 250 || c.id === HOME ? Math.sqrt(nominalGdp(c)) : 0;
    else if (p === 'em') x = EMERGING.includes(c.id) ? 1 : 0;
    else if (p === 'abroad') x = c.id === HOME ? 0 : Math.sqrt(nominalGdp(c));
    else if (p === 'safe') x = d.safe * d.safe;
    else if (p === 'risky') x = (1 - d.safe) * (1 - d.safe) + c.stress;
    else if (p.startsWith('res:')) x = d.res[p.slice(4) as CommodityId] ?? 0;
    else x = (d.ind[p.slice(4) as IndustryId] ?? 0) + 0.15;
    if (ph) x *= ph.includes(c.phase) ? 4 : 0.5;
    return x;
  };
  return wpick(f, w.countries, base)?.id ?? null;
}

const key = (t: string, c?: CountryId | null) => (c ? `${t}@${c}` : t);
const fill = (s: string, m: { c?: string; co?: string; ind?: string }) => s.replace(/\{c\}/g, m.c ?? '世界').replace(/\{co\}/g, m.co ?? '').replace(/\{ind\}/g, m.ind ?? '');

export function ensureFlow(w: WxState, seed: number, day: number): FlowState {
  const x = w as WxState & { flow?: FlowState };
  x.flow ??= newFlow(seed, day);
  return x.flow;
}
export const flowOf = (w: WxState): FlowState | undefined => (w as WxState & { flow?: FlowState }).flow;

/** 同じ原因のグループが、その国（または世界）ですでに効いているか */
function grpActive(f: FlowState, t: Tpl, c: CountryId | null, day: number): boolean {
  if (!t.grp) return false;
  for (const e of f.events) {
    if (e.ended || day - e.day > e.dur) continue;
    const o = TPL_MAP[e.t];
    if (!o || o.grp !== t.grp) continue;
    if (!e.c || !c || e.c === c) return true;
  }
  return false;
}

/** イベントを1件起こす。条件に合わなければ null */
function start(f: FlowState, w: WxState, t: Tpl, day: number, h: FlowHost, v: WorldView, opt: { c?: CountryId; root?: number; depth?: number; from?: number; seen?: string[]; totalW?: number; perYear?: number } = {}): FlowStart | null {
  let c: CountryId | null = null;
  let co: FlowCompany | null = null;
  let ind: IndustryId | undefined;
  if (t.scope === 'country') {
    c = opt.c ?? pickCountry(f, w, t);
    if (!c) return null;
  } else if (t.scope === 'company') {
    let cand = h.companies();
    if (t.inds) cand = cand.filter((x) => x.ind && t.inds!.includes(x.ind));
    if (t.homeOnly) cand = cand.filter((x) => x.cty === HOME);
    if (opt.c) { const same = cand.filter((x) => x.cty === opt.c); if (same.length) cand = same; }
    // 国内企業を選びやすく（プレイヤーが売買する中心）、同じ企業が続かないよう直近の対象は外す
    const recent = new Set(f.events.filter((e) => e.co && day - e.day < 6).map((e) => e.co));
    co = wpick(f, cand.filter((x) => !recent.has(x.id)), (x) => (x.cty === HOME ? 2.2 : 1) * Math.pow(Math.max(1, x.cap), 0.12));
    if (!co) return null;
    c = co.cty; ind = co.ind;
  } else if (t.scope === 'industry') {
    const pool = t.inds ?? INDUSTRY_IDS;
    ind = pool[Math.floor(rnd(f) * pool.length)];
    c = opt.c ?? null;
  } else c = null;
  // 再発までの間隔・同じ原因の重複
  const k = key(t.id, t.scope === 'company' ? null : t.scope === 'industry' ? (ind as unknown as CountryId) : c);
  if ((f.cool[k] ?? -1) > day) return null;
  // 国ごとのイベントでも、同じ種類が世界のあちこちで続けて起きないようにする
  const gk = `${t.id}*`;
  if (!opt.from && t.sev >= 3 && (f.cool[gk] ?? -1) > day) return null;
  if (grpActive(f, t, c, day)) return null;
  const ev: FlowEv = { id: f.next++, t: t.id, day, sev: t.sev, dur: t.dur, root: 0, depth: opt.depth ?? 0, seen: [...(opt.seen ?? []), t.id] };
  ev.root = opt.root || ev.id;
  if (opt.from) ev.from = opt.from;
  if (c) ev.c = c;
  if (co) ev.co = co.id;
  if (ind) ev.ind = ind;
  if (opt.perYear && opt.totalW) ev.freq = Math.round((opt.perYear * tplWeight(t, w, v) / opt.totalW) * 100) / 100;
  f.cool[k] = day + t.cool;
  if (t.sev >= 3) f.cool[gk] = day + Math.round(t.cool / (t.sev >= 4 ? 5 : 5));
  // 企業への1回限りの効果
  if (co && t.fx?.co) {
    const [a, b] = t.fx.co;
    const x = a + (b - a) * rnd(f);
    h.shockCompany(co.id, x);
    ev.coEff = Math.round(x * 1e4) / 1e4;
  }
  if (co && t.fx?.biz) h.tweakCompany(co.id, t.fx.biz);
  f.events.push(ev);
  f.count[t.id] = (f.count[t.id] ?? 0) + 1;
  f.sev[t.sev]++;
  if (opt.from) f.chained++;
  // 連鎖の予約（時間差あり。深さと「同じ連鎖で起きた種類」で止める）
  if (t.chain && ev.depth < MAX_CHAIN_DEPTH) {
    for (const l of t.chain) {
      if (ev.seen.includes(l.to) || !TPL_MAP[l.to]) continue;
      if (rnd(f) >= l.p) continue;
      const lag = l.lag[0] + Math.floor(rnd(f) * (l.lag[1] - l.lag[0] + 1));
      const pc = l.home ? HOME : l.free ? undefined : c ?? undefined;
      f.pending.push({ t: l.to, day: day + lag, ...(pc ? { c: pc } : {}), root: ev.root, depth: ev.depth + 1, from: ev.id, seen: ev.seen });
    }
  }
  const names = { c: cName(c), co: co?.name, ind: ind ? INDUSTRY_MAP[ind].name : undefined };
  const title = fill(t.title, names), cause = fill(t.cause, names);
  const body = t.body ? fill(t.body, names) : `${cause}。${fill(t.short, names)}${t.long ? `。${fill(t.long, names)}` : ''}。`;
  const inds = [...new Set([...(ind ? [ind] : []), ...(t.scope === 'industry' ? [] : t.inds ?? []), ...(Object.keys(t.fx?.ind ?? {}) as IndustryId[])])].slice(0, 4);
  return { ev, tpl: t, title, body, cause, countries: c ? [c] : [], inds, companies: co ? [co.id] : [] };
}

/** 1日分：連鎖の実行 → 新しいイベントの発生 → 効果の適用。発生したイベントを返す */
/** 開発用（デバッグパネル）：テンプレートを指定して出来事を起こす。通常のゲームからは呼ばない */
export function debugStart(w: WxState, f: FlowState, id: string, day: number, h: FlowHost): FlowStart | null {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) return null;
  return start(f, w, t, day, h, view(w, day));
}
export function flowDay(w: WxState, f: FlowState, day: number, acc: EvAcc, h: FlowHost): FlowStart[] {
  const out: FlowStart[] = [];
  const v = view(w, day);
  // 終わったイベントの整理（表示用にしばらく残す）
  for (const e of f.events) if (!e.ended && day - e.day > e.dur) e.ended = day;
  if (f.events.length > 80) f.events = f.events.filter((e) => !e.ended || day - e.ended < (e.sev >= 3 ? 60 : 4));
  // 1) 連鎖（時間差で予約されたもの）
  {
    if (f.pending.length) {
      const due = f.pending.filter((p) => p.day <= day);
      f.pending = f.pending.filter((p) => p.day > day);
      for (const p of due) {
        const t = TPL_MAP[p.t];
        if (!t) continue;
        const s = start(f, w, t, day, h, v, { c: p.c, root: p.root, depth: p.depth, from: p.from, seen: p.seen });
        if (!s) continue;
        const parent = f.events.find((e) => e.id === p.from);
        if (parent) s.parent = TPL_MAP[parent.t]?.name;
        out.push(s);
      }
      if (f.pending.length > 200) f.pending.splice(0, f.pending.length - 200);
    }
  }
  if (!w.quiet) {
    // 2) 新しいイベント：重要度ごとに件数を決める
    const act = activity(w, day);
    const span = (r: [number, number]) => r[0] + Math.floor(rnd(f) * (r[1] - r[0] + 1) * clamp(0.75 + (act - 1) * 0.5 + rnd(f) * 0.5, 0, 0.999));
    const n: Record<Sev, number> = {
      1: Math.max(FLOW_RATE.daily[0], Math.min(FLOW_RATE.daily[1], span(FLOW_RATE.daily))),
      2: Math.max(FLOW_RATE.small[0], Math.min(FLOW_RATE.small[1], span(FLOW_RATE.small))),
      3: poisson(f, FLOW_RATE.medium * act),
      4: rnd(f) < FLOW_RATE.large * act ? 1 : 0,
      5: rnd(f) < FLOW_RATE.historic * act ? 1 : 0,
    };
    const perYear: Record<Sev, number> = { 1: 5.5 * 240, 2: 2 * 240, 3: FLOW_RATE.medium * 240, 4: FLOW_RATE.large * 240, 5: FLOW_RATE.historic * 240 };
    const bigActive = f.events.filter((e) => !e.ended && e.sev >= 4).length;
    for (const sev of [5, 4, 3, 2, 1] as Sev[]) {
      if (!n[sev]) continue;
      if (sev >= 4 && bigActive >= 4) continue; // 大規模以上は同時に4件まで
      const pool = TEMPLATES_BY_SEV[sev];
      const ws = pool.map((t) => tplWeight(t, w, v));
      const total = ws.reduce((a, b) => a + b, 0);
      if (total <= 0) continue;
      const used = new Set<string>();
      for (let i = 0; i < n[sev]; i++) {
        // 条件に合わないものを引いたら引き直す（最大6回）
        for (let tries = 0; tries < 6; tries++) {
          let k = rnd(f) * total, idx = 0;
          for (; idx < pool.length - 1; idx++) { k -= ws[idx]; if (k < 0) break; }
          const t = pool[idx];
          if (used.has(t.id) || ws[idx] <= 0) continue;
          const s = start(f, w, t, day, h, v, { totalW: total, perYear: perYear[sev] });
          if (s) { used.add(t.id); out.push(s); break; }
        }
      }
    }
  }
  apply(w, f, day, acc);
  // 古い再発禁止の記録を掃除（セーブを太らせない）
  if (day % 60 === 0) for (const k of Object.keys(f.cool)) if (f.cool[k] < day) delete f.cool[k];
  return out;
}

/** 効き具合：立ち上がり（全体の2割・最長5日）→ 持続 → 後半4割で減衰 */
export function levelOf(e: FlowEv, day: number): number {
  const age = day - e.day;
  if (age < 0 || age > e.dur) return 0;
  const up = Math.max(1, Math.min(5, e.dur * 0.2));
  if (age < up) return (age + 1) / (up + 1);
  const tail = e.dur * 0.6;
  if (age > tail) return Math.max(0, 1 - (age - tail) / Math.max(1, e.dur - tail));
  return 1;
}

/** 発生中のイベントの効果を合算し、上限をかけてから受け皿へ足す */
function apply(w: WxState, f: FlowState, day: number, acc: EvAcc) {
  const per: Record<string, Partial<Record<CountryId, number>>> = { gap: {}, infl: {}, stk: {}, fx: {}, senti: {}, stress: {}, hpi: {}, tourism: {} };
  const ind: Partial<Record<IndustryId, number>> = {}, comS: Partial<Record<CommodityId, number>> = {}, comD: Partial<Record<CommodityId, number>> = {};
  let wSenti = 0, tension = 0, gold = 0;
  const all = w.countries;
  for (const e of f.events) {
    if (e.ended) continue;
    const t = TPL_MAP[e.t];
    if (!t) continue;
    const l = levelOf(e, day) * SEV_SCALE[e.sev];
    if (l <= 0) continue;
    // 業界が対象のイベント：選ばれた業界の需要に効く
    if (t.scope === 'industry' && e.ind && INDUSTRY_FX[t.id]) ind[e.ind] = (ind[e.ind] ?? 0) + INDUSTRY_FX[t.id] * l;
    const x = t.fx;
    if (!x) continue;
    const put = (k: keyof typeof per, val0: number | undefined) => {
      if (!val0) return;
      const val = k === 'gap' || k === 'stk' || k === 'senti' ? val0 * (val0 > 0 ? BALANCE.pos : BALANCE.neg) : val0;
      if (e.c) per[k][e.c] = (per[k][e.c] ?? 0) + val * l;
      else if (t.scope === 'world') for (const c of all) per[k][c.id] = (per[k][c.id] ?? 0) + val * l * (k === 'stk' || k === 'gap' ? 0.6 : 0.5);
    };
    put('gap', x.gap); put('infl', x.infl); put('stk', x.stk); put('fx', x.fx); put('senti', x.senti); put('stress', x.stress); put('hpi', x.hpi); put('tourism', x.tourism);
    if (x.wSenti) wSenti += x.wSenti * l * (x.wSenti > 0 ? BALANCE.pos : BALANCE.neg);
    if (x.tension) tension += x.tension * l;
    if (x.gold) gold += x.gold * l;
    if (x.ind) for (const [k, val] of Object.entries(x.ind)) ind[k as IndustryId] = (ind[k as IndustryId] ?? 0) + (val as number) * l;
    if (x.comS) for (const [k, val] of Object.entries(x.comS)) comS[k as CommodityId] = (comS[k as CommodityId] ?? 0) + (val as number) * l;
    if (x.comD) for (const [k, val] of Object.entries(x.comD)) comD[k as CommodityId] = (comD[k as CommodityId] ?? 0) + (val as number) * l;
  }
  const lim = (v: number, cap: number) => clamp(v, -cap, cap);
  const A = acc as unknown as Record<string, Partial<Record<CountryId, number>>>;
  const map: [string, string, number][] = [['gap', 'gapV', CAP.gap], ['infl', 'infl', CAP.infl], ['stk', 'stk', CAP.stk], ['fx', 'fx', CAP.fx], ['senti', 'senti', CAP.senti], ['stress', 'stress', CAP.stress], ['hpi', 'hpi', CAP.hpi], ['tourism', 'tourism', CAP.tourism]];
  for (const [from, to, cap] of map) for (const [id, val] of Object.entries(per[from])) accAdd(A[to], id as CountryId, lim(val as number, cap));
  for (const [k, val] of Object.entries(ind)) acc.ind[k as IndustryId] = (acc.ind[k as IndustryId] ?? 0) + lim(val as number, CAP.ind);
  for (const [k, val] of Object.entries(comS)) acc.comSupply[k as CommodityId] = (acc.comSupply[k as CommodityId] ?? 0) + lim(val as number, CAP.com);
  for (const [k, val] of Object.entries(comD)) acc.comDemand[k as CommodityId] = (acc.comDemand[k as CommodityId] ?? 0) + lim(val as number, CAP.com);
  acc.worldSenti += lim(wSenti, CAP.wSenti);
  acc.tension += lim(tension, CAP.tension);
  acc.gold += lim(gold, CAP.gold);
}

/** コンビニへの直接の影響（国内・世界全体のイベント）。上限つき */
export function flowConvFx(f: FlowState | undefined, day: number): FlowConvFx {
  const out: FlowConvFx = { traffic: 1, tourist: 1, cost: 1, notes: [] };
  if (!f) return out;
  let tr = 0, to = 0, co = 0;
  for (const e of f.events) {
    if (e.ended || (e.c && e.c !== HOME)) continue;
    const t = TPL_MAP[e.t];
    const x = t?.fx?.conv;
    if (!x) continue;
    const l = levelOf(e, day);
    if (l <= 0) continue;
    if (x.traffic) { tr += x.traffic * l; out.notes.push({ label: t.name, pct: x.traffic * l, kind: 'traffic' }); }
    if (x.tourist) { to += x.tourist * l; out.notes.push({ label: t.name, pct: x.tourist * l, kind: 'tourist' }); }
    if (x.cost) { co += x.cost * l; out.notes.push({ label: t.name, pct: x.cost * l, kind: 'cost' }); }
  }
  out.traffic = 1 + clamp(tr, -12, 10) / 100;
  out.tourist = 1 + clamp(to, -30, 45) / 100;
  out.cost = 1 + clamp(co, -4, 10) / 100;
  return out;
}

/** 表示用：イベントの方向と強さ（0〜5）。将来の値動きを示すものではなく、現在の効き具合 */
export function strengthOf(e: FlowEv, day: number): number {
  return Math.round(e.sev * (e.ended ? 0 : Math.max(0.2, levelOf(e, day))) * 10) / 10;
}

export function archive(f: FlowState, a: ArchNews, max = 2500) {
  f.arch.push(a);
  if (f.arch.length > max) f.arch.splice(0, f.arch.length - max);
}

/** テンプレートの一覧を重要度ごとに分けたもの */
const TEMPLATES_BY_SEV: Record<Sev, Tpl[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
for (const t of TEMPLATES) TEMPLATES_BY_SEV[t.sev].push(t);

/** 定義の検査（テスト・開発用）：id の重複、連鎖先の存在、循環しても止まること */
export function validateTemplates(): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const t of TEMPLATES) {
    if (ids.has(t.id)) errs.push(`id重複: ${t.id}`);
    ids.add(t.id);
    for (const l of t.chain ?? []) if (!TPL_MAP[l.to]) errs.push(`${t.id} の連鎖先がない: ${l.to}`);
    if (t.scope === 'company' && t.fx && (t.fx.gap || t.fx.infl)) errs.push(`${t.id}: 企業イベントに国全体の効果`);
    if (!(t.dur > 0) || !(t.cool >= 0) || !(t.w > 0)) errs.push(`${t.id}: 期間・間隔・重みが不正`);
    for (const k of Object.keys(t.fx?.ind ?? {})) if (!INDUSTRY_MAP[k as IndustryId]) errs.push(`${t.id}: 産業 ${k} がない`);
    for (const k of [...Object.keys(t.fx?.comS ?? {}), ...Object.keys(t.fx?.comD ?? {})]) if (!COMMODITY_MAP[k as CommodityId]) errs.push(`${t.id}: 資源 ${k} がない`);
  }
  return errs;
}

export { FLOW_CAT_NAME, COUNTRY_DEFS };
export type { Fx };
