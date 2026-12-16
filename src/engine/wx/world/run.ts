import { geoReplaces } from '../geopolitics/replaced';
// 国・地域の出来事と国際組織の出来事の発生（v18）。乱数は追加国のもの（s.wx.lite.rs）だけを使う。
// ・追加の国：出来事の効果は lite.ts の effects() が期間中ずっと効かせる。
// ・詳細22か国（国ごとの特徴的な出来事・組織の決定）：効果は詳細の世界の日々の受け皿（acc）に上限つきで足す。
// ・資源の需給への影響は、詳細の世界の資源（受け皿）と追加の4品目の両方に届く。
// ・連鎖は「出来事 → 価格・景気 → 他国の景気・為替」で起き、出来事が出来事を直接呼ぶことはないので無限に続かない。
import { SeededRng } from '../../rng';
import type { CountryId, WxState } from '../types';
import type { EvAcc } from '../events';
import { accAdd } from '../model';
import { YEAR, MONTH } from '../model';
import { LITE_TEMPLATES, LITE_TPL_MAP, type EvState, type LiteTpl } from './events';
import { type LiteEv, type LiteState, type CountryView, type ExtraComm } from './lite';
import { WORLD, WORLD_MAP, detailOf } from './registry';
import { ORGS, WTO_NON, IMF_NON } from './orgs';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 1日に新しく起きる出来事の平均件数（追加国。詳細国の特徴的な出来事は別枠） */
export const LITE_RATE = 0.45;
export const SPECIAL_RATE = 0.05;

export interface RunHost {
  news(n: { title: string; body: string; tone: 'pos' | 'neg' | 'neu'; imp: 1 | 2 | 3; iso: string; detail?: CountryId; org?: string }): void;
}

/** 組織の加盟国（基準時点から、ゲーム内の新規加盟・脱退を反映） */
export function orgMembers(L: LiteState | undefined, id: string): string[] {
  const o = ORGS.find((x) => x.id === id);
  if (!o) return [];
  if (L?.orgs[id]) return L.orgs[id];
  if (id === 'wto') return WORLD.filter((d) => !WTO_NON.includes(d.iso)).map((d) => d.iso);
  if (id === 'imf') return WORLD.filter((d) => !IMF_NON.includes(d.iso)).map((d) => d.iso);
  return o.members;
}

function stateOf(v: CountryView): EvState {
  return { g: v.growth, infl: v.infl, u: v.unemp, debt: v.debt, rating: v.rating, stab: v.stab, tech: v.tech, infra: v.infra, pc: v.gdpPc, pop: v.pop, phase: v.phase, tour: v.tour };
}

function fill(s: string, v: CountryView) { return s.replace(/\{c\}/g, v.def.name); }

function start(L: LiteState, t: LiteTpl, v: CountryView, day: number, host: RunHost, org?: string): LiteEv {
  const e: LiteEv = { id: L.nextEv++, tpl: t.id, iso: v.iso, d: day, until: day + t.days, title: fill(t.title, v), body: fill(t.body, v), tone: t.tone, fx: t.fx, imp: t.imp ?? (v.gdpUsd > 1500 ? 2 : 1), org };
  L.ev.push(e);
  L.cool[`${t.id}:${v.iso}`] = day + YEAR * 2;
  L.cool[t.id] = day + 15;
  if (t.devalue && !v.detail) { const c = L.c.find((x) => x.iso === v.iso); if (c) c.dv = (c.dv ?? 1) * t.devalue; }
  // 画面のニュースへ：重要なもの・経済規模の大きい国だけ（小さい国の日常の出来事は国の画面の記録に残す）
  if (e.imp >= 2 || v.gdpUsd > 300 || v.detail) host.news({ title: e.title, body: e.body, tone: e.tone, imp: e.imp, iso: v.iso, detail: v.detail, org });
  return e;
}

/** 1日分の出来事（発生と、詳細国・資源への効果） */
export function runLiteEvents(w: WxState, L: LiteState, views: CountryView[], day: number, acc: EvAcc, host: RunHost, extraDemand: Partial<Record<ExtraComm, number>>) {
  const r = new SeededRng(L.rs);
  const byIso: Record<string, CountryView> = Object.fromEntries(views.map((v) => [v.iso, v]));
  // ---- 発生中の出来事の効果（詳細国・資源）
  for (const e of L.ev) {
    if (e.until < day) continue;
    const t = LITE_TPL_MAP[e.tpl] ?? ORG_TPL[e.tpl];
    const det = detailOf(e.iso);
    if (det) {
      const f = e.fx;
      if (f.g) accAdd(acc.gapV, det, clamp(f.g * 0.003, -0.01, 0.01));
      if (f.inf) accAdd(acc.infl, det, clamp(f.inf * 0.0002, -0.002, 0.002));
      if (f.stk) accAdd(acc.stk, det, clamp(f.stk * 0.0002, -0.002, 0.002));
      if (f.fx) accAdd(acc.fx, det, clamp(f.fx * 0.0001, -0.0015, 0.0015));
      if (f.tour) accAdd(acc.tourism, det, clamp(f.tour * 0.0025, -0.1, 0.1));
    }
    if (t && 'com' in t && t.com) {
      for (const [k, val] of Object.entries(t.com.s ?? {})) {
        if (k === 'nickel' || k === 'cobalt' || k === 'soy' || k === 'corn') extraDemand[k] = (extraDemand[k] ?? 0) - (val as number) * 0.02;
        else acc.comSupply[k as keyof typeof acc.comSupply] = clamp((acc.comSupply[k as keyof typeof acc.comSupply] ?? 0) + (val as number), -12, 12);
      }
      for (const [k, val] of Object.entries(t.com.d ?? {})) {
        if (k === 'nickel' || k === 'cobalt' || k === 'soy' || k === 'corn') extraDemand[k] = (extraDemand[k] ?? 0) + (val as number) * 0.02;
        else acc.comDemand[k as keyof typeof acc.comDemand] = clamp((acc.comDemand[k as keyof typeof acc.comDemand] ?? 0) + (val as number), -12, 12);
      }
    }
  }
  if (w.quiet) { L.rs = r.s; return; }
  // ---- 追加国の出来事：経済規模の0.35乗で国を選ぶ（小さな国にも起きる）
  const n = Math.floor(LITE_RATE + r.next());
  const lite = views.filter((v) => !v.detail);
  const tot = lite.reduce((a, v) => a + Math.pow(Math.max(0.05, v.gdpUsd), 0.35), 0);
  for (let i = 0; i < n; i++) {
    let x = r.next() * tot, v = lite[0];
    for (const c of lite) { x -= Math.pow(Math.max(0.05, c.gdpUsd), 0.35); if (x <= 0) { v = c; break; } }
    const s = stateOf(v);
    const cands = LITE_TEMPLATES.filter((t) => !t.only && (L.cool[t.id] ?? 0) < day && (L.cool[`${t.id}:${v.iso}`] ?? 0) < day).map((t) => ({ t, w: geoReplaces(t.id) ? 0 : t.w(v.def, s) })).filter((c) => c.w > 0);
    const sum = cands.reduce((a, c) => a + c.w, 0);
    if (!sum) continue;
    let y = r.next() * sum;
    for (const c of cands) { y -= c.w; if (y <= 0) { start(L, c.t, v, day, host); break; } }
  }
  // ---- 国ごとの特徴的な出来事（詳細22か国を含む）
  if (r.next() < SPECIAL_RATE) {
    const sp = LITE_TEMPLATES.filter((t) => t.only && (L.cool[t.id] ?? 0) < day);
    const pick = sp[Math.floor(r.next() * sp.length)];
    if (pick) {
      const iso = pick.only![Math.floor(r.next() * pick.only!.length)];
      const v = byIso[iso];
      if (v && (L.cool[`${pick.id}:${iso}`] ?? 0) < day) start(L, pick, v, day, host);
    }
  }
  // ---- 国際組織（月に1回の判定）
  if (day % MONTH === 7) orgEvents(L, byIso, day, r, host, w.tension);
  L.rs = r.s;
}

// ===================== 国際組織の出来事 =====================
const ORG_TPL: Record<string, LiteTpl> = {};
const OT = (id: string, name: string, title: string, body: string, fx: LiteTpl['fx'], days: number, tone: LiteTpl['tone'], com?: LiteTpl['com']) => { ORG_TPL[id] = { id, name, cat: 'trade', w: () => 0, fx, days, tone, title, body, com }; return ORG_TPL[id]; };
OT('o_fta', '自由貿易協定の発効', '{o}の加盟国で関税の引き下げが発効', '加盟国どうしの関税がさらに下がり、域内の貿易が増える見込みです。', { exp: 3, g: 0.2 }, YEAR * 3, 'pos');
OT('o_tariff_cut', '関税の引き下げ', '{o}が域外からの部品の関税を引き下げ', '製造業の部品の調達コストが下がります。', { g: 0.1, inf: -0.2 }, YEAR * 2, 'pos');
OT('o_sanction', '経済制裁', '{o}の加盟国が{c}への経済制裁を発動', '輸出入と金融の取引が制限されます。{c}の通貨と景気に大きな影響が出る見込みです。', { g: -1.5, exp: -10, fx: 10, stk: -10, fdi: -30 }, YEAR * 2, 'neg');
OT('o_sanction_lift', '制裁の解除', '{o}が{c}への経済制裁を解除', '貿易と投資の再開で、{c}の景気の回復が見込まれます。', { g: 1, fdi: 15, stk: 8, fx: -5 }, YEAR, 'pos');
OT('o_opec_cut', '産油国の減産', '{o}が原油の協調減産で合意', '加盟国が生産量を減らし、原油価格を支えます。輸入国にとっては燃料費の上昇要因です。', { exp: -2 }, 240, 'neu', { s: { crude: 4 } });
OT('o_opec_hike', '産油国の増産', '{o}が原油の増産で合意', '生産量を増やし、市場のシェアの回復を狙います。原油価格には下落の圧力です。', { exp: 2 }, 240, 'neu', { s: { crude: -4 } });
OT('o_aid', '経済支援', '{o}が{c}への経済支援を決定', '災害・危機からの復興と、インフラの整備を支援します。', { g: 0.6, fx: -2 }, YEAR, 'pos');
OT('o_imf_loan', '国際融資', '国際通貨基金（IMF）が{c}への融資を承認', '通貨の急落を止めるための融資です。条件として財政の改革を行います。', { fx: -5, inf: -2, g: -0.3, stk: 6 }, YEAR * 2, 'neu');
OT('o_join', '新規加盟', '{c}が{o}への加盟を正式に決定', '加盟で貿易と投資の拡大が期待されます。', { exp: 2, fdi: 10, g: 0.2 }, YEAR * 3, 'pos');
OT('o_dispute', '加盟国間の対立', '{o}の加盟国間で通商ルールをめぐる対立', '合意が遅れ、一部の品目で関税の応酬が起きています。', { exp: -2, g: -0.1 }, YEAR, 'neg');
OT('o_rule', '共通規制の導入', '{o}が域内の共通の環境規制を導入、輸入品にも炭素の費用', '域外の輸出企業は排出量の報告と費用の負担が必要になります。', { exp: -1 }, YEAR * 3, 'neu');
OT('o_summit', '首脳会議の合意', '{o}の首脳会議で世界経済の安定に向けた協調で合意', '金融市場の安定と供給網の強化で協力します。', { stk: 2 }, 120, 'pos');
export const ORG_TEMPLATES = Object.values(ORG_TPL);

const CANDIDATES: Record<string, string[]> = {
  eu: ['UA', 'MD', 'RS', 'ME', 'AL', 'MK', 'BA', 'GE'], brics: ['SA', 'ID', 'MY', 'TH', 'KZ', 'NG', 'TR', 'VN', 'BY', 'BO', 'CU', 'UG', 'UZ'],
  asean: ['TL'], cptpp: ['CR', 'UY', 'ID', 'PH', 'UA', 'EC'], g20: [], opec: ['BR', 'GY'], rcep: ['HK', 'LK', 'CL'],
};

function orgEvents(L: LiteState, byIso: Record<string, CountryView>, day: number, r: SeededRng, host: RunHost, tension: number) {
  if (r.next() > 0.22 + tension * 0.2) return;
  const kinds = ['o_fta', 'o_tariff_cut', 'o_sanction', 'o_sanction_lift', 'o_opec_cut', 'o_opec_hike', 'o_aid', 'o_imf_loan', 'o_join', 'o_dispute', 'o_rule', 'o_summit'];
  const wts = [1.2, 1, geoReplaces('o_sanction') ? 0 : 0.4 + tension, Object.keys(L.sanc).length ? 0.8 : 0, 1, 0.8, 1, 1, 0.6, 0.8 + tension * 0.5, 0.5, 1];
  const sum = wts.reduce((a, b) => a + b, 0);
  let x = r.next() * sum, k = kinds[0];
  for (let i = 0; i < kinds.length; i++) { x -= wts[i]; if (x <= 0) { k = kinds[i]; break; } }
  if ((L.cool[k] ?? 0) >= day) return;
  const t = ORG_TPL[k];
  const pick = <T>(a: T[]): T | undefined => a[Math.floor(r.next() * a.length)];
  const nm = (id: string) => ORGS.find((o) => o.id === id)!.name;
  const fire = (orgId: string, targets: string[], title: string, body: string) => {
    for (const iso of targets) {
      const v = byIso[iso];
      if (!v) continue;
      L.ev.push({ id: L.nextEv++, tpl: k, iso, d: day, until: day + t.days, title, body, tone: t.tone, fx: t.fx, imp: 2, org: orgId });
    }
    const main = byIso[targets[0]];
    if (main) host.news({ title, body, tone: t.tone, imp: k === 'o_sanction' || k.startsWith('o_opec') ? 3 : 2, iso: main.iso, detail: main.detail, org: orgId });
    L.cool[k] = day + (k === 'o_summit' ? 60 : 150);
  };
  if (k === 'o_fta' || k === 'o_tariff_cut' || k === 'o_dispute' || k === 'o_rule') {
    const org = pick(k === 'o_rule' ? ['eu'] : ['asean', 'rcep', 'cptpp', 'usmca', 'eu'])!;
    const mem = orgMembers(L, org);
    if (k === 'o_fta') L.fta[org] = day + t.days;
    const body = t.body;
    fire(org, mem, t.title.replace('{o}', nm(org)), body);
  } else if (k === 'o_sanction') {
    // 安定性が低く、地政学リスクの高い国が対象になりやすい（追加の国のみ）
    const cands = Object.values(byIso).filter((v) => !v.detail && !L.sanc[v.iso] && v.stab < 45 && v.gdpUsd > 5);
    const tot = cands.reduce((a, v) => a + (50 - v.stab), 0);
    let y = r.next() * tot, tgt: CountryView | undefined;
    for (const v of cands) { y -= 50 - v.stab; if (y <= 0) { tgt = v; break; } }
    if (!tgt) return;
    const org = pick(['g7', 'eu'])!;
    L.sanc[tgt.iso] = day + YEAR * (1 + Math.floor(r.next() * 3));
    fire(org, [tgt.iso], t.title.replace('{o}', nm(org)).replace(/\{c\}/g, tgt.def.name), t.body.replace(/\{c\}/g, tgt.def.name));
  } else if (k === 'o_sanction_lift') {
    const iso = pick(Object.keys(L.sanc));
    if (!iso || !byIso[iso]) return;
    delete L.sanc[iso];
    const v = byIso[iso];
    fire('g7', [iso], t.title.replace('{o}', 'G7').replace(/\{c\}/g, v.def.name), t.body.replace(/\{c\}/g, v.def.name));
  } else if (k === 'o_opec_cut' || k === 'o_opec_hike') {
    const org = pick(['opec', 'opecplus'])!;
    fire(org, orgMembers(L, org), t.title.replace('{o}', nm(org)), t.body);
  } else if (k === 'o_aid' || k === 'o_imf_loan') {
    const cands = Object.values(byIso).filter((v) => !v.detail && (k === 'o_imf_loan' ? v.rating >= 6 || v.infl > 25 || v.phase === 'crisis' : v.gdpPc < 3000));
    const v = pick(cands);
    if (!v) return;
    const org = k === 'o_imf_loan' ? 'imf' : pick(['g7', 'g20', 'brics'])!;
    if (k === 'o_imf_loan') { const c = L.c.find((x) => x.iso === v.iso); if (c && !c.pol.some((p) => p.k === 'austerity')) c.pol.push({ k: 'austerity', until: day + YEAR * 2, size: 0.8 }); }
    fire(org, [v.iso], t.title.replace('{o}', nm(org)).replace(/\{c\}/g, v.def.name), t.body.replace(/\{c\}/g, v.def.name));
  } else if (k === 'o_join') {
    const org = pick(Object.keys(CANDIDATES).filter((o) => CANDIDATES[o].length))!;
    const mem = orgMembers(L, org);
    const cand = CANDIDATES[org].filter((iso) => !mem.includes(iso) && byIso[iso] && !L.sanc[iso]);
    const iso = pick(cand);
    if (!iso) return;
    L.orgs[org] = [...mem, iso];
    const v = byIso[iso];
    fire(org, [iso], t.title.replace('{o}', nm(org)).replace(/\{c\}/g, v.def.name), t.body);
  } else {
    const org = pick(['g7', 'g20'])!;
    fire(org, orgMembers(L, org), t.title.replace('{o}', nm(org)), t.body);
  }
}

/** 詳細の国（ISO）の加盟状況 */
export function membershipOf(L: LiteState | undefined, iso: string): string[] {
  return ORGS.filter((o) => orgMembers(L, o.id).includes(iso)).map((o) => o.id);
}
export { WORLD_MAP };
