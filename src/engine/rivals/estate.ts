// ライバルの不動産投資。物件はライバル自身のもの（地域・種類は不動産の画面と同じ定義）で、価値は地域の地価指数、
// 入居率は地域の空室率から決まる。プレイヤーの物件・売り出し中の物件は取得しない（市場の所有権を動かさない）
import { REGIONS, TYPES } from '../estate/data';
import type { RCore } from './core';
import { clamp, man, sur } from './core';
import { borrow, propValue, rEarn, rOwe, rPay } from './accounting';
import type { Rival, RProp } from './types';

const REG_NAME = Object.fromEntries(REGIONS.map((r) => [r.id, r.name])) as Record<string, string>;
export const regionName = (id: string) => REG_NAME[id] ?? id;
const TYPE_MAP = Object.fromEntries(TYPES.map((t) => [t.id, t]));
export const typeName = (id: string) => TYPE_MAP[id]?.short ?? id;

/** 予算に合う物件を1つ考える（買うとは限らない）。利回りは地域と種類から、手数料は価格の6% */
export function proposeProp(core: RCore, r: Rival, budget: number): RProp | null {
  const v = core.view();
  const regs = REGIONS.filter((x) => v.land[x.id]);
  if (!regs.length) return null;
  const opts: { reg: string; type: string; price: number; gy: number; sens: number; sc: number }[] = [];
  for (const reg of regs) {
    const L = v.land[reg.id];
    for (const t of TYPES) {
      if ((reg.typeW as Record<string, number>)[t.id] === 0) continue;
      const price = t.basePrice * (L.land / 100) * (0.8 + core.rnd() * 0.6);
      if (price > budget * 3.3 || price < budget * 0.15) continue;
      const gy = clamp(t.grossYield * (1 + reg.yieldRel * 0.5) * (1 - L.vac * 0.5), 0.03, 0.14);
      // 評価：利回り − 金利 − 空室、地価の勢い（地域の地価の伸び）
      const sc = gy - (v.rate + 1) / 100 - L.vac * 0.3 + (reg.growth ?? 0) / 100 + core.gauss() * r.pr.err * 0.02;
      opts.push({ reg: reg.id, type: t.id, price: Math.round(price / 1e4) * 1e4, gy, sens: t.sens, sc });
    }
  }
  if (!opts.length) return null;
  opts.sort((a, b) => b.sc - a.sc);
  const o = opts[Math.min(opts.length - 1, Math.floor(core.rnd() * Math.min(3, opts.length)))];
  const place = REGIONS.find((x) => x.id === o.reg)?.places ?? ['中央'];
  const nm = `${place[Math.floor(core.rnd() * place.length)]}${typeName(o.type)}`;
  return { id: `${r.id}P${core.st.nid++}`, nm, reg: o.reg, type: o.type, price: o.price, land0: v.land[o.reg].land, gy: o.gy, occ: clamp(1 - v.land[o.reg].vac, 0.5, 1), d: core.day, val: o.price, sens: o.sens };
}

/** 物件を買う（頭金と手数料は現金、残りは不動産ローン。返済が家賃で賄えないときは買わない） */
export function buyProp(core: RCore, r: Rival, p: RProp, ltv: number): boolean {
  const fee = p.price * 0.06;
  const loan = Math.floor(p.price * clamp(ltv, 0, 0.8));
  const down = p.price - loan + fee;
  if (down > r.cash) return false;
  const v = core.view();
  const rate = (v.rate + 0.8 + (70 - r.ab.cred) / 40) / 100;
  const payM = loan > 0 ? loan * (rate / 12) / (1 - Math.pow(1 + rate / 12, -360)) : 0;
  const noiM = p.price * p.gy / 12 * p.occ * 0.72;
  if (loan > 0 && noiM < payM * 1.05) return false; // 返済余力の審査
  if (!rPay(r, down)) return false;
  if (loan > 0) {
    const got = borrow(core, r, loan, 'estate', p.id);
    if (got < loan) { // 借りられなかった（あり得ないが念のため）元に戻す
      rEarn(r, down); r.cash -= got; r.loans = r.loans.filter((l) => l.prop !== p.id); return false;
    }
    r.cash -= got; // 借入金は売主へ
  }
  r.fee += fee;
  r.prop.push(p);
  core.logTrade(r, `${regionName(p.reg)}の${p.nm}を${man(p.price)}で取得（表面利回り${(p.gy * 100).toFixed(1)}%）`);
  if (r.prop.length === 1 || p.price >= 1e9) core.news({ t: `${sur(r)}${r.no === 2 ? ' 美咲' : ''}、${r.prop.length === 1 ? '初の収益不動産を取得' : `${regionName(p.reg)}の大型物件を取得`}`, b: `${regionName(p.reg)}の${typeName(p.type)}（${man(p.price)}）。表面利回り${(p.gy * 100).toFixed(1)}%。`, lv: p.price >= 5e9 ? 2 : 1, rid: r.id, tone: 'pos' });
  return true;
}

/** 物件を売る（評価額の97%から仲介手数料3%。ローンは売却代金で返す） */
export function sellProp(core: RCore, r: Rival, p: RProp, why: string): number {
  const v = core.view();
  const val = propValue(v, p, core.day) * 0.97;
  const fee = val * 0.03;
  let got = val - fee;
  const loan = r.loans.find((l) => l.prop === p.id);
  if (loan) { const x = Math.min(loan.bal, got); loan.bal -= x; got -= x; }
  r.loans = r.loans.filter((l) => l.bal > 1);
  const pl = val - fee - p.price * 1.06;
  const tax = pl > 0 ? Math.round(pl * 0.2) : 0;
  got -= tax;
  r.tax += tax; r.fee += fee; r.real += pl;
  if (got > 0) rEarn(r, got); else if (got < 0) rOwe(r, -got);
  r.prop = r.prop.filter((x) => x !== p);
  core.logTrade(r, `${p.nm}を売却（${why}）${pl >= 0 ? '売却益' : '売却損'} ${man(Math.abs(pl))}`, pl);
  return got;
}

/** 毎月：家賃・経費・入居率の変化 */
export function monthEstate(core: RCore, r: Rival) {
  if (!r.prop.length) return 0;
  const v = core.view();
  let net = 0;
  for (const p of r.prop) {
    const vac = v.land[p.reg]?.vac ?? 0.08;
    p.occ = clamp(p.occ + ((1 - vac) - p.occ) * 0.3 + core.gauss() * 0.03, 0.3, 1);
    p.val = Math.round(propValue(v, p, core.day));
    const rent = p.price * p.gy / 12 * p.occ;
    const cost = rent * 0.22 + p.val * 0.014 / 12;
    net += rent - cost;
    r.rent += rent - cost;
  }
  if (net >= 0) rEarn(r, net); else rOwe(r, -net);
  return net;
}

/** 物件の見直し（四半期）：赤字の物件や、地価が大きく上がった物件を売る */
export function reviewEstate(core: RCore, r: Rival, crisis: boolean) {
  const v = core.view();
  for (const p of [...r.prop]) {
    const loan = r.loans.find((l) => l.prop === p.id);
    const noi = p.price * p.gy * p.occ * 0.72 - p.val * 0.014;
    const int = loan ? loan.bal * loan.rate / 100 : 0;
    const gain = p.val / (p.price * 1.06) - 1;
    const bad = noi - int < 0 && p.occ < 0.75;
    const take = gain > 0.45 + r.ab.pat / 200 && r.style !== 'estate';
    if (bad || take || (crisis && r.ab.risk < 40 && gain > 0.05)) sellProp(core, r, p, bad ? '不採算' : take ? '値上がり益の確定' : '危機に備える');
  }
  return v;
}
