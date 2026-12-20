// 主要指数（MERIDIAN コア30）の定期見直し（S19 採用・S20 除外・S70 浮動株比率の修正）。日程で決まる処理なので抽選しない。
// ・120日ごとに、国内の上場企業を「時価総額×浮動株比率」で並べ、上位30社を構成銘柄にする（入替えの緩衝：31〜36位は残す・25位以内で採用）。
// ・見直しの結果は15日前に予告し、予告から組入日までと組入後の反動を案件として追う（需給だけ。企業の業績は変えない）。
import type { Company } from '../types';
import { isHome } from '../market';
import type { Ctx } from './types';
import type { ThemeSim } from './sim';
import { THEME_MAP } from './registry';

export const IDX_N = 30;
export const IDX_EVERY = 120;
/** 浮動株比率（未設定は財務の健全度から作る代理値。0.45〜0.95） */
export const ffOf = (c: Company) => c.tc?.ff ?? Math.min(0.95, 0.45 + c.health * 0.1);
export const idxW = (c: Company) => c.price * c.shares * ffOf(c);

export function stepIndex(sim: ThemeSim, x: Ctx, day: number) {
  const st = sim.st, I = st.idx;
  const home = x.s.companies.filter((c) => c.status !== 'delisted' && isHome(c) && !c.pf);
  // 初回：今の上位30社で始める（予告なし）
  if (!I.m.length) { I.m = home.filter((c) => c.status === 'listed').sort((a, b) => idxW(b) - idxW(a)).slice(0, IDX_N).map((c) => c.id); }
  // 上場廃止になった構成銘柄は外す
  const alive = new Set(home.map((c) => c.id));
  I.m = I.m.filter((id) => alive.has(id));
  // 組入日：予告した入替えを反映
  if (I.eff !== undefined && day >= I.eff) {
    I.m = I.m.filter((id) => !(I.del ?? []).includes(id)).concat((I.add ?? []).filter((id) => alive.has(id) && !I.m.includes(id)));
    I.add = undefined; I.del = undefined; I.eff = undefined;
  }
  if (day < I.rv) return;
  I.rv = day + IDX_EVERY;
  const ranked = home.filter((c) => c.status === 'listed').sort((a, b) => idxW(b) - idxW(a));
  const rank = new Map(ranked.map((c, i) => [c.id, i + 1]));
  const add = ranked.slice(0, 25).filter((c) => !I.m.includes(c.id)).map((c) => c.id).slice(0, 3);
  const del = I.m.filter((id) => (rank.get(id) ?? 999) > 36).sort((a, b) => (rank.get(b) ?? 999) - (rank.get(a) ?? 999)).slice(0, Math.max(add.length, 1));
  // 構成銘柄の数を保つ：採用が多ければ下位から外す
  while (I.m.length - del.length + add.length > IDX_N) {
    const low = I.m.filter((id) => !del.includes(id)).sort((a, b) => (rank.get(b) ?? 999) - (rank.get(a) ?? 999))[0];
    if (!low) break; del.push(low);
  }
  if (add.length || del.length) {
    I.add = add; I.del = del; I.eff = day + 15;
    for (const id of add) sim.start(x, THEME_MAP.S19, { co: id }, { cause: '主要指数の定期見直し' });
    for (const id of del) sim.start(x, THEME_MAP.S20, { co: id }, { cause: '主要指数の定期見直し' });
  }
  // 浮動株比率の定期修正：固定株主の構成が大きく変わった構成銘柄（自己株・持ち合い・創業家の売却などの印がある企業）
  const ffCand = I.m.map((id) => x.co(id)).filter((c): c is Company => !!c && !!c.tc && ((c.tc.tr ?? 0) > 0 || !!c.tc.cross || c.tc.ff !== undefined));
  if (ffCand.length) sim.start(x, THEME_MAP.S70, { co: ffCand[day % ffCand.length].id }, { cause: '主要指数の定期見直し' });
}
