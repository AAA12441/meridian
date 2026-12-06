// 会社のイベント（v14）。データ定義で1件ずつ足せる。重みは業種・規模・状態・世界経済で変わる。
// 効果は会社の売上・原価・品質・処理能力に期限つきで掛ける（f.fx）か、特別損益として現金と損益に同額入れる。
import type { FirmIndDef } from './industries';
import type { Ctx } from './model';
import { clamp, metrics } from './model';
import type { FirmSim } from './sim';
import type { Firm, FirmIndId, Stage } from './types';
import { ipoWeak } from './ipo';

export interface FirmEvCtx { sim: FirmSim; f: Firm; ctx: Ctx; day: number; stage: Stage; d: FirmIndDef; m: ReturnType<typeof metrics> }
export interface FirmEvent {
  id: string;
  cat: EvCat;
  name: string;
  w(e: FirmEvCtx): number;
  run(e: FirmEvCtx): void;
  resolve?(e: FirmEvCtx, choice: number, data: Record<string, number | string>): void;
}
export type EvCat = 'sales' | 'rd' | 'people' | 'ops' | 'legal' | 'finance' | 'listing' | 'global' | 'industry';
export const EV_CAT_NAME: Record<EvCat, string> = { sales: '売上・顧客', rd: '研究開発・技術', people: '人材・組織', ops: '運営・品質', legal: '法務・不祥事', finance: '財務・資本', listing: '上場・株主', global: '海外', industry: '業界' };

interface Simple {
  id: string; cat: EvCat; name: string;
  /** 発生の重み（1が標準） */
  w?: number;
  /** 業種のしぼり込み（グループか業種id） */
  only?: (FirmIndId | 'service' | 'tech' | 'industry' | 'finance')[];
  /** 条件 */
  when?: (e: FirmEvCtx) => boolean;
  /** 重みの倍率（景気・規模など） */
  mul?: (e: FirmEvCtx) => number;
  text: string;
  tone: 'pos' | 'neg' | 'neu';
  rev?: number; cost?: number; quality?: number; cap?: number; days?: number;
  /** 特別損益（月の売上に対する比率。負は損失） */
  extra?: number;
  /** 状態の変化（加算） */
  brand?: number; trust?: number; morale?: number; comp?: number; gov?: number; patents?: number;
  /** 退職者の比率 */
  quit?: number;
  news?: number;
}

const monthRev = (e: FirmEvCtx) => Math.max(e.m.rev, 1e7) / 12;
const inOnly = (e: FirmEvCtx, s: Simple) => !s.only || s.only.some((x) => x === e.f.ind || x === e.d.group || e.f.segs.some((g) => g.ind === x));
const boom = (e: FirmEvCtx) => (e.ctx.state === 'boom' || e.ctx.state === 'expansion' ? 1.6 : e.ctx.state === 'recession' || e.ctx.state === 'crisis' || e.ctx.state === 'bust' ? 0.5 : 1);
const bust = (e: FirmEvCtx) => (e.ctx.state === 'recession' || e.ctx.state === 'crisis' || e.ctx.state === 'bust' ? 2 : e.ctx.state === 'boom' ? 0.5 : 1);
const big = (e: FirmEvCtx) => 0.5 + e.stage * 0.2;
const listed = (e: FirmEvCtx) => e.f.listing.status === 'listed';
const sloppy = (e: FirmEvCtx) => clamp(1.6 - e.f.comp / 80 - e.f.gov / 200, 0.2, 2);

function apply(e: FirmEvCtx, s: Simple) {
  const { sim, f } = e;
  const days = s.days ?? 60;
  if (s.rev) sim.fxAdd(f, 'rev', 1 + s.rev, days, s.name);
  if (s.cost) sim.fxAdd(f, 'cost', 1 + s.cost, days, s.name);
  if (s.quality) sim.fxAdd(f, 'quality', 1 + s.quality, days, s.name);
  if (s.cap) sim.fxAdd(f, 'cap', 1 + s.cap, days, s.name);
  if (s.brand) f.brand = clamp(f.brand + s.brand, 0, 100);
  if (s.trust) f.trust = clamp(f.trust + s.trust, 0, 100);
  if (s.morale) f.morale = clamp(f.morale + s.morale, 0, 100);
  if (s.comp) f.comp = clamp(f.comp + s.comp, 0, 100);
  if (s.gov) f.gov = clamp(f.gov + s.gov, 0, 100);
  if (s.patents) f.patents += s.patents;
  if (s.quit) f.emp = Math.max(0, Math.round(f.emp * (1 - s.quit)));
  const effs: string[] = [];
  if (s.rev) effs.push(`売上 ${s.rev > 0 ? '+' : ''}${Math.round(s.rev * 100)}%（約${days}日）`);
  if (s.cost) effs.push(`原価 ${s.cost > 0 ? '+' : ''}${Math.round(s.cost * 100)}%（約${days}日）`);
  if (s.cap) effs.push(`処理能力 ${s.cap > 0 ? '+' : ''}${Math.round(s.cap * 100)}%`);
  if (s.quit) effs.push(`従業員の${Math.round(s.quit * 100)}%が退職`);
  sim.note(f, `${s.text}${effs.length ? `（${effs.join('・')}）` : ''}`, s.tone, 'event');
  if (s.extra) sim.extra(f, Math.round(monthRev(e) * s.extra), s.name);
  if (s.news && (e.stage >= 3 || listed(e))) sim.h.news({ title: `${f.name}：${s.name}`, body: s.text, importance: s.news as 1 | 2 | 3, tone: s.tone, sectors: [e.d.sector], companies: f.listing.cid ? [f.listing.cid] : [], kind: 'company' });
  if (listed(e) && f.listing.cid) { const c = sim.h.company(f.listing.cid); if (c) c.pendingShock += clamp((s.rev ?? 0) * 0.4 - (s.cost ?? 0) * 0.3 + (s.extra ?? 0) * 0.03 + (s.trust ?? 0) * 0.004, -0.15, 0.15); }
}

const S: Simple[] = [
  // ---- 売上・顧客（20）
  { id: 'big_order', cat: 'sales', name: '大口受注', text: '大口の注文を獲得しました', tone: 'pos', rev: 0.15, days: 40, w: 1.2, mul: boom },
  { id: 'lost_client', cat: 'sales', name: '主要顧客の離脱', text: '主要な取引先が他社に乗り換えました', tone: 'neg', rev: -0.1, days: 90, mul: bust },
  { id: 'viral', cat: 'sales', name: 'SNSで話題', text: '商品・サービスがSNSで話題になりました', tone: 'pos', rev: 0.12, days: 30, brand: 4, only: ['service', 'game', 'ec'] },
  { id: 'bad_review', cat: 'sales', name: '悪い口コミの拡散', text: '悪い口コミが広がり、客足が鈍っています', tone: 'neg', rev: -0.07, days: 45, brand: -3, only: ['service', 'game', 'ec'], mul: (e) => clamp(1.5 - e.f.quality / 80, 0.3, 1.5) },
  { id: 'price_war', cat: 'sales', name: '値下げ競争', text: '競合が値下げを仕掛け、価格競争になりました', tone: 'neg', rev: -0.06, cost: 0.02, days: 90, mul: (e) => 0.6 + e.ctx.ind(e.d.wx).util * 0 + (e.d.barrier < 0.4 ? 1 : 0.5) },
  { id: 'competitor_exit', cat: 'sales', name: '競合の撤退', text: '競合の1社が市場から撤退し、顧客が流れてきました', tone: 'pos', rev: 0.08, days: 120, mul: bust },
  { id: 'new_competitor', cat: 'sales', name: '新規参入', text: '大手が同じ市場に参入してきました', tone: 'neg', rev: -0.05, days: 180, mul: boom },
  { id: 'campaign_hit', cat: 'sales', name: 'キャンペーンが好評', text: '販売キャンペーンが好評でした', tone: 'pos', rev: 0.07, days: 30, when: (e) => e.f.adBudget > 0 },
  { id: 'seasonal_up', cat: 'sales', name: '季節需要', text: '季節的な需要の高まりで売上が伸びています', tone: 'pos', rev: 0.05, days: 30, only: ['service'] },
  { id: 'seasonal_down', cat: 'sales', name: '天候不順', text: '天候不順で客足が落ちています', tone: 'neg', rev: -0.05, days: 20, only: ['service', 'food'] },
  { id: 'gov_contract', cat: 'sales', name: '官公庁の案件を受注', text: '官公庁の大型案件を受注しました', tone: 'pos', rev: 0.12, days: 120, only: ['sier', 'security', 'construction', 'telecom', 'space'], news: 1 },
  { id: 'partner_deal', cat: 'sales', name: '業務提携', text: '大手企業と業務提携し、販路が広がりました', tone: 'pos', rev: 0.06, days: 240, brand: 3, mul: big, news: 1 },
  { id: 'subscription_up', cat: 'sales', name: '解約率の低下', text: '解約率が下がり、契約が積み上がっています', tone: 'pos', rev: 0.05, days: 180, only: ['saas', 'telecom', 'gym', 'security'] },
  { id: 'churn_up', cat: 'sales', name: '解約の増加', text: '解約が増えています', tone: 'neg', rev: -0.05, days: 120, only: ['saas', 'telecom', 'gym'], mul: bust },
  { id: 'inbound', cat: 'sales', name: '訪日客の増加', text: '海外からの旅行者が増え、売上が伸びています', tone: 'pos', rev: 0.1, days: 60, only: ['hotel', 'restaurant', 'airline', 'drug'], mul: (e) => clamp(e.ctx.tourism, 0.5, 2) },
  { id: 'event_demand', cat: 'sales', name: '大型イベントの特需', text: '近くで大型イベントがあり、特需が発生しました', tone: 'pos', rev: 0.2, days: 10, only: ['hotel', 'restaurant', 'parking', 'conv', 'super'] },
  { id: 'big_client_bankrupt', cat: 'sales', name: '取引先の倒産', text: '取引先が倒産し、売掛金の一部が回収できなくなりました', tone: 'neg', extra: -0.15, mul: bust },
  { id: 'export_order', cat: 'sales', name: '海外からの受注', text: '海外の企業から大口の注文が入りました', tone: 'pos', rev: 0.1, days: 60, only: ['industry'], mul: (e) => (e.ctx.yenWeak > 1.05 ? 1.8 : 0.8) },
  { id: 'ec_sale', cat: 'sales', name: '大型セール', text: '大型セールで売上が大きく伸びました', tone: 'pos', rev: 0.25, days: 7, only: ['ec', 'super', 'drug'] },
  { id: 'loyalty', cat: 'sales', name: '会員制度が好調', text: 'ポイント・会員制度の利用者が増えています', tone: 'pos', rev: 0.03, days: 240, brand: 2, only: ['service'] },
  // ---- 研究開発・技術（14）
  { id: 'patent', cat: 'rd', name: '特許の取得', text: '研究開発の成果が特許になりました', tone: 'pos', patents: 1, quality: 0.03, days: 240, when: (e) => e.f.rdBudget > 0, mul: (e) => clamp(e.f.rdStock / Math.max(1e7, e.m.rev * 0.05), 0.2, 3) },
  { id: 'breakthrough', cat: 'rd', name: '技術の飛躍', text: '研究開発で大きな成果が出て、新製品の評価が高まっています', tone: 'pos', rev: 0.12, days: 360, patents: 2, brand: 4, w: 0.3, when: (e) => e.f.rdBudget > e.m.rev * 0.05, news: 2 },
  { id: 'rd_fail', cat: 'rd', name: '開発の失敗', text: '期待していた開発計画が失敗に終わりました', tone: 'neg', extra: -0.1, w: 0.6, when: (e) => e.f.rdBudget > 0 },
  { id: 'launch_hit', cat: 'rd', name: '新製品がヒット', text: '新製品・新サービスがヒットしています', tone: 'pos', rev: 0.15, days: 120, brand: 5, mul: (e) => clamp(e.f.quality / 60, 0.3, 1.6), news: 1 },
  { id: 'launch_flop', cat: 'rd', name: '新製品が不振', text: '新製品の売れ行きが不振です', tone: 'neg', rev: -0.04, days: 90, extra: -0.05 },
  { id: 'ai_adopt', cat: 'rd', name: 'AIの導入', text: '業務にAIを導入し、作業の効率が上がりました', tone: 'pos', cost: -0.03, days: 360, cap: 0.05, mul: (e) => 0.5 + e.stage * 0.15 },
  { id: 'tech_obsolete', cat: 'rd', name: '技術の陳腐化', text: '新しい技術の登場で、主力製品が古くなりつつあります', tone: 'neg', rev: -0.08, days: 240, only: ['tech', 'industry'], mul: (e) => clamp(1.4 - e.f.rdStock / Math.max(1e7, e.m.rev * 0.1), 0.3, 1.5) },
  { id: 'open_source', cat: 'rd', name: '無料の競合技術', text: '同じ機能を持つ無料のソフトウェアが広まっています', tone: 'neg', rev: -0.06, days: 180, only: ['saas', 'ai', 'security', 'game'] },
  { id: 'bug', cat: 'rd', name: '重大な不具合', text: '製品に重大な不具合が見つかり、対応に追われています', tone: 'neg', rev: -0.05, days: 30, extra: -0.06, trust: -3, only: ['tech'], mul: (e) => clamp(1.5 - e.f.quality / 70, 0.3, 1.8) },
  { id: 'chip_short', cat: 'rd', name: '半導体の不足', text: '部品の半導体が手に入りにくくなっています', tone: 'neg', cap: -0.15, cost: 0.05, days: 90, only: ['auto', 'parts', 'robot', 'datacenter', 'telecom'] },
  { id: 'clinical_ok', cat: 'rd', name: '臨床試験の成功', text: '新薬の臨床試験が成功しました', tone: 'pos', rev: 0.2, days: 480, patents: 3, brand: 6, only: ['pharma'], w: 0.5, news: 2 },
  { id: 'clinical_ng', cat: 'rd', name: '臨床試験の失敗', text: '新薬候補の臨床試験が失敗しました', tone: 'neg', extra: -0.3, only: ['pharma'], w: 0.5, news: 2 },
  { id: 'launch_rocket', cat: 'rd', name: '打ち上げ成功', text: 'ロケット・衛星の打ち上げに成功しました', tone: 'pos', rev: 0.1, days: 240, brand: 8, only: ['space'], news: 2 },
  { id: 'launch_fail', cat: 'rd', name: '打ち上げ失敗', text: '打ち上げに失敗し、機体を失いました', tone: 'neg', extra: -0.6, trust: -5, only: ['space'], w: 0.6, news: 2 },
  // ---- 人材・組織（14）
  { id: 'star_hire', cat: 'people', name: '優秀な人材の入社', text: '業界で有名な技術者が入社しました', tone: 'pos', quality: 0.05, days: 360, morale: 3, mul: (e) => clamp(e.f.brand / 40, 0.3, 2) },
  { id: 'key_quit', cat: 'people', name: '中核社員の退職', text: '中核の社員が競合他社に移りました', tone: 'neg', quality: -0.04, days: 180, morale: -4, mul: (e) => clamp(1.6 - e.f.morale / 60, 0.3, 2) },
  { id: 'mass_quit', cat: 'people', name: '大量退職', text: '職場の不満から退職が相次いでいます', tone: 'neg', quit: 0.08, morale: -6, mul: (e) => (e.f.morale < 40 ? 3 : 0.1) },
  { id: 'strike', cat: 'people', name: '労使交渉の決裂', text: '賃上げ交渉がまとまらず、一部の業務が止まりました', tone: 'neg', cap: -0.2, days: 10, morale: -5, mul: (e) => (e.f.emp > 500 ? 1 : 0.1) * clamp(e.ctx.infl / 2, 0.5, 2) },
  { id: 'wage_hike', cat: 'people', name: '賃上げ要求', text: '物価上昇を受けて賃上げを行いました', tone: 'neu', cost: 0.02, days: 360, morale: 6, mul: (e) => clamp(e.ctx.infl / 2, 0.3, 3) },
  { id: 'hire_hard', cat: 'people', name: '採用難', text: '人手不足で採用が思うように進みません', tone: 'neg', cap: -0.06, days: 90, mul: (e) => clamp(4 - e.ctx.unemp, 0.2, 3) },
  { id: 'best_employer', cat: 'people', name: '働きやすい会社に選出', text: '働きやすい会社のランキングに選ばれました', tone: 'pos', morale: 8, brand: 3, mul: (e) => clamp(e.f.morale / 60, 0.2, 1.5) },
  { id: 'harassment', cat: 'people', name: 'ハラスメントの告発', text: '社内のハラスメントが告発されました', tone: 'neg', morale: -8, trust: -5, extra: -0.03, mul: sloppy, news: 1 },
  { id: 'overwork', cat: 'people', name: '長時間労働の是正勧告', text: '長時間労働について労働基準監督署から是正勧告を受けました', tone: 'neg', cost: 0.03, days: 180, comp: -6, trust: -3, mul: (e) => (e.f.emp > e.f.empTarget * 0.9 ? 0.5 : 2) * sloppy(e) },
  { id: 'training', cat: 'people', name: '研修の成果', text: '社員研修の成果で生産性が上がっています', tone: 'pos', cap: 0.05, days: 240, morale: 2 },
  { id: 'remote', cat: 'people', name: '働き方の改革', text: '在宅勤務を広げ、オフィス費用が減りました', tone: 'pos', cost: -0.02, days: 360, morale: 4, only: ['tech', 'finance'] },
  { id: 'succession', cat: 'people', name: '幹部の育成', text: '次世代の幹部候補が育っています', tone: 'pos', gov: 4, morale: 2, mul: big },
  { id: 'union', cat: 'people', name: '労働組合の結成', text: '社内で労働組合が結成されました', tone: 'neu', cost: 0.01, days: 480, morale: 3, mul: (e) => (e.f.emp > 300 ? 1 : 0.1) },
  { id: 'min_wage', cat: 'people', name: '最低賃金の引き上げ', text: '最低賃金の引き上げで人件費が上がりました', tone: 'neg', cost: 0.03, days: 480, only: ['restaurant', 'super', 'drug', 'conv', 'laundry', 'care', 'hotel'], mul: (e) => clamp(e.ctx.infl / 1.5, 0.5, 3) },
  // ---- 運営・品質（16）
  { id: 'recall', cat: 'ops', name: '製品の回収', text: '製品に不具合があり、自主回収を行います', tone: 'neg', extra: -0.2, rev: -0.08, days: 60, trust: -6, brand: -5, only: ['industry', 'food', 'pharma'], mul: (e) => clamp(1.5 - e.f.quality / 70, 0.3, 1.8), news: 2 },
  { id: 'food_poison', cat: 'ops', name: '食中毒', text: '店舗で食中毒が発生し、営業停止の処分を受けました', tone: 'neg', rev: -0.15, days: 20, extra: -0.03, brand: -6, trust: -4, only: ['restaurant', 'food', 'conv', 'super'], mul: (e) => clamp(1.6 - e.f.quality / 60, 0.2, 2), news: 1 },
  { id: 'factory_fire', cat: 'ops', name: '工場の火災', text: '工場で火災が起き、生産が一時止まりました', tone: 'neg', cap: -0.3, days: 30, extra: -0.2, only: ['semi', 'parts', 'auto', 'food', 'robot', 'pharma'], news: 2 },
  { id: 'outage', cat: 'ops', name: '大規模障害', text: 'システムの大規模障害でサービスが停止しました', tone: 'neg', rev: -0.1, days: 5, extra: -0.05, trust: -5, only: ['telecom', 'datacenter', 'saas', 'bank', 'securities', 'ec'], news: 2 },
  { id: 'efficiency', cat: 'ops', name: '業務の効率化', text: '業務の見直しで原価が下がりました', tone: 'pos', cost: -0.04, days: 240 },
  { id: 'supplier_up', cat: 'ops', name: '仕入れ値の上昇', text: '仕入れ先が値上げしました', tone: 'neg', cost: 0.04, days: 180, mul: (e) => clamp(e.ctx.infl / 2, 0.4, 3) },
  { id: 'supplier_down', cat: 'ops', name: '仕入れ先の切り替え', text: '仕入れ先を見直し、条件が良くなりました', tone: 'pos', cost: -0.03, days: 240 },
  { id: 'logistics_jam', cat: 'ops', name: '物流の混乱', text: '物流の混乱で納品が遅れています', tone: 'neg', cap: -0.1, cost: 0.02, days: 30, only: ['industry', 'ec', 'super', 'drug', 'logistics'] },
  { id: 'quake', cat: 'ops', name: '地震の被害', text: '地震で拠点の一部が被害を受けました', tone: 'neg', cap: -0.15, days: 30, extra: -0.08, w: 0.4 },
  { id: 'flood', cat: 'ops', name: '豪雨の被害', text: '豪雨で拠点が浸水しました', tone: 'neg', cap: -0.1, days: 20, extra: -0.05, w: 0.4 },
  { id: 'energy_up', cat: 'ops', name: '電気代の高騰', text: '電気代が上がり、経費が増えています', tone: 'neg', cost: 0.03, days: 120, only: ['datacenter', 'semi', 'laundry', 'super', 'conv', 'gym', 'hotel'], mul: (e) => clamp(e.ctx.oil / 80, 0.5, 2.5) },
  { id: 'fuel_up', cat: 'ops', name: '燃料費の高騰', text: '燃料費が上がっています', tone: 'neg', cost: 0.06, days: 90, only: ['logistics', 'airline', 'shipping'], mul: (e) => clamp(e.ctx.oil / 70, 0.5, 3) },
  { id: 'fuel_down', cat: 'ops', name: '燃料費の下落', text: '燃料費が下がり、利益が改善しています', tone: 'pos', cost: -0.05, days: 90, only: ['logistics', 'airline', 'shipping'], mul: (e) => clamp(90 / Math.max(30, e.ctx.oil), 0.3, 2.5) },
  { id: 'cyber', cat: 'ops', name: 'サイバー攻撃', text: 'サイバー攻撃を受け、顧客情報が流出したおそれがあります', tone: 'neg', extra: -0.08, trust: -8, brand: -4, mul: (e) => (e.f.segs.some((s) => s.ind === 'security') ? 0.3 : 1) * (0.5 + e.stage * 0.15), news: 2 },
  { id: 'quality_award', cat: 'ops', name: '品質の表彰', text: '製品・サービスの品質が表彰されました', tone: 'pos', brand: 5, trust: 3, mul: (e) => clamp(e.f.quality / 60, 0.2, 2) },
  { id: 'capacity_up', cat: 'ops', name: '稼働率の向上', text: '設備の稼働率が上がっています', tone: 'pos', cap: 0.06, days: 180, only: ['industry'] },
  // ---- 法務・不祥事（12）
  { id: 'fraud', cat: 'legal', name: '不正会計の発覚', text: '社内調査で不正な会計処理が見つかりました', tone: 'neg', extra: -0.2, trust: -15, gov: -10, mul: (e) => sloppy(e) * (0.3 + e.stage * 0.1), w: 0.5, news: 3 },
  { id: 'data_fake', cat: 'legal', name: '検査データの改ざん', text: '品質検査のデータ改ざんが発覚しました', tone: 'neg', rev: -0.12, days: 180, extra: -0.15, trust: -12, brand: -8, only: ['industry', 'food', 'pharma'], mul: sloppy, w: 0.5, news: 3 },
  { id: 'lawsuit_lose', cat: 'legal', name: '訴訟で敗訴', text: '取引先との訴訟で敗訴しました', tone: 'neg', extra: -0.12, mul: (e) => 0.5 + e.stage * 0.1 },
  { id: 'lawsuit_win', cat: 'legal', name: '訴訟で勝訴', text: '特許侵害の訴訟で勝訴し、賠償金を受け取りました', tone: 'pos', extra: 0.1, when: (e) => e.f.patents > 0 && e.m.rev >= 0 },
  { id: 'patent_suit', cat: 'legal', name: '特許侵害で訴えられる', text: '他社から特許侵害で訴えられました', tone: 'neg', extra: -0.08, only: ['tech', 'industry', 'pharma'] },
  { id: 'regulator', cat: 'legal', name: '行政処分', text: '監督官庁から業務改善命令を受けました', tone: 'neg', rev: -0.05, days: 120, trust: -6, comp: 8, only: ['finance', 'telecom', 'care', 'airline', 'power'], mul: sloppy, news: 2 },
  { id: 'tax_audit', cat: 'legal', name: '税務調査', text: '税務調査で申告漏れを指摘され、追徴課税を受けました', tone: 'neg', extra: -0.04, comp: 3, mul: sloppy },
  { id: 'antitrust', cat: 'legal', name: '独占禁止法の調査', text: '公正取引委員会の調査が入りました', tone: 'neg', extra: -0.1, trust: -4, when: (e) => e.sim.share(e.f) > 0.15, news: 2 },
  { id: 'insider_rumor', cat: 'legal', name: '情報管理の不備', text: '社内の情報管理の不備を指摘されました', tone: 'neg', gov: -5, trust: -3, when: listed },
  { id: 'compliance_up', cat: 'legal', name: '法令遵守の強化', text: '法令遵守の体制を見直しました', tone: 'pos', comp: 8, gov: 4, cost: 0.005, days: 240 },
  { id: 'privacy_rule', cat: 'legal', name: '個人情報の規制強化', text: '個人情報の規制が強まり、対応費用がかかります', tone: 'neg', cost: 0.02, days: 240, only: ['saas', 'ec', 'ai', 'telecom', 'game'] },
  { id: 'license_renew', cat: 'legal', name: '許認可の更新', text: '事業の許認可を更新しました', tone: 'neu', extra: -0.01, only: ['bank', 'securities', 'insurance', 'am', 'care', 'pharma', 'power', 'airline'] },
  // ---- 財務・資本（8）
  { id: 'fx_gain', cat: 'finance', name: '為替差益', text: '円安で外貨建ての資産に為替差益が出ました', tone: 'pos', extra: 0.04, when: (e) => e.ctx.yenWeak > 1.05 && e.f.segs.some((s) => s.cty) },
  { id: 'fx_loss', cat: 'finance', name: '為替差損', text: '円高で外貨建ての資産に為替差損が出ました', tone: 'neg', extra: -0.04, when: (e) => e.ctx.yenWeak < 0.95 && e.f.segs.some((s) => s.cty) },
  { id: 'asset_sale', cat: 'finance', name: '遊休資産の売却', text: '使っていない土地を売却し、売却益が出ました', tone: 'pos', extra: 0.08, when: (e) => e.f.ppe > e.m.rev * 0.3 },
  { id: 'impair', cat: 'finance', name: '減損損失', text: '収益が落ちた設備の価値を引き下げ、減損損失を計上しました', tone: 'neg', w: 0.4, mul: (e) => (e.m.op < 0 && e.day - e.f.founded > 480 ? 1.5 : 0.3), when: (e) => e.f.ppe > 1e7 && e.day - e.f.founded > 240 },
  { id: 'subsidy', cat: 'finance', name: '補助金の採択', text: '国の補助金に採択されました', tone: 'pos', extra: 0.05, only: ['solar', 'semi', 'ai', 'space', 'care', 'school', 'robot'] },
  { id: 'rating_watch', cat: 'finance', name: '格付けの見通し引き下げ', text: '格付け会社が見通しを引き下げました', tone: 'neg', trust: -3, when: (e) => e.m.eqRatio < 0.2 },
  { id: 'insurance_claim', cat: 'finance', name: '保険金の受取', text: '災害の保険金を受け取りました', tone: 'pos', extra: 0.04, w: 0.3 },
  { id: 'invest_gain', cat: 'finance', name: '投資有価証券の売却益', text: '持ち合い株を売却し、売却益が出ました', tone: 'pos', extra: 0.05, mul: big, when: (e) => e.stage >= 3 },
  // ---- 上場・株主（8）
  { id: 'analyst_up', cat: 'listing', name: 'アナリストの格上げ', text: '証券会社のアナリストが投資判断を引き上げました', tone: 'pos', trust: 3, when: listed },
  { id: 'analyst_down', cat: 'listing', name: 'アナリストの格下げ', text: '証券会社のアナリストが投資判断を引き下げました', tone: 'neg', trust: -3, when: listed },
  { id: 'index_add', cat: 'listing', name: '株価指数への採用', text: '主要な株価指数に採用され、機関投資家の買いが入りました', tone: 'pos', trust: 4, brand: 3, when: (e) => listed(e) && e.f.listing.seg === 'prime', w: 0.4 },
  { id: 'ir_award', cat: 'listing', name: 'IRの表彰', text: '投資家向けの情報開示が評価され表彰されました', tone: 'pos', trust: 5, gov: 3, when: listed, mul: (e) => clamp(e.f.gov / 60, 0.3, 1.5) },
  { id: 'short_report', cat: 'listing', name: '空売りレポート', text: '空売り投資家が会社の問題を指摘するレポートを公表しました', tone: 'neg', trust: -6, when: listed, mul: (e) => clamp(1.4 - e.f.gov / 80, 0.3, 1.5), w: 0.5 },
  { id: 'esg', cat: 'listing', name: 'ESG評価の向上', text: '環境・社会への取り組みが評価され、ESG投資の対象に選ばれました', tone: 'pos', trust: 3, brand: 2, when: listed },
  { id: 'agm_q', cat: 'listing', name: '株主からの質問', text: '株主から経営方針について厳しい質問が相次ぎました', tone: 'neu', trust: -1, when: (e) => e.f.holders.some((h) => h.kind !== 'player' && h.mood < 40) },
  { id: 'employee_stock', cat: 'listing', name: '持株会の拡大', text: '従業員持株会への加入が増え、士気が上がっています', tone: 'pos', morale: 5, when: (e) => e.f.holders.some((h) => h.kind === 'employee') },
  // ---- 海外（8）
  { id: 'overseas_hit', cat: 'global', name: '海外事業が好調', text: '海外の事業が現地で好評です', tone: 'pos', rev: 0.08, days: 120, when: (e) => e.f.segs.some((s) => s.cty) },
  { id: 'overseas_trouble', cat: 'global', name: '現地での規制強化', text: '進出先の国で外資への規制が強まりました', tone: 'neg', rev: -0.06, days: 240, when: (e) => e.f.segs.some((s) => s.cty) },
  { id: 'tariff', cat: 'global', name: '関税の引き上げ', text: '輸出先の国が関税を引き上げました', tone: 'neg', rev: -0.05, days: 360, only: ['industry'], w: 0.6 },
  { id: 'local_partner', cat: 'global', name: '現地企業との提携', text: '現地企業と提携し、販路が広がりました', tone: 'pos', rev: 0.05, days: 360, when: (e) => e.f.segs.some((s) => s.cty) },
  { id: 'expat_risk', cat: 'global', name: '現地の政情不安', text: '進出先の政情が不安定になり、一部の業務を止めました', tone: 'neg', cap: -0.1, days: 60, when: (e) => e.f.segs.some((s) => s.cty), w: 0.5 },
  { id: 'global_brand', cat: 'global', name: '海外での知名度', text: '海外のメディアで紹介され、知名度が上がりました', tone: 'pos', brand: 6, when: (e) => e.stage >= 4 },
  { id: 'supply_chain', cat: 'global', name: '供給網の分断', text: '国際的な供給網が混乱し、部品の調達が遅れています', tone: 'neg', cap: -0.12, cost: 0.03, days: 90, only: ['auto', 'parts', 'semi', 'robot'] },
  { id: 'fx_export', cat: 'global', name: '円安の追い風', text: '円安で輸出の採算が良くなっています', tone: 'pos', rev: 0.05, days: 90, only: ['auto', 'parts', 'semi', 'robot', 'shipping'], when: (e) => e.ctx.yenWeak > 1.05 },
  // ---- 業界（14）
  { id: 'ai_boom', cat: 'industry', name: 'AI投資ブーム', text: 'AI関連の投資が活発になり、需要が増えています', tone: 'pos', rev: 0.1, days: 180, only: ['ai', 'datacenter', 'semi', 'sier', 'power'], mul: boom },
  { id: 'rate_up_bank', cat: 'industry', name: '金利上昇の恩恵', text: '金利の上昇で利ざやが広がっています', tone: 'pos', rev: 0.06, days: 240, only: ['bank', 'insurance'], when: (e) => e.ctx.rate > 1.5 },
  { id: 'rate_up_devel', cat: 'industry', name: '金利上昇の逆風', text: '金利の上昇で住宅・不動産の需要が落ちています', tone: 'neg', rev: -0.08, days: 180, only: ['devel', 'construction'], when: (e) => e.ctx.rate > 2 },
  { id: 'market_boom', cat: 'industry', name: '株式市場の活況', text: '株式市場が活況で、売買の手数料が増えています', tone: 'pos', rev: 0.12, days: 60, only: ['securities', 'am', 'invest'], mul: boom },
  { id: 'market_slump', cat: 'industry', name: '株式市場の低迷', text: '株式市場の低迷で手数料収入が減っています', tone: 'neg', rev: -0.1, days: 60, only: ['securities', 'am', 'invest'], mul: bust },
  { id: 'disaster_claims', cat: 'industry', name: '自然災害の保険金支払い', text: '大規模な自然災害で保険金の支払いが増えています', tone: 'neg', extra: -0.25, only: ['insurance'], w: 0.6 },
  { id: 'solar_policy', cat: 'industry', name: '再生可能エネルギーの支援策', text: '再生可能エネルギーの買取制度が拡充されました', tone: 'pos', rev: 0.06, days: 480, only: ['solar', 'power'] },
  { id: 'housing_boom', cat: 'industry', name: '住宅需要の高まり', text: '住宅の需要が高まり、受注が増えています', tone: 'pos', rev: 0.08, days: 180, only: ['devel', 'construction'], mul: (e) => (e.ctx.rate < 1 ? 1.8 : 0.6) },
  { id: 'shipping_rates', cat: 'industry', name: '運賃の高騰', text: '海上運賃が高騰しています', tone: 'pos', rev: 0.15, days: 120, only: ['shipping'] },
  { id: 'travel_slump', cat: 'industry', name: '旅行需要の落ち込み', text: '旅行の需要が落ち込んでいます', tone: 'neg', rev: -0.12, days: 90, only: ['hotel', 'airline'], mul: (e) => clamp(1.5 / Math.max(0.4, e.ctx.tourism), 0.5, 3) },
  { id: 'game_hit', cat: 'industry', name: '大型タイトルのヒット', text: '新作ゲームが大ヒットしています', tone: 'pos', rev: 0.25, days: 60, brand: 8, only: ['game'], w: 0.6, mul: (e) => clamp(e.f.quality / 60, 0.3, 1.8), news: 2 },
  { id: 'game_flop', cat: 'industry', name: '大型タイトルの失敗', text: '開発費をかけた新作の販売が振るいません', tone: 'neg', extra: -0.25, only: ['game'], w: 0.6 },
  { id: 'aging', cat: 'industry', name: '高齢化の進展', text: '高齢化で介護・医療の需要が増えています', tone: 'pos', rev: 0.04, days: 480, only: ['care', 'pharma', 'drug'] },
  { id: 'kids_fall', cat: 'industry', name: '少子化', text: '子どもの数が減り、生徒の募集が難しくなっています', tone: 'neg', rev: -0.04, days: 480, only: ['school'] },
];

// 減損の金額は会社の設備の大きさで決める
const IMPAIR = S.find((x) => x.id === 'impair')!;

function simpleEv(s: Simple): FirmEvent {
  return {
    id: s.id, cat: s.cat, name: s.name,
    w: (e) => (!inOnly(e, s) || (s.when && !s.when(e)) ? 0 : (s.w ?? 1) * (s.mul ? s.mul(e) : 1)),
    run: (e) => {
      if (s === IMPAIR) { const loss = Math.round(e.f.ppe * (0.05 + e.sim.rnd() * 0.15)); e.f.ppe -= loss; e.f.today.extra -= loss; e.sim.note(e.f, `${s.text}（${(loss / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円。現金は減りません）`, 'neg', 'event'); return; }
      apply(e, s);
    },
  };
}

// ---- 判断を求めるイベント（プレイヤーが社長のときは選ぶ。任せていれば経営陣が既定の選択をする）
interface Choice { label: string; desc: string; act: (e: FirmEvCtx, data: Record<string, number | string>) => void }
function choiceEv(id: string, cat: EvCat, name: string, w: (e: FirmEvCtx) => number, body: (e: FirmEvCtx) => { text: string; data?: Record<string, number | string> }, opts: Choice[], def = 0): FirmEvent {
  return {
    id, cat, name, w,
    run: (e) => { const b = body(e); e.sim.decide(e.f, id, name, b.text, opts.map((o) => ({ label: o.label, desc: o.desc })), def, b.data); },
    resolve: (e, c, data) => opts[clamp(c, 0, opts.length - 1)].act(e, data),
  };
}
const fx = (e: FirmEvCtx, k: 'rev' | 'cost' | 'quality' | 'cap', mult: number, days: number, why: string) => e.sim.fxAdd(e.f, k, mult, days, why);

const C: FirmEvent[] = [
  choiceEv('scandal_choice', 'legal', '不祥事への対応', (e) => sloppy(e) * 0.6 * (0.5 + e.stage * 0.1), (e) => ({ text: `現場の社員による不適切な行為がSNSで拡散しています。対応を決めてください（月の売上 約${Math.round(monthRev(e) / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）` }), [
    { label: 'すぐに謝罪し、第三者委員会で調査', desc: '費用がかかるが信用の低下を抑える', act: (e) => { e.sim.extra(e.f, -monthRev(e) * 0.05, '第三者委員会の費用'); e.f.trust = clamp(e.f.trust - 2, 0, 100); e.f.comp = clamp(e.f.comp + 8, 0, 100); e.sim.note(e.f, '迅速な謝罪と調査で、批判は早めに収まりました', 'neu', 'event'); } },
    { label: '静観する', desc: '費用はかからないが、炎上が長引くおそれ', act: (e) => { if (e.sim.rnd() < 0.5) { fx(e, 'rev', 0.9, 60, '不祥事の炎上'); e.f.trust = clamp(e.f.trust - 10, 0, 100); e.f.brand = clamp(e.f.brand - 6, 0, 100); e.sim.note(e.f, '対応の遅れで批判が広がり、売上が落ちています', 'neg', 'event'); } else e.sim.note(e.f, '騒ぎは自然に収まりました', 'neu', 'event'); } },
  ]),
  choiceEv('buyout_rumor', 'finance', '取引先からの出資の打診', (e) => (e.stage >= 1 && e.stage <= 4 && e.f.listing.status === 'private' ? 0.5 : 0), (e) => ({ text: `取引先の大手企業が、関係強化のため発行済株式の10%分の出資をしたいと言っています（評価額 ${Math.round(e.f.value / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）` }), [
    { label: '受け入れる', desc: '資金が入り取引が増えるが、持株比率は下がる', act: (e) => { const r = e.sim.raise(e.f, 'third', Math.max(1e6, Math.min(e.f.value * 0.11, e.sim.raiseOffer(e.f, 'third').max))); if (r.ok) fx(e, 'rev', 1.05, 360, '大手企業との資本提携'); } },
    { label: '断る', desc: '独立性を保つ', act: (e) => e.sim.note(e.f, '出資の打診を断りました', 'neu', 'event') },
  ], 1),
  choiceEv('wage_demand', 'people', '賃上げの要求', (e) => (e.f.emp >= 20 ? clamp(e.ctx.infl / 2, 0.3, 2.5) : 0), () => ({ text: '物価の上昇を受け、従業員から賃上げを求められています' }), [
    { label: '5%の賃上げ', desc: '人件費は増えるが士気が上がり、退職が減る', act: (e) => { fx(e, 'cost', 1.03, 480, '賃上げ'); e.f.morale = clamp(e.f.morale + 12, 0, 100); e.sim.note(e.f, '5%の賃上げを行いました。士気が上がっています', 'pos', 'event'); } },
    { label: '2%の賃上げ', desc: '中間の対応', act: (e) => { fx(e, 'cost', 1.012, 480, '賃上げ'); e.f.morale = clamp(e.f.morale + 3, 0, 100); } },
    { label: '据え置く', desc: '費用は増えないが、士気が下がり退職が増える', act: (e) => { e.f.morale = clamp(e.f.morale - 12, 0, 100); e.sim.note(e.f, '賃上げを見送り、不満が高まっています', 'neg', 'event'); } },
  ], 1),
  choiceEv('big_contract', 'sales', '大型契約の条件', (e) => 0.6 * boom(e), (e) => ({ text: `大手から大型契約の話が来ています。ただし値引きと長い支払いサイトが条件です（売上 約${Math.round(monthRev(e) * 2 / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円分）` }), [
    { label: '条件をのむ', desc: '売上は増えるが利益率が下がり、売掛金が増える', act: (e) => { fx(e, 'rev', 1.15, 240, '大型契約'); fx(e, 'cost', 1.06, 240, '大型契約の値引き'); e.f.ar += monthRev(e) * 0.5; e.f.cash -= monthRev(e) * 0.5; } },
    { label: '条件を交渉する', desc: '半分の確率でよい条件、半分で破談', act: (e) => { if (e.sim.rnd() < 0.5) { fx(e, 'rev', 1.1, 240, '大型契約'); e.sim.note(e.f, '交渉がまとまり、よい条件で契約できました', 'pos', 'event'); } else e.sim.note(e.f, '交渉は不調に終わり、契約は流れました', 'neg', 'event'); } },
    { label: '断る', desc: '今の顧客に集中する', act: () => {} },
  ], 1),
  choiceEv('rd_bet', 'rd', '大型の研究開発', (e) => (e.stage >= 2 && ['tech', 'industry'].includes(e.d.group) ? 0.6 : 0), (e) => ({ text: `技術部門から、月の売上の3倍（約${Math.round(monthRev(e) * 3 / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）をかける新技術の開発の提案がありました。成功の見込みは約40%です` }), [
    { label: '投資する', desc: '成功すれば売上・品質が大きく伸びる', act: (e) => { e.sim.extra(e.f, -monthRev(e) * 3, '大型の研究開発'); if (e.sim.rnd() < 0.4 + (e.f.mgrs.some((x) => x.role === 'cto') ? 0.1 : 0)) { fx(e, 'rev', 1.2, 720, '新技術の実用化'); e.f.patents += 4; e.f.quality = clamp(e.f.quality + 8, 0, 100); e.sim.note(e.f, '新技術の開発に成功しました', 'pos', 'event'); } else e.sim.note(e.f, '新技術の開発は失敗に終わりました', 'neg', 'event'); } },
    { label: '見送る', desc: '費用をかけない', act: () => {} },
  ], 1),
  choiceEv('rent_up', 'ops', '賃料の値上げ', (e) => (e.d.group === 'service' ? 0.6 : 0.2), () => ({ text: '主要な拠点の家主から、賃料の20%値上げを求められました' }), [
    { label: '受け入れる', desc: '固定費が上がる', act: (e) => fx(e, 'cost', 1.02, 720, '賃料の値上げ') },
    { label: '移転する', desc: '移転費用がかかり、一時的に売上が落ちる', act: (e) => { e.sim.extra(e.f, -monthRev(e) * 0.3, '拠点の移転費用'); fx(e, 'rev', 0.92, 30, '拠点の移転'); } },
  ], 0),
  choiceEv('poach_offer', 'people', '幹部の引き抜き', (e) => (e.f.mgrs.length ? 0.4 : 0), (e) => { const m = e.f.mgrs[Math.floor(e.sim.rnd() * e.f.mgrs.length)]; return { text: `${m.name}氏が他社から高い報酬で誘われています`, data: { mgr: m.id } }; }, [
    { label: '報酬を30%上げて引き留める', desc: '報酬は上がるが、忠誠度が大きく上がる', act: (e, d) => { const m = e.f.mgrs.find((x) => x.id === Number(d.mgr)); if (m) { m.pay = Math.round(m.pay * 1.3); m.loyalty = clamp(m.loyalty + 30, 0, 100); } } },
    { label: '引き留めない', desc: '半分の確率で退任する', act: (e, d) => { const m = e.f.mgrs.find((x) => x.id === Number(d.mgr)); if (m && e.sim.rnd() < 0.5) { e.f.mgrs = e.f.mgrs.filter((x) => x !== m); if (e.f.delegated && !e.f.mgrs.some((x) => x.role === 'ceo' || x.role === 'coo')) e.f.delegated = false; e.sim.note(e.f, `${m.name}氏が退任し、他社に移りました`, 'neg', 'event'); } } },
  ], 0),
  choiceEv('green_invest', 'ops', '脱炭素の投資', (e) => (['industry'].includes(e.d.group) || e.f.ind === 'logistics' ? 0.4 : 0.1) * (0.5 + e.stage * 0.15), (e) => ({ text: `設備を省エネ型に入れ替える提案があります（約${Math.round(monthRev(e) * 1.5 / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円）` }), [
    { label: '投資する', desc: '費用はかかるが、エネルギー費用が下がり評価が上がる', act: (e) => { const c = monthRev(e) * 1.5; e.f.cash -= c; e.f.ppe += c; e.f.ppeGross += c; e.f.today.capex += c; fx(e, 'cost', 0.98, 1440, '省エネ設備'); e.f.trust = clamp(e.f.trust + 3, 0, 100); } },
    { label: '見送る', desc: '', act: () => {} },
  ], 1),
  choiceEv('price_hike', 'sales', '値上げの判断', (e) => clamp(e.ctx.infl / 2, 0.2, 2.5), () => ({ text: '原材料や人件費の上昇で利益が圧迫されています。値上げしますか？' }), [
    { label: '10%値上げ', desc: '利益は改善するが、客数が減るおそれ', act: (e) => { const keep = clamp(0.92 + e.f.brand / 400, 0.88, 0.99); fx(e, 'rev', 1.1 * keep, 720, '値上げ'); } },
    { label: '5%値上げ', desc: '中間の対応', act: (e) => fx(e, 'rev', 1.05 * clamp(0.97 + e.f.brand / 800, 0.95, 1), 720, '値上げ') },
    { label: '据え置く', desc: '客数は守るが利益率が下がる', act: (e) => fx(e, 'cost', 1.03, 240, '値上げの見送り') },
  ], 1),
  choiceEv('whistle', 'legal', '内部通報', (e) => sloppy(e) * 0.4, () => ({ text: '内部通報窓口に、ある部門の不正の疑いが寄せられました' }), [
    { label: '徹底調査する', desc: '費用はかかるが、法令遵守と統治が良くなる', act: (e) => { e.sim.extra(e.f, -monthRev(e) * 0.03, '社内調査の費用'); e.f.comp = clamp(e.f.comp + 10, 0, 100); e.f.gov = clamp(e.f.gov + 5, 0, 100); } },
    { label: '部門に任せる', desc: '30%の確率で後に不祥事として発覚する', act: (e) => { if (e.sim.rnd() < 0.3) { e.sim.extra(e.f, -monthRev(e) * 0.15, '不正の発覚'); e.f.trust = clamp(e.f.trust - 12, 0, 100); } } },
  ], 0),
  choiceEv('franchise', 'sales', 'フランチャイズ展開の提案', (e) => (['restaurant', 'gym', 'laundry', 'school', 'care'].includes(e.f.ind) && e.stage >= 2 ? 0.5 : 0), () => ({ text: '加盟店を募ってフランチャイズで店舗を増やす提案があります' }), [
    { label: '始める', desc: '投資なしで売上（加盟料）が増えるが、品質管理が難しくなる', act: (e) => { fx(e, 'rev', 1.08, 1440, 'フランチャイズの加盟料'); e.f.quality = clamp(e.f.quality - 4, 0, 100); e.f.brand = clamp(e.f.brand + 4, 0, 100); } },
    { label: '直営を続ける', desc: '', act: () => {} },
  ], 1),
  choiceEv('ipo_weak', 'listing', '上場の需要が弱い', () => 0, () => ({ text: '' }), [
    { label: '価格を下げて上場する', desc: '', act: (e) => ipoWeak(e.sim, e.f, 0) },
    { label: '上場を延期する', desc: '', act: (e) => ipoWeak(e.sim, e.f, 1) },
  ], 0),
];

export const FIRM_EVENTS: FirmEvent[] = [...S.map(simpleEv), ...C];
