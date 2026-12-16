// ライバルのベンチャー投資。s.vc の実在のベンチャー企業の資金調達に、ほかの引受先の一人として出資する
// （会社の株数・調達額は変えない＝ベンチャーのシミュレーションの道筋を変えない）。
// 価値は会社の公表の推定評価額、出口（上場・買収・清算・破綻）の1株の受取額で精算する
import type { RCore } from './core';
import { man, sur } from './core';
import { rEarn, rPay } from './accounting';
import type { Rival } from './types';

/** 出資の候補（資金調達中の会社）を、公開情報（評価額・売上・業種の熱気・調達の失敗）で選ぶ */
export function vcInvest(core: RCore, r: Rival, budget: number): number {
  const vc = core.g.vc;
  if (!vc || budget < 1e6) return 0;
  const open = vc.openRounds().filter((v) => !r.vc.some((p) => p.vid === v.id));
  if (!open.length) return 0;
  const clim = vc.climate();
  const fav = new Set(r.fav);
  const sc = open.map((v) => {
    const heat = clim.heat[v.sec] ?? 0;
    const traction = v.rev > 0 ? Math.log10(v.rev / Math.max(1, v.mark) * 100 + 1) : 0;
    return { v, s: heat * 0.4 + traction * 0.5 - v.fail * 0.4 + (v.r?.kind === 'down' ? -0.3 : 0) + core.gauss() * r.pr.err * 2 + (core.rnd() < 0.3 ? 0.3 : 0) };
  }).sort((a, b) => b.s - a.s);
  const pick = sc[0];
  if (!pick || pick.s < -0.2) return 0;
  const v = pick.v;
  const amt = Math.floor(Math.min(budget, (v.r?.amt ?? v.post * 0.1) * 0.25));
  if (amt < 1e6 || !rPay(r, amt)) return 0;
  const pps = v.r?.pps ?? v.pps;
  r.vc.push({ vid: v.id, sh: amt / Math.max(1e-9, pps), cost: amt, d: core.day });
  core.logTrade(r, `未上場の${v.n}に${man(amt)}を出資`);
  if (amt >= 3e8) core.news({ t: `${sur(r)}、未上場の${v.n}に${man(amt)}を出資`, b: `${vc.countryName(v.iso)}の${v.desc}。`, lv: 1, rid: r.id, tone: 'neu', go: `/venture/c/${v.id}` });
  return amt;
}

/** 出口の精算（毎月）。上場・買収・清算は普通株の1株あたりの受取額で、破綻は0 */
export function vcSettle(core: RCore, r: Rival) {
  const vc = core.g.vc;
  if (!vc || !r.vc.length) return;
  for (const p of [...r.vc]) {
    const v = vc.co(p.vid);
    if (v && v.status === 'active') continue;
    const pps = v?.exit && v.exit.k !== 'dead' ? v.exit.pps : 0;
    const got = p.sh * pps;
    const pl = got - p.cost;
    const tax = pl > 0 ? Math.round(pl * 0.2) : 0;
    if (got > 0) rEarn(r, got - tax);
    r.tax += tax; r.real += pl;
    r.vc = r.vc.filter((x) => x !== p);
    const nm = v?.n ?? '出資先';
    const m = p.cost > 0 ? got / p.cost : 0;
    core.logTrade(r, `${nm}：${got > 0 ? `${v?.exit?.k === 'ipo' ? '上場' : '買収'}で回収（${m.toFixed(1)}倍）` : '破綻で出資金を失う'}`, pl);
    if (m >= 10) { core.remember(r, 'vcwin', `${nm}への出資が${Math.round(m)}倍になった`, 3); core.news({ t: `${sur(r)}、${nm}への出資で${Math.round(m)}倍のリターン`, b: `出資額 ${man(p.cost)} → 回収 ${man(got)}。`, lv: 2, rid: r.id, tone: 'pos' }); }
    if (got === 0 && p.cost >= Math.max(5e6, r.nw * 0.05)) core.remember(r, 'vcloss', `${nm}の破綻で${man(p.cost)}を失った`, -2);
  }
}

/** 直近の投資先の破綻の数（ベンチャー投資家の弱点：連続倒産の判定） */
export function recentVcLosses(r: Rival, day: number) {
  return r.tl.filter((t) => day - t.d < 240 && t.t.includes('破綻で出資金')).length;
}
