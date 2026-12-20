// 国の興亡・経済連合・通貨統合（v40）。
// ・四半期ごとに詳しい国を判定（台頭・安定・停滞・衰退・財政危機・回復）。理由は成長の傾向・債務・格付け・物価・失業・人口・技術の普及・為替から。
//   判定は記録と画面・アドバイザー・SNS の材料で、国の値そのものは書き換えない（効果は既存の経済の計算に任せる）。
// ・企業の海外進出（子会社・工場）は進出先の生産性へ小さく足す（年率の上限 NAT_TUNE.fdiCap）。
// ・経済連合：貿易の結びつきが強い国どうしが年に低い確率で結成し、域内関税を数年かけて下げる（需給ギャップへ小さく）。
//   通貨統合は協議→合意（物価・債務の差が小さいとき）→延期または統合。統合後は為替をそろえる（wx/world/unions.ts と同じ方法）。
//   既存のユーロ圏は最初からある連合として記録するだけ（二重にそろえない）。
// ・乱数は s.corp.rs だけ。
import type { CorpSim } from './sim';
import { MONTH, QUARTER, YEAR, rnd } from './core';
import type { EvAcc } from '../wx/events';
import type { CountryId, CountryState, WxState } from '../wx/types';
import { COUNTRY_MAP } from '../wx/countries';
import { accAdd, nominalGdp } from '../wx/model';
import { EURO_DETAILED } from '../wx/world/unions';
import type { NatState, NatTrend, Union } from './types';
import { NAT_TREND_NAME } from './types';
import { TECHS, adoption } from './tech';

export const NAT_TUNE = {
  /** 海外進出の生産性への寄与（年率％の上限） */
  fdiCap: 0.3,
  /** 経済連合の結成（年あたり・候補1組あたり）・通貨統合の協議を始める確率（年） */
  formP: 0.05, talkP: 0.12,
  /** 域内関税の引き下げが需給ギャップに与える効果（引き下げの速さ1あたり・年率％） */
  tariffK: 0.6,
  maxUnions: 6,
};

const short = (id: CountryId) => COUNTRY_MAP[id]?.short ?? id;

export function natOf(sim: CorpSim, c: CountryId): NatState {
  return (sim.st.nat[c] ??= { tr: 'stable', sc: 0, why: [], log: [], d: sim.day, fdi: 0 });
}

function judge(sim: CorpSim, c: CountryState, prev: NatTrend): { tr: NatTrend; sc: number; why: string[] } {
  const why: { t: string; v: number }[] = [];
  const h = c.hist.slice(-8);
  const g = h.length ? h.reduce((a, p) => a + p.g, 0) / h.length : c.growth;
  const rel = g - c.pot;
  if (g > 4) why.push({ t: `高い成長が続いている（年${g.toFixed(1)}%）`, v: 2 });
  else if (g > 2.5) why.push({ t: `成長が堅調（年${g.toFixed(1)}%）`, v: 1 });
  else if (g < 0) why.push({ t: `マイナス成長が続いている（年${g.toFixed(1)}%）`, v: -2 });
  else if (g < 0.8) why.push({ t: `成長が鈍い（年${g.toFixed(1)}%）`, v: -1 });
  if (rel > 1) why.push({ t: '潜在成長率を上回っている', v: 0.5 });
  if (c.debt > 200) why.push({ t: `政府債務が重い（GDP比${Math.round(c.debt)}%）`, v: -1.5 });
  else if (c.debt > 120) why.push({ t: `政府債務が多い（GDP比${Math.round(c.debt)}%）`, v: -0.5 });
  if (c.rating >= 7) why.push({ t: '国債の格付けが投機的水準', v: -2.5 });
  else if (c.rating >= 5) why.push({ t: '格付けが低め', v: -0.5 });
  if (c.infl > 15) why.push({ t: `高インフレ（${c.infl.toFixed(1)}%）`, v: -2 });
  else if (c.infl > 7) why.push({ t: `物価上昇が高い（${c.infl.toFixed(1)}%）`, v: -0.7 });
  if (c.unemp > 12) why.push({ t: `失業率が高い（${c.unemp.toFixed(1)}%）`, v: -1 });
  if (c.popG > 1.2) why.push({ t: '人口が伸びている', v: 0.6 });
  else if (c.popG < -0.4) why.push({ t: '人口が減っている', v: -0.6 });
  const ad = TECHS.reduce((a, t) => a + adoption(sim, c.id, t), 0) / TECHS.length;
  if (ad > 0.45) why.push({ t: '新しい技術の普及が進んでいる', v: 0.7 });
  if (c.stress > 0.6) why.push({ t: '金融市場の緊張が強い', v: -1 });
  const old = h[0];
  if (old && old.fx > 0) {
    const fxc = c.fx / old.fx - 1;
    if (fxc < -0.3) why.push({ t: '通貨が大きく下落した', v: -1 });
  }
  const sc = why.reduce((a, x) => a + x.v, 0);
  const crisis = c.rating >= 8 || (c.debt > 180 && c.stress > 0.55) || c.infl > 30;
  let tr: NatTrend;
  if (crisis) tr = 'crisis';
  else if ((prev === 'crisis' || prev === 'decline') && sc > 0 && g > 1) tr = 'recover';
  else if (sc >= 2.5) tr = 'rise';
  else if (sc <= -3) tr = 'decline';
  else if (sc <= -1.2) tr = 'stagnant';
  else if (prev === 'recover' && sc > -1) tr = sc > 1 ? 'stable' : 'recover';
  else tr = 'stable';
  why.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  return { tr, sc, why: why.slice(0, 4).map((x) => x.t) };
}

export function stepNations(sim: CorpSim, day: number) {
  const w = sim.g.s.wx;
  if (!w) return;
  const st = sim.st;
  if (!st.unions.length) seedUnions(sim, w);
  if (day % QUARTER === 13) {
    for (const c of w.countries) {
      const n = natOf(sim, c.id);
      const r = judge(sim, c, n.tr);
      if (r.tr !== n.tr) {
        const t = `${NAT_TREND_NAME[n.tr]}→${NAT_TREND_NAME[r.tr]}：${r.why[0] ?? '指標の変化'}`;
        n.log.unshift({ d: day, t }); if (n.log.length > 24) n.log.length = 24;
        if ((r.tr === 'crisis' || r.tr === 'rise' || r.tr === 'decline') && nominalGdp(c) > 200) sim.natNews(c.id, r.tr, r.why);
      }
      n.tr = r.tr; n.sc = r.sc; n.why = r.why; n.d = day;
    }
    // 海外進出の寄与：その国に置かれた外国の法人の売上（GDP比）
    const fdi: Partial<Record<CountryId, number>> = {};
    for (const e of st.ents) {
      if (e.st !== 'active') continue;
      const root = sim.rootEnt(e);
      if (!root || root.cty === e.cty) continue;
      fdi[e.cty] = (fdi[e.cty] ?? 0) + sim.revOf(e);
    }
    for (const c of w.countries) {
      const n = natOf(sim, c.id);
      const g = Math.max(1, nominalGdp(c)) * 1e12;
      n.fdi = Math.min(NAT_TUNE.fdiCap, ((fdi[c.id] ?? 0) / g) * 30);
    }
  }
  if (day % YEAR === 41) unionsYear(sim, w, day);
  if (day % MONTH === 17) for (const u of st.unions) if (u.tariff < 1) u.tariff = Math.min(1, u.tariff + 0.02);
}

function seedUnions(sim: CorpSim, w: WxState) {
  const eu = EURO_DETAILED.filter((id) => w.countries.some((c) => c.id === id));
  sim.st.unions.push({ id: 'U1', nm: 'ユーロ圏', mem: eu, tariff: 1, cur: 'done', log: [{ d: sim.day, t: '既存の通貨同盟（ゲーム開始時）' }] });
}

function inUnion(sim: CorpSim, c: CountryId) { return sim.st.unions.some((u) => u.mem.includes(c)); }

function unionsYear(sim: CorpSim, w: WxState, day: number) {
  const st = sim.st;
  // 結成：貿易の相手の上位と、どちらも連合に入っていない・格付けが投機的でない組
  if (st.unions.length < NAT_TUNE.maxUnions) {
    for (const c of w.countries) {
      if (inUnion(sim, c.id) || c.rating >= 7) continue;
      // 同じ地域（bloc）の貿易相手だけ
      const bloc = COUNTRY_MAP[c.id]?.bloc;
      const p = c.partners.find((x) => !inUnion(sim, x.id) && COUNTRY_MAP[x.id]?.bloc === bloc && w.countries.some((y) => y.id === x.id && y.rating < 7) && x.id !== c.id);
      if (!p) continue;
      if (rnd(st) >= NAT_TUNE.formP) continue;
      const mem = [c.id, p.id];
      const third = w.countries.find((y) => !mem.includes(y.id) && !inUnion(sim, y.id) && COUNTRY_MAP[y.id]?.bloc === bloc && y.rating < 6 && y.partners.slice(0, 3).some((q) => mem.includes(q.id)));
      if (third) mem.push(third.id);
      const u: Union = { id: `U${st.unions.length + 1}`, nm: `${mem.map(short).join('・')}経済連携`, mem, tariff: 0.2, cur: 'none', log: [{ d: day, t: '経済連合を結成（域内関税を段階的に撤廃）' }] };
      st.unions.push(u);
      sim.unionNews(u, '結成');
      break;
    }
  }
  for (const u of st.unions) {
    if (u.cur === 'done') continue;
    const cs = u.mem.map((id) => w.countries.find((c) => c.id === id)).filter((c): c is CountryState => !!c);
    if (cs.length < 2) continue;
    const spreadInf = Math.max(...cs.map((c) => c.infl)) - Math.min(...cs.map((c) => c.infl));
    const spreadDebt = Math.max(...cs.map((c) => c.debt)) - Math.min(...cs.map((c) => c.debt));
    const ok = spreadInf < 3 && spreadDebt < 60 && cs.every((c) => c.rating < 6);
    if (u.cur === 'none' && u.tariff >= 0.8 && rnd(st) < NAT_TUNE.talkP) { u.cur = 'talks'; u.log.unshift({ d: day, t: '通貨統合の協議を開始' }); sim.unionNews(u, '協議'); }
    else if (u.cur === 'talks' || u.cur === 'delayed') {
      if (ok && rnd(st) < 0.5) { u.cur = 'agreed'; u.curDay = day + YEAR * 2; u.log.unshift({ d: day, t: `通貨統合に合意（${Math.floor(u.curDay / YEAR) + 1}年目に統合予定）` }); sim.unionNews(u, '合意'); }
      else if (!ok && u.cur === 'talks') { u.cur = 'delayed'; u.log.unshift({ d: day, t: `物価・財政の差が大きく延期（物価の差${spreadInf.toFixed(1)}ポイント）` }); sim.unionNews(u, '延期'); }
    } else if (u.cur === 'agreed' && u.curDay !== undefined && day >= u.curDay) {
      if (ok || rnd(st) < 0.5) { u.cur = 'done'; u.log.unshift({ d: day, t: '共通通貨に移行（為替を加重平均にそろえた）' }); sim.unionNews(u, '統合'); }
      else { u.cur = 'delayed'; u.curDay = undefined; u.log.unshift({ d: day, t: '統合直前に延期（条件を満たさず）' }); sim.unionNews(u, '延期'); }
    }
  }
}

/** 通貨統合を終えた（既存のユーロ圏以外の）連合の加盟国。世界経済の為替の連動に使う */
export function currencyGroups(sim: CorpSim): CountryId[][] {
  return sim.st.unions.filter((u) => u.cur === 'done' && u.id !== 'U1' && u.mem.length > 1).map((u) => u.mem);
}

/** 世界経済の受け皿へ：海外進出の生産性・域内関税の引き下げ */
export function natFx(sim: CorpSim, acc: EvAcc, w: WxState) {
  for (const c of w.countries) {
    const n = sim.st.nat[c.id];
    if (n?.fdi) accAdd(acc.prod, c.id, n.fdi / 100 / YEAR);
  }
  for (const u of sim.st.unions) {
    if (u.id === 'U1' || u.tariff >= 1) continue;
    for (const id of u.mem) accAdd(acc.gapV, id, NAT_TUNE.tariffK * 0.02 * 12 / YEAR / 10);
  }
}

export function natView(sim: CorpSim) {
  const w = sim.g.s.wx;
  return (w?.countries ?? []).map((c) => ({ c: c.id, ...natOf(sim, c.id) }));
}
