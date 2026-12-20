// 商品開発の20業種（v40）。業種ごとに固有の経営判断（lever 0〜1）と、結果を確かめる指標を持つ。
// ・判断は必ず「価格・費用・数量・リスク」のどれかを通して指標と決算を変える（tests/corp_products.test.ts が20業種すべてを検査）。
// ・銀行の預金・保険の責任準備金・EC の流通総額は自社の売上にしない（売上は利ざや・保険料・手数料）。
// ・数値はゲーム独自の設定値（現実の統計ではない）。
import type { IndustryId } from '../wx/types';

export type Ind20 = 'bank' | 'securities' | 'hotel' | 'restaurant' | 'factory' | 'airline' | 'rail' | 'shipping' | 'hospital' | 'game'
  | 'phone' | 'super' | 'oil' | 'power' | 'sports' | 'film' | 'insurance' | 'ai' | 'space' | 'ec';

export interface Ind20Def {
  id: Ind20;
  nm: string;
  /** 商品の呼び方（プラン・路線・作品など） */
  item: string;
  /** 固有の判断の名前と、0・1 のときの説明 */
  lever: { nm: string; lo: string; hi: string };
  /** 世界経済の産業（需要の伸び）と、起業の業種（会社の業種） */
  wx: IndustryId; firm: string;
  /** 基準の価格（円／単位）と原価（円／単位）・1国の年間の市場（単位。経済規模で比例） */
  px: number; uc: number; mkt: number;
  /** 価格への需要の反応（大きいほど値上げで客が減る） */
  el: number;
  /** 指標の名前（表示順） */
  kpi: string[];
}

export const IND20: Ind20Def[] = [
  { id: 'bank', nm: '銀行', item: '融資商品', lever: { nm: '貸出金利の上乗せ', lo: '低金利で貸出を増やす', hi: '高金利で利ざや重視' }, wx: 'bank', firm: 'bank', px: 2.0e6, uc: 0.9e6, mkt: 4e6, el: 1.4, kpi: ['利ざや', '不良債権率', '流動性比率'] },
  { id: 'securities', nm: '証券', item: '取扱商品', lever: { nm: '手数料率', lo: '低手数料で売買を集める', hi: '高手数料で収益重視' }, wx: 'bank', firm: 'securities', px: 1.0e5, uc: 0.4e5, mkt: 6e7, el: 1.6, kpi: ['預かり資産', '売買代金', '引受損益'] },
  { id: 'hotel', nm: 'ホテル', item: '客室プラン', lever: { nm: '客室単価', lo: '安い単価で稼働率重視', hi: '高単価で客室あたり売上重視' }, wx: 'hotel', firm: 'hotel', px: 1.8e4, uc: 0.8e4, mkt: 3e8, el: 1.3, kpi: ['稼働率', '販売可能客室あたり売上', '平均客室単価'] },
  { id: 'restaurant', nm: '飲食チェーン', item: 'メニュー', lever: { nm: '仕入れの品質', lo: '安い食材で原価を抑える', hi: '高品質の食材で客単価を上げる' }, wx: 'restaurant', firm: 'restaurant', px: 1.2e3, uc: 0.45e3, mkt: 6e9, el: 1.2, kpi: ['客単価', '回転率', '廃棄率'] },
  { id: 'factory', nm: '工場・製造', item: '製品', lever: { nm: '生産ラインの稼働', lo: '余裕を持った稼働', hi: 'フル稼働（歩留まりが下がる）' }, wx: 'foodmfg', firm: 'parts', px: 5.0e4, uc: 3.2e4, mkt: 1.2e8, el: 0.9, kpi: ['稼働率', '歩留まり', '受注残'] },
  { id: 'airline', nm: '航空', item: '路線', lever: { nm: '運賃', lo: '安い運賃で搭乗率重視', hi: '高い運賃で単価重視' }, wx: 'aero', firm: 'airline', px: 2.5e4, uc: 1.6e4, mkt: 2e8, el: 1.5, kpi: ['搭乗率', '燃料費の比率', '路線損益'] },
  { id: 'rail', nm: '鉄道', item: '路線', lever: { nm: '運行頻度', lo: '本数を絞って保守費を抑える', hi: '増便で利用者を増やす' }, wx: 'logistics', firm: 'rail', px: 3.0e2, uc: 1.6e2, mkt: 8e9, el: 0.6, kpi: ['輸送人員', '保守費の比率', '沿線需要'] },
  { id: 'shipping', nm: '海運', item: '航路', lever: { nm: '長期運賃の割合', lo: 'スポット運賃で市況に乗る', hi: '長期契約で運賃を固定' }, wx: 'shipping', firm: 'shipping', px: 1.5e5, uc: 1.0e5, mkt: 4e7, el: 0.8, kpi: ['積載率', '平均運賃', '納期の遵守率'] },
  { id: 'hospital', nm: '病院', item: '診療科', lever: { nm: '医師の採用', lo: '少ない医師で費用を抑える', hi: '医師を増やして待ちを減らす' }, wx: 'pharma', firm: 'hospital', px: 3.5e4, uc: 2.8e4, mkt: 4e8, el: 0.3, kpi: ['病床稼働率', '待機日数', '診療収支'] },
  { id: 'game', nm: 'ゲーム', item: '作品', lever: { nm: '開発規模', lo: '小規模で早く出す', hi: '大規模で品質を上げる' }, wx: 'entertainment', firm: 'game', px: 6.0e3, uc: 1.0e3, mkt: 4e7, el: 1.1, kpi: ['販売本数', '継続率', '開発費の回収率'] },
  { id: 'phone', nm: 'スマホ', item: '機種', lever: { nm: '部品の構成', lo: '普及部品で安く', hi: '高性能部品で差別化' }, wx: 'network', firm: 'phone', px: 9.0e4, uc: 6.0e4, mkt: 2e7, el: 1.4, kpi: ['シェア', '粗利率', '旧型在庫'] },
  { id: 'super', nm: 'スーパー', item: '売り場', lever: { nm: '値引きの深さ', lo: '定価中心で利益率重視', hi: '値引きで客数を増やす' }, wx: 'retail', firm: 'super', px: 2.5e3, uc: 1.9e3, mkt: 4e9, el: 1.6, kpi: ['在庫回転', '客数', '廃棄損の比率'] },
  { id: 'oil', nm: '石油', item: '油田・精製', lever: { nm: '探鉱への投資', lo: '既存の油田を使い切る', hi: '探鉱で埋蔵量を増やす' }, wx: 'oilgas', firm: 'oil', px: 1.0e4, uc: 6.5e3, mkt: 3e8, el: 0.4, kpi: ['埋蔵量（年数）', '採掘単価', '精製マージン'] },
  { id: 'power', nm: '電力', item: '電源', lever: { nm: '再生可能エネルギーの比率', lo: '火力中心（燃料費に左右）', hi: '再エネ中心（設備費が重い）' }, wx: 'power', firm: 'power', px: 2.5e1, uc: 1.8e1, mkt: 1e11, el: 0.2, kpi: ['供給余力', '発電単価', '停電損失'] },
  { id: 'sports', nm: 'スポーツチーム', item: 'チーム', lever: { nm: '選手への投資', lo: '若手中心で費用を抑える', hi: 'スター選手で成績を上げる' }, wx: 'entertainment', firm: 'sports', px: 6.0e3, uc: 3.5e3, mkt: 6e7, el: 0.9, kpi: ['成績（勝率）', '入場者数', '放映権収入'] },
  { id: 'film', nm: '映画', item: '作品', lever: { nm: '制作費', lo: '低予算で回収を早く', hi: '大作で興行を狙う' }, wx: 'entertainment', firm: 'film', px: 1.8e3, uc: 0.4e3, mkt: 2e8, el: 1.0, kpi: ['興行収入', '配信料', '回収率'] },
  { id: 'insurance', nm: '保険', item: '保険契約', lever: { nm: '保険料の水準', lo: '安い保険料で契約を集める', hi: '高い保険料で損害率を下げる' }, wx: 'insurance', firm: 'insurance', px: 8.0e4, uc: 5.6e4, mkt: 6e7, el: 1.2, kpi: ['損害率', '支払余力', '再保険費の比率'] },
  { id: 'ai', nm: 'AI', item: 'AIサービス', lever: { nm: '計算資源への投資', lo: '少ない計算資源で原価を抑える', hi: '大きな計算資源で性能を上げる' }, wx: 'ai', firm: 'ai', px: 3.0e4, uc: 1.5e4, mkt: 6e7, el: 1.0, kpi: ['利用量', '電力原価の比率', '顧客維持率'] },
  { id: 'space', nm: '宇宙', item: '打上げ・衛星サービス', lever: { nm: '開発への投資', lo: '実績ある機体で安く', hi: '新型機の開発で原価を下げる' }, wx: 'space', firm: 'space', px: 8.0e7, uc: 6.0e7, mkt: 60, el: 0.7, kpi: ['打上げ成功率', '受注残', '打上げ原価'] },
  { id: 'ec', nm: 'EC', item: 'モール', lever: { nm: '出店料率', lo: '低い手数料で出店者を集める', hi: '高い手数料で収益重視' }, wx: 'retail', firm: 'ec', px: 5.0e3, uc: 0, mkt: 3e9, el: 0.8, kpi: ['流通総額', '手数料収入', '配送費の比率'] },
];
export const IND20_MAP = Object.fromEntries(IND20.map((d) => [d.id, d])) as Record<Ind20, Ind20Def>;

/** 世界経済の産業 → 20業種（NPC 企業に商品を持たせるとき） */
export const WX_TO_IND20: Partial<Record<IndustryId, Ind20>> = {
  bank: 'bank', insurance: 'insurance', hotel: 'hotel', restaurant: 'restaurant', foodmfg: 'factory', beverage: 'factory', auto: 'factory', ev: 'factory', robotics: 'factory', semiequip: 'factory',
  aero: 'airline', logistics: 'rail', shipping: 'shipping', pharma: 'hospital', biotech: 'hospital', entertainment: 'game', network: 'phone', chipdesign: 'phone', retail: 'super', conv: 'super',
  oilgas: 'oil', power: 'power', renew: 'power', nuclear: 'power', ai: 'ai', cloud: 'ai', software: 'ai', space: 'space', defense: 'space', datacenter: 'ai',
};

/** 1か月の販売の結果（業種固有の判断を価格・費用・数量・リスクに通す）。乱数なし */
export interface MonthIn {
  /** 需要（単位・月。価格・品質・知名度による配分の後）・供給能力（単位・月）・在庫 */
  dem: number; cap: number; inv: number;
  px: number; uc: number; q: number; lever: number;
  /** 業界の状況：原油の価格水準（基準=1）・金利（%）・景気（基準=1） */
  oil: number; rate: number; cyc: number;
}
export interface MonthOut {
  units: number; rev: number; cost: number; fixed: number; ret: number;
  /** 損失の見込み（不良債権・保険金・事故など。費用に入る） */
  loss: number;
  kpi: Record<string, number>;
  /** 判断が需要・価格に与えた倍率（配分の前に使う） */
}

/** 判断が価格・需要の魅力に与える倍率（配分の前） */
export function leverPx(id: Ind20, lever: number): { pxMul: number; attr: number } {
  const L = lever;
  switch (id) {
    case 'bank': return { pxMul: 0.8 + L * 0.5, attr: 1 };
    case 'securities': return { pxMul: 0.6 + L * 0.8, attr: 1 };
    case 'hotel': return { pxMul: 0.7 + L * 0.7, attr: 1 };
    case 'restaurant': return { pxMul: 0.9 + L * 0.25, attr: 0.85 + L * 0.35 };
    case 'airline': return { pxMul: 0.75 + L * 0.55, attr: 1 };
    case 'rail': return { pxMul: 1, attr: 0.7 + L * 0.6 };
    case 'hospital': return { pxMul: 1, attr: 0.8 + L * 0.4 };
    case 'game': return { pxMul: 1, attr: 0.7 + L * 0.7 };
    case 'phone': return { pxMul: 0.85 + L * 0.35, attr: 0.75 + L * 0.5 };
    case 'super': return { pxMul: 1 - L * 0.15, attr: 1 };
    case 'sports': return { pxMul: 1, attr: 0.75 + L * 0.5 };
    case 'film': return { pxMul: 1, attr: 0.6 + L * 0.8 };
    case 'insurance': return { pxMul: 0.8 + L * 0.45, attr: 1 };
    case 'ai': return { pxMul: 1, attr: 0.7 + L * 0.6 };
    case 'ec': return { pxMul: 0.5 + L * 1.2, attr: 1.15 - L * 0.3 };
    default: return { pxMul: 1, attr: 1 };
  }
}

export function month(id: Ind20, x: MonthIn): MonthOut {
  const L = x.lever;
  let cap = x.cap, uc = x.uc, fixed = 0, loss = 0, ret = 0;
  const avail = cap + x.inv;
  let units = Math.min(x.dem, avail);
  const kpi: Record<string, number> = {};
  const fill = x.dem > 0 ? units / x.dem : 1;
  switch (id) {
    case 'bank': {
      // 売上は利ざや（貸出金利−調達金利）。預金は売上にしない。高金利ほど不良債権が増える
      const npl = 0.01 + L * 0.035 + Math.max(0, 1 - x.cyc) * 0.05;
      loss = units * x.px * npl * 2;
      kpi['利ざや'] = (x.px - uc) / Math.max(1, x.px) * 100; kpi['不良債権率'] = npl * 100; kpi['流動性比率'] = 140 - L * 40;
      break;
    }
    case 'securities': kpi['預かり資産'] = units * 30; kpi['売買代金'] = units * 50 * (1.5 - L * 0.5); loss = units * x.px * 0.02 * (x.cyc < 1 ? 2 : 0.5); kpi['引受損益'] = -loss; break;
    case 'hotel': { const occ = cap > 0 ? units / cap : 0; kpi['稼働率'] = occ * 100; kpi['販売可能客室あたり売上'] = occ * x.px; kpi['平均客室単価'] = x.px; fixed = cap * x.uc * 0.35; break; }
    case 'restaurant': { uc = x.uc * (0.8 + L * 0.45); const waste = 0.08 - L * 0.04; ret = units * waste * 0; loss = units * uc * waste; kpi['客単価'] = x.px; kpi['回転率'] = cap > 0 ? units / cap * 4 : 0; kpi['廃棄率'] = waste * 100; break; }
    case 'factory': { const run = 0.6 + L * 0.4; cap *= run / 0.8; units = Math.min(x.dem, cap + x.inv); const yieldR = 0.97 - Math.max(0, L - 0.6) * 0.2; uc = x.uc / yieldR; kpi['稼働率'] = run * 100; kpi['歩留まり'] = yieldR * 100; kpi['受注残'] = Math.max(0, x.dem - units); break; }
    case 'airline': { const lf = cap > 0 ? units / cap : 0; uc = x.uc * (0.7 + 0.3 * x.oil); kpi['搭乗率'] = lf * 100; kpi['燃料費の比率'] = 0.3 * x.oil / Math.max(0.1, x.px / x.uc) * 100; fixed = cap * x.uc * 0.3; kpi['路線損益'] = units * (x.px - uc) - fixed; break; }
    case 'rail': { cap *= 0.6 + L * 0.8; units = Math.min(x.dem, cap); fixed = cap * x.uc * (0.2 + L * 0.25); kpi['輸送人員'] = units; kpi['保守費の比率'] = fixed / Math.max(1, units * x.px) * 100; kpi['沿線需要'] = x.dem; break; }
    case 'shipping': { const fixedShare = L; const spot = x.px * (0.6 + 0.8 * x.cyc); const px = fixedShare * x.px + (1 - fixedShare) * spot; kpi['積載率'] = cap > 0 ? units / cap * 100 : 0; kpi['平均運賃'] = px; kpi['納期の遵守率'] = 92 + L * 6; return finish(units, px, uc, fixed, loss, ret, kpi); }
    case 'hospital': { fixed = cap * x.uc * (0.15 + L * 0.3); const wait = Math.max(0, (x.dem / Math.max(1, cap)) - 1) * 30 + 14 - L * 10; kpi['病床稼働率'] = cap > 0 ? units / cap * 100 : 0; kpi['待機日数'] = Math.max(1, wait); kpi['診療収支'] = units * (x.px - uc) - fixed; break; }
    case 'game': { fixed = x.px * 2000 * (0.5 + L * 2); const keep = 0.3 + L * 0.3 + (x.q - 50) / 200; kpi['販売本数'] = units; kpi['継続率'] = keep * 100; kpi['開発費の回収率'] = units * (x.px - uc) / Math.max(1, fixed) * 100; break; }
    case 'phone': { uc = x.uc * (0.85 + L * 0.35); const old = Math.max(0, x.inv - units) * 0.3; loss = old * uc * 0.1; kpi['シェア'] = fill * 100; kpi['粗利率'] = (x.px - uc) / Math.max(1, x.px) * 100; kpi['旧型在庫'] = old; break; }
    case 'super': { const waste = 0.05 - L * 0.03; loss = units * uc * waste; kpi['在庫回転'] = cap > 0 ? units / Math.max(1, x.inv + 1) : 0; kpi['客数'] = units / 3; kpi['廃棄損の比率'] = waste * 100; break; }
    case 'oil': { fixed = x.px * 1e4 * L * 2; uc = x.uc * (1.15 - L * 0.3); const px = x.px * x.oil; kpi['埋蔵量（年数）'] = 8 + L * 14; kpi['採掘単価'] = uc; kpi['精製マージン'] = (px - uc) / Math.max(1, px) * 100; return finish(units, px, uc, fixed, loss, ret, kpi); }
    case 'power': { uc = x.uc * ((1 - L) * x.oil * 0.9 + L * 0.55 + 0.1); fixed = cap * x.uc * L * 0.35; const reserve = cap > 0 ? (cap - units) / cap : 0; loss = reserve < 0.03 ? units * x.px * 0.03 : 0; kpi['供給余力'] = reserve * 100; kpi['発電単価'] = uc; kpi['停電損失'] = loss; break; }
    case 'sports': { fixed = x.px * 3000 * (0.5 + L * 2.5); const win = 0.35 + L * 0.3; units = Math.min(x.dem * (0.8 + win * 0.4), cap); kpi['成績（勝率）'] = win * 100; kpi['入場者数'] = units; kpi['放映権収入'] = x.px * 800 * (0.5 + win); return finish(units, x.px, uc, fixed, loss, ret, kpi, kpi['放映権収入']); }
    case 'film': { fixed = x.px * 4000 * (0.4 + L * 3); kpi['興行収入'] = units * x.px; kpi['配信料'] = units * x.px * 0.25; kpi['回収率'] = units * x.px * 1.25 / Math.max(1, fixed) * 100; return finish(units, x.px, uc, fixed, loss, ret, kpi, units * x.px * 0.25); }
    case 'insurance': { const lr = 0.78 - L * 0.22 + Math.max(0, 1 - x.cyc) * 0.05; loss = units * x.px * lr; uc = 0; const re = 0.04 + (1 - L) * 0.03; fixed = units * x.px * re; kpi['損害率'] = lr * 100; kpi['支払余力'] = 600 + L * 300; kpi['再保険費の比率'] = re * 100; break; }
    case 'ai': { uc = x.uc * (0.6 + L * 0.6) * (0.85 + 0.15 * x.oil); kpi['利用量'] = units; kpi['電力原価の比率'] = uc / Math.max(1, x.px) * 100; kpi['顧客維持率'] = 70 + L * 20 + (x.q - 50) / 5; break; }
    case 'space': { fixed = x.px * 3 * (0.3 + L * 1.5); const ok = 0.88 + L * 0.06; uc = x.uc * (1.1 - L * 0.25); loss = units * x.px * (1 - ok); kpi['打上げ成功率'] = ok * 100; kpi['受注残'] = Math.max(0, x.dem - units) * 12; kpi['打上げ原価'] = uc; break; }
    case 'ec': {
      // 流通総額（GMV）は売上にしない。売上は手数料（GMV×手数料率）。配送費は自社負担
      const gmv = units * x.px;
      const take = 0.04 + L * 0.12;
      const ship = gmv * 0.03;
      kpi['流通総額'] = gmv; kpi['手数料収入'] = gmv * take; kpi['配送費の比率'] = ship / Math.max(1, gmv * take) * 100;
      return { units, rev: gmv * take, cost: ship, fixed: 0, ret: 0, loss: 0, kpi };
    }
  }
  return finish(units, x.px, uc, fixed, loss, ret, kpi);
}
function finish(units: number, px: number, uc: number, fixed: number, loss: number, ret: number, kpi: Record<string, number>, extraRev = 0): MonthOut {
  return { units, rev: units * px + extraRev, cost: units * uc, fixed, loss, ret, kpi };
}
