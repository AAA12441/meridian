// 拠点（店舗・工場・駐車場など）を1つ建設する前の見積もり（v26.1）
// ・建設費は buildUnit が実際に払う額と同じ（FirmSim.unitCost）。内訳は業種ごとの標準的な割合で分けた目安
// ・売上・利益の見込みは operateDay の式を雑音なしで再現し、事業の実績で補正する
// ・乱数を使わず、会社の状態を変えない
import type { Ctx } from './model';
import { MONTH, TAX_RATE, YEAR, clamp, metrics, needStaff, wageK } from './model';
import { FIRM_IND } from './industries';
import { abroadFactors } from './abroad';
import { convLinked } from '../features';
import type { Firm, Segment } from './types';
import type { FirmSim } from './sim';

type Parts = [string, number][];
/** 建設費の内訳の割合（業種ごと。合計1） */
const SHOP: Parts = [['物件の取得・保証金', 0.3], ['内装・建築工事', 0.4], ['設備・什器', 0.22], ['開業準備・許認可', 0.08]];
const OFFICE: Parts = [['事務所の取得・保証金', 0.15], ['内装・工事', 0.2], ['機器・システム', 0.45], ['採用・立ち上げ', 0.2]];
const FACTORY: Parts = [['土地取得', 0.12], ['建屋の建設', 0.3], ['製造設備', 0.5], ['設計・許認可・試運転', 0.08]];
const FIN: Parts = [['店舗・事務所', 0.3], ['内装・工事', 0.15], ['システム・機器', 0.4], ['許認可・立ち上げ', 0.15]];
const PARTS: Partial<Record<string, Parts>> = {
  parking: [['土地の造成・舗装', 0.35], ['区画・照明工事', 0.2], ['精算機・ゲート・カメラ', 0.35], ['設計・許認可', 0.1]],
  laundry: [['物件の取得・保証金', 0.15], ['内装・給排水工事', 0.25], ['洗濯機・乾燥機', 0.52], ['開業準備', 0.08]],
  hotel: [['土地取得', 0.2], ['建物の建設', 0.55], ['客室・厨房の設備', 0.18], ['設計・許認可・開業準備', 0.07]],
  care: [['土地・建物の取得', 0.35], ['改修・バリアフリー工事', 0.35], ['介護設備・送迎車', 0.22], ['指定申請・開業準備', 0.08]],
  ec: [['倉庫の確保・保証金', 0.15], ['棚・梱包設備', 0.25], ['サイト・システム開発', 0.4], ['仕入れ・立ち上げ', 0.2]],
  datacenter: [['土地取得', 0.1], ['建屋・電源・冷却工事', 0.4], ['サーバー・ネットワーク機器', 0.45], ['設計・許認可', 0.05]],
  telecom: [['基地局の用地', 0.08], ['鉄塔・局舎の工事', 0.32], ['通信機器', 0.52], ['免許・設計', 0.08]],
  robot: FACTORY, semi: [['土地取得', 0.05], ['クリーンルーム・建屋', 0.25], ['製造装置', 0.65], ['設計・立ち上げ', 0.05]],
  parts: FACTORY, auto: [['土地取得', 0.1], ['工場の建設', 0.3], ['生産ライン・ロボット', 0.52], ['設計・試運転', 0.08]], food: FACTORY,
  logistics: [['土地取得', 0.3], ['倉庫の建設', 0.4], ['仕分け・搬送設備', 0.22], ['設計・許認可', 0.08]],
  construction: [['事務所・資材置き場', 0.2], ['事務所の工事', 0.1], ['重機・車両', 0.55], ['許認可・立ち上げ', 0.15]],
  devel: [['用地の取得', 0.4], ['建物の建設', 0.5], ['設備', 0.05], ['設計・許認可・販売準備', 0.05]],
  solar: [['用地の取得・造成', 0.15], ['架台・工事', 0.25], ['太陽光パネル・変換装置', 0.52], ['系統連系・許認可', 0.08]],
  power: [['用地の取得', 0.08], ['発電所の建設', 0.35], ['発電・送電設備', 0.5], ['設計・許認可', 0.07]],
  shipping: [['船体の建造', 0.7], ['機関・航海設備', 0.22], ['艤装・検査', 0.05], ['船員の確保・準備', 0.03]],
  airline: [['機体の購入', 0.85], ['内装・装備', 0.07], ['整備・部品', 0.05], ['乗員訓練・認可', 0.03]],
  space: [['施設の確保', 0.1], ['試験設備', 0.3], ['開発費（機体・衛星）', 0.5], ['許認可・保険', 0.1]],
  pharma: [['研究施設', 0.15], ['研究・試験設備', 0.25], ['研究開発・治験', 0.5], ['許認可申請', 0.1]],
  sier: OFFICE, ai: [['事務所の取得・保証金', 0.1], ['内装・工事', 0.1], ['計算用サーバー', 0.55], ['採用・立ち上げ', 0.25]],
  game: OFFICE, saas: OFFICE, security: [['センターの取得・保証金', 0.15], ['内装・電源工事', 0.2], ['監視システム', 0.45], ['採用・訓練', 0.2]],
  bank: FIN, securities: FIN, insurance: FIN, invest: [['事務所の取得・保証金', 0.2], ['内装', 0.1], ['システム', 0.3], ['ファンドの組成・許認可', 0.4]], am: OFFICE,
  super: SHOP, drug: SHOP, restaurant: [['物件の取得・保証金', 0.25], ['内装工事', 0.35], ['厨房機器', 0.3], ['開業準備・許可', 0.1]], gym: SHOP, school: SHOP, conv: SHOP,
};

const SCEN = [
  { id: 'opt', name: '楽観', dem: 1.12, rampK: 0.85 },
  { id: 'std', name: '標準', dem: 1, rampK: 1 },
  { id: 'pess', name: '悲観', dem: 0.8, rampK: 1.35 },
] as const;
export type Level = '低' | '中' | '高';

export interface UnitQuote {
  unitName: string; segName: string;
  /** 建設費（実際に払う額）と内訳の目安 */
  cost: number; parts: { name: string; amount: number }[];
  /** 建設費の決まり方（物価・海外） */
  priceNote: string;
  staff: number; laborMo: number; fixedMo: number; depMo: number;
  buildDays: number; doneDay: number; ramp: number;
  /** 拠点の数：いま・建設中・完成後 */
  unitsNow: number; unitsBuilding: number; unitsAfter: number;
  /** 立ち上がり後の月間（標準）：売上・粗利・営業利益 */
  revMo: number; gpMo: number; opMo: number;
  scen: { id: string; name: string; revMo: number; opMo: number; payYears: number | null }[];
  payYears: number | null;
  risk: { level: Level; reasons: string[] };
  cashNow: number; cashAfter: number; minCash: number; monthCost: number;
  /** 建設できない理由（なければ undefined） */
  block?: string;
}

/** 回収までの年数：建設期間は収入なし、完成後は立ち上がり（ramp 日）で満額に近づく */
function payback(cost: number, buildDays: number, ramp: number, gpMo: number, fixedMo: number, laborMo: number, depMo: number): number | null {
  const Bm = Math.ceil(buildDays / MONTH);
  let cum = 0;
  for (let t = 1; t <= 12 * 40; t++) {
    let op: number;
    if (t <= Bm) op = -(fixedMo * 0.3) - laborMo * 0.5;
    else { const age = (t - Bm) * MONTH - MONTH / 2; op = gpMo * Math.pow(clamp(age / Math.max(1, ramp), 0.05, 1), 0.7) - fixedMo - laborMo - depMo; }
    cum += (op > 0 ? op * (1 - TAX_RATE) : op) + (t > Bm ? depMo : 0);
    if (cum >= cost) return t / 12;
  }
  return null;
}

export function unitQuote(sim: FirmSim, f: Firm, s: Segment): UnitQuote | null {
  const d = FIRM_IND[s.ind];
  if (!d || d.id === 'holding' || convLinked(d.id)) return null;
  const ctx: Ctx = sim.ctx();
  const cost = sim.unitCost(s);
  const parts = (PARTS[d.id] ?? SHOP).map(([name, k]) => ({ name, amount: Math.round(cost * k) }));
  parts[parts.length - 1].amount += cost - parts.reduce((a, x) => a + x.amount, 0); // 端数を合わせる

  // ---- 売上の見込み（operateDay と同じ式・雑音なし）
  const ind = ctx.ind(d.wx), ev = ctx.evFx(d.wx);
  let dem = 1 + d.beta * ((ctx.gdp - 2) * 0.035 + ctx.senti * 0.05);
  dem *= clamp(1 + ind.dg * 0.5 + (ind.util - 0.9) * 0.4, 0.7, 1.35);
  dem *= 1 - clamp(d.rate * (ctx.rate - 2) * 0.012, -0.12, 0.15);
  if (d.id === 'hotel' || d.id === 'airline') dem *= 1 + (ctx.tourism - 1) * 0.6;
  if (ctx.state === 'crisis' || ctx.state === 'bust') dem *= 1 - 0.06 * d.beta;
  let fxm = 1, mkt = d.market;
  if (s.cty) {
    const c = ctx.cty(s.cty);
    fxm = c.fxIdx;
    dem *= 1 + (c.growth - 2) * 0.03 * Math.max(0.3, d.beta) - (c.phase === 'crisis' || c.phase === 'depression' ? 0.1 : 0);
    mkt = d.market * c.gdpRatio;
  } else fxm = 1 + d.exp * (ctx.yenWeak - 1) * 0.7;
  let ab: ReturnType<typeof abroadFactors> | null = null;
  if (s.cty && s.mode) { const cc = ctx.cond?.(s.cty); if (cc) ab = abroadFactors(s.mode, cc, d); }
  const segShare = (s.rev30 * (YEAR / MONTH) / 1.5) / Math.max(1, mkt * ctx.cpi);
  const sat = 1 / (1 + Math.pow(segShare / Math.max(0.01, d.shareCap), 4));
  const qm = 0.75 + f.quality / 200, bm = 0.92 + f.brand / 600;
  const policyPrice = f.policy === 'share' ? 0.97 : f.policy === 'margin' ? 1.02 : 1;
  const policyVol = f.policy === 'share' ? 1.06 : f.policy === 'margin' ? 0.97 : 1;
  const baseNow = d.base ? Math.max(0.25, s.base) : 1;
  const baseSteady = d.base ? Math.max(baseNow, d.base * (0.6 + f.quality / 125)) : 1;
  const k0 = (d.unitRev / YEAR) * dem * qm * bm * sat * fxm * ev.rev * policyVol * ctx.cpi * (ab ? ab.rev : 1) * (f.fit ?? 1);
  // 実績で補正（事業がひと月以上動いていれば、実際の売上と式の売上の比。0.6〜1.4倍）
  const mature = Math.pow(clamp(s.age / d.ramp, 0.05, 1), 0.7);
  const w = s.units * (s.k ?? 1) * mature;
  const capRate = Math.pow(clamp(f.emp / Math.max(1e-6, needStaff(f)), 0.1, 1), 0.8);
  const calib = w > 0.2 && s.rev30 > 0 && s.age > MONTH * 2 ? clamp(s.rev30 / Math.max(1, k0 * baseNow * capRate * w * MONTH), 0.6, 1.4) : 1;
  let gm = d.gm * policyPrice + ind.dm * 0.6 - d.oil * (ctx.oil / 100 - 1) - (ev.cost - 1) * (1 - d.gm) + clamp(segShare * 0.15, 0, 0.03) + (ab ? ab.gmAdj : 0);
  gm = clamp(gm, 0.02, 0.97);

  // ---- 費用（月間）
  const fixedMo = (d.fixed / YEAR) * ctx.cpi * (s.cty ? fxm : 1) * (ab ? ab.fixed : 1) * MONTH;
  const laborMo = (d.staff * d.wage * wageK(ctx)) / YEAR * MONTH;
  const life = Math.max(3, FIRM_IND[f.segs[0]?.ind ?? s.ind].life);
  const depMo = cost / (life * YEAR) * MONTH;
  const buildDays = sim.buildDays(d);

  const steady = (kD: number) => { const rev = k0 * baseSteady * calib * MONTH * kD; const gp = rev * gm; return { rev, gp, op: gp - fixedMo - laborMo - depMo }; };
  const scen = SCEN.map((sc) => { const st = steady(sc.dem); return { id: sc.id, name: sc.name, revMo: st.rev, opMo: st.op, payYears: payback(cost, buildDays, d.ramp * sc.rampK, st.gp, fixedMo, laborMo, depMo) }; });
  const std = steady(1);
  const payYears = scen[1].payYears;

  // ---- 資金とリスク
  const m = metrics(f);
  const monthCost = Math.max(1, (m.rev - m.op) / 12);
  const minCash = sim.minCash(f);
  const cashAfter = f.cash - cost;
  const reasons: string[] = [];
  let sc = 0;
  if (payYears === null) { sc += 3; reasons.push('いまの需要では建設費を回収できない見込みです'); }
  else if (payYears > d.life * 0.8) { sc += 2; reasons.push(`回収に約${payYears.toFixed(1)}年かかり、耐用年数（${d.life}年）に近い`); }
  else if (payYears > 6) { sc += 1; reasons.push(`回収に約${payYears.toFixed(1)}年かかる`); }
  if (scen[2].opMo < 0) { sc += 1; reasons.push('需要が2割落ちると、この拠点は赤字になります'); }
  if (cashAfter < minCash) { sc += 2; reasons.push('建設後の会社の現金が、運転資金の目安を下回ります'); }
  else if (cashAfter < monthCost * 3) { sc += 1; reasons.push(`建設後の現金は月の経費の約${(Math.max(0, cashAfter) / monthCost).toFixed(1)}か月分です`); }
  if (ctx.state === 'recession' || ctx.state === 'crisis' || ctx.state === 'bust' || ctx.gdp < 0) { sc += 1; reasons.push(`景気が悪い局面です（成長率 ${ctx.gdp.toFixed(1)}%）`); }
  if (sat < 0.7) { sc += 1; reasons.push('市場のシェアが上限に近く、売上が伸びにくい'); }
  if (f.emp + d.staff < needStaff(f) + d.staff * 0.5 && d.staff >= 1) reasons.push(`完成までに約${Math.ceil(d.staff)}人の従業員が必要です`);
  const level: Level = sc >= 3 ? '高' : sc >= 1 ? '中' : '低';

  let block: string | undefined;
  if (f.state !== 'active') block = '会社が経営中ではありません';
  else if (!sim.controls(f)) block = '経営権がないため、建設を決められません';
  else if (f.cash < cost) block = `会社の現金が ${Math.ceil((cost - f.cash) / 1e4).toLocaleString('ja-JP')}万円 足りません（資金調達のタブで借入・増資ができます）`;

  const notes = [`業種の標準の建設費 ${Math.round(d.unitCost / 1e4).toLocaleString('ja-JP')}万円 × 物価の水準 ${(ctx.cpi * 100).toFixed(0)}%（開始時＝100%）`];
  if (s.cty) notes.push('海外のため1.2倍');
  return {
    unitName: d.unit, segName: d.name, cost, parts, priceNote: notes.join('・'),
    staff: d.staff, laborMo, fixedMo, depMo, buildDays, doneDay: sim.day + buildDays, ramp: d.ramp,
    unitsNow: s.units, unitsBuilding: s.building.length, unitsAfter: s.units + s.building.length + 1,
    revMo: std.rev, gpMo: std.gp, opMo: std.op, scen, payYears,
    risk: { level, reasons }, cashNow: f.cash, cashAfter, minCash, monthCost, block,
  };
}
