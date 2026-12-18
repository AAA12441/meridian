// 国家運営モード：毎月の経済・財政・国民生活（全国家に同じ式を使う）
// 国庫の照合：今月の国庫＝前月の残高＋歳入−歳出＋借入−元本の償還＋基金からの純受取（fin に内訳を残す）
import { NDEF, TERM, provsOf, dist } from './data';
import { BUDGETS, TAXES, TUNE } from './content';
import { N, activeWars, alive, clamp, mods, rnd, sanctioned, sideOf, tradeDep, upkeep, warsOf, worldGdp, MOB_SHARE } from './core';
import { costF } from './war';
import { syncEquip } from './arms/force';
import type { Nation, NationState } from './types';

export const perCap = (n: Nation) => n.gdp / Math.max(1, n.pop);
/** 予算の1人あたりの額から、蓄積（教育・医療・インフラ）の目標の水準を出す（効果は逓減する） */
const stockTarget = (n: Nation, k: string, unit: number, fg: number) => clamp(24 * Math.log(1 + (n.bud[k] * perCap(n)) / n.priceLv / (unit * fg)), 3, 98);
/** 世界の技術の最前線の伸び（年1.2%）。豊かさの基準はこれに合わせて上がる（全員が上限に張り付かないように） */
export const frontier = (m: number) => Math.pow(1.012, m / 12);

/** 税収（年額）。税率を上げると課税の対象が少し縮む */
export function revenueYear(s: NationState, n: Nation, tax = n.tax): { total: number; parts: Record<string, number> } {
  const M = mods(s, n);
  const comp = 0.8 + 0.2 * (n.stability / 100);
  const parts: Record<string, number> = {};
  let total = 0;
  for (const t of TAXES) {
    const r = clamp(tax[t.k] ?? 0, 0, t.max);
    let base = t.base * (1 - r * 0.5);
    if (t.k === 'tariff') base *= 1 - clamp(s.wd / 250, 0, 0.3);
    const v = n.gdp * base * r * comp;
    parts[t.k] = v; total += v;
  }
  const res = n.gdp * (NDEF[n.id].resInc * (1 + (s.wd - 14) / 200) + M.rev);
  parts.resource = res; total += res;
  return { total, parts };
}
/** 税の重さ（成長・幸福への影響の元。標準の税率との差） */
const taxDrag = (n: Nation) => (n.tax.income - 0.2) * 0.05 + (n.tax.corp - 0.25) * 0.06 + (n.tax.cons - 0.1) * 0.06 + (n.tax.tariff - 0.06) * 0.05 + (n.tax.asset - 0.1) * 0.015;
export const taxPain = (n: Nation) => Math.max(-6, (n.tax.income - 0.2) * 45 + (n.tax.cons - 0.1) * 70 + (n.tax.sin - 0.2) * 6);

/** その国の経済が受けている制裁の重さ（制裁している国への貿易依存の合計 0〜） */
export const sanctionHit = (s: NationState, id: string) => s.sanctions.filter((x) => x.to === id).reduce((a, x) => a + tradeDepRaw(s, id, x.from), 0);
function tradeDepRaw(s: NationState, a: string, b: string) { const nb = N(s, b); if (!nb.alive) return 0; const d = dist(a, b); return clamp((nb.gdp / worldGdp(s)) * (22 / (8 + d)) * 0.9, 0, 0.6); }
export const avgDmg = (s: NationState, id: string) => { const ps = s.owner.map((o, p) => (o === id ? p : -1)).filter((p) => p >= 0); return ps.length ? ps.reduce((a, p) => a + s.dmg[p], 0) / ps.length : 0; };

/** 平時の歳出の見通し（年額）。確定前の予測にも使う */
export function spendYear(n: Nation, bud = n.bud): number {
  let v = 0;
  for (const b of BUDGETS) v += (bud[b.k] ?? 0) * n.gdp;
  return v + upkeep(n) * n.gdp + n.debt * n.rate;
}

/** 今月の戦費（国全体。複数の戦争は合計。停戦中は維持費として4割） */
export function warCostMonth(s: NationState, n: Nation): { total: number; per: Record<number, number> } {
  const ws = warsOf(s, n.id);
  const per: Record<number, number> = {};
  let total = 0;
  for (const w of ws) {
    const st = sideOf(w, n.id)!;
    const k = w.truce !== null ? 0.4 : costF(s, w, st);
    const c = (n.gdp / 12) * (TUNE.warCost + TUNE.warCostMob * n.mob) * k / ws.length;
    per[w.id] = c; total += c;
  }
  return { total, per };
}

export function economyMonth(s: NationState, n: Nation) {
  const M = mods(s, n), def = NDEF[n.id];
  const wars = warsOf(s, n.id), fighting = wars.filter((w) => w.truce === null);
  const dmg = avgDmg(s, n.id);
  const sanc = sanctionHit(s, n.id);
  const fg = frontier(s.m);
  // ── 蓄積（予算の水準へゆっくり近づく。教育は特に遅い）
  n.edu += (clamp(stockTarget(n, 'edu', 6000, fg) + M.edu, 3, 99) - n.edu) * 0.012;
  n.health += (clamp(stockTarget(n, 'health', 7000, fg) + M.health - dmg * 0.2, 3, 99) - n.health) * 0.03;
  n.infra += (clamp(stockTarget(n, 'infra', 4000, fg) + M.infra - dmg * 0.5, 3, 99) - n.infra) * 0.02;
  n.tech += (clamp(15 + perCap(n) / n.priceLv / fg / 9e4 + 24 * Math.log(1 + (n.bud.research * perCap(n)) / n.priceLv / fg / 2500) * 0.45 + M.tech, 5, 99) - n.tech) * 0.01;
  // ── 成長
  const pcReal = perCap(n) / n.priceLv;
  const catchUp = clamp(1 - pcReal / (7e6 * fg), -0.4, 1) * 0.03;
  const phase = Math.sin((s.m + def.x * 7) / 9.5) * 0.008;
  let g = 0.006 + catchUp + (n.edu - 50) * 0.00012 + (n.infra - 50) * 0.0001 + (n.tech - 50) * 0.0001 + M.growth - clamp(taxDrag(n), -0.006, 0.06) + phase
    - TUNE.mobDrag[n.mob] - dmg * 0.0009 - sanc * 0.12 - Math.max(0, s.wd - 40) * 0.0002 - (fighting.length ? 0.01 : 0) - Math.max(0, n.infl - 0.06) * 0.3 - Math.max(0, 40 - n.stability) * 0.0006
    + (n.leader.skill.econ - 50) * 0.00012 + (rnd(s) - 0.5) * 0.012;
  if (n.recon && dmg > 2) g += 0.006; // 復興の需要
  g = clamp(g, -0.25, 0.14);
  n.growth += (g - n.growth) * 0.25;
  // ── 物価
  const deficit = (n.fin.exp - n.fin.rev) * 12 / Math.max(1, n.gdp);
  const short = Math.min(n.stock.food, n.stock.fuel) < 1.5 ? 0.05 : Math.min(n.stock.food, n.stock.fuel) < 3 ? 0.015 : 0;
  const inflT = clamp(0.018 + Math.max(0, deficit - 0.03) * 0.35 + (fighting.length ? 0.02 + n.mob * 0.012 : 0) + sanc * 0.15 + short + M.infl + Math.max(0, s.wd - 30) * 0.0004 + (n.tax.cons - 0.1) * 0.05 + Math.max(0, n.growth - 0.05) * 0.3, -0.02, 0.6);
  n.infl += (inflT - n.infl) * 0.12;
  n.priceLv *= 1 + n.infl / 12;
  n.gdp = Math.max(1e9, n.gdp * (1 + n.growth / 12) * (1 + n.infl / 12));
  // ── 雇用（動員は失業を減らすが、民間の労働力を減らす）
  const mobLabor = (n.mil.reserve * MOB_SHARE[n.mob]) / Math.max(1, n.pop * 0.5);
  const unT = clamp(0.05 - (n.growth - 0.02) * 0.7 + M.unemp - mobLabor * 0.5 + dmg * 0.0012 + sanc * 0.08 + (n.recon ? clamp(n.recon.demob / Math.max(1, n.pop * 0.5), 0, 0.05) : 0), 0.01, 0.35);
  n.unemp += (unT - n.unemp) * 0.1;
  // ── 金利
  const dr = n.debt / Math.max(1, n.gdp);
  n.rate += (clamp(0.008 + Math.max(0, dr - 0.9) * 0.014 + n.infl * 0.5 + (fighting.length ? 0.01 : 0) + Math.max(0, 40 - n.stability) * 0.0005, 0.003, 0.3) - n.rate) * 0.15;
  // ── 財政（歳入・歳出・借入・償還を一度だけ計上して照合する）
  const fin = n.fin = { prev: n.treasury, rev: 0, exp: 0, borrow: 0, repay: 0, fundNet: 0, parts: {} as Record<string, number> };
  // 月の途中の一時的な出入り（開戦の初期費用・支援・建設費など）を今月の決算に入れる。前月の残高は、それらを戻した額
  const one = n.one; n.one = {};
  for (const k in one) {
    if (k === 'borrow') fin.borrow += one[k]; else if (k === 'repay') fin.repay += one[k];
    else if (k.startsWith('exp:')) { fin.exp += one[k]; fin.parts[k] = (fin.parts[k] ?? 0) + one[k]; }
    else if (k.startsWith('rev:')) { fin.rev += one[k]; fin.parts[k] = (fin.parts[k] ?? 0) + one[k]; }
  }
  fin.prev = n.treasury - fin.rev + fin.exp - fin.borrow + fin.repay;
  const oRev = fin.rev, oExp = fin.exp;
  const rev = revenueYear(s, n);
  for (const k in rev.parts) fin.parts['rev:' + k] = (fin.parts['rev:' + k] ?? 0) + rev.parts[k] / 12;
  fin.rev += rev.total / 12;
  for (const b of BUDGETS) { const v = ((n.bud[b.k] ?? 0) * n.gdp) / 12; fin.parts['exp:' + b.k] = v; fin.exp += v; }
  const up = (upkeep(n) * n.gdp) / 12; fin.parts['exp:policy'] = up; fin.exp += up;
  const interest = (n.debt * n.rate) / 12; fin.parts['exp:interest'] = interest; fin.exp += interest;
  const wc = warCostMonth(s, n);
  if (wc.total > 0) { fin.parts['exp:war'] = wc.total; fin.exp += wc.total; for (const w of wars) { sideOf(w, n.id)!.cost += wc.per[w.id]; } }
  // 賠償（払う側は歳出・受け取る側は歳入。支払いは repar の残り月数で一度ずつ）
  for (const r of s.repar) {
    if (r.left <= 0) continue;
    if (r.from === n.id) { fin.parts['exp:repar'] = (fin.parts['exp:repar'] ?? 0) + r.perM; fin.exp += r.perM; }
    if (r.to === n.id) { fin.parts['rev:repar'] = (fin.parts['rev:repar'] ?? 0) + r.perM; fin.rev += r.perM; }
  }
  // 復興の支出（被害が残っている間。インフラ予算に上乗せ）
  if (dmg > 0.5) { const rc = (n.gdp / 12) * 0.006 * clamp(dmg / 20, 0.2, 1.5) * (1 + M.recon); fin.parts['exp:recon'] = rc; fin.exp += rc; }
  let t = n.treasury + (fin.rev - oRev) - (fin.exp - oExp);
  // 不足は国債で借りる（操作不能にしない）。余裕があれば満期分を償還する
  if (t < 0) { fin.borrow += -t; n.debt += -t; t = 0; }
  else if (n.debt > 0 && t > n.gdp * 0.05) { const r = Math.min(n.debt, t - n.gdp * 0.05); fin.repay += r; n.debt -= r; t -= r; }
  n.treasury = t;
  // ── 人口（国内避難は総人口を減らさない。死亡と国外流出だけが減らす）
  const natural = clamp(0.013 - pcReal / (6.5e6 * fg) * 0.014 + M.pop + (n.bud.welfare - 0.05) * 0.03 - Math.max(0, n.unemp - 0.08) * 0.02, -0.012, 0.03);
  n.pop = Math.max(1000, n.pop * (1 + natural / 12));
  // ── 国民生活・政治
  const unjust = fighting.reduce((a, w) => a + (sideOf(w, n.id)!.side === 'atk' && w.sides[0].id === n.id ? (1 - w.just) * 9 : 0), 0);
  const rally = fighting.some((w) => sideOf(w, n.id)!.side === 'def' && s.m - w.start < 8) ? 7 : 0;
  const happyT = clamp(46 + Math.log(1 + (pcReal / (7e6 * fg)) * 15) * 6 + (n.health - 50) * 0.18 + (n.edu - 50) * 0.08 - (n.unemp - 0.05) * 170 - Math.max(0, n.infl - 0.03) * 180 + (n.bud.welfare / 0.05 - 1) * 9 - n.exh * 0.3 - taxPain(n) + M.happy - dmg * 0.25 - (n.displaced / n.pop) * 60, 2, 98);
  n.happy += (happyT - n.happy) * 0.08;
  const apprT = clamp(48 + (n.happy - 50) * 0.55 + (n.growth - 0.02) * 260 + (n.leader.skill.adm - 50) * 0.08 - n.exh * 0.28 - unjust + rally + M.appr + (n.id === s.player ? ({ beginner: 8, easy: 4, normal: 0, hard: -3, extreme: -6, sandbox: 0 } as Record<string, number>)[s.diff] ?? 0 : 0), 3, 97);
  n.approval += (apprT - n.approval) * 0.07 + (rnd(s) - 0.5) * 1.2;
  n.approval = clamp(n.approval, 1, 99);
  const stabT = clamp(34 + n.approval * 0.32 + (n.bud.security / 0.01) * 9 - n.exh * 0.3 - Math.max(0, n.unemp - 0.06) * 120 + M.stab + (TERM[n.gov] ? 6 : 0) - dmg * 0.15, 3, 97);
  n.stability += (stabT - n.stability) * 0.06;
  // ── 軍（予算に応じて装備と訓練が上下する。平時は備蓄が戻る）
  const dq = n.bud.defense / 0.02;
  // 装備の指数：機種別の保有があれば、配備した稼働数から決まる（arms/force.ts）。防衛予算は維持費と調達の枠として効く（arms/prod.ts）
  if (n.arm) syncEquip(s, n); else n.mil.equip += (clamp(100 * (1 - Math.exp(-dq * 1.1)) * (0.55 + n.tech / 220) + M.def, 5, 98) - n.mil.equip) * 0.02;
  n.mil.train += (clamp(38 + 32 * Math.sqrt(dq) + (n.leader.skill.mil - 50) * 0.15, 10, 96) - n.mil.train) * 0.02;
  n.mil.morale += (clamp(35 + n.approval * 0.4 - n.exh * 0.35 + (rally ? 12 : 0), 5, 98) - n.mil.morale) * 0.12;
  const cap = 6 + (n.built.depot ?? 0) * 3;
  if (!fighting.length) {
    const refill = sanc > 0.08 ? 0.03 : 0.12;
    for (const k of ['food', 'fuel', 'med', 'arms'] as const) n.stock[k] = clamp(n.stock[k] + refill, 0, cap);
    const target = n.pop * def.milShare;
    n.mil.active += (target - n.mil.active) * 0.03;
    n.mil.reserve += (target * 1.5 * (1 + (M.def > 4 ? 0.2 : 0)) - n.mil.reserve) * 0.02;
  }
  // 疲弊は平時に回復する（戦時の加算は war.ts）
  if (!wars.length) n.exh = clamp(n.exh - 1.2, 0, 100);
  else if (!fighting.length) n.exh = clamp(n.exh - 0.5, 0, 100);
}

/** 賠償の残り月数を1つ進める（全国家の決算のあとに1回だけ） */
export function reparTick(s: NationState) {
  for (const r of s.repar) if (r.left > 0) r.left--;
  s.repar = s.repar.filter((r) => r.left > 0);
}

/** 戦後復興：被害の再建・復員・避難民の帰還（毎月） */
export function reconMonth(s: NationState, n: Nation) {
  const M = mods(s, n);
  const fighting = warsOf(s, n.id).some((w) => w.truce === null);
  const speed = (0.35 + (n.bud.infra / 0.02) * 0.35 + (n.built.house ?? 0) * 0.1) * (1 + M.recon) * (fighting ? 0.15 : 1);
  let left = 0;
  s.owner.forEach((o, p) => { if (o === n.id && s.ctrl[p] === n.id && s.dmg[p] > 0) { s.dmg[p] = Math.max(0, s.dmg[p] - speed); left += s.dmg[p]; } });
  if (!fighting) {
    // 避難民の帰還：被害が小さくなるほど早い
    const back = n.displaced * clamp(0.02 + (1 - avgDmg(s, n.id) / 60) * 0.05, 0.01, 0.08);
    n.displaced = Math.max(0, n.displaced - back);
    // 負傷者の回復（医療の水準で）
    n.wounded = Math.max(0, n.wounded * (1 - 0.03 - n.health / 2500));
  }
  if (n.recon) {
    const out = Math.min(n.recon.demob, Math.max(1000, n.recon.demob * 0.12));
    n.recon.demob -= out;
    if (n.recon.demob <= 0 && left <= 0 && n.displaced < n.pop * 0.0005) n.recon = null;
  }
}
/** 復興率（0〜1）：被害・避難民・復員の残りから */
export function reconRate(s: NationState, n: Nation): number {
  const d = avgDmg(s, n.id) / 60, r = (n.displaced / Math.max(1, n.pop)) / 0.05, m = n.recon ? clamp(n.recon.demob / Math.max(1, n.mil.reserve), 0, 1) : 0;
  return clamp(1 - (clamp(d, 0, 1) * 0.5 + clamp(r, 0, 1) * 0.3 + m * 0.2), 0, 1);
}
export { provsOf, alive, activeWars, tradeDep };
