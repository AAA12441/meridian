// 有権者の集団と、公約・実績による投票先の評価（v41）
// ・国ごとに8つの代表的な集団（所得・就業・居住の違い）を持つ。人口の重みは合計1（有権者数をかければ人数）。重複して数えない。
//   重みは1人あたりGDPの段階から作るゲーム内の推定で、世論調査の値ではない（画面では「推定」と表示）。
// ・評価＝（長期の支持は既存の Party.base が持つ）＋争点ごとの政策の適合×重要度×実現の見込み＋家計の実績の評価（政権の政党だけ、責任の割合で）
//   各項は範囲を制限し、係数 VT は調整できるゲームの値。特定の集団が必ず同じ党に投票することはない（ソフトマックスの確率）。
// ・参加するか（投票率）と、どこに投票するかを分ける。乱数を使わない（予測・表示用の計算が本番の乱数を消費しないように）。
import type { CountryView } from '../../wx/world/lite';
import { dist } from '../dims';
import type { Party, PCountry, PolState } from '../types';
import { POLICY_MAP, type Issue } from './catalog';
import type { AgState, Pledge } from './types';

export interface Group { k: string; name: string; pos: [number, number, number, number, number]; turn: number; sens: Partial<Record<Issue, number>> }
export const GROUPS: Group[] = [
  { k: 'low', name: '低所得・非正規の世帯', pos: [-0.8, 0, 0.2, 0, 0], turn: 0.5, sens: { price: 1.4, jobs: 1.2, housing: 1.1, tax: 0.5, welfare: 1.2, energy: 0.8 } },
  { k: 'mid', name: '中所得の会社員の世帯', pos: [0, 0, 0, 0, 0], turn: 0.62, sens: { price: 1, tax: 1.1, housing: 1, jobs: 0.9, growth: 0.8, welfare: 0.7 } },
  { k: 'high', name: '高所得・専門職', pos: [0.8, -0.3, -0.3, 0.3, 0], turn: 0.75, sens: { tax: 1.3, growth: 1.1, debt: 0.9, tech: 0.6 } },
  { k: 'old', name: '年金生活者', pos: [-0.2, 0.6, 0.2, 0, 0.3], turn: 0.78, sens: { price: 1.2, welfare: 1.5, security: 0.8, debt: 0.4 } },
  { k: 'self', name: '自営業・中小企業', pos: [0.6, 0.4, 0.2, -0.2, 0], turn: 0.65, sens: { tax: 1.2, growth: 1, price: 0.9, energy: 1, jobs: 0.5 } },
  { k: 'farm', name: '農林漁業', pos: [-0.2, 0.8, 0.6, -0.2, 0.2], turn: 0.7, sens: { price: 0.8, energy: 1.1, trade: 1.3 } },
  { k: 'pub', name: '公務・公共サービス', pos: [-0.6, -0.2, -0.2, 0.3, 0], turn: 0.7, sens: { welfare: 1.1, debt: 0.6, jobs: 0.6 } },
  { k: 'young', name: '若年・借家の世帯', pos: [-0.2, -0.7, -0.3, 0.6, -0.2], turn: 0.42, sens: { housing: 1.5, jobs: 1.2, price: 1, env: 0.7, tech: 0.4 } },
];

/** 係数（ゲームの値。調整できる） */
export const VT = { pledge: 0.22, retro: 0.05, broke: 0.12, cap: 0.55, turnSal: 0.12 };

/** 集団の人口の重み（合計1）。1人あたりGDPの段階で変える推定 */
export function weightsOf(v: CountryView | undefined): number[] {
  const pc = v?.gdpPc ?? 10000;
  const rich = pc > 30000 ? 1 : pc > 12000 ? 0.6 : pc > 4000 ? 0.3 : 0;
  const w = [
    0.2 - rich * 0.06, 0.22 + rich * 0.08, 0.06 + rich * 0.06, 0.12 + rich * 0.1,
    0.12 - rich * 0.02, 0.14 - rich * 0.12, 0.07 + rich * 0.02, 0.07 + rich * 0.0,
  ].map((x) => Math.max(0.01, x));
  const s = w.reduce((a, x) => a + x, 0);
  return w.map((x) => x / s);
}

/** 争点の重み（景気・物価・住宅・緊張から。0.3〜2.5） */
export function salienceOf(v: CountryView | undefined, tension: number, hh: number): Record<Issue, number> {
  const c = (x: number) => Math.max(0.3, Math.min(2.5, x));
  const infl = v?.infl ?? 2, un = v ? v.unemp - v.def.unemp : 0;
  const rec = v ? (v.phase === 'recession' || v.phase === 'depression' || v.phase === 'crisis') : false;
  return {
    price: c(0.8 + Math.max(0, infl - 2.5) * 0.25 + Math.max(0, -hh) * 0.05),
    tax: c(0.9), jobs: c(0.8 + Math.max(0, un) * 0.3 + (rec ? 0.5 : 0)), housing: c(0.8 + (v && v.gdpPc > 20000 ? 0.3 : 0)),
    welfare: c(0.9), growth: c(0.7 + (v ? Math.max(0, 1.5 - v.growth) * 0.2 : 0) + (rec ? 0.4 : 0)), energy: c(0.6 + Math.max(0, infl - 4) * 0.1),
    trade: c(0.5 + tension * 0.6), security: c(0.4 + tension * 1.6), debt: c(0.5 + (v ? Math.max(0, v.debt - 90) * 0.01 : 0)), tech: c(0.6), env: c(0.6),
  };
}

/** 財源の負担を受ける集団（−）：増税は高所得・自営業、歳出削減は公務・年金、国債は財政を気にする層 */
function burden(fund: Pledge['fund'], g: number): number {
  switch (fund) {
    case 'tax': return [0, -0.2, -0.6, -0.1, -0.4, -0.1, 0, -0.1][g];
    case 'cut': return [-0.2, -0.1, 0, -0.3, 0, -0.1, -0.6, -0.1][g];
    case 'bond': return [0, -0.05, -0.2, -0.05, -0.1, 0, 0, -0.15][g];
    case 'none': return [0, -0.1, -0.25, -0.05, -0.1, 0, 0, -0.1][g];
    default: return 0;
  }
}

/** 政党が政権に入る見込み（支持の順位と制度から。0〜1）。乱数なし */
export function govChance(st: PolState, pc: PCountry, id: string, list?: Party[]): number {
  const ps = list ?? Object.values(st.p).filter((p) => p.iso === pc.iso && p.alive).sort((a, b) => b.sup - a.sup);
  const i = ps.findIndex((p) => p.id === id);
  if (i < 0) return 0;
  const p = ps[i];
  const lead = ps[0]?.sup ?? 1;
  if (i === 0) return Math.min(0.95, 0.55 + (lead - (ps[1]?.sup ?? 0)) * 0.02);
  const gap = lead - p.sup;
  return Math.max(0.02, Math.min(0.8, (i === 1 ? 0.45 : 0.22) - gap * 0.012 + (pc.gov.parties.includes(id) ? 0.15 : 0)));
}

/** 1つの公約の集団ごとの評価（受益−負担）×重要度×実現の見込み */
export function pledgeScore(pl: Pledge, g: number, sal: Record<string, number>, chance: number): number {
  const def = POLICY_MAP[pl.pk];
  if (!def) return 0;
  const size = Math.min(1.5, pl.val / Math.max(1e-9, def.val[1]));
  const imp = (GROUPS[g].sens[def.issue] ?? 0.4) * (sal[def.issue] ?? 1);
  const feas = pl.cred * (0.35 + 0.65 * chance);
  return ((def.ben[g] ?? 0) * size + burden(pl.fund, g) * Math.min(1, Math.abs(pl.cost) * 2)) * imp * feas;
}

/** 政党ごとの「公約と実績」による支持の押し上げ（対数の加算。平均0・上限つき）と、集団ごとの内訳 */
export function partyShift(st: PolState, ag: AgState, pc: PCountry, ps: Party[], v: CountryView | undefined, cur?: Pledge[]): { sh: Record<string, number>; grp: number[][]; w: number[]; turn: number[] } {
  const c = ag.c[pc.iso];
  const w = weightsOf(v);
  const sal = c?.sal ?? {};
  const pls = cur ?? ag.pl.filter((x) => x.iso === pc.iso && x.e === c?.ek);
  const gov = new Set(pc.gov.parties);
  const govSeats = Math.max(1, pc.gov.parties.reduce((a, id) => a + (pc.ch[0]?.seats[id] ?? 0), 0));
  const grp: number[][] = ps.map(() => new Array(GROUPS.length).fill(0));
  const hh = c?.hh ?? 0;
  const sorted = [...ps].sort((a, b) => b.sup - a.sup);
  const anyGov = pc.gov.parties.length > 0;
  ps.forEach((p, i) => {
    const mine = pls.length ? pls.filter((x) => x.party === p.id) : [];
    if (!mine.length && !(anyGov && gov.has(p.id)) && !c?.evl?.[p.id]) return;
    const ch = mine.length ? govChance(st, pc, p.id, sorted) : 0;
    const resp = gov.has(p.id) ? (pc.gov.parties.length === 1 ? 1 : Math.max(0.25, (pc.ch[0]?.seats[p.id] ?? 0) / govSeats)) : 0;
    const ev = c?.evl?.[p.id];
    for (let g = 0; g < GROUPS.length; g++) {
      let s = 0;
      for (const x of mine) s += pledgeScore(x, g, sal, ch);
      s *= VT.pledge;
      // 家計の実績：政権の政党だけ（連立は責任の割合で）。物価・所得に敏感な集団ほど強く反応
      const sens = ((GROUPS[g].sens.price ?? 0.5) + (GROUPS[g].sens.jobs ?? 0.5)) / 2;
      s += hh * VT.retro * resp * sens;
      // 前回の公約の履行（約束を縮小・不履行にした分）
      if (ev) s -= Math.max(0, 1 - ev[0]) * VT.broke;
      grp[i][g] = s;
    }
  });
  // 投票率：争点が大きいほど上がる
  const salMax = Math.max(1, ...Object.values(sal));
  const turn = GROUPS.map((g) => Math.min(0.95, g.turn * (1 + (salMax - 1) * VT.turnSal)));
  const tw = w.map((x, g) => x * turn[g]);
  const T = tw.reduce((a, x) => a + x, 0) || 1;
  const raw = ps.map((_, i) => grp[i].reduce((a, s, g) => a + s * tw[g], 0) / T);
  const supT = ps.reduce((a, p) => a + p.sup, 0) || 1;
  const mean = ps.reduce((a, p, i) => a + raw[i] * p.sup, 0) / supT;
  const sh: Record<string, number> = {};
  ps.forEach((p, i) => { sh[p.id] = Math.round(Math.max(-VT.cap, Math.min(VT.cap, raw[i] - mean)) * 1000) / 1000; });
  return { sh, grp, w, turn };
}

/** 画面用：集団ごとの政党の予想の支持（理念の近さ＋基礎的な支持＋公約の評価のソフトマックス）。調査の値ではない */
export function groupLean(st: PolState, ag: AgState, pc: PCountry, ps: Party[], v: CountryView | undefined): { g: string; w: number; turn: number; top: [string, number][] }[] {
  const { grp, w, turn } = partyShift(st, ag, pc, ps, v);
  return GROUPS.map((G, g) => {
    const xs = ps.map((p, i) => Math.log(Math.max(0.2, p.sup)) - dist(p.p, G.pos) * 0.35 + grp[i][g]);
    const m = Math.max(...xs);
    const e = xs.map((x) => Math.exp(x - m));
    const t = e.reduce((a, x) => a + x, 0) || 1;
    const top = ps.map((p, i) => [p.id, Math.round(e[i] / t * 1000) / 10] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { g: G.name, w: Math.round(w[g] * 1000) / 10, turn: Math.round(turn[g] * 100), top };
  });
}

/** 予想の投票率（%）：集団の投票率の加重平均 */
export function turnoutOf(st: PolState, ag: AgState, pc: PCountry, v: CountryView | undefined): number {
  const w = weightsOf(v);
  const sal = ag.c[pc.iso]?.sal ?? {};
  const salMax = Math.max(1, ...Object.values(sal));
  return w.reduce((a, x, g) => a + x * Math.min(0.95, GROUPS[g].turn * (1 + (salMax - 1) * VT.turnSal)), 0) * 100;
}
