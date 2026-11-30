// 世界経済イベント：発生条件（経済状態に応じた重み）・浸透と回復（減衰）・二次的影響。
// 効果は「毎日の受け皿（DayAcc）」へ足し込むだけで、状態を直接書き換えない（同じ効果が何度も積み上がらない）。
import { pick, type Rng } from '../rng';
import { COUNTRY_DEFS, COUNTRY_MAP, HOME } from './countries';
import { INDUSTRY_MAP } from './industries';
import { accAdd, clamp, nominalGdp, type DayAcc } from './model';
import type { CommodityId, CountryId, IndustryId, NewsCat, WxEvent, WxState } from './types';

export interface EvAcc extends DayAcc {
  comSupply: Partial<Record<CommodityId, number>>;  // 供給の減少（%）
  comDemand: Partial<Record<CommodityId, number>>;  // 需要の増加（%）
  ind: Partial<Record<IndustryId, number>>;         // 産業の需要成長率への上乗せ（年率%）
  tension: number;
  gold: number;                                     // 金価格への影響（日次・対数）
}
export const emptyEvAcc = (base: DayAcc): EvAcc => ({ ...base, comSupply: {}, comDemand: {}, ind: {}, tension: 0, gold: 0 });

/** イベントから本体（企業）へ働きかける窓口 */
export interface EvHost {
  companies(): { id: string; name: string; cty: CountryId; ind?: IndustryId; cap: number }[];
  shockCompany(id: string, x: number): void;
  /** 産業の構造的な成長率を変える（技術革新。1回だけ） */
  bumpTrend(id: IndustryId, x: number): void;
}

interface Setup {
  cause: string; title: string; body: string; short: string; long: string;
  countries?: CountryId[]; inds?: IndustryId[]; comms?: CommodityId[]; companies?: string[];
  strength?: number; duration?: number; spread?: number; recovery?: number; secondary?: string[]; endCond?: string;
}
export interface EventDef {
  id: string;
  name: string;
  cat: NewsCat;
  imp: 1 | 2 | 3;
  dir: 1 | -1;
  /** 発生のしやすさ（相対値）。経済状態で変わる */
  w: (w: WxState, day: number) => number;
  /** 発生国（世界全体なら null） */
  where?: (w: WxState, r: Rng) => CountryId | null;
  setup: (w: WxState, r: Rng, c: CountryId | null, h: EvHost) => Setup | null;
  /** 毎日の効果（lvl＝効き具合 0..1） */
  apply: (w: WxState, e: WxEvent, lvl: number, a: EvAcc) => void;
  /** 開始時に1回だけ行う構造変化（技術革新など） */
  once?: (w: WxState, e: WxEvent, h: EvHost, r: Rng) => void;
  /** 再発までの日数 */
  cool: number;
}

const C = (w: WxState, id: CountryId) => w.countries.find((c) => c.id === id)!;
const big = (w: WxState) => [...w.countries].sort((a, b) => nominalGdp(b) - nominalGdp(a)).slice(0, 8).map((c) => c.id);
const weightedPick = <T>(r: Rng, xs: { v: T; w: number }[]): T | null => { const t = xs.reduce((a, x) => a + Math.max(0, x.w), 0); if (t <= 0) return null; let k = r.next() * t; for (const x of xs) { k -= Math.max(0, x.w); if (k < 0) return x.v; } return xs[xs.length - 1].v; };
const byRes = (w: WxState, r: Rng, com: CommodityId) => weightedPick(r, COUNTRY_DEFS.map((d) => ({ v: d.id, w: d.res[com] ?? 0 })));
const byInd = (w: WxState, r: Rng, ind: IndustryId) => weightedPick(r, COUNTRY_DEFS.map((d) => ({ v: d.id, w: (d.ind[ind] ?? 0) + 0.5 })));
const season = (day: number) => Math.floor((day % 240) / 60); // 0春 1夏 2秋 3冬
const nm = (id: CountryId | null) => (id ? COUNTRY_MAP[id].short : '世界');
const all = (w: WxState) => w.countries.map((c) => c.id);
const emerging: CountryId[] = ['indra', 'hekinan', 'nusalia', 'verde', 'aztelia', 'kalahari', 'huaron'];

export const EVENT_DEFS: EventDef[] = [
  // ===== 金融・経済 =====
  { id: 'global_crisis', name: '世界金融危機', cat: 'crisis', imp: 3, dir: -1, cool: 2400,
    w: (w) => 0.02 + w.countries.filter((c) => c.phase === 'bubble').length * 0.15 + Math.max(0, avgStress(w) - 0.2) * 2,
    where: (w) => (w.countries.filter((c) => c.phase === 'bubble').sort((a, b) => nominalGdp(b) - nominalGdp(a))[0]?.id ?? 'armelia'),
    setup: (w, r, c) => ({ cause: `${nm(c)}の金融機関の連鎖的な経営悪化`, title: `${nm(c)}発の金融危機が世界へ波及、信用収縮が拡大`, body: '大手金融機関の資金繰り不安から短期金融市場が混乱し、世界中で株式・不動産・資源が売られています。各国の中央銀行は緊急対応を検討しています。', short: '株式・資源価格の急落、安全資産への資金移動', long: '景気後退と金融緩和、財政出動が続く可能性', countries: all(w), inds: ['bank', 'insurance', 'realestate', 'construction'], strength: 0.9, duration: 220, spread: 0.08, recovery: 0.015, secondary: ['bank_failure', 'global_selloff', 'currency_crisis'], endCond: '金融ストレスの低下（各国の金融支援・利下げ）' }),
    apply: (w, e, l, a) => { for (const c of w.countries) { const k = c.id === e.country ? 1.6 : 0.7 + (1 - COUNTRY_MAP[c.id].safe) * 0.4; accAdd(a.stress, c.id, 0.006 * l * k); accAdd(a.gapV, c.id, -0.06 * l * k); accAdd(a.stk, c.id, -0.004 * l * k); accAdd(a.hpi, c.id, -0.002 * l); } a.worldSenti -= 0.5 * l; a.ind.bank = (a.ind.bank ?? 0) - 12 * l; a.ind.realestate = (a.ind.realestate ?? 0) - 10 * l; a.comDemand.copper = (a.comDemand.copper ?? 0) - 8 * l; a.comDemand.crude = (a.comDemand.crude ?? 0) - 6 * l; a.gold += 0.001 * l; } },
  { id: 'housing_bubble', name: '不動産バブル', cat: 'realestate', imp: 2, dir: 1, cool: 900,
    w: (w) => w.countries.filter((c) => c.rateEff - c.inflExp < 0.5 && c.credit > 0.2).length * 0.25 + 0.05,
    where: (w, r) => weightedPick(r, w.countries.map((c) => ({ v: c.id, w: Math.max(0.05, c.credit + 0.3 - (c.rateEff - c.inflExp) * 0.2) }))),
    setup: (w, r, c) => ({ cause: '低金利と銀行の積極的な融資', title: `${nm(c)}で不動産価格が高騰、住宅ローン残高が過去最高に`, body: '低い金利と融資の拡大を背景に、都市部の住宅・商業地の価格が所得の伸びを大きく上回るペースで上昇しています。', short: '不動産・建設・銀行株に追い風', long: '金利上昇時に急落するリスク', countries: c ? [c] : [], inds: ['realestate', 'construction', 'bank'], strength: 0.6, duration: 420, spread: 0.01, recovery: 0.01, secondary: ['bubble_burst'], endCond: '金利の上昇または信用の引き締め' }),
    apply: (w, e, l, a) => { if (!e.country) return; accAdd(a.hpi, e.country, 0.0012 * l); accAdd(a.gapV, e.country, 0.01 * l); accAdd(a.senti, e.country, 0.1 * l); a.ind.realestate = (a.ind.realestate ?? 0) + 3 * l; a.ind.construction = (a.ind.construction ?? 0) + 2 * l; } },
  { id: 'bubble_burst', name: 'バブル崩壊', cat: 'crisis', imp: 3, dir: -1, cool: 600,
    w: (w) => w.countries.filter((c) => c.phase === 'bubble' && c.phaseDays > 40).length * 0.6 + w.countries.filter((c) => c.hpiMom > 6).length * 0.15,
    where: (w, r) => weightedPick(r, w.countries.map((c) => ({ v: c.id, w: (c.phase === 'bubble' ? 3 : 0) + Math.max(0, c.stkVal - 1.2) * 4 + Math.max(0, c.hpiMom - 4) * 0.4 }))),
    setup: (w, r, c) => ({ cause: '過大評価された資産価格への警戒と利上げ', title: `${nm(c)}でバブルが崩壊、株価と不動産が急落`, body: '割高感が意識されたところに資金の引き揚げが重なり、投げ売りが広がっています。担保価値の下落で銀行の貸し渋りも懸念されています。', short: '株価・不動産の急落、金融株の下落', long: '景気後退と長期の調整局面', countries: c ? [c] : [], inds: ['realestate', 'bank', 'construction'], strength: 0.8, duration: 150, spread: 0.12, recovery: 0.012, secondary: ['bank_failure', 'recession_major'], endCond: '資産価格が適正水準まで下がること' }),
    apply: (w, e, l, a) => { if (!e.country) return; accAdd(a.stk, e.country, -0.006 * l); accAdd(a.hpi, e.country, -0.0035 * l); accAdd(a.stress, e.country, 0.004 * l); accAdd(a.gapV, e.country, -0.05 * l); accAdd(a.senti, e.country, -0.5 * l); a.worldSenti -= 0.1 * l; } },
  { id: 'bank_failure', name: '銀行破綻', cat: 'crisis', imp: 3, dir: -1, cool: 700,
    w: (w) => w.countries.reduce((a, c) => a + Math.max(0, c.stress - 0.25) * 2 + Math.max(0, c.rate - c.rateEff - 1) * 0.2, 0) + 0.01,
    where: (w, r) => weightedPick(r, w.countries.map((c) => ({ v: c.id, w: Math.max(0.01, c.stress) + Math.max(0, c.rate - c.rateEff) * 0.1 }))),
    setup: (w, r, c) => ({ cause: '保有債券の含み損と預金流出', title: `${nm(c)}の中堅銀行が経営破綻、預金の引き出しが殺到`, body: '金利上昇で保有債券に巨額の含み損を抱えていた銀行で預金流出が止まらず、当局が管理下に置きました。ほかの銀行への波及が警戒されています。', short: '金融株の急落と信用収縮', long: '当局の救済と規制強化', countries: c ? [c] : [], inds: ['bank'], strength: 0.7, duration: 90, spread: 0.2, recovery: 0.03, secondary: ['global_selloff'], endCond: '当局の預金保護と資本注入' }),
    apply: (w, e, l, a) => { if (!e.country) return; accAdd(a.stress, e.country, 0.006 * l); accAdd(a.stk, e.country, -0.003 * l); accAdd(a.gapV, e.country, -0.02 * l); a.ind.bank = (a.ind.bank ?? 0) - 15 * l; a.worldSenti -= 0.1 * l; a.gold += 0.0005 * l; } },
  { id: 'currency_crisis', name: '通貨危機', cat: 'fx', imp: 3, dir: -1, cool: 900,
    w: (w) => w.countries.reduce((a, c) => a + (c.rating > 4.5 ? 0.2 : 0) + (c.reserves < nominalGdp(c) * 0.05 ? 0.15 : 0) + (c.infl > 10 ? 0.2 : 0), 0) + 0.01,
    where: (w, r) => weightedPick(r, w.countries.filter((c) => c.id !== HOME).map((c) => ({ v: c.id, w: Math.max(0.02, c.rating - 3) * (1 - COUNTRY_MAP[c.id].safe) + (c.infl > 8 ? 1 : 0) }))),
    setup: (w, r, c) => ({ cause: '経常赤字と外貨準備の減少、資本の流出', title: `${nm(c)}の通貨が急落、中央銀行が緊急利上げを検討`, body: '海外投資家の資金引き揚げで通貨安が加速し、輸入物価の上昇が懸念されています。', short: '通貨安・株安・輸入インフレ', long: '高金利と景気の悪化', countries: c ? [c] : [], strength: 0.8, duration: 120, spread: 0.15, recovery: 0.02, secondary: ['inflation_spike'], endCond: '利上げと国際的な支援で資本流出が止まること' }),
    apply: (w, e, l, a) => { if (!e.country) return; accAdd(a.fx, e.country, -0.006 * l); accAdd(a.infl, e.country, 0.012 * l); accAdd(a.stress, e.country, 0.004 * l); accAdd(a.stk, e.country, -0.002 * l); accAdd(a.gapV, e.country, -0.02 * l); } },
  { id: 'inflation_spike', name: 'インフレ急上昇', cat: 'world', imp: 2, dir: -1, cool: 500,
    w: (w) => 0.15 + w.countries.filter((c) => c.phase === 'overheat').length * 0.4,
    where: (w, r) => weightedPick(r, w.countries.map((c) => ({ v: c.id, w: (c.phase === 'overheat' ? 3 : 0.3) + Math.max(0, c.infl - 3) * 0.3 }))),
    setup: (w, r, c) => ({ cause: '需要の過熱と賃金・輸入物価の上昇', title: `${nm(c)}の物価上昇が加速、インフレ率が目標を大きく上回る`, body: '人手不足による賃上げと輸入物価の上昇が重なり、幅広い品目で値上げが相次いでいます。中央銀行の利上げが意識されています。', short: '利上げ観測・債券安・高成長株の下落', long: '実質所得の減少と消費の鈍化', countries: c ? [c] : [], strength: 0.5, duration: 200, spread: 0.03, recovery: 0.01, endCond: '金融引き締めの効果が出ること' }),
    apply: (w, e, l, a) => { if (!e.country) return; accAdd(a.infl, e.country, 0.008 * l); accAdd(a.senti, e.country, -0.1 * l); } },
  { id: 'recession_major', name: '主要国の景気後退', cat: 'world', imp: 3, dir: -1, cool: 700,
    w: (w) => 0.12 + w.countries.filter((c) => c.phase === 'slowdown').length * 0.08,
    where: (w, r) => weightedPick(r, w.countries.filter((c) => big(w).includes(c.id)).map((c) => ({ v: c.id, w: (c.phase === 'slowdown' ? 3 : 0.5) + Math.max(0, c.rateEff - c.inflExp - 2) }))),
    setup: (w, r, c) => ({ cause: '金融引き締めの累積効果と在庫調整', title: `${nm(c)}が景気後退入り、2四半期連続のマイナス成長`, body: '個人消費と設備投資が落ち込み、輸入の減少を通じて貿易相手国にも影響が広がっています。', short: '景気敏感株・資源価格の下落', long: '利下げと財政出動の可能性', countries: c ? [c] : [], strength: 0.6, duration: 240, spread: 0.04, recovery: 0.012, endCond: '金融緩和で需要が持ち直すこと' }),
    apply: (w, e, l, a) => { if (!e.country) return; accAdd(a.gapV, e.country, -0.045 * l); accAdd(a.senti, e.country, -0.2 * l); a.comDemand.copper = (a.comDemand.copper ?? 0) - 3 * l; a.comDemand.crude = (a.comDemand.crude ?? 0) - 2 * l; } },
  { id: 'global_selloff', name: '世界同時株安', cat: 'stocks', imp: 3, dir: -1, cool: 400,
    w: (w) => 0.08 + Math.max(0, worldVal(w) - 1.1) * 1.5 + avgStress(w),
    setup: (w) => ({ cause: '割高感と景気の先行き不安', title: '世界同時株安、主要株価指数が軒並み急落', body: '景気の先行き不安から世界中の株式市場で売りが広がり、安全資産とされる通貨や金に資金が移っています。', short: '株価の急落と安全資産への資金移動', long: '買い戻しで反発するか、景気後退につながるかは不透明', countries: all(w), strength: 0.6, duration: 30, spread: 0.4, recovery: 0.08, endCond: '投資家心理の落ち着き' }),
    apply: (w, e, l, a) => { for (const c of w.countries) { accAdd(a.stk, c.id, -0.008 * l * (1.2 - COUNTRY_MAP[c.id].safe * 0.4)); } a.worldSenti -= 0.4 * l; a.gold += 0.0015 * l; } },
  { id: 'em_boom', name: '新興国の急成長', cat: 'world', imp: 2, dir: 1, cool: 600,
    w: () => 0.25, where: (w, r) => pick(r, emerging.filter((x) => x !== 'huaron')),
    setup: (w, r, c) => ({ cause: '工場の移転と若い人口による内需の拡大', title: `${nm(c)}の成長が加速、海外からの直接投資が過去最高`, body: '製造拠点の移転と中間層の拡大で、自動車・家電・小売の需要が急増しています。', short: '当該国の株高・通貨高', long: '世界の生産地図の変化', countries: c ? [c] : [], strength: 0.5, duration: 480, spread: 0.01, recovery: 0.006, endCond: '賃金上昇で競争力が落ち着くこと' }),
    apply: (w, e, l, a) => { if (!e.country) return; accAdd(a.gapV, e.country, 0.035 * l); accAdd(a.prod, e.country, 0.00004 * l); accAdd(a.senti, e.country, 0.2 * l); accAdd(a.fx, e.country, 0.0002 * l); } },

  // ===== 技術・産業 =====
  { id: 'ai_revolution', name: 'AI革命', cat: 'tech', imp: 3, dir: 1, cool: 3000,
    w: (w) => 0.04, where: (w, r) => byInd(w, r, 'ai'),
    setup: (w, r, c) => ({ cause: '汎用的な推論能力を持つAIモデルの登場', title: `${nm(c)}の研究所が新世代AIを発表、産業界で導入競争が始まる`, body: 'AIの性能が大きく向上し、あらゆる業種で導入が加速すると見られています。GPU・メモリ・データセンター・電力の需要が連鎖的に増えています。', short: 'AI・半導体・データセンター関連の上昇', long: '過剰投資による供給過剰のリスクも', countries: c ? [c] : [], inds: ['ai', 'chipdesign', 'foundry', 'memory', 'datacenter', 'optical', 'power'], strength: 1, duration: 600, spread: 0.02, recovery: 0.004, secondary: ['chip_shortage', 'memory_surge'], endCond: '普及が一巡すること' }),
    once: (w, e, h) => { h.bumpTrend('ai', 14); h.bumpTrend('datacenter', 6); h.bumpTrend('chipdesign', 4); },
    apply: (w, e, l, a) => { a.ind.ai = (a.ind.ai ?? 0) + 10 * l; a.ind.cloud = (a.ind.cloud ?? 0) + 4 * l; if (e.country) accAdd(a.prod, e.country, 0.00003 * l); for (const c of w.countries) accAdd(a.prod, c.id, 0.00001 * l); a.worldSenti += 0.15 * l; } },
  { id: 'nextgen_chip', name: '次世代半導体の開発', cat: 'tech', imp: 2, dir: 1, cool: 800,
    w: () => 0.3, where: (w, r) => byInd(w, r, 'foundry'),
    setup: (w, r, c) => ({ cause: '新しいトランジスタ構造の量産技術の確立', title: `${nm(c)}で次世代半導体の量産が始まる、性能は従来比で大幅向上`, body: '最先端の製造技術が実用段階に入りました。装置メーカーへの発注増が見込まれます。', short: '半導体製造・装置株に追い風', long: '既存世代の製品価格の下落', countries: c ? [c] : [], inds: ['foundry', 'semiequip', 'chipdesign'], strength: 0.5, duration: 300, spread: 0.03, recovery: 0.008, endCond: '量産が軌道に乗ること' }),
    apply: (w, e, l, a) => { a.ind.semiequip = (a.ind.semiequip ?? 0) + 8 * l; a.ind.foundry = (a.ind.foundry ?? 0) + 5 * l; if (e.country) accAdd(a.prod, e.country, 0.00002 * l); } },
  { id: 'chip_shortage', name: '半導体不足', cat: 'tech', imp: 2, dir: -1, cool: 700,
    w: (w) => 0.15 + Math.max(0, indUtil(w, 'foundry') - 0.97) * 10,
    setup: (w) => ({ cause: '需要の急増と製造能力の不足', title: '世界的な半導体不足が深刻化、自動車メーカーが減産', body: '半導体の納期が大幅に延び、自動車や電子機器の生産に影響が出ています。半導体価格は上昇しています。', short: '自動車株の下落、半導体株の上昇', long: '各国の工場建設ラッシュと将来の供給過剰', countries: big(w), inds: ['foundry', 'auto', 'ev', 'chipdesign'], strength: 0.6, duration: 240, spread: 0.03, recovery: 0.01, secondary: ['chip_glut'], endCond: '新工場の稼働で供給が追いつくこと' }),
    apply: (w, e, l, a) => { a.ind.auto = (a.ind.auto ?? 0) - 8 * l; a.ind.ev = (a.ind.ev ?? 0) - 6 * l; a.ind.foundry = (a.ind.foundry ?? 0) + 6 * l; a.ind.semiequip = (a.ind.semiequip ?? 0) + 5 * l; } },
  { id: 'chip_glut', name: '半導体バブル崩壊', cat: 'tech', imp: 3, dir: -1, cool: 900,
    w: (w) => (indStage(w, 'memory') === 'glut' ? 1 : 0) + (indStage(w, 'foundry') === 'glut' ? 1 : 0) + Math.max(0, indVal(w, 'chipdesign') - 1.8) * 1.5,
    setup: (w) => ({ cause: '過剰な設備投資による供給過剰', title: '半導体の在庫が急増、価格下落で各社が設備投資を削減', body: '好況時に積み上げた工場が一斉に稼働し、製品価格が急落しています。装置メーカーの受注も大きく減っています。', short: '半導体・装置株の急落', long: '関連国の成長率の低下と業界再編', countries: ['suikai', 'hanseong', 'huaron', 'armelia', 'nederia', 'mizuho'], inds: ['memory', 'foundry', 'semiequip', 'chipdesign'], strength: 0.8, duration: 260, spread: 0.05, recovery: 0.01, endCond: '減産と需要回復で在庫が適正化すること' }),
    apply: (w, e, l, a) => { a.ind.memory = (a.ind.memory ?? 0) - 18 * l; a.ind.foundry = (a.ind.foundry ?? 0) - 10 * l; a.ind.semiequip = (a.ind.semiequip ?? 0) - 16 * l; a.ind.chipdesign = (a.ind.chipdesign ?? 0) - 8 * l; for (const id of ['suikai', 'hanseong'] as CountryId[]) accAdd(a.gapV, id, -0.04 * l); accAdd(a.gapV, 'nederia', -0.02 * l); } },
  { id: 'memory_surge', name: 'メモリ価格の高騰', cat: 'tech', imp: 2, dir: 1, cool: 600,
    w: (w) => 0.15 + Math.max(0, indUtil(w, 'memory') - 0.95) * 8, where: (w, r) => byInd(w, r, 'memory'),
    setup: (w) => ({ cause: 'AIサーバー向けの高性能メモリの需要急増', title: 'メモリ価格が急騰、メーカー各社が過去最高益', body: 'AI向けの高帯域メモリを中心に需給がひっ迫し、メモリ価格が大きく上がっています。', short: 'メモリ株の上昇', long: '増産投資による次の供給過剰', countries: ['hanseong', 'mizuho', 'armelia'], inds: ['memory'], strength: 0.5, duration: 200, spread: 0.04, recovery: 0.01, secondary: ['chip_glut'], endCond: '増産で需給が緩むこと' }),
    apply: (w, e, l, a) => { a.ind.memory = (a.ind.memory ?? 0) + 14 * l; accAdd(a.gapV, 'hanseong', 0.015 * l); } },
  { id: 'robot_rev', name: 'ロボット革命', cat: 'tech', imp: 2, dir: 1, cool: 1800,
    w: () => 0.06, where: (w, r) => byInd(w, r, 'robotics'),
    setup: (w, r, c) => ({ cause: '汎用人型ロボットの低価格化', title: `${nm(c)}企業の汎用ロボットが量産へ、工場と物流の自動化が加速`, body: '人手不足を背景に、介護・物流・製造の現場でロボット導入が急増しています。', short: 'ロボット・半導体株の上昇', long: '労働市場の構造変化と生産性の向上', countries: c ? [c] : [], inds: ['robotics', 'chipdesign', 'logistics'], strength: 0.7, duration: 500, spread: 0.015, recovery: 0.005, endCond: '普及が一巡すること' }),
    once: (w, e, h) => { h.bumpTrend('robotics', 8); },
    apply: (w, e, l, a) => { a.ind.robotics = (a.ind.robotics ?? 0) + 6 * l; for (const c of w.countries) accAdd(a.prod, c.id, 0.00001 * l); } },
  { id: 'autonomous', name: '自動運転の普及', cat: 'tech', imp: 2, dir: 1, cool: 1800,
    w: () => 0.06, where: (w, r) => byInd(w, r, 'ev'),
    setup: (w, r, c) => ({ cause: '完全自動運転の公道での認可', title: `${nm(c)}で完全自動運転が解禁、無人タクシーが本格展開`, body: '自動運転車の販売が急増し、従来型の自動車や運送業のあり方が変わり始めています。', short: '電気自動車・半導体株の上昇、従来型自動車株の下落', long: '物流・保険・都市構造への影響', countries: c ? [c] : [], inds: ['ev', 'auto', 'chipdesign', 'insurance'], strength: 0.6, duration: 600, spread: 0.01, recovery: 0.004, endCond: '普及が一巡すること' }),
    once: (w, e, h) => { h.bumpTrend('ev', 6); h.bumpTrend('auto', -1.5); },
    apply: (w, e, l, a) => { a.ind.ev = (a.ind.ev ?? 0) + 5 * l; a.ind.insurance = (a.ind.insurance ?? 0) - 2 * l; } },
  { id: 'battery', name: '新型バッテリーの開発', cat: 'tech', imp: 2, dir: 1, cool: 1500,
    w: () => 0.08, where: (w, r) => byInd(w, r, 'ev'),
    setup: (w, r, c) => ({ cause: '全固体電池の量産技術の確立', title: `${nm(c)}で新型電池の量産が始まる、航続距離が2倍に`, body: '電気自動車と蓄電池のコストが大きく下がる見込みです。リチウムの使用量が変わるため、資源市場にも影響が出ています。', short: '電気自動車・再エネ株の上昇', long: 'リチウム需要の変化', countries: c ? [c] : [], inds: ['ev', 'renew'], comms: ['lithium'], strength: 0.6, duration: 400, spread: 0.015, recovery: 0.006, endCond: '普及が一巡すること' }),
    once: (w, e, h) => { h.bumpTrend('ev', 4); h.bumpTrend('renew', 2); },
    apply: (w, e, l, a) => { a.ind.ev = (a.ind.ev ?? 0) + 4 * l; a.ind.renew = (a.ind.renew ?? 0) + 3 * l; a.comDemand.lithium = (a.comDemand.lithium ?? 0) + 6 * l; } },
  { id: 'space_boom', name: '宇宙産業の拡大', cat: 'tech', imp: 2, dir: 1, cool: 1200,
    w: () => 0.1, where: (w, r) => byInd(w, r, 'space'),
    setup: (w, r, c) => ({ cause: '再使用ロケットによる打ち上げ費用の大幅な低下', title: `${nm(c)}の宇宙企業が大型衛星網の構築を発表、宇宙関連の受注が急増`, body: '打ち上げ費用の低下で衛星通信や宇宙探査の事業化が進み、関連企業に注文が集まっています。', short: '宇宙・防衛株の上昇', long: '新しい通信インフラの登場', countries: c ? [c] : [], inds: ['space', 'defense', 'network'], strength: 0.5, duration: 400, spread: 0.02, recovery: 0.006, endCond: '受注が一巡すること' }),
    once: (w, e, h) => { h.bumpTrend('space', 5); },
    apply: (w, e, l, a) => { a.ind.space = (a.ind.space ?? 0) + 8 * l; a.ind.defense = (a.ind.defense ?? 0) + 2 * l; } },
  { id: 'fusion', name: '核融合技術の進展', cat: 'tech', imp: 3, dir: 1, cool: 4000,
    w: () => 0.015, where: (w, r) => pick(r, ['armelia', 'lumiere', 'mizuho', 'eisen', 'albion'] as CountryId[]),
    setup: (w, r, c) => ({ cause: '実験炉での持続的な正味エネルギーの達成', title: `${nm(c)}の実験炉が核融合で正味のエネルギーを得ることに成功`, body: '実用化はまだ先ですが、長期的なエネルギー価格の低下期待から化石燃料関連株が売られ、電力・原子力関連が買われています。', short: '原子力・電力株の上昇、石油株の下落', long: 'エネルギー構造の転換', countries: c ? [c] : [], inds: ['nuclear', 'power', 'oilgas'], comms: ['crude', 'natgas', 'coal'], strength: 0.5, duration: 400, spread: 0.05, recovery: 0.005, endCond: '期待が織り込まれること' }),
    once: (w, e, h) => { h.bumpTrend('nuclear', 3); h.bumpTrend('oilgas', -1); },
    apply: (w, e, l, a) => { a.ind.nuclear = (a.ind.nuclear ?? 0) + 5 * l; a.ind.oilgas = (a.ind.oilgas ?? 0) - 2 * l; a.comDemand.crude = (a.comDemand.crude ?? 0) - 1.5 * l; } },
  { id: 'drug_success', name: '新薬開発の成功', cat: 'tech', imp: 2, dir: 1, cool: 120,
    w: () => 0.45,
    setup: (w, r, c, h) => {
      const cand = h.companies().filter((x) => x.ind === 'pharma' || x.ind === 'biotech');
      if (!cand.length) return null;
      const co = pick(r, cand);
      h.shockCompany(co.id, 0.12 + r.next() * 0.15);
      return { cause: '最終段階の臨床試験で有効性を確認', title: `${co.name}の新薬が最終治験で良好な結果、承認申請へ`, body: '大型薬に育つとの期待から株価が急伸しています。治験の結果がそのまま販売の成功につながるとは限りません。', short: `${co.name}の株価上昇`, long: '承認と販売の成否', countries: [co.cty], companies: [co.id], inds: [co.ind ?? 'pharma'], strength: 0.3, duration: 40, spread: 0.5, recovery: 0.05, endCond: '承認審査の結果' };
    },
    apply: (w, e, l, a) => { a.ind.biotech = (a.ind.biotech ?? 0) + 1 * l; } },
  { id: 'drug_fail', name: '新薬開発の失敗', cat: 'tech', imp: 2, dir: -1, cool: 120,
    w: () => 0.4,
    setup: (w, r, c, h) => {
      const cand = h.companies().filter((x) => x.ind === 'pharma' || x.ind === 'biotech');
      if (!cand.length) return null;
      const co = pick(r, cand);
      h.shockCompany(co.id, -(0.15 + r.next() * 0.2));
      return { cause: '最終治験で主要な評価項目を達成できず', title: `${co.name}の新薬候補が治験で失敗、開発を中止`, body: '期待されていた新薬の開発中止で、将来の売上見通しが大きく下がりました。', short: `${co.name}の株価急落`, long: '開発パイプラインの見直し', countries: [co.cty], companies: [co.id], inds: [co.ind ?? 'pharma'], strength: 0.3, duration: 40, spread: 0.5, recovery: 0.05, endCond: '次の開発品の進展' };
    },
    apply: (w, e, l, a) => { a.ind.biotech = (a.ind.biotech ?? 0) - 1 * l; } },

  // ===== 資源・貿易 =====
  { id: 'oil_shortage', name: '原油供給不足', cat: 'commodity', imp: 3, dir: -1, cool: 500,
    w: (w) => 0.15 + w.tension * 0.8, where: (w, r) => byRes(w, r, 'crude'),
    setup: (w, r, c) => ({ cause: `${nm(c)}周辺の情勢悪化と生産設備のトラブル`, title: `${nm(c)}の原油生産が急減、原油価格が急騰`, body: '供給不安から原油価格が大きく上昇しています。物流費や電気代を通じて世界の物価を押し上げるとみられ、中央銀行の対応が注目されています。', short: 'エネルギー株の上昇、航空・物流・小売株の下落', long: 'インフレ上昇と利上げによる景気減速の可能性', countries: c ? [c] : [], inds: ['oilgas', 'aero', 'logistics', 'shipping', 'conv'], comms: ['crude'], strength: 0.7, duration: 160, spread: 0.1, recovery: 0.015, secondary: ['inflation_spike'], endCond: '生産の回復と他国の増産' }),
    apply: (w, e, l, a) => { a.comSupply.crude = (a.comSupply.crude ?? 0) + 9 * l; a.tension += 0.002 * l; a.worldSenti -= 0.1 * l; a.gold += 0.0003 * l; } },
  { id: 'gas_spike', name: '天然ガス価格高騰', cat: 'commodity', imp: 2, dir: -1, cool: 400,
    w: (w, day) => 0.12 + (season(day) === 3 ? 0.3 : 0) + w.tension * 0.3, where: (w, r) => byRes(w, r, 'natgas'),
    setup: (w, r, c) => ({ cause: '寒波による需要増とパイプラインの停止', title: '天然ガス価格が急騰、電気料金の値上げが相次ぐ', body: '寒波で暖房需要が急増したところに供給の停止が重なりました。電力会社や化学メーカーのコストが増えています。', short: '電力・化学のコスト増', long: 'エネルギー政策の見直し', countries: c ? [c] : [], inds: ['power', 'oilgas'], comms: ['natgas'], strength: 0.5, duration: 90, spread: 0.15, recovery: 0.03, endCond: '気温の上昇と供給の再開' }),
    apply: (w, e, l, a) => { a.comSupply.natgas = (a.comSupply.natgas ?? 0) + 14 * l; for (const id of ['eisen', 'lumiere', 'albion', 'nederia'] as CountryId[]) accAdd(a.infl, id, 0.002 * l); } },
  { id: 'rareearth_short', name: 'レアアース不足', cat: 'trade', imp: 2, dir: -1, cool: 700,
    w: (w) => 0.08 + w.tension * 0.5, where: () => 'huaron',
    setup: (w) => ({ cause: '主要産出国による輸出許可の厳格化', title: 'レアアースの輸出が制限され、モーターや電子部品の生産に影響', body: '電気自動車のモーターや防衛装備に欠かせないレアアースの調達が難しくなり、価格が急騰しています。', short: '電気自動車・防衛のコスト増', long: '代替調達先の開発と鉱山投資', countries: ['huaron'], inds: ['ev', 'defense', 'renew'], comms: ['rareearth'], strength: 0.6, duration: 300, spread: 0.05, recovery: 0.008, endCond: '代替供給の確保' }),
    apply: (w, e, l, a) => { a.comSupply.rareearth = (a.comSupply.rareearth ?? 0) + 20 * l; a.ind.ev = (a.ind.ev ?? 0) - 2 * l; a.tension += 0.001 * l; } },
  { id: 'food_spike', name: '食料価格高騰', cat: 'commodity', imp: 2, dir: -1, cool: 400,
    w: () => 0.18, where: (w, r) => byRes(w, r, 'wheat'),
    setup: (w, r, c) => ({ cause: '主要産地の不作と輸出制限', title: '小麦・米の国際価格が急騰、食品の値上げが広がる', body: '主要な産地で収穫が減り、国際価格が上昇しています。食品メーカーやコンビニ、外食の仕入れコストが増えています。', short: '食品・外食・コンビニのコスト増', long: '消費者の節約志向と物価上昇', countries: c ? [c] : [], inds: ['foodmfg', 'restaurant', 'conv'], comms: ['wheat', 'rice'], strength: 0.5, duration: 180, spread: 0.05, recovery: 0.012, endCond: '次の収穫期' }),
    apply: (w, e, l, a) => { a.comSupply.wheat = (a.comSupply.wheat ?? 0) + 10 * l; a.comSupply.rice = (a.comSupply.rice ?? 0) + 6 * l; for (const c of w.countries) accAdd(a.infl, c.id, 0.0012 * l * (1 - nominalGdp(c) / 6000)); } },
  { id: 'logistics_chaos', name: '物流網の混乱', cat: 'trade', imp: 2, dir: -1, cool: 500,
    w: (w) => 0.12 + w.tension * 0.4,
    setup: (w) => ({ cause: '主要な海峡の通航停止と港湾の混雑', title: '国際物流が混乱、コンテナ運賃が急騰', body: '主要航路の迂回や港の混雑で輸送日数が延び、運賃が大きく上がっています。部品不足と物価上昇が懸念されています。', short: '海運株の上昇、小売・製造業のコスト増', long: 'サプライチェーンの見直し', countries: all(w), inds: ['shipping', 'logistics', 'retail', 'auto'], comms: ['crude'], strength: 0.5, duration: 150, spread: 0.08, recovery: 0.015, endCond: '航路の再開と混雑の解消' }),
    apply: (w, e, l, a) => { a.ind.shipping = (a.ind.shipping ?? 0) + 15 * l; a.ind.retail = (a.ind.retail ?? 0) - 1.5 * l; for (const c of w.countries) accAdd(a.infl, c.id, 0.0015 * l); } },
  { id: 'tariff_war', name: '関税引き上げ', cat: 'trade', imp: 3, dir: -1, cool: 500,
    w: (w) => 0.1 + w.tension * 0.6, where: () => 'armelia',
    setup: (w, r) => {
      const a = pick(r, ['armelia', 'armelia', 'huaron', 'eisen'] as CountryId[]);
      const b = a === 'huaron' ? 'armelia' : 'huaron';
      const A = C(w, a);
      A.policies.push({ kind: 'tariff', start: w.last, end: w.last + 360, size: 15, target: b });
      return { cause: '貿易赤字の拡大と産業保護', title: `${nm(a)}が${nm(b)}からの輸入品に追加関税、報復の応酬に`, body: '幅広い品目に関税がかけられ、企業はサプライチェーンの見直しを迫られています。輸入物価の上昇も懸念されます。', short: '輸出企業の株安、輸入物価の上昇', long: '生産拠点の移転と世界貿易の縮小', countries: [a, b], inds: ['auto', 'chipdesign', 'retail', 'shipping'], strength: 0.6, duration: 360, spread: 0.05, recovery: 0.006, secondary: ['trade_deal'], endCond: '交渉による合意' };
    },
    apply: (w, e, l, a) => { for (const id of e.countries) { accAdd(a.gapV, id, -0.012 * l); accAdd(a.infl, id, 0.0012 * l); } a.tension += 0.001 * l; a.worldSenti -= 0.08 * l; } },
  { id: 'export_control', name: '輸出規制', cat: 'trade', imp: 2, dir: -1, cool: 600,
    w: (w) => 0.08 + w.tension * 0.5, where: () => 'armelia',
    setup: (w) => {
      C(w, 'armelia').policies.push({ kind: 'exportban', start: w.last, end: w.last + 480, size: 1, target: 'huaron', ind: 'chipdesign' });
      return { cause: '先端技術の安全保障上の管理', title: 'アルメリアが先端半導体と製造装置の輸出を規制', body: '最先端の半導体と製造装置の販売に許可が必要になりました。装置メーカーの売上減少と、規制対象国の国産化の加速が見込まれます。', short: '半導体装置株の下落', long: '技術圏の分断と供給網の二重化', countries: ['armelia', 'huaron', 'nederia', 'mizuho'], inds: ['semiequip', 'chipdesign', 'foundry'], strength: 0.5, duration: 480, spread: 0.05, recovery: 0.005, endCond: '規制の緩和' };
    },
    apply: (w, e, l, a) => { a.ind.semiequip = (a.ind.semiequip ?? 0) - 5 * l; accAdd(a.gapV, 'huaron', -0.006 * l); a.tension += 0.001 * l; } },
  { id: 'trade_deal', name: '新規貿易協定', cat: 'trade', imp: 2, dir: 1, cool: 400,
    w: (w) => 0.12 + (1 - w.tension) * 0.1 + w.countries.filter((c) => c.policies.some((p) => p.kind === 'tariff')).length * 0.1,
    setup: (w, r) => {
      const pair = [...w.countries].sort(() => r.next() - 0.5).slice(0, 2);
      for (const c of pair) c.policies = c.policies.filter((p) => !(p.kind === 'tariff' && pair.some((x) => x.id === p.target)));
      return { cause: '関税撤廃に向けた交渉の妥結', title: `${nm(pair[0].id)}と${nm(pair[1].id)}が貿易協定に合意、関税を段階的に撤廃`, body: '両国間の貿易の拡大が期待され、輸出企業に買いが入っています。', short: '輸出関連株の上昇', long: '貿易量の増加と産業の再配置', countries: pair.map((c) => c.id), strength: 0.4, duration: 300, spread: 0.02, recovery: 0.006, endCond: '協定の発効' };
    },
    apply: (w, e, l, a) => { for (const id of e.countries) accAdd(a.gapV, id, 0.008 * l); a.tension -= 0.001 * l; } },
  { id: 'mine_discovery', name: '大規模鉱床の発見', cat: 'commodity', imp: 2, dir: 1, cool: 600,
    w: () => 0.12, where: (w, r) => pick(r, ['ocia', 'verde', 'kalahari', 'nusalia', 'maplia', 'volga'] as CountryId[]),
    setup: (w, r, c) => { const com = pick(r, ['copper', 'lithium', 'gold', 'ironore'] as CommodityId[]); return { cause: '新しい探査技術による調査', title: `${nm(c)}で世界有数の${com === 'copper' ? '銅' : com === 'lithium' ? 'リチウム' : com === 'gold' ? '金' : '鉄鉱石'}鉱床を発見`, body: '数年後の生産開始が見込まれ、資源価格の先安観が出ています。当該国では開発投資が増えています。', short: '資源価格の下落圧力、当該国の通貨高', long: '数年後の供給増加', countries: c ? [c] : [], comms: [com], inds: ['mining'], strength: 0.4, duration: 400, spread: 0.01, recovery: 0.004, endCond: '鉱山の稼働' }; },
    apply: (w, e, l, a) => { for (const com of e.comms) a.comSupply[com] = (a.comSupply[com] ?? 0) - 5 * l; if (e.country) { accAdd(a.gapV, e.country, 0.01 * l); accAdd(a.fx, e.country, 0.0002 * l); } } },

  // ===== 社会・人口 =====
  { id: 'pop_boom', name: '人口増加', cat: 'world', imp: 1, dir: 1, cool: 900,
    w: () => 0.12, where: (w, r) => pick(r, ['indra', 'nusalia', 'aztelia', 'alzahra', 'kalahari', 'ocia', 'maplia'] as CountryId[]),
    setup: (w, r, c) => ({ cause: '出生率の回復と移民の受け入れ拡大', title: `${nm(c)}の人口が想定以上に増加、住宅と消費の需要が拡大`, body: '若い世代の増加で住宅・教育・小売の需要が伸びています。', short: '内需株の上昇', long: '潜在成長率の上昇', countries: c ? [c] : [], inds: ['realestate', 'retail'], strength: 0.3, duration: 720, spread: 0.005, recovery: 0.003, endCond: '長期的な人口動態の落ち着き' }),
    apply: (w, e, l, a) => { if (e.country) { accAdd(a.popG, e.country, 0.0012 * l); accAdd(a.hpi, e.country, 0.0002 * l); } } },
  { id: 'aging', name: '少子高齢化', cat: 'world', imp: 1, dir: -1, cool: 1200,
    w: () => 0.1, where: (w, r) => pick(r, ['mizuho', 'hanseong', 'eisen', 'huaron', 'suikai', 'lumiere'] as CountryId[]),
    setup: (w, r, c) => ({ cause: '出生数の減少と平均寿命の延び', title: `${nm(c)}の出生数が過去最少、労働力人口の減少が加速`, body: '働き手の減少で人手不足が深刻になり、社会保障費の増加も懸念されています。医療・介護・ロボット需要は増えています。', short: '介護・医薬・ロボット関連に注目', long: '潜在成長率の低下と賃金上昇', countries: c ? [c] : [], inds: ['pharma', 'robotics'], strength: 0.3, duration: 900, spread: 0.004, recovery: 0.002, endCond: '人口政策の効果' }),
    apply: (w, e, l, a) => { if (e.country) accAdd(a.popG, e.country, -0.0008 * l); a.ind.robotics = (a.ind.robotics ?? 0) + 0.5 * l; } },
  { id: 'urbanization', name: '都市への人口集中', cat: 'realestate', imp: 1, dir: 1, cool: 800,
    w: () => 0.15, where: (w, r) => pick(r, all(w)),
    setup: (w, r, c) => ({ cause: '雇用機会の集中と交通網の整備', title: `${nm(c)}で都市部への人口流入が加速、都心の地価が上昇`, body: '大都市圏の住宅と商業施設の需要が増え、建設や小売に追い風となっています。', short: '不動産・建設・小売株の上昇', long: '地方の人口減少と都市の住宅不足', countries: c ? [c] : [], inds: ['realestate', 'construction', 'conv', 'retail'], strength: 0.3, duration: 480, spread: 0.01, recovery: 0.004, endCond: '住宅供給の増加' }),
    apply: (w, e, l, a) => { if (e.country) { accAdd(a.hpi, e.country, 0.0006 * l); accAdd(a.gapV, e.country, 0.004 * l); } } },
  { id: 'tourism_boom', name: '観光ブーム', cat: 'retail', imp: 2, dir: 1, cool: 400,
    w: () => 0.22, where: (w, r) => weightedPick(r, COUNTRY_DEFS.map((d) => ({ v: d.id, w: d.tour + (d.id === HOME ? 0.6 : 0) }))),
    setup: (w, r, c) => ({ cause: '通貨安と航空路線の拡充、文化の人気', title: `${nm(c)}への旅行者が急増、ホテル・小売・飲食がにぎわう`, body: '海外からの観光客が過去最高を更新し、都市部のホテル稼働率とコンビニ・小売の売上が伸びています。', short: 'ホテル・小売・コンビニ株の上昇', long: '観光関連の投資拡大', countries: c ? [c] : [], inds: ['hotel', 'retail', 'conv', 'aero', 'restaurant'], strength: 0.5, duration: 240, spread: 0.03, recovery: 0.01, endCond: '旅行需要の一巡' }),
    apply: (w, e, l, a) => { if (e.country) { accAdd(a.tourism, e.country, 0.35 * l); } a.ind.hotel = (a.ind.hotel ?? 0) + 3 * l; } },
  { id: 'redevelopment', name: '大規模都市再開発', cat: 'realestate', imp: 2, dir: 1, cool: 600,
    w: () => 0.14, where: (w, r) => weightedPick(r, COUNTRY_DEFS.map((d) => ({ v: d.id, w: (d.id === HOME ? 1.2 : 0.3) + d.tour * 0.3 }))),
    setup: (w, r, c) => ({ cause: '新駅の建設と都市計画の見直し', title: `${nm(c)}の首都圏で大規模再開発、新駅と高層ビル群を建設へ`, body: '再開発地域では人口と商業需要の増加が見込まれ、地価が上がり始めています。コンビニや飲食店の出店も相次いでいます。', short: '不動産・建設株の上昇', long: '地域の人口増加と商業集積', countries: c ? [c] : [], inds: ['construction', 'realestate', 'conv'], strength: 0.4, duration: 480, spread: 0.01, recovery: 0.004, endCond: '開発の完了' }),
    apply: (w, e, l, a) => { if (e.country) { accAdd(a.hpi, e.country, 0.0008 * l); accAdd(a.gapV, e.country, 0.006 * l); accAdd(a.tourism, e.country, 0.05 * l); } a.ind.construction = (a.ind.construction ?? 0) + 1.5 * l; } },
  { id: 'labor_short', name: '労働力不足', cat: 'world', imp: 1, dir: -1, cool: 600,
    w: (w) => 0.08 + w.countries.filter((c) => c.unemp < c.nairu - 0.8).length * 0.08, where: (w, r) => weightedPick(r, w.countries.map((c) => ({ v: c.id, w: Math.max(0.05, c.nairu - c.unemp) }))),
    setup: (w, r, c) => ({ cause: '景気拡大と労働人口の減少', title: `${nm(c)}で深刻な人手不足、賃上げが相次ぐ`, body: '小売・物流・外食を中心に人手が足りず、賃金が上昇しています。コンビニや外食の人件費が増えています。', short: '賃上げによるコスト増、物価上昇', long: '自動化投資の加速', countries: c ? [c] : [], inds: ['robotics', 'conv', 'restaurant', 'logistics'], strength: 0.4, duration: 300, spread: 0.02, recovery: 0.008, endCond: '景気の減速か外国人労働者の受け入れ' }),
    apply: (w, e, l, a) => { if (e.country) accAdd(a.infl, e.country, 0.002 * l); a.ind.robotics = (a.ind.robotics ?? 0) + 1 * l; } },
  { id: 'demand_shift', name: '消費者需要の変化', cat: 'retail', imp: 1, dir: 1, cool: 200,
    w: () => 0.25,
    setup: (w, r) => { const up = pick(r, ['entertainment', 'restaurant', 'beverage', 'hotel', 'retail', 'ev', 'software'] as IndustryId[]); return { cause: '若い世代の価値観と生活様式の変化', title: `${INDUSTRY_MAP[up].name}への支出が拡大、消費の主役が交代`, body: '消費者の関心が移り、関連企業の売上が伸びています。一方で従来型の業態は苦戦しています。', short: `${INDUSTRY_MAP[up].name}関連株の上昇`, long: '業界の勢力図の変化', countries: big(w), inds: [up], strength: 0.3, duration: 300, spread: 0.02, recovery: 0.008, endCond: '流行の一巡' }; },
    apply: (w, e, l, a) => { for (const i of e.inds) a.ind[i] = (a.ind[i] ?? 0) + 5 * l; } },

  // ===== 自然・環境 =====
  { id: 'heatwave', name: '猛暑', cat: 'world', imp: 1, dir: -1, cool: 200,
    w: (w, day) => (season(day) === 1 ? 0.6 : 0.02), where: (w, r) => pick(r, all(w)),
    setup: (w, r, c) => ({ cause: '記録的な高気圧の停滞', title: `${nm(c)}で記録的な猛暑、電力需要がひっ迫`, body: '冷房需要で電力需給が厳しくなる一方、飲料やアイスの売上は大きく伸びています。農作物の生育への影響も心配されています。', short: '飲料・電力株の上昇、農作物価格の上昇', long: '気候変動への適応投資', countries: c ? [c] : [], inds: ['beverage', 'power', 'agri', 'conv'], comms: ['natgas', 'coffee'], strength: 0.3, duration: 40, spread: 0.2, recovery: 0.05, secondary: ['power_short'], endCond: '季節の変わり目' }),
    apply: (w, e, l, a) => { a.ind.beverage = (a.ind.beverage ?? 0) + 4 * l; a.comDemand.natgas = (a.comDemand.natgas ?? 0) + 4 * l; a.comSupply.coffee = (a.comSupply.coffee ?? 0) + 2 * l; } },
  { id: 'drought', name: '干ばつ', cat: 'commodity', imp: 2, dir: -1, cool: 400,
    w: (w, day) => 0.12 + (season(day) === 1 ? 0.2 : 0), where: (w, r) => weightedPick(r, COUNTRY_DEFS.map((d) => ({ v: d.id, w: (d.res.wheat ?? 0) + (d.res.coffee ?? 0) + (d.res.rice ?? 0) }))),
    setup: (w, r, c) => ({ cause: '雨不足が続いたことによる水不足', title: `${nm(c)}で深刻な干ばつ、穀物とコーヒーの収穫が減少`, body: '主要産地の不作で国際価格が上がり、食品メーカーや外食のコストが増えています。', short: '農産物価格の上昇、食品株の下落', long: '灌漑や品種改良への投資', countries: c ? [c] : [], inds: ['agri', 'foodmfg', 'beverage'], comms: ['wheat', 'coffee', 'rice'], strength: 0.5, duration: 180, spread: 0.03, recovery: 0.01, endCond: '降雨と次の収穫' }),
    apply: (w, e, l, a) => { a.comSupply.wheat = (a.comSupply.wheat ?? 0) + 6 * l; a.comSupply.coffee = (a.comSupply.coffee ?? 0) + 10 * l; a.comSupply.rice = (a.comSupply.rice ?? 0) + 3 * l; if (e.country) accAdd(a.gapV, e.country, -0.01 * l); } },
  { id: 'flood', name: '洪水', cat: 'world', imp: 2, dir: -1, cool: 300,
    w: (w, day) => 0.12 + (season(day) === 1 || season(day) === 2 ? 0.15 : 0), where: (w, r) => pick(r, all(w)),
    setup: (w, r, c) => ({ cause: '記録的な豪雨と河川の氾濫', title: `${nm(c)}で大規模な洪水、工場と物流網が被災`, body: '浸水で工場の操業停止や物流の混乱が起きています。保険金の支払いも膨らむ見通しです。', short: '保険株の下落、部品供給の混乱', long: '復興需要による建設の増加', countries: c ? [c] : [], inds: ['insurance', 'logistics', 'construction'], strength: 0.4, duration: 60, spread: 0.3, recovery: 0.04, secondary: ['rebuild'], endCond: '復旧の完了' }),
    apply: (w, e, l, a) => { if (e.country) accAdd(a.gapV, e.country, -0.02 * l); a.ind.insurance = (a.ind.insurance ?? 0) - 4 * l; } },
  { id: 'typhoon', name: '台風', cat: 'world', imp: 2, dir: -1, cool: 120,
    w: (w, day) => (season(day) === 1 || season(day) === 2 ? 0.45 : 0.02), where: (w, r) => pick(r, ['mizuho', 'suikai', 'huaron', 'hanseong', 'hekinan', 'nusalia', 'meridia', 'armelia', 'aztelia'] as CountryId[]),
    setup: (w, r, c) => ({ cause: '大型で強い台風の上陸', title: `大型台風が${nm(c)}に上陸、交通と物流がまひ`, body: '店舗の臨時休業や物流の停止が相次いでいます。復旧後は建設と小売の需要が戻る見込みです。', short: '保険・小売株の下落', long: '復興需要', countries: c ? [c] : [], inds: ['insurance', 'conv', 'logistics', 'construction'], strength: 0.3, duration: 20, spread: 0.6, recovery: 0.1, secondary: ['rebuild'], endCond: '台風の通過と復旧' }),
    apply: (w, e, l, a) => { if (e.country) { accAdd(a.gapV, e.country, -0.012 * l); accAdd(a.tourism, e.country, -0.2 * l); } a.ind.insurance = (a.ind.insurance ?? 0) - 3 * l; } },
  { id: 'crop_fail', name: '農作物の不作', cat: 'commodity', imp: 1, dir: -1, cool: 300,
    w: () => 0.12, where: (w, r) => byRes(w, r, 'rice'),
    setup: (w, r, c) => ({ cause: '天候不順と病害虫', title: `${nm(c)}で米の不作、価格が上昇`, body: '主食の値上がりで家計の負担が増えています。おにぎりや弁当の原価も上がっています。', short: '食品・コンビニのコスト増', long: '備蓄と輸入の拡大', countries: c ? [c] : [], inds: ['agri', 'foodmfg', 'conv'], comms: ['rice'], strength: 0.3, duration: 150, spread: 0.05, recovery: 0.012, endCond: '次の収穫' }),
    apply: (w, e, l, a) => { a.comSupply.rice = (a.comSupply.rice ?? 0) + 8 * l; } },
  { id: 'power_short', name: '電力供給不足', cat: 'world', imp: 2, dir: -1, cool: 400,
    w: (w) => 0.08 + Math.max(0, indUtil(w, 'power') - 0.95) * 4, where: (w, r) => pick(r, all(w)),
    setup: (w, r, c) => ({ cause: '発電所の停止とデータセンターの電力需要の急増', title: `${nm(c)}で電力需給がひっ迫、計画停電の可能性も`, body: '電力価格が上がり、工場やデータセンターの稼働に影響が出ています。発電所の新設が急がれています。', short: '電力・原子力株の上昇、製造業のコスト増', long: '発電投資の拡大', countries: c ? [c] : [], inds: ['power', 'nuclear', 'datacenter'], comms: ['natgas', 'coal', 'uranium'], strength: 0.4, duration: 90, spread: 0.1, recovery: 0.02, endCond: '発電設備の復旧・増設' }),
    apply: (w, e, l, a) => { if (e.country) { accAdd(a.gapV, e.country, -0.01 * l); accAdd(a.infl, e.country, 0.0015 * l); } a.ind.power = (a.ind.power ?? 0) + 4 * l; a.ind.nuclear = (a.ind.nuclear ?? 0) + 3 * l; a.comDemand.natgas = (a.comDemand.natgas ?? 0) + 5 * l; } },
  { id: 'rebuild', name: '大規模復興需要', cat: 'world', imp: 1, dir: 1, cool: 200,
    w: () => 0.02,
    setup: (w, r, c) => ({ cause: '災害からの復旧工事', title: `${nm(c)}で復興需要が本格化、建設資材の需要が増加`, body: '被災地の道路・住宅・工場の再建が始まり、建設会社と資材メーカーの受注が増えています。', short: '建設・資材株の上昇', long: 'インフラの更新', countries: c ? [c] : [], inds: ['construction', 'mining'], comms: ['ironore', 'copper'], strength: 0.3, duration: 240, spread: 0.02, recovery: 0.01, endCond: '復旧工事の完了' }),
    apply: (w, e, l, a) => { if (e.country) accAdd(a.gapV, e.country, 0.01 * l); a.ind.construction = (a.ind.construction ?? 0) + 2 * l; a.comDemand.ironore = (a.comDemand.ironore ?? 0) + 2 * l; } },

  // ===== 地政学・その他 =====
  { id: 'geo_tension', name: '地政学リスクの高まり', cat: 'world', imp: 3, dir: -1, cool: 300,
    w: (w) => 0.2 + w.tension, where: (w, r) => pick(r, ['alzahra', 'volga', 'huaron'] as CountryId[]),
    setup: (w, r, c) => ({ cause: '国境地帯での軍事的な緊張', title: `${nm(c)}周辺で緊張が高まる、原油と金が上昇`, body: '供給不安とリスク回避の動きから、原油・金・安全資産とされる通貨が買われ、株式は売られています。', short: '原油・金・防衛株の上昇、株式全般の下落', long: '防衛費の増加とエネルギー安全保障の強化', countries: c ? [c] : [], inds: ['defense', 'oilgas'], comms: ['crude', 'gold'], strength: 0.5, duration: 120, spread: 0.2, recovery: 0.02, secondary: ['oil_shortage', 'detente'], endCond: '外交交渉の進展' }),
    apply: (w, e, l, a) => { a.tension += 0.004 * l; a.comSupply.crude = (a.comSupply.crude ?? 0) + 3 * l; a.gold += 0.0006 * l; a.worldSenti -= 0.15 * l; a.ind.defense = (a.ind.defense ?? 0) + 4 * l; } },
  { id: 'detente', name: '緊張緩和', cat: 'world', imp: 2, dir: 1, cool: 200,
    w: (w) => w.tension * 1.2,
    setup: (w) => ({ cause: '首脳会談での合意', title: '主要国の首脳会談で緊張緩和に合意、リスク資産に買い戻し', body: '地政学リスクの後退で株式市場に資金が戻り、原油と金は下落しています。', short: '株価の上昇、原油・金の下落', long: '貿易の正常化', countries: big(w), strength: 0.4, duration: 60, spread: 0.3, recovery: 0.04, endCond: '合意の履行' }),
    apply: (w, e, l, a) => { a.tension -= 0.006 * l; a.worldSenti += 0.15 * l; a.gold -= 0.0008 * l; } },
  { id: 'pandemic', name: '新型感染症の拡大', cat: 'crisis', imp: 3, dir: -1, cool: 3000,
    w: () => 0.02,
    setup: (w) => ({ cause: '新しいウイルスの世界的な流行', title: '新型感染症が世界で拡大、各国が渡航制限', body: '旅行と外食の需要が急減する一方、医薬品・ネット通販・クラウドの需要が増えています。', short: '旅行・外食・ホテル株の急落、医薬・IT株の上昇', long: '働き方と消費の構造変化', countries: all(w), inds: ['hotel', 'aero', 'restaurant', 'pharma', 'biotech', 'cloud', 'retail'], strength: 0.8, duration: 300, spread: 0.06, recovery: 0.008, endCond: 'ワクチンの普及' }),
    apply: (w, e, l, a) => { for (const c of w.countries) { accAdd(a.gapV, c.id, -0.035 * l); accAdd(a.tourism, c.id, -0.6 * l); } a.ind.hotel = (a.ind.hotel ?? 0) - 25 * l; a.ind.aero = (a.ind.aero ?? 0) - 20 * l; a.ind.restaurant = (a.ind.restaurant ?? 0) - 10 * l; a.ind.pharma = (a.ind.pharma ?? 0) + 6 * l; a.ind.cloud = (a.ind.cloud ?? 0) + 6 * l; a.worldSenti -= 0.3 * l; a.comDemand.crude = (a.comDemand.crude ?? 0) - 10 * l; } },
  { id: 'cyber_attack', name: '大規模サイバー攻撃', cat: 'tech', imp: 2, dir: -1, cool: 300,
    w: () => 0.15, where: (w, r) => pick(r, all(w)),
    setup: (w, r, c) => ({ cause: '国家的な支援を受けたとみられる攻撃集団', title: `${nm(c)}の金融機関とインフラに大規模サイバー攻撃`, body: '決済の停止や情報流出が起き、セキュリティ投資の拡大が見込まれています。', short: 'セキュリティ株の上昇、金融株の下落', long: '規制強化とセキュリティ需要の増加', countries: c ? [c] : [], inds: ['cyber', 'bank'], strength: 0.3, duration: 60, spread: 0.3, recovery: 0.04, endCond: '被害の復旧' }),
    apply: (w, e, l, a) => { a.ind.cyber = (a.ind.cyber ?? 0) + 8 * l; a.ind.bank = (a.ind.bank ?? 0) - 2 * l; } },
];
export const EVENT_MAP = Object.fromEntries(EVENT_DEFS.map((d) => [d.id, d]));

function avgStress(w: WxState) { return w.countries.reduce((a, c) => a + c.stress, 0) / w.countries.length; }
function worldVal(w: WxState) { let a = 0, t = 0; for (const c of w.countries) { const g = nominalGdp(c); a += c.stkVal * g; t += g; } return a / t; }
function indUtil(w: WxState, id: IndustryId) { const s = w.inds.find((x) => x.id === id)!; return s.dem / s.cap; }
function indStage(w: WxState, id: IndustryId) { return w.inds.find((x) => x.id === id)!.stage; }
function indVal(w: WxState, id: IndustryId) { return w.inds.find((x) => x.id === id)!.val; }

/** 新しいイベントを起こす（1日1回判定）。重要なイベントは同時に増えすぎないよう制限する */
export function maybeStartEvent(w: WxState, day: number, r: Rng, h: EvHost, force?: { id: string; country?: CountryId }): WxEvent | null {
  let def: EventDef | undefined;
  let country: CountryId | null = null;
  if (force) {
    def = EVENT_MAP[force.id];
    if (!def) return null;
    country = force.country ?? (def.where ? def.where(w, r) : null);
  } else {
    if (w.quiet) return null;
    // 1日あたり約7%（年に約17件）。重要度3は同時に2件まで
    if (r.next() > 0.07) return null;
    const active = w.events.filter((e) => !e.ended);
    const major = active.filter((e) => e.importance === 3).length;
    const cands = EVENT_DEFS.filter((d) => (w.cooldown[d.id] ?? -1) <= day && !active.some((e) => e.def === d.id) && !(d.imp === 3 && major >= 2));
    def = weightedPick(r, cands.map((d) => ({ v: d, w: d.w(w, day) * (d.imp === 3 ? 0.6 : 1) }))) ?? undefined;
    if (!def) return null;
    country = def.where ? def.where(w, r) : null;
  }
  const st = def.setup(w, r, country, h);
  if (!st) return null;
  const e: WxEvent = {
    id: w.nextEventId++, def: def.id, name: def.name, day, country, cause: st.cause,
    countries: st.countries ?? (country ? [country] : []), companies: st.companies ?? [], inds: st.inds ?? [], comms: st.comms ?? [],
    importance: def.imp, dir: def.dir, strength: st.strength ?? 0.5, duration: st.duration ?? 120, spread: st.spread ?? 0.05, recovery: st.recovery ?? 0.01,
    secondary: st.secondary ?? [], endCond: st.endCond ?? '影響の自然な減衰', level: 0, peak: false,
  };
  e.title = st.title; e.body = st.body; e.short = st.short; e.long = st.long; e.cat = def.cat;
  w.events.push(e);
  w.cooldown[def.id] = day + def.cool;
  w.eventLog.push({ id: e.id, def: def.id, day, country, name: def.name });
  if (w.eventLog.length > 600) w.eventLog.splice(0, w.eventLog.length - 600);
  def.once?.(w, e, h, r);
  return e;
}

/** 発生中のイベントの効き具合を更新し、効果を受け皿へ足し込む。終わったイベントを返す */
export function applyEvents(w: WxState, day: number, a: EvAcc, r: Rng, h: EvHost): { ended: WxEvent[]; spawned: WxEvent[] } {
  const ended: WxEvent[] = [], spawned: WxEvent[] = [];
  for (const e of w.events) {
    if (e.ended) continue;
    const age = day - e.day;
    if (!e.peak) { e.level += e.spread * (1 - e.level) + 0.02; if (e.level >= 0.97) { e.level = 1; e.peak = true; } }
    else if (age > e.duration * 0.4) {
      // 国や企業の対応で回復が早まる（金融支援・利下げ・増産など）
      const country = e.country ? C(w, e.country) : null;
      const helped = country ? (country.cbStance === 'emergency' || country.cbStance === 'cut' || country.cbStance === 'qe' || country.policies.some((p) => p.kind === 'rescue' || p.kind === 'stimulus')) : false;
      e.level *= 1 - e.recovery * (helped && e.dir < 0 ? 1.6 : 1);
    }
    if (age > e.duration * 2.5) e.level *= 0.9;
    const def = EVENT_MAP[e.def];
    def?.apply(w, e, e.level * e.strength, a);
    if (e.level < 0.03 && e.peak) {
      e.ended = day;
      ended.push(e);
      // 二次的影響：経済状態に応じて確率的に起きる
      for (const sid of e.secondary) {
        const sd = EVENT_MAP[sid];
        if (!sd || (w.cooldown[sid] ?? -1) > day) continue;
        const p = clamp(0.15 + sd.w(w, day) * 0.25, 0, 0.7);
        if (r.next() < p) { const s2 = maybeStartEvent(w, day, r, h, { id: sid, country: e.country ?? undefined }); if (s2) spawned.push(s2); }
      }
    }
  }
  // 終わったイベントは一定期間だけ残す
  w.events = w.events.filter((e) => !e.ended || day - e.ended < 120);
  return { ended, spawned };
}
