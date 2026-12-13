// ベンチャー投資の分析（画面・アドバイザー用）。乱数を使わず、状態を変えない。
// ・使うのはプレイヤーが知りうる情報だけ：公表された評価額・調達の記録・売上の推移・出来事・知名度・業界と国の環境、
//   それにプレイヤーが調査で得た推定値。内部の能力（調査していない項目）・成長の潜在値・現金の残高・将来の結果は使わない
import type { Game } from '../game';
import { IPO_MIN, MONTH, SEC, STAGES, UNICORN, YEAR } from './data';
import type { Stage, Venture, VSec } from './types';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const RISK_NAME = ['', 'やや低い', '中程度', 'やや高い', '高い', '非常に高い'];

export interface VScore {
  /** 注目度（0〜100）。公開情報と調査の結果からの総合 */
  score: number;
  /** リスク（1〜5） */
  risk: 1 | 2 | 3 | 4 | 5;
  good: string[];
  bad: string[];
  /** 調査の推定値を使ったか */
  researched: boolean;
}

/** 直近の評価額の伸び（年率。調達の記録から） */
export function valGrowth(v: Venture): number | null {
  const rs = v.rounds;
  if (rs.length < 2) return null;
  const a = rs[Math.max(0, rs.length - 3)], b = rs[rs.length - 1];
  const yrs = (b.d - a.d) / YEAR;
  if (yrs < 0.3) return null;
  return Math.pow((b.pre + b.amt) / Math.max(1, a.pre + a.amt), 1 / yrs) - 1;
}

export function scoreVenture(g: Game, v: Venture): VScore {
  const vc = g.vc;
  const good: string[] = [], bad: string[] = [];
  let s = 50;
  const cl = vc.climate();
  const heat = cl.heat[v.sec] ?? 0;
  if (heat > 0.25) { s += 6; good.push(`${SEC[v.sec].short}の業界に勢いがある`); }
  if (heat < -0.25) { s -= 6; bad.push(`${SEC[v.sec].short}の業界は低迷している`); }
  const vg = valGrowth(v);
  if (vg !== null) {
    if (vg > 0.8) { s += 10; good.push(`評価額が年${Math.round(vg * 100)}%のペースで上がっている`); }
    else if (vg < 0) { s -= 10; bad.push('前回より低い評価額で調達した'); }
  }
  const rg = vc.revGrowth(v);
  if (rg !== null && v.st >= SEC[v.sec].revFrom) {
    if (rg > 0.6) { s += 8; good.push(`売上が1年で${Math.round(rg * 100)}%伸びている`); }
    else if (rg < 0) { s -= 8; bad.push('売上が減っている'); }
  }
  if (v.a.fame >= 60) { s += 4; good.push('知名度が高い（人材と顧客を集めやすい）'); }
  const last = v.rounds[v.rounds.length - 1];
  if (last?.kind === 'down') { s -= 8; bad.push('直近の調達は評価額を下げた'); }
  const recent = v.ev.filter((e) => e.d > g.day - YEAR / 2);
  const pos = recent.filter((e) => e.tone === 'pos' && e.k !== 'round' && e.k !== 'ipoplan').length, neg = recent.filter((e) => e.tone === 'neg').length;
  if (pos) { s += Math.min(10, pos * 4); good.push(`最近の良い出来事 ${pos}件（${recent.filter((e) => e.tone === 'pos' && e.k !== 'round')[0]?.t ?? ''}）`); }
  if (neg) { s -= Math.min(14, neg * 5); bad.push(`最近の悪い出来事 ${neg}件（${recent.filter((e) => e.tone === 'neg')[0]?.t ?? ''}）`); }
  if (v.fail > 0) { s -= 8; bad.push(`資金調達の失敗 ${v.fail}回`); }
  if (v.scandal) { s -= 30; bad.push('会計不正が発覚している'); }
  const rw = vc.runwayEst(v);
  if (rw !== null && rw <= 3 && !v.r) { s -= 6; bad.push(`資金が尽きるまで推定あと${rw}か月`); }
  const ctry = cl.val; void ctry;
  // 調査の結果（推定値）
  const res = vc.research(v.id);
  const est = res?.est ?? {};
  const keys = ['tech', 'ceo', 'mkt', 'moat', 'monet'] as const;
  const known = keys.filter((k) => est[k] !== undefined);
  if (known.length) {
    const avg = known.reduce((a, k) => a + (est[k] ?? 50), 0) / known.length;
    s += (avg - 50) * 0.5;
    for (const k of known) { const x = est[k]!; if (x >= 70) good.push(`${vc.attrName(k)}が高い（推定${x}）`); else if (x <= 30) bad.push(`${vc.attrName(k)}が低い（推定${x}）`); }
    if (est.fraud !== undefined && est.fraud >= 60) { s -= 15; bad.push(`不正・破綻のリスクが高い（推定${est.fraud}）`); }
  }
  for (const f of res?.flags ?? []) { if (/不審|合わない|苦しい|入れ替わり|参入障壁/.test(f)) { s -= 6; bad.push(`調査：${f}`); } else { s += 5; good.push(`調査：${f}`); } }
  const base = [5, 5, 4, 3, 2, 2][v.st];
  let risk = base + (v.fail ? 1 : 0) + (v.scandal ? 2 : 0) + (last?.kind === 'down' ? 1 : 0) - (s >= 70 && v.st >= 2 ? 1 : 0) + ((res?.flags ?? []).some((f) => /不審|合わない/.test(f)) ? 1 : 0);
  risk = clamp(risk, 1, 5);
  return { score: Math.round(clamp(s, 0, 100)), risk: risk as VScore['risk'], good, bad, researched: known.length > 0 };
}

/** 評価額の妥当性：同じ段階・同じ業種の会社と、売上に対する評価額の倍率で比べる */
export function valuationCheck(g: Game, v: Venture): { verdict: '割安' | '妥当' | '割高' | '判断できない'; ps: number | null; peerPs: number | null; peerMed: number | null; why: string } {
  const val = v.r ? v.r.pre : v.mark;
  const peers = g.vc.active().filter((x) => x.id !== v.id && x.st === v.st);
  const med = (xs: number[]) => { if (!xs.length) return null; const a = [...xs].sort((p, q) => p - q); return a[Math.floor(a.length / 2)]; };
  const peerMed = med(peers.map((x) => x.mark));
  const sp = peers.filter((x) => x.sec === v.sec && x.rev > 0);
  const peerPs = med((sp.length >= 3 ? sp : peers.filter((x) => x.rev > 0)).map((x) => x.mark / x.rev));
  const ps = v.rev > 0 ? val / v.rev : null;
  if (ps === null || peerPs === null) {
    if (peerMed === null) return { verdict: '判断できない', ps, peerPs, peerMed, why: '比べられる会社が少なく、売上もまだありません' };
    const k = val / peerMed;
    return { verdict: k > 1.8 ? '割高' : k < 0.6 ? '割安' : '妥当', ps, peerPs, peerMed, why: `売上がまだないため、同じ段階の会社の評価額（中央値 ${Math.round(peerMed / 1e8 * 10) / 10}億円）と比べました` };
  }
  const k = ps / peerPs;
  return { verdict: k > 1.6 ? '割高' : k < 0.65 ? '割安' : '妥当', ps, peerPs, peerMed, why: `売上の${ps.toFixed(1)}倍（同業の中央値は${peerPs.toFixed(1)}倍）` };
}

export interface PfReview {
  n: number; cost: number; value: number; pend: number; tvpi: number;
  realized: number; realizedCost: number;
  byStage: { st: Stage; value: number }[];
  bySec: { sec: VSec; value: number }[];
  share: number;
  warn: string[];
  tips: string[];
}
/** 投資ポートフォリオの分析（個人の保有） */
export function portfolioReview(g: Game): PfReview {
  const vc = g.vc;
  const ps = vc.positions('me');
  let cost = 0, value = 0;
  const bySt = new Map<Stage, number>(), bySec = new Map<VSec, number>();
  for (const p of ps) {
    const v = vc.co(p.vid); if (!v) continue;
    const val = vc.posValue(p);
    cost += p.cost; value += val;
    bySt.set(v.st, (bySt.get(v.st) ?? 0) + val);
    bySec.set(v.sec, (bySec.get(v.sec) ?? 0) + val);
  }
  const mine = vc.st.log.filter((x) => x.own === 'me');
  const realized = mine.reduce((a, x) => a + x.got, 0), realizedCost = mine.reduce((a, x) => a + x.cost, 0);
  const pend = vc.pending('me');
  const net = Math.max(1, g.totalAssets());
  const share = (value + pend) / net;
  const warn: string[] = [], tips: string[] = [];
  if (share > 0.3) warn.push(`未上場株が純資産の${Math.round(share * 100)}%を占めています。自由に売れない資産が多すぎると、急な出費に対応できません`);
  else if (share > 0.15) warn.push(`未上場株が純資産の${Math.round(share * 100)}%です。ベンチャー投資は資産の1〜2割までにするのが一般的な目安です`);
  if (ps.length > 0 && ps.length < 5) tips.push(`投資先が${ps.length}社だけです。ベンチャー投資は多くの会社が失敗するため、10社以上に分けると結果が安定します`);
  const top = [...ps].sort((a, b) => vc.posValue(b) - vc.posValue(a))[0];
  if (top && value > 0 && vc.posValue(top) / value > 0.5 && ps.length >= 2) warn.push(`${vc.co(top.vid)?.n}が未上場株の${Math.round(vc.posValue(top) / value * 100)}%を占めています（1社への集中）`);
  const early = (bySt.get(0) ?? 0) + (bySt.get(1) ?? 0);
  if (value > 0 && early / value > 0.7) tips.push('創業期（プレシード・シード）の会社が多めです。成功したときの倍率は大きい一方、失敗の確率も高くなります');
  const late = (bySt.get(4) ?? 0) + (bySt.get(5) ?? 0);
  if (value > 0 && late / value > 0.6) tips.push('上場が近い段階の会社が多めです。失敗しにくい一方、倍率は小さくなりがちです');
  const secs = [...bySec.entries()].sort((a, b) => b[1] - a[1]);
  if (secs.length && value > 0 && secs[0][1] / value > 0.6 && ps.length >= 3) warn.push(`${SEC[secs[0][0]].name}に${Math.round(secs[0][1] / value * 100)}%が集中しています。業界の不況で一緒に下がるおそれがあります`);
  return {
    n: ps.length, cost, value, pend, tvpi: cost > 0 ? value / cost : 0, realized, realizedCost,
    byStage: [...bySt.entries()].map(([st, value]) => ({ st, value })).sort((a, b) => a.st - b.st),
    bySec: secs.map(([sec, value]) => ({ sec, value })), share, warn, tips,
  };
}

/** 上場の候補（公開情報：段階・評価額・上場の告知） */
export function ipoCandidates(g: Game): Venture[] {
  return g.vc.active().filter((v) => v.ipoDay !== undefined || (v.st >= 3 && v.mark >= IPO_MIN * 0.8 && !v.scandal && v.fail === 0))
    .sort((a, b) => (a.ipoDay ?? 1e9) - (b.ipoDay ?? 1e9) || b.mark - a.mark);
}

/** 投資候補のランキング（募集中の会社を注目度順） */
export function rankDeals(g: Game, n = 10): { v: Venture; s: VScore }[] {
  return g.vc.openRounds().map((v) => ({ v, s: scoreVenture(g, v) })).sort((a, b) => b.s.score - a.s.score || a.s.risk - b.s.risk).slice(0, n);
}

/** 注目企業のランキング（種類別） */
export type RankKind = 'hot' | 'value' | 'growth' | 'fame' | 'raised';
export function rankVentures(g: Game, kind: RankKind, n = 30): Venture[] {
  const vs = g.vc.active();
  const key = (v: Venture): number => {
    if (kind === 'hot') return scoreVenture(g, v).score + v.st;
    if (kind === 'value') return v.mark;
    if (kind === 'growth') return valGrowth(v) ?? -1;
    if (kind === 'fame') return v.a.fame;
    return v.raised;
  };
  return [...vs].sort((a, b) => key(b) - key(a)).slice(0, n);
}

/** 倒産リスクの警告（保有中で、公開情報から危険が見えるもの） */
export function riskAlerts(g: Game): { v: Venture; why: string }[] {
  const out: { v: Venture; why: string }[] = [];
  for (const p of g.vc.positions('me')) {
    const v = g.vc.co(p.vid); if (!v || v.status !== 'active') continue;
    const rw = g.vc.runwayEst(v);
    if (v.scandal) out.push({ v, why: '会計不正が発覚。資金調達が難しく、破綻のおそれが高い' });
    else if (v.fail >= 1 && (rw ?? 99) <= 4) out.push({ v, why: `資金調達に失敗し、推定あと${rw ?? 0}か月で資金が尽きる` });
    else if ((rw ?? 99) <= 2 && !v.r) out.push({ v, why: `推定あと${rw}か月で資金が尽きる。次の調達がうまくいくかが重要` });
  }
  return out;
}

/** 追加出資の提案（保有中で募集中の会社） */
export function followOns(g: Game): { v: Venture; s: VScore; prorata: number; left: number }[] {
  const out: { v: Venture; s: VScore; prorata: number; left: number }[] = [];
  for (const v of g.vc.openRounds()) {
    if (!g.vc.posOf(v.id, 'me')) continue;
    const a = g.vc.allocation(v, 'me');
    out.push({ v, s: scoreVenture(g, v), prorata: a.prorata, left: a.left });
  }
  return out.sort((a, b) => b.s.score - a.s.score);
}

export const stageRisk = (st: Stage) => STAGES[st].note;
export const isUnicorn = (v: Venture) => v.mark >= UNICORN;
export const monthsLeft = (v: Venture, day: number) => (v.r ? Math.max(0, Math.ceil((v.r.close - day))) : 0);
export const MONTH_DAYS = MONTH;
