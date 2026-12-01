// 資源市場・産業サイクル・サプライチェーン・国際貿易
import { gauss, type Rng } from '../rng';
import { COUNTRY_DEFS, COUNTRY_MAP, distance } from './countries';
import { COMMODITY_DEFS, COMMODITY_MAP, INDUSTRY_DEFS, INDUSTRY_MAP, LINKS, TRADE_CATS } from './industries';
import { YEAR, clamp, nominalGdp, soft } from './model';
import type { CommodityId, CommodityState, CountryId, IndStage, IndustryId, IndustryState, TradeCat, WxState } from './types';

// ===== 資源 =====
export function newCommodity(id: CommodityId): CommodityState {
  const d = COMMODITY_MAP[id];
  return { id, price: d.p0, prev: d.p0, base: d.p0, cost: d.p0, supply: 1, demand: 1, inv: 60, shock: 0, hist: [] };
}

export interface CommInputs {
  worldGap: number;
  worldGrowth: number;
  worldInfl: number;
  /** 産業の需要成長率の超過分（年率%） */
  indExcess: Partial<Record<IndustryId, number>>;
  /** イベントによる供給・需要ショック（%） */
  supplyShock: Partial<Record<CommodityId, number>>;
  demandShock: Partial<Record<CommodityId, number>>;
  /** 輸出規制などで市場に出てこない供給（%） */
  tradeLoss: Partial<Record<CommodityId, number>>;
}

/** 1ティック分（ゲーム内3時間）の資源価格 */
export function stepCommodityTick(c: CommodityState, inp: CommInputs, r: Rng, tpd: number) {
  if (c.id === 'gold') return; // 金は既存の金市場（円建て・1グラム）を正とする
  const d = COMMODITY_MAP[c.id];
  const dt = 1 / tpd;
  const rel = Math.log(c.price / c.cost); // 生産コストに対する価格（実質）
  // 需要：世界景気・関連産業・価格弾力性・ショック
  let indPull = 0;
  for (const [k, wgt] of Object.entries(d.inds ?? {})) indPull += clamp(inp.indExcess[k as IndustryId] ?? 0, -30, 40) * (wgt ?? 0);
  const dTarget = Math.exp(d.gdp * inp.worldGap / 100 + indPull / 100 * 0.5 - d.elast * rel) * (1 + clamp(inp.demandShock[c.id] ?? 0, -40, 40) / 100);
  c.demand += (dTarget - c.demand) * 0.02 * dt;
  // 供給：価格が生産コストを上回ると時間をかけて増え、下回ると減る（減産・閉山）
  const sTarget = Math.exp(rel * 0.35);
  c.supply += (sTarget - c.supply) * (2 / d.lag) * dt;
  c.supply = clamp(c.supply, 0.5, 1.8);
  const cut = clamp((inp.supplyShock[c.id] ?? 0) + (inp.tradeLoss[c.id] ?? 0), -30, 50) / 100;
  const eff = c.supply * (1 - cut);
  // 在庫（消費の何日分か）：1%の供給超過で1日あたり0.01日分ずつ積み上がる
  c.inv = clamp(c.inv + (eff - c.demand) / c.demand * dt, 8, 180);
  // 価格：在庫が少ないほど上がり、生産コストへ回帰する
  const pull = soft(Math.log(60 / c.inv), 0.8) * 0.004 - rel * 0.004;
  const sig = d.vol * (1 + Math.min(1, Math.abs(Math.log(60 / c.inv))) * 0.5) / Math.sqrt(tpd);
  c.price *= Math.exp(pull * dt + sig * gauss(r));
  c.price = clamp(c.price, c.cost * 0.3, c.cost * 5);
}

/** 日次：生産コストはインフレとともに上がる */
export function stepCommodityDay(c: CommodityState, worldInfl: number, day: number) {
  c.cost *= Math.pow(1 + clamp(worldInfl, -2, 8) / 100, 1 / YEAR);
  c.prev = c.price;
  if (day % 10 === 0) { c.hist.push({ d: day, p: Math.round(c.price * 1000) / 1000 }); if (c.hist.length > 360) c.hist.splice(0, c.hist.length - 360); }
}

// ===== 産業 =====
export function newIndustry(id: IndustryId): IndustryState {
  const d = INDUSTRY_MAP[id];
  return {
    id, stage: d.stage, stageDays: 60, size: d.size, dem: 1, cap: 1 / 0.9, inv: 1, price: 1, margin: d.margin, capex: 0.08,
    pipe: new Array(Math.max(1, d.lead)).fill(0), trend: d.trend, g: d.trend, val: 1 + Math.max(0, d.trend - 8) * 0.02, ret: 0, pull: 0, shock: 0, hist: [],
  };
}

export interface IndInputs {
  worldGap: number;
  worldSlope: number;    // 年率換算の世界の需給ギャップの変化
  worldRate: number;     // 世界の実効金利
  worldInfl: number;
  worldSenti: number;
  policy: Partial<Record<IndustryId, number>>;
  shock: Partial<Record<IndustryId, number>>;
  comms: Record<CommodityId, CommodityState>;
  /** 家計の消費（世界平均、%）：生活必需品と裁量的支出（娯楽・高額品）の伸び */
  consumer?: { ess: number; disc: number };
}

const STAGE_MIN_DAYS = 40;

/** 日次：需要・供給能力・価格・利益率・市場評価・サイクル */
const DISC = new Set<IndustryId>(['auto', 'ev', 'hotel', 'restaurant', 'entertainment', 'retail']);
const ESS = new Set<IndustryId>(['foodmfg', 'beverage', 'conv', 'agri', 'pharma']);

export function stepIndustries(w: WxState, inp: IndInputs, r: Rng, day: number) {
  const byId = new Map(w.inds.map((x) => [x.id, x]));
  // 下流の需要超過を上流へ伝える（前日の値を使うので時間差がある。依存度×0.5で減衰し、上限あり）
  for (const s of w.inds) {
    let pull = 0;
    // 下流の「普段より強い需要」（構造トレンドが初期値より上がった分を含む）を伝える
    for (const [up, down, wgt] of LINKS) if (up === s.id) { const ds = byId.get(down)!; pull += (ds.g - Math.min(ds.trend, INDUSTRY_MAP[down].trend)) * wgt * 0.7; }
    s.pull += (soft(pull, 18) - s.pull) * 0.04;
  }
  for (const s of w.inds) {
    const d = INDUSTRY_MAP[s.id];
    // 構造トレンド＋景気＋金利＋下流からの引き＋政策＋イベント
    // 家計の消費の内訳：景気悪化・物価高では娯楽・高額品が減り、生活必需品は比較的保たれる
    const hh = inp.consumer ? (DISC.has(s.id) ? inp.consumer.disc : ESS.has(s.id) ? inp.consumer.ess : 0) * 0.8 : 0;
    const target = s.trend + d.cycl * (inp.worldGap * 1.2 + inp.worldSlope * 1.5) - d.rate * (inp.worldRate - 3) * 0.8 + s.pull + (inp.policy[s.id] ?? 0) + (inp.shock[s.id] ?? 0) + hh;
    s.g += (clamp(target, -40, 80) - s.g) * 0.04 + gauss(r) * 0.25;
    s.dem *= Math.exp(s.g / 100 / YEAR);
    // 供給能力：毎月の設備投資が lead か月後に稼働。老朽化と、稼働率が低いときの閉鎖で減る
    const util = s.dem / s.cap;
    if (day % 20 === 0) {
      const done = s.pipe.shift() ?? 0;
      s.cap += done;
      // 稼働率が高く利益が厚いほど投資を増やす。急成長期は過大投資になりやすい
      const hype = s.stage === 'surge' ? 1.5 : s.stage === 'glut' || s.stage === 'decline' ? 0.4 : 1;
      s.capex = clamp(0.035 + (util - 0.88) * 1.5 + (s.margin - d.margin) * 1.0 + Math.max(0, s.g) * 0.008 * hype, 0, 0.6);
      s.pipe.push(s.cap * s.capex / 12);
      while (s.pipe.length < Math.max(1, d.lead)) s.pipe.push(0);
    }
    s.cap *= Math.exp(-0.04 / YEAR - Math.max(0, 0.86 - util) * 0.25 / YEAR * 4);
    // 在庫・価格・利益率
    s.inv += ((1 / Math.max(0.5, util)) * 0.9 - s.inv) * 0.02;
    let costPush = 0;
    for (const [k, wgt] of Object.entries(d.cost ?? {})) { const c = inp.comms[k as CommodityId]; costPush += Math.log(c.price / c.cost) * (wgt ?? 0); }
    let sellPush = 0;
    for (const [k, wgt] of Object.entries(d.sells ?? {})) { const c = inp.comms[k as CommodityId]; sellPush += Math.log(c.price / c.cost) * (wgt ?? 0) * 0.35; }
    // 上流の値上がりは下流のコストになる
    let upCost = 0;
    for (const [up, down, wgt] of LINKS) if (down === s.id) upCost += Math.log(byId.get(up)!.price) * wgt * 0.15;
    s.price *= Math.exp((util - 0.92) * 0.0035 - (s.inv - 1) * 0.0015 + (inp.worldInfl / 100 / YEAR) * 0 - Math.log(s.price) * 0.0008 + gauss(r) * 0.0015);
    s.price = clamp(s.price, 0.3, 4);
    const mTarget = d.margin + Math.log(s.price) * 0.25 + (util - 0.9) * 0.25 + sellPush * 0.5 - costPush - upCost;
    s.margin += (clamp(mTarget, -0.6, 0.7) - s.margin) * 0.03;
    s.size = d.size * s.dem * s.price * Math.pow(1 + inp.worldInfl / 100, (day - w.start) / YEAR);
    // 市場評価：成長期待とセンチメントで上がり、平均へ回帰。急成長期は期待が先行しやすい（バブル）
    const vTarget = Math.exp(clamp((s.g - 6) * 0.022, -0.6, 0.9) + inp.worldSenti * 0.15);
    const prevV = s.val;
    s.val *= Math.exp((Math.log(vTarget) - Math.log(s.val)) * 0.006 + (s.stage === 'surge' ? 0.0004 : 0) + gauss(r) * 0.003);
    s.val = clamp(s.val, 0.35, 3.5);
    // 業界の株価要因（日次）：需要の成長・利益率の変化・評価の変化
    s.ret = (s.g - d.trend) / 100 / YEAR * 0.8 + (mTarget - s.margin) * 0.004 + Math.log(s.val / prevV);
    // 産業サイクル
    s.stageDays++;
    const next = stageOf(s, util);
    if (next !== s.stage && s.stageDays >= STAGE_MIN_DAYS) { s.stage = next; s.stageDays = 0; }
    if (day % 60 === 0) { s.hist.push({ d: day, g: Math.round(s.g * 10) / 10, m: Math.round(s.margin * 1000) / 1000, p: Math.round(s.price * 1000) / 1000, u: Math.round(util * 1000) / 1000 }); if (s.hist.length > 200) s.hist.splice(0, s.hist.length - 200); }
  }
}

function stageOf(s: IndustryState, util: number): IndStage {
  const d = INDUSTRY_MAP[s.id];
  if (util < 0.8 && s.price < 0.95) return 'glut';
  if (s.g > 24) return 'surge';
  if (s.g < -1.5) return 'decline';
  if (s.g > 7) return s.stage === 'decline' || s.stage === 'glut' || s.stage === 'regrowth' ? 'regrowth' : s.size < 8 ? 'birth' : 'growth';
  void d;
  return 'mature';
}

/** 年次：構造トレンドはS字カーブのように一般的な成長率へ近づく（どの産業も永遠には儲からない） */
export function stepIndustriesYear(w: WxState, r: Rng) {
  const by = new Map(w.inds.map((x) => [x.id, x]));
  const tot = w.inds.reduce((a, x) => a + x.size, 0);
  const tot0 = INDUSTRY_DEFS.reduce((a, x) => a + x.size, 0);
  for (const s of w.inds) {
    const base = 2.5;
    s.trend += (base - s.trend) * (s.trend > base ? 0.07 : 0.04) + gauss(r) * 0.4;
    // 飽和：世界の産業に占める割合が初期の3倍を超えると成長が鈍る（どの産業も永遠には伸びない）
    const share = s.size / tot, share0 = INDUSTRY_MAP[s.id].size / tot0;
    const sat = Math.log(share / share0) - 1.1;
    if (sat > 0) s.trend -= sat * 3;
    s.trend = clamp(s.trend, -6, 45);
  }
  // 代替：電気自動車の普及で内燃機関の自動車の需要が減る
  const ev = by.get('ev')!, auto = by.get('auto')!;
  const evShare = ev.size / (ev.size + auto.size);
  auto.trend = Math.max(-3, Math.min(auto.trend, 2 - evShare * 9));
  const ren = by.get('renew')!, oil = by.get('oilgas')!;
  oil.trend = Math.min(oil.trend, 1.5 - (ren.size / (ren.size + oil.size)) * 6);
}

/** 業界の需要成長率の超過分（資源需要に使う） */
export function indExcess(w: WxState) {
  const o: Partial<Record<IndustryId, number>> = {};
  for (const s of w.inds) o[s.id] = s.g - 3;
  return o;
}

// ===== 国際貿易（月次） =====
const CAT_COUNTRY_SHARE = new Map<TradeCat, Partial<Record<CountryId, number>>>();

/** 品目ごとの各国の生産シェア（資源は埋蔵、工業品は産業の強さ）。経済規模の変化を反映 */
function productionShare(w: WxState, cat: TradeCat): Partial<Record<CountryId, number>> {
  const def = TRADE_CATS.find((t) => t.id === cat)!;
  const out: Partial<Record<CountryId, number>> = {};
  let tot = 0;
  for (const c of w.countries) {
    const d = COUNTRY_MAP[c.id];
    let v = 0;
    if (def.comm) v = d.res[def.comm] ?? 0;
    if (def.ind) v = (d.ind[def.ind] ?? 0) + (d.exp[cat] ?? 0) * 2;
    if (cat === 'food') v = (d.ind.foodmfg ?? 0) + (d.ind.agri ?? 0) + (d.exp.food ?? 0) * 2;
    if (cat === 'electronics') v += (d.ind.chipdesign ?? 0) * 0.2 + (d.exp.electronics ?? 0) * 3;
    v += (d.exp[cat] ?? 0) * 1.5;
    v *= Math.sqrt(c.y / 100);
    out[c.id] = v; tot += v;
  }
  for (const k of Object.keys(out) as CountryId[]) out[k] = (out[k] ?? 0) / (tot || 1);
  CAT_COUNTRY_SHARE.set(cat, out);
  return out;
}

/** 世界の品目別取引額（兆円・年率）の目安 */
const CAT_VALUE: Record<TradeCat, number> = {
  crude: 300, natgas: 90, coal: 40, uranium: 6, ironore: 45, copper: 40, gold: 50, lithium: 8, rareearth: 5, wheat: 25, rice: 12, coffee: 7,
  food: 220, semis: 120, electronics: 380, autos: 260, machinery: 300, pharma: 150,
};

export interface TradeResult { shortage: Partial<Record<TradeCat, number>>; lost: Partial<Record<CommodityId, number>> }

export function stepTrade(w: WxState, comms: Record<CommodityId, CommodityState>): TradeResult {
  const cs = w.countries;
  const gdp = new Map(cs.map((c) => [c.id, nominalGdp(c)]));
  const totGdp = [...gdp.values()].reduce((a, b) => a + b, 0);
  const exp = new Map<CountryId, number>(), imp = new Map<CountryId, number>();
  const pair = new Map<string, number>();
  const mix = new Map<CountryId, Partial<Record<TradeCat, number>>>();
  const mixM = new Map<CountryId, Partial<Record<TradeCat, number>>>();
  const shortage: Partial<Record<TradeCat, number>> = {};
  const lost: Partial<Record<CommodityId, number>> = {};
  const fx = comms.crude ? 1 : 1; void fx;
  for (const t of TRADE_CATS) {
    const prod = productionShare(w, t.id);
    // 品目の世界取引額：資源は価格に比例
    const pm = t.comm ? comms[t.comm].price / comms[t.comm].base : 1;
    const value = CAT_VALUE[t.id] * pm * (totGdp / 14_000);
    // 需要は経済規模に比例（資源は工業国ほど多い）
    let shortTot = 0;
    for (const im of cs) {
      const dshare = (gdp.get(im.id)! / totGdp);
      const need = value * dshare;
      const own = value * (prod[im.id] ?? 0);
      const deficit = need - Math.min(need, own * 0.9);
      if (deficit <= 0) continue;
      // 輸入元：生産シェア÷距離の重力モデル。関税・輸出規制で減る
      const src = cs.filter((x) => x.id !== im.id && (prod[x.id] ?? 0) > 0).map((x) => {
        let wgt = (prod[x.id] ?? 0) / Math.pow(distance(im.id, x.id), 0.6) * (COUNTRY_MAP[x.id].bloc === COUNTRY_MAP[im.id].bloc ? 1.4 : 1);
        for (const p of im.policies) if (p.kind === 'tariff' && p.target === x.id) wgt /= 1 + p.size / 15;
        let banned = false;
        for (const p of x.policies) if (p.kind === 'exportban' && p.target === im.id && (t.id === 'semis' || t.id === 'electronics' || t.id === 'rareearth' || t.id === 'machinery')) banned = true;
        return { id: x.id, wgt: banned ? 0 : wgt, banned };
      });
      const tw = src.reduce((a, s) => a + s.wgt, 0);
      if (tw <= 0) { shortTot += deficit; continue; }
      const blocked = src.filter((s) => s.banned).reduce((a, s) => a + (prod[s.id] ?? 0), 0);
      shortTot += deficit * blocked * 0.5;
      for (const s of src) {
        if (!s.wgt) continue;
        const v = deficit * s.wgt / tw;
        exp.set(s.id, (exp.get(s.id) ?? 0) + v);
        imp.set(im.id, (imp.get(im.id) ?? 0) + v);
        pair.set(`${s.id}>${im.id}`, (pair.get(`${s.id}>${im.id}`) ?? 0) + v);
        const m = mix.get(s.id) ?? {}; m[t.id] = (m[t.id] ?? 0) + v; mix.set(s.id, m);
        const mm = mixM.get(im.id) ?? {}; mm[t.id] = (mm[t.id] ?? 0) + v; mixM.set(im.id, mm);
      }
    }
    shortage[t.id] = shortTot / Math.max(1e-9, value);
    if (t.comm && shortage[t.id]! > 0.002) lost[t.comm] = Math.min(15, shortage[t.id]! * 100);
  }
  for (const c of cs) {
    // 経済規模に対して小さくなりすぎないよう、サービス貿易を含めた全体量へ補正
    const scale = (gdp.get(c.id)! * COUNTRY_MAP[c.id].shares.x) / Math.max(1e-6, exp.get(c.id) ?? 1e-6);
    const k = clamp(scale, 0.3, 4);
    c.exports = (exp.get(c.id) ?? 0) * k * 0.5 + gdp.get(c.id)! * COUNTRY_MAP[c.id].shares.x * 0.5;
    const scaleM = (gdp.get(c.id)! * COUNTRY_MAP[c.id].shares.m) / Math.max(1e-6, imp.get(c.id) ?? 1e-6);
    c.imports = (imp.get(c.id) ?? 0) * clamp(scaleM, 0.3, 4) * 0.5 + gdp.get(c.id)! * COUNTRY_MAP[c.id].shares.m * 0.5;
    c.tb = c.exports - c.imports;
    c.shares.x = c.exports / Math.max(1, gdp.get(c.id)!);
    c.shares.m = c.imports / Math.max(1, gdp.get(c.id)!);
    c.mix = round(mix.get(c.id) ?? {});
    c.mixM = round(mixM.get(c.id) ?? {});
    const ps: { id: CountryId; v: number }[] = [];
    for (const o of cs) {
      if (o.id === c.id) continue;
      const v = (pair.get(`${c.id}>${o.id}`) ?? 0) + (pair.get(`${o.id}>${c.id}`) ?? 0);
      if (v > 0) ps.push({ id: o.id, v: Math.round(v * 10) / 10 });
    }
    c.partners = ps.sort((a, b) => b.v - a.v).slice(0, 8);
  }
  return { shortage, lost };
}
const round = (o: Partial<Record<TradeCat, number>>) => { const out: Partial<Record<TradeCat, number>> = {}; for (const [k, v] of Object.entries(o)) out[k as TradeCat] = Math.round((v ?? 0) * 10) / 10; return out; };

/** 貿易ルート（地図表示用）：上位の二国間貿易 */
export function tradeRoutes(w: WxState, n = 24): { a: CountryId; b: CountryId; v: number }[] {
  const seen = new Set<string>();
  const out: { a: CountryId; b: CountryId; v: number }[] = [];
  for (const c of w.countries) for (const p of c.partners) {
    const k = [c.id, p.id].sort().join('|');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ a: c.id, b: p.id, v: p.v });
  }
  return out.sort((a, b) => b.v - a.v).slice(0, n);
}

export { COUNTRY_DEFS, COMMODITY_DEFS, INDUSTRY_DEFS };
