// 国家運営モード：内政の自動運営（v37）。3つの方針（均衡・軍備優先・経済と復興優先）だけで、税・予算・民生研究・建設・復興を毎月調整する。
// ・既存の操作と同じ規則（税と予算の上限・国庫の範囲・研究の同時2枠・建設費）だけを使う。乱数は使わない
// ・プレイヤーが固定した項目（lock）は触らない。研究は1枠を軍事研究のために空けておく
// ・宣戦・参戦・動員・講和・領土の割譲・軍事ドクトリンは決して決めない（戦闘指揮・調達の委任は arm.auto と戦線の ai で別）
// ・行ったことと理由を月報（s.auto.rep）に残す
import { NDEF, provName } from './data';
import { BLD, BUDGETS, POL, POLICIES, RES, RESEARCH, TAXES } from './content';
import { N, clamp, hist, mods, ownProvs, pay, warsOf } from './core';
import { avgDmg, revenueYear, spendYear, taxPain } from './economy';
import { budgetOf } from './arms/prod';
import type { AutoPlan, Nation, NationState } from './types';

export const PLAN_NAME: Record<AutoPlan, string> = { bal: '均衡', mil: '軍備優先', eco: '経済・復興優先' };
export const PLAN_NOTE: Record<AutoPlan, string> = {
  bal: '収支をほぼ均衡させ、軍備と暮らしの両方を保つ',
  mil: '防衛予算を増やし、民生は必要な分に絞る。赤字はやや大きめまで認める',
  eco: '防衛は最小限にして、インフラ・研究・復興に回す。戦力は少しずつ下がる',
};
/** 方針ごとの目標：防衛予算（基準に対する倍率と下限）・認める赤字（GDP比）・民生の重み */
const PLAN: Record<AutoPlan, { def: number; defMin: number; deficit: number; w: Record<string, number> }> = {
  bal: { def: 1, defMin: 0.012, deficit: 0.012, w: {} },
  mil: { def: 1.6, defMin: 0.025, deficit: 0.03, w: { welfare: 0.92, infra: 0.95 } },
  eco: { def: 0.8, defMin: 0.008, deficit: 0.008, w: { infra: 1.2, research: 1.2, edu: 1.08 } },
};
const baseDef = (n: Nation) => clamp((NDEF[n.id]?.milShare ?? 0.004) * 4, 0.008, 0.09);
const locked = (s: NationState, k: string) => !!s.auto?.lock[k];

/** 方針の目標に向けた税と予算（収束させた値）。状態は変えない。固定した項目はいまの値のまま */
export function planTargets(s: NationState, n: Nation, plan: AutoPlan): { tax: Record<string, number>; bud: Record<string, number> } {
  const P = PLAN[plan];
  const tax = { ...n.tax }, bud = { ...n.bud };
  const guard = NDEF[n.id]?.milNone;
  if (!locked(s, 'bud:defense')) bud.defense = guard ? n.bud.defense : clamp(Math.max(P.defMin, baseDef(n) * P.def), 0.004, 0.09);
  const dmg = avgDmg(s, n.id), recon = dmg > 3 || !!n.recon;
  for (const b of BUDGETS) {
    if (b.k === 'defense' || locked(s, `bud:${b.k}`)) continue;
    let ref = b.ref * (NDEF[n.id].pc > 300 ? 1.05 : NDEF[n.id].pc < 80 ? 0.75 : 0.9) * (P.w[b.k] ?? 1);
    if (recon && b.k === 'infra') ref *= 1.3;
    bud[b.k] = ref;
  }
  // 収支を目標の赤字に寄せる：まず民生の予算を同じ割合で動かし（基準の0.6〜1.6倍）、それでも足りなければ消費税・所得税を少し動かす
  const bal = () => (revenueYear(s, n, tax).total - spendYear(n, bud)) / n.gdp;
  const lo = -P.deficit - 0.004, hi = -P.deficit + 0.012;
  for (let i = 0; i < 60; i++) {
    const v = bal();
    if (v >= lo && v <= hi) break;
    const k = v < lo ? 0.985 : 1.012;
    let moved = false;
    for (const b of BUDGETS) { if (b.k === 'defense' || locked(s, `bud:${b.k}`)) continue; const nv = clamp(bud[b.k] * k, b.ref * 0.6, b.ref * 1.6); if (Math.abs(nv - bud[b.k]) > 1e-9) moved = true; bud[b.k] = nv; }
    if (!moved) {
      let tm = false;
      for (const tk of ['cons', 'income'] as const) { if (locked(s, `tax:${tk}`)) continue; const T = TAXES.find((x) => x.k === tk)!; const nv = clamp(tax[tk] + (v < lo ? 0.004 : -0.004), 0.03, Math.min(T.max, tk === 'cons' ? 0.22 : 0.38)); if (Math.abs(nv - tax[tk]) > 1e-9) tm = true; tax[tk] = nv; }
      if (!tm) break;
    }
  }
  return { tax, bud };
}

export interface PlanPreview { plan: AutoPlan; balM: number; armsM: number; defM: number; dAppr: number; dTax: number; dWelfare: number }
/** 選ぶ前に見せる見通し：月の収支・軍備に使える額（維持と調達の枠）・支持率への影響（福祉と税の変化から。実際の式と同じ係数） */
export function planPreview(s: NationState, plan: AutoPlan): PlanPreview {
  const n = N(s, s.player), t = planTargets(s, n, plan);
  const balM = (revenueYear(s, n, t.tax).total - spendYear(n, t.bud)) / 12;
  const defM = (t.bud.defense * n.gdp) / 12;
  const need = budgetOf(s, n).need;
  const dHappy = (t.bud.welfare / 0.05 - n.bud.welfare / 0.05) * 9 - (taxPain({ ...n, tax: t.tax } as Nation) - taxPain(n));
  return { plan, balM, armsM: Math.max(0, defM * 0.5 - need) + Math.min(need, defM * 0.5), defM, dAppr: dHappy * 0.55, dTax: (t.tax.cons - n.tax.cons) + (t.tax.income - n.tax.income), dWelfare: t.bud.welfare - n.bud.welfare };
}

const say = (s: NationState, t: string, why: string) => {
  const a = s.auto!;
  let r = a.rep[a.rep.length - 1];
  if (!r || r.m !== s.m) { r = { m: s.m, items: [] }; a.rep.push(r); if (a.rep.length > 12) a.rep.shift(); }
  if (r.items.length < 12) r.items.push({ t, why });
};

/** 毎月の自動運営（プレイヤーの国。sim.ts の ⑥ の中で呼ぶ） */
export function autoMonth(s: NationState) {
  const a = s.auto;
  if (!a?.on) return;
  const n = N(s, s.player);
  if (!n.alive) return;
  const t = planTargets(s, n, a.plan);
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  // 予算・税：1か月に動かす幅を小さくして、目標へ寄せる
  for (const b of BUDGETS) {
    if (locked(s, `bud:${b.k}`)) continue;
    const cur = n.bud[b.k], want = t.bud[b.k], nv = cur + clamp(want - cur, -cur * 0.06 - 0.0002, cur * 0.06 + 0.0002);
    if (Math.abs(nv - cur) > cur * 0.004) { n.bud[b.k] = clamp(nv, 0, 0.15); if (Math.abs(want - cur) > cur * 0.05) say(s, `${b.name}予算 ${pct(cur)} → ${pct(n.bud[b.k])}`, b.k === 'defense' ? `方針「${PLAN_NAME[a.plan]}」の防衛の水準へ` : avgDmg(s, n.id) > 3 && b.k === 'infra' ? '復興のため' : '収支を方針の目標へ寄せるため'); }
  }
  for (const tk of ['cons', 'income'] as const) {
    if (locked(s, `tax:${tk}`)) continue;
    const cur = n.tax[tk], nv = cur + clamp(t.tax[tk] - cur, -0.005, 0.005);
    if (Math.abs(nv - cur) > 0.0005) { n.tax[tk] = nv; say(s, `${TAXES.find((x) => x.k === tk)!.name} ${pct(cur)} → ${pct(nv)}`, nv > cur ? '予算の調整だけでは赤字が目標に収まらないため' : '収支に余裕があるため'); }
  }
  // 民生研究：1枠は軍事研究のために空けておく（固定されていれば触らない）
  if (!locked(s, 'res')) {
    const running = Object.entries(n.res).filter(([, v]) => v < 1);
    const civil = running.filter(([id]) => !RES[id]?.mil).length;
    if (running.length < 2 && civil < 1) {
      const want = a.plan === 'eco' ? ['ind1', 'com1', 'env1', 'agr1', 'ene1', 'ai1', 'med1', 'edu1', 'ind2', 'semi', 'agr2', 'ai2', 'tra1', 'ene2', 'med2', 'spa1'] : ['com1', 'ind1', 'med1', 'agr1', 'ene1', 'env1', 'ai1', 'edu1', 'ind2', 'semi', 'ai2', 'agr2', 'spa1', 'tra1', 'med2', 'ene2'];
      const id = want.find((x) => n.res[x] === undefined && RES[x] && (!RES[x].need || (n.res[RES[x].need!] ?? 0) >= 1));
      if (id) { n.res[id] = 0.0001; say(s, `研究「${RES[id].name}」を開始`, '民生研究の枠が空いたため（もう1枠は軍事研究のために空けています）'); hist(s, `研究「${RES[id].name}」を開始（自動運営）`, 'research', id); }
    }
  }
  // 建設：年に2回、国庫に余裕があるときだけ（建設費が国庫の2割以内）。復興中は住宅と病院を先に
  if (!locked(s, 'build') && s.m % 6 === 3 && n.build.length < 2) {
    const dmg = avgDmg(s, n.id);
    const order = dmg > 3 || n.displaced > n.pop * 0.002 ? ['house', 'hospital', 'road', 'power'] : a.plan === 'mil' ? ['depot', 'maint', 'vehfac', 'road', 'power'] : a.plan === 'eco' ? ['road', 'power', 'school', 'lab', 'port', 'hospital'] : ['road', 'school', 'hospital', 'power', 'depot'];
    const prov = ownProvs(s, n.id).filter((p) => s.ctrl[p] === n.id).sort((x, y) => s.dmg[y] - s.dmg[x])[0];
    const id = order.find((x) => BLD[x] && (n.built[x] ?? 0) + n.build.filter((q) => q.id === x).length < BLD[x].max && BLD[x].cost * n.gdp <= n.treasury * 0.2);
    if (id && prov !== undefined) { pay(n, BLD[id].cost * n.gdp, 'build'); n.build.push({ id, prov, left: BLD[id].months }); say(s, `${provName(prov)}で${BLD[id].name}の建設を開始`, dmg > 3 ? '復興のため' : `方針「${PLAN_NAME[a.plan]}」の優先順`); hist(s, `${provName(prov)}で${BLD[id].name}の建設を開始（自動運営）`, 'build', id); }
  }
}

/** 復興の委任（終戦後にワンタップで任せる。内政の自動運営がオフでも動く）。公共事業の予算を少しずつ上げ、被害の大きい地域に住宅団地を建てる。被害が直ったら自分で終わる */
export function reconMonthAuto(s: NationState) {
  const a = s.auto;
  if (!a?.recon) return;
  const n = N(s, s.player);
  if (!n.alive) return;
  const dmg = avgDmg(s, n.id);
  if (dmg <= 0.5 && n.displaced < n.pop * 0.0005) { a.recon = false; say(s, '復興の委任を終了', '被害が直り、避難した人が戻ったため'); return; }
  if (warsOf(s, n.id).some((w) => w.truce === null)) return;
  if (!locked(s, 'bud:infra') && !a.on) {
    const want = Math.min(0.05, Math.max(n.bud.infra, 0.026)), cur = n.bud.infra;
    if (want > cur + 0.0002) { n.bud.infra = Math.min(want, cur + 0.002); say(s, `公共事業・防災予算 ${(cur * 100).toFixed(1)}% → ${(n.bud.infra * 100).toFixed(1)}%`, '復興の委任'); }
  }
  if (!locked(s, 'build') && s.m % 3 === 0 && n.build.length < 2 && (n.built.house ?? 0) + n.build.filter((x) => x.id === 'house').length < BLD.house.max && BLD.house.cost * n.gdp <= n.treasury * 0.5) {
    const prov = ownProvs(s, n.id).filter((p) => s.ctrl[p] === n.id).sort((x, y) => s.dmg[y] - s.dmg[x])[0];
    if (prov !== undefined && s.dmg[prov] > 3) { pay(n, BLD.house.cost * n.gdp, 'build'); n.build.push({ id: 'house', prov, left: BLD.house.months }); say(s, `${provName(prov)}で${BLD.house.name}の建設を開始`, '復興の委任'); hist(s, `${provName(prov)}で${BLD.house.name}の建設を開始（復興の委任）`, 'build', 'house'); }
  }
}

// ───── 対応が必要な問題（最大3件）と推奨策
export interface Issue { id: string; lv: 2 | 3; t: string; fix: string; cost: number; effect: string; go: string }
export function issues(s: NationState): Issue[] {
  const n = N(s, s.player), out: Issue[] = [];
  const bal = (revenueYear(s, n).total - spendYear(n)) / n.gdp;
  if (bal < -0.045) out.push({ id: 'deficit', lv: bal < -0.08 ? 3 : 2, t: `年間の赤字がGDPの${(-bal * 100).toFixed(1)}%（債務はGDPの${((n.debt / n.gdp) * 100).toFixed(0)}%）`, fix: `予算と税を「${PLAN_NAME[s.auto?.plan ?? 'bal']}」の目標に今すぐ合わせる`, cost: 0, effect: (() => { const p = planPreview(s, s.auto?.plan ?? 'bal'); return `月の収支 ${p.balM >= 0 ? '+' : '−'}${Math.abs(p.balM / 1e8).toFixed(0)}億円・支持率 ${p.dAppr >= 0 ? '+' : ''}${p.dAppr.toFixed(1)}`; })(), go: 'finance' });
  const low = (['food', 'med'] as const).filter((k) => n.stock[k] < 2);
  if (low.length) out.push({ id: 'stock', lv: warsOf(s, n.id).length ? 3 : 2, t: `${low.map((k) => (k === 'food' ? '食料' : '医薬品')).join('・')}の備蓄が2か月分を切っています`, fix: `${low.map((k) => (k === 'food' ? '食料' : '医薬品')).join('・')}を2か月分ずつ積み増す`, cost: n.gdp * 0.0015 * 2 * low.length, effect: '物価の上昇と戦時の疲弊を抑える', go: 'arms/stock' });
  if (n.approval < 40) {
    const M = mods(s, n); void M;
    const p = POLICIES.filter((x) => n.pol[x.id] === undefined && (!x.excl || n.pol[x.excl] === undefined) && ((x.fx.happy ?? 0) > 0 || (x.fx.appr ?? 0) > 0) && x.init * n.gdp <= n.treasury * 0.5).sort((x, y) => ((y.fx.happy ?? 0) + (y.fx.appr ?? 0) * 2) / (y.cost + y.init / 4 + 1e-4) - ((x.fx.happy ?? 0) + (x.fx.appr ?? 0) * 2) / (x.cost + x.init / 4 + 1e-4))[0];
    if (p) out.push({ id: `pol:${p.id}`, lv: n.approval < 33 ? 3 : 2, t: `支持率が${n.approval.toFixed(0)}%${n.nextElect ? `（次の選挙まで${Math.max(0, n.nextElect - s.m)}か月。46%が勝敗の目安）` : ''}`, fix: `政策「${p.name}」を導入する`, cost: p.init * n.gdp, effect: `幸福 ${(p.fx.happy ?? 0) >= 0 ? '+' : ''}${p.fx.happy ?? 0}・支持 ${(p.fx.appr ?? 0) >= 0 ? '+' : ''}${p.fx.appr ?? 0}（効果が出るまで${p.lag}か月）・維持費 年にGDPの${(p.cost * 100).toFixed(2)}%`, go: 'domestic/policy' });
  }
  const dmg = avgDmg(s, n.id);
  if (dmg > 5 && !warsOf(s, n.id).some((w) => w.truce === null) && (n.built.house ?? 0) + n.build.filter((x) => x.id === 'house').length < BLD.house.max && BLD.house.cost * n.gdp <= n.treasury) out.push({ id: 'recon', lv: 2, t: `戦争・災害の被害が残っています（平均の被害 ${dmg.toFixed(0)}・避難 ${Math.round(n.displaced / 1e4)}万人）`, fix: '被害の大きい地域に住宅団地を建てる', cost: BLD.house.cost * n.gdp, effect: '復興と避難民の帰還が早まる', go: 'build' });
  if (n.unemp > 0.09 && POL.voc && n.pol.voc === undefined && POL.voc.init * n.gdp <= n.treasury) out.push({ id: 'pol:voc', lv: 2, t: `失業率が${(n.unemp * 100).toFixed(1)}%`, fix: `政策「${POL.voc.name}」を導入する`, cost: POL.voc.init * n.gdp, effect: `効果が出るまで${POL.voc.lag}か月`, go: 'domestic/policy' });
  return out.sort((x, y) => y.lv - x.lv).slice(0, 3);
}
void RESEARCH;
