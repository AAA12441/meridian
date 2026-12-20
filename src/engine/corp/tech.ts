// 技術の時代（v40）：デジタル革新・AI革命・脱炭素・自動化・宇宙開発・次世代医療・核融合の7分野。
// ・国×分野ごとに 研究→実証→商用化→普及→成熟→陳腐化 の段階を持つ。年数だけで全世界を一斉に移さない。
// ・進み方は研究開発（国の技術力）・経済規模・政策（政府の政策）・人材（失業率の低さ）・電力（エネルギー価格）・提携（企業の採用）で決まる。
//   失敗・停滞・再挑戦が起き、先に商用化した国があれば他国は導入で速く進む。
// ・普及率は原価・必要な部品（業界の需要）・雇用・旧製品の需要・新規参入に効く。成熟後は更新投資と世代交代で続くが、成長率を永久に足さない
//   （業界の需要への効果は普及の「速さ」に比例し、普及しきると0に戻る）。
// ・世界経済への効果は翌日の受け皿へ（corpFx。上限つき）。乱数は s.corp.rs だけ。
import type { CorpSim } from './sim';
import { MONTH, YEAR, hash01, rnd } from './core';
import type { EvAcc } from '../wx/events';
import type { CountryId, IndustryId, WxState } from '../wx/types';
import { COUNTRY_MAP } from '../wx/countries';
import type { TechCell, TechId, TechEra, TechStage } from './types';
import { TECH_NAME, TECH_STAGE_NAME } from './types';
import { accAdd, nominalGdp } from '../wx/model';

export const TECHS: TechId[] = ['digital', 'ai', 'decarb', 'auto', 'space', 'med', 'fusion'];
/** 分野ごとの難しさ（年。基準の国で段階1つにかかる目安）・最初の段階・伸びる産業と縮む産業 */
export const TECH_DEF: Record<TechId, { yrs: number; start: TechStage; grow: IndustryId[]; shrink: IndustryId[]; fail: number }> = {
  digital: { yrs: 3, start: 3, grow: ['cloud', 'software', 'network', 'datacenter'], shrink: ['retail'], fail: 0.03 },
  ai: { yrs: 4, start: 2, grow: ['ai', 'chipdesign', 'datacenter', 'power'], shrink: ['software'], fail: 0.06 },
  decarb: { yrs: 6, start: 2, grow: ['renew', 'ev', 'nuclear', 'construction'], shrink: ['oilgas', 'auto'], fail: 0.05 },
  auto: { yrs: 5, start: 2, grow: ['robotics', 'semiequip', 'auto'], shrink: ['logistics', 'restaurant'], fail: 0.05 },
  space: { yrs: 8, start: 1, grow: ['space', 'defense', 'aero'], shrink: [], fail: 0.1 },
  med: { yrs: 7, start: 1, grow: ['biotech', 'pharma'], shrink: [], fail: 0.1 },
  fusion: { yrs: 14, start: 0, grow: ['nuclear', 'power', 'construction'], shrink: ['oilgas'], fail: 0.15 },
};
/** 普及率が業界の需要に与える効果（年率％の上乗せ。普及の速さに比例）と1日の上限 */
export const TECH_TUNE = { indK: 60, cap: 1.5, prodK: 0.00002 };

const cellOf = (sim: CorpSim, c: CountryId, t: TechId): TechCell => {
  const row = (sim.st.tech[c] ??= {});
  return (row[t] ??= initCell(sim, c, t));
};
function initCell(sim: CorpSim, c: CountryId, t: TechId): TechCell {
  const cs = sim.g.s.wx?.countries.find((x) => x.id === c);
  const tech = cs?.tech ?? 50;
  let st = TECH_DEF[t].start;
  if (tech < 45 && st > 0) st = (st - 1) as TechStage;
  if (tech > 80 && st < 3 && t !== 'fusion') st = (st + 1) as TechStage;
  return { st, pr: hash01(`${c}:${t}`) * 0.6, ad: st >= 3 ? 0.2 + (tech - 50) / 200 : st === 2 ? 0.05 : 0, stall: 0, d: sim.day };
}
export function eraOf(sim: CorpSim, t: TechId): TechEra {
  let e = sim.st.era.find((x) => x.id === t);
  if (!e) {
    e = { id: t, adopters: [], turns: [] };
    // ゲーム開始の時点ですでに商用化している分野は、技術力のいちばん高い商用化済みの国を発祥として記録する
    const w = sim.g.s.wx;
    let best: { c: CountryId; v: number } | null = null;
    for (const c of w?.countries ?? []) { const cell = sim.st.tech[c.id]?.[t]; if (cell && cell.st >= 2 && (!best || c.tech > best.v)) best = { c: c.id, v: c.tech }; }
    if (best) { e.origin = best.c; e.d = sim.st.start; e.turns.push({ d: sim.st.start, t: `ゲーム開始の時点で商用化済み（${COUNTRY_MAP[best.c]?.short ?? best.c}など）`, c: best.c }); }
    sim.st.era.push(e);
  }
  return e;
}

/** 普及率（その国・分野）。技術の画面・商品の需要（techFit）・地図で使う */
export function adoption(sim: CorpSim, c: CountryId, t: TechId): number { return sim.st.tech[c]?.[t]?.ad ?? 0; }

export function stepTech(sim: CorpSim, day: number) {
  if (day % MONTH !== 3) return;
  const st = sim.st, w = sim.g.s.wx;
  if (!w) return;
  const leaders = new Map<TechId, number>();
  for (const t of TECHS) { let m = 0; for (const c of w.countries) m = Math.max(m, cellOf(sim, c.id, t).st); leaders.set(t, m); }
  const fx: Record<string, number> = {};
  for (const c of w.countries) {
    const policy = c.policies.filter((p) => ['chips', 'green', 'subsidy'].includes(p.kind)).length;
    for (const t of TECHS) {
      const cell = cellOf(sim, c.id, t);
      const def = TECH_DEF[t];
      const prevAd = cell.ad;
      if (cell.st < 3) {
        // 研究〜商用化：進み方＝技術力×経済規模×政策×人材、先行国がいれば導入で速い
        const size = Math.min(1.5, Math.log10(Math.max(10, nominalGdp(c))) / 3);
        const talent = Math.max(0.6, 1.2 - (c.unemp ?? 5) / 20);
        const power = (() => { const o = w.comms.find((x) => x.id === 'crude'); return o ? Math.max(0.7, Math.min(1.2, 1.4 - o.price / o.base * 0.4)) : 1; })();
        const lead = (leaders.get(t) ?? 0) > cell.st + 1 ? 1.8 : 1;
        const corp = Math.min(1.3, 1 + eraOf(sim, t).adopters.filter((id) => st.ents.find((e) => e.id === id)?.cty === c.id).length * 0.05);
        // 研究の進み方には当たり外れがある（国×分野の計画の強さと、月ごとのばらつき）
        cell.k ??= 0.35 + rnd(st) * 1.65;
        const speed = (c.tech / 60) * size * talent * power * lead * corp * cell.k * (1 + policy * 0.15) / (def.yrs * 12) * (0.4 + rnd(st) * 1.2);
        if (rnd(st) < def.fail / 12) {
          // 失敗・停滞：進み具合が戻る
          cell.pr = Math.max(0, cell.pr - 0.25); cell.stall += MONTH;
          if (cell.st >= 1 && c.tech > 70 && cell.stall === MONTH) turn(sim, t, `${COUNTRY_MAP[c.id]?.short ?? c.id}の${TECH_NAME[t]}の実証が失敗、計画を見直し`, c.id);
        } else { cell.pr += speed; cell.stall = Math.max(0, cell.stall - MONTH); }
        if (cell.pr >= 1) {
          cell.pr = 0; cell.st = (cell.st + 1) as TechStage; cell.d = day;
          const era = eraOf(sim, t);
          if (cell.st === 2 && !era.origin) { era.origin = c.id; era.d = day; turn(sim, t, `${COUNTRY_MAP[c.id]?.short ?? c.id}で${TECH_NAME[t]}が初めて商用化`, c.id); sim.techNews(t, c.id, 2); }
          else if (cell.st >= 2 && c.tech > 65) sim.techNews(t, c.id, cell.st);
        }
        if (cell.st === 2) cell.ad = Math.min(0.15, cell.ad + 0.004 * (c.tech / 60));
      } else if (cell.st === 3) {
        // 普及：S字（ロジスティック）。普及率が高いほど伸びは鈍る
        cell.ad = Math.min(0.95, cell.ad + 0.35 / (def.yrs * 12) * cell.ad * (1 - cell.ad) * 4 * (c.tech / 60));
        if (cell.ad > 0.8) { cell.st = 4; cell.d = day; turn(sim, t, `${COUNTRY_MAP[c.id]?.short ?? c.id}で${TECH_NAME[t]}が成熟期に`, c.id); }
      } else if (cell.st === 4) {
        // 成熟：更新投資は続くが伸びは止まる。長く経つと次の技術に置き換わり陳腐化
        if ((day - cell.d) > def.yrs * YEAR * 4 && rnd(st) < 0.02) { cell.st = 5; cell.d = day; }
      } else if (cell.st === 5) {
        cell.ad = Math.max(0.3, cell.ad - 0.002);
      }
      // 業界の需要：普及の速さに比例（普及しきると効果は0。永久には足さない）
      const dAd = (cell.ad - prevAd) * 12;
      if (Math.abs(dAd) > 1e-6) {
        const k = c.id === 'mizuho' || nominalGdp(c) > 3000 ? 1 : 0.4;
        for (const i of def.grow) fx[`${c.id}|${i}`] = (fx[`${c.id}|${i}`] ?? 0) + dAd * TECH_TUNE.indK * k;
        for (const i of def.shrink) fx[`${c.id}|${i}`] = (fx[`${c.id}|${i}`] ?? 0) - dAd * TECH_TUNE.indK * 0.5 * k;
      }
    }
  }
  sim.techFx = fx;
  // 採用企業：普及期の国の、伸びる産業の会社（上位）を記録
  if (day % (MONTH * 6) === 3) for (const t of TECHS) {
    const era = eraOf(sim, t);
    for (const e of st.ents) {
      if (e.st !== 'active' || era.adopters.includes(e.id)) continue;
      if (!TECH_DEF[t].grow.includes(e.ind)) continue;
      if ((st.tech[e.cty]?.[t]?.st ?? 0) >= 2 && hash01(`ad:${e.id}:${t}`) < 0.3) { era.adopters.push(e.id); if (era.adopters.length > 40) era.adopters.shift(); }
    }
  }
}

function turn(sim: CorpSim, t: TechId, text: string, c?: CountryId) {
  const era = eraOf(sim, t);
  era.turns.unshift({ d: sim.day, t: text, ...(c ? { c } : {}) });
  if (era.turns.length > 30) era.turns.length = 30;
}

/** 世界経済の受け皿へ（前日までの月次の計算から。1日あたりに直し、上限つき） */
export function techFx(sim: CorpSim, acc: EvAcc, w: WxState) {
  const fx = sim.techFx;
  if (!fx) return;
  for (const [k, v] of Object.entries(fx)) {
    const [c, i] = k.split('|') as [CountryId, IndustryId];
    if (c !== 'mizuho' && !w.countries.some((x) => x.id === c)) continue;
    const add = Math.max(-TECH_TUNE.cap, Math.min(TECH_TUNE.cap, v)) / MONTH;
    acc.ind[i] = (acc.ind[i] ?? 0) + add / Math.max(1, w.countries.length) * 4;
    if (v > 0) accAdd(acc.prod, c, Math.min(TECH_TUNE.prodK, v * TECH_TUNE.prodK / 10));
  }
}

/** 技術の画面用 */
export function techView(sim: CorpSim) {
  const w = sim.g.s.wx;
  return TECHS.map((t) => {
    const rows = (w?.countries ?? []).map((c) => ({ c: c.id, cell: sim.st.tech[c.id]?.[t] })).filter((x) => x.cell).sort((a, b) => (b.cell!.st - a.cell!.st) || (b.cell!.ad - a.cell!.ad));
    return { id: t, nm: TECH_NAME[t], era: eraOf(sim, t), rows: rows.map((x) => ({ c: x.c, st: x.cell!.st, stNm: TECH_STAGE_NAME[x.cell!.st], ad: x.cell!.ad, pr: x.cell!.pr, stall: x.cell!.stall })) };
  });
}
