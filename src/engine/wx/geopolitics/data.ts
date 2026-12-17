// 世界情勢（v32）のバランス設定と名前。数値はすべてゲーム用の調整値（現実の統計ではない）。
// 頻度の目標と検証の結果は docs/GEOPOLITICS_SYSTEM.md と tests/geopolitics.test.ts・tests/geopolitics_probe.test.ts。
import type { DomCause, DomLv, GeoSettings, IntlLv, Outcome, RespId } from './types';

export const YEAR = 240;
export const MONTH = 20;
/** 判定の間隔（日）。国内の発生は10日ごと、進行は5日ごと */
export const DOM_CHECK = 10;
export const STEP = 5;
/** 導入直後に危機が集中しないよう、発生率を徐々に上げる日数 */
export const GRACE = 60;

export const DEFAULT_GEO_SETTINGS: GeoSettings = {
  freq: 1, demo: true, strike: true, polcrisis: true, sanction: true, conflict: true, war: true, worldwar: true, recovery: true,
  mkt: 1, pol: 1, notify: true, pause: false,
};
export const FREQ_OPTIONS: { v: number; label: string }[] = [
  { v: 0.25, label: '平和的' }, { v: 0.5, label: '穏やか' }, { v: 1, label: '標準' }, { v: 1.5, label: '不安定' }, { v: 2.5, label: '激動' }, { v: 4, label: '世界危機' },
];

// ======================= 国内（デモ〜内戦） =======================
export const DOM_NAME: Record<DomLv, string> = { 1: '小規模デモ', 2: '大規模デモ', 3: '全国ストライキ', 4: '大規模な社会不安', 5: '国家政治危機', 6: '内戦' };
/** 1か国あたりの年間の直接の発生確率（不満度40〜54のとき）。上の段階は主に悪化から生まれる */
export const DOM_DIRECT: Record<DomLv, number> = { 1: 0.62, 2: 0.07, 3: 0.045, 4: 0.004, 5: 0.0015, 6: 0 };
/** 1件の出来事が次の段階へ悪化する確率（出来事の一生を通して。不満度40〜54・政府の対応なしのとき） */
export const DOM_ESC: Record<DomLv, number> = { 1: 0.05, 2: 0.12, 3: 0.12, 4: 0.22, 5: 0.16, 6: 0 };
/** 期間の目安（日）[最短, 最長] */
export const DOM_DUR: Record<DomLv, [number, number]> = { 1: [1, 10], 2: [4, 30], 3: [2, 20], 4: [15, 90], 5: [30, 180], 6: [120, 1200] };
/** 不満度による発生の倍率 */
export function disMult(dis: number): number {
  return dis < 20 ? 0.1 : dis < 40 ? 0.4 : dis < 55 ? 1 : dis < 70 ? 1.8 : dis < 85 ? 3 : 5;
}
export function disLabel(dis: number): string {
  return dis < 20 ? '非常に安定' : dis < 40 ? '安定' : dis < 55 ? '不満の蓄積' : dis < 70 ? '社会不安' : dis < 85 ? '深刻な社会不安' : '国家危機';
}
/** 不満度の計算のウェイト（合計1） */
export const DIS_W = [0.2, 0.15, 0.15, 0.15, 0.1, 0.1, 0.05, 0.1];
export const DIS_PART = ['生活費負担', '雇用不安', '実質所得の低下', '政府への不信', '景気の悪化', '政策への不満', '所得格差', '外交・社会不安'];

export const CAUSE_NAME: Record<DomCause, string> = {
  tax: '増税への反対', prices: '物価高への抗議', wage: '賃金の引き上げ要求', jobs: '雇用環境の改善要求', housing: '住宅価格の高騰への抗議',
  pension: '年金制度への不満', corrupt: '政府の汚職問題', env: '環境政策への抗議', agri: '農業政策への不満', edu: '教育改革への抗議',
  election: '選挙結果への異議', foreign: '外交政策への反対', sanction: '経済制裁への不満', antiwar: '戦争の終結を求める抗議',
  relief: '政府の経済対策への不満', utility: '公共料金の値上げへの抗議', health: '医療制度への不満', region: '地域間の格差への抗議',
};
/** 抗議の題名（{c} 国名）。原因ごとに1つ */
export const CAUSE_TITLE: Record<DomCause, string> = {
  tax: '{c}で増税に反対する抗議活動', prices: '{c}で物価高への不満から抗議活動', wage: '{c}で賃上げを求める抗議活動', jobs: '{c}で雇用の改善を求める抗議活動',
  housing: '{c}で住宅価格の高騰に抗議する集会', pension: '{c}で年金制度の見直しに抗議', corrupt: '{c}で政府の汚職疑惑に抗議する集会', env: '{c}で環境政策をめぐる抗議活動',
  agri: '{c}で農業政策に抗議する農業団体の行動', edu: '{c}で教育改革に反対する抗議活動', election: '{c}で選挙結果に異議を唱える抗議活動', foreign: '{c}で政府の外交政策に反対する集会',
  sanction: '{c}で経済制裁の影響を訴える抗議活動', antiwar: '{c}で紛争の早期終結を求める集会', relief: '{c}で政府の経済対策は不十分と抗議', utility: '{c}で公共料金の値上げに抗議',
  health: '{c}で医療制度への不満から抗議活動', region: '{c}で地域間の格差に抗議する集会',
};

export const RESP_NAME: Record<RespId, string> = {
  dialog: '国民との対話', withdraw: '政策の撤回', taxcut: '減税', subsidy: '補助金の支給', prices: '物価高対策', jobs: '失業対策', invest: '公共投資',
  wage: '賃金政策の変更', reshuffle: '内閣改造', resign: '大臣の辞任', inquiry: '第三者調査', snap: '解散総選挙', early: '早期選挙', realign: '連立の再編', status: '現状維持',
};
/** 政府の対応の効果：calm 沈静化のしやすさ、dis 不満度、appr 支持率（一度だけ）、unc 不確実性、fis 財政（GDP比%の悪化）、law 既存の法案（politics/dims.ts の id） */
export const RESP_FX: Record<RespId, { calm: number; dis: number; appr: number; unc: number; fis: number; infl?: number; law?: string; pol?: 'reshuffle' | 'resign' | 'snap' | 'early' | 'realign'; merit: string; demerit: string }> = {
  dialog: { calm: 1.3, dis: -1, appr: 0.5, unc: 0, fis: 0, merit: '対立が和らぎやすい', demerit: '具体策がないと効果は小さい' },
  withdraw: { calm: 2.2, dis: -4, appr: -1, unc: 0.06, fis: 0, merit: '抗議活動が沈静化しやすい', demerit: '支持層の一部が反発・政策の不確実性が上がる' },
  taxcut: { calm: 1.7, dis: -5, appr: 2.5, unc: 0, fis: 0.6, law: 'incCut', merit: '不満度の低下・支持率の上昇', demerit: '財政収支の悪化（国債金利の上昇圧力）' },
  subsidy: { calm: 1.6, dis: -4, appr: 2, unc: 0, fis: 0.4, infl: 0.15, law: 'welfareUp', merit: '生活費負担の軽減・消費の回復', demerit: '政府支出の増加・物価の上昇圧力' },
  prices: { calm: 1.5, dis: -3.5, appr: 1.5, unc: 0, fis: 0.3, merit: '物価への不満が和らぐ', demerit: '財政負担' },
  jobs: { calm: 1.4, dis: -3, appr: 1.5, unc: 0, fis: 0.3, law: 'stimulus', merit: '雇用不安の緩和', demerit: '財政負担' },
  invest: { calm: 1.2, dis: -2.5, appr: 1, unc: 0, fis: 0.5, law: 'stimulus', merit: '景気の下支え・建設需要', demerit: '効果が出るまで時間がかかる' },
  wage: { calm: 1.5, dis: -3, appr: 1.5, unc: 0.03, fis: 0.1, merit: '賃上げ要求に応える', demerit: '企業の人件費の上昇' },
  reshuffle: { calm: 1.2, dis: -1.5, appr: 2, unc: 0.05, fis: 0, pol: 'reshuffle', merit: '政権の刷新を示す', demerit: '一時的な政治の不確実性' },
  resign: { calm: 1.5, dis: -2, appr: 1, unc: 0.06, fis: 0, pol: 'resign', merit: '責任を示して批判をかわす', demerit: '政権の求心力が下がる' },
  inquiry: { calm: 1.3, dis: -2, appr: 1, unc: 0.02, fis: 0, merit: '汚職への不満が和らぐ', demerit: '調査の結果しだいで再燃' },
  snap: { calm: 1.8, dis: -3, appr: 0, unc: 0.2, fis: 0, pol: 'snap', merit: '民意の再確認', demerit: '政権交代の可能性・市場の一時的な不確実性' },
  early: { calm: 1.8, dis: -3, appr: 0, unc: 0.2, fis: 0, pol: 'early', merit: '民意の再確認', demerit: '政権交代の可能性・市場の一時的な不確実性' },
  realign: { calm: 1.2, dis: -1, appr: 0.5, unc: 0.12, fis: 0, pol: 'realign', merit: '議会の基盤を立て直す', demerit: '政策の方向が不透明に' },
  status: { calm: 0.8, dis: 0.5, appr: -0.5, unc: 0, fis: 0, merit: '財政・政策を変えない', demerit: '不満が続き、拡大しやすい' },
};

// ======================= 国際情勢 =======================
export const INTL_NAME: Record<IntlLv, string> = { 1: '外交問題', 2: '経済制裁', 3: '小規模紛争', 4: '地域紛争', 5: '国家間戦争', 6: '多国間戦争', 7: '世界規模の戦争' };
/** 世界全体の年間の直接の発生件数（標準）。5以上は悪化からだけ生まれる */
export const INTL_DIRECT: Record<IntlLv, number> = { 1: 18, 2: 2.8, 3: 1.7, 4: 0.12, 5: 0, 6: 0, 7: 0 };
/** 1件が次の段階へ悪化する確率（一生を通して・緊張度が平常のとき）。7への悪化は緊張度が高いときだけ */
export const INTL_ESC: Record<IntlLv, number> = { 1: 0.06, 2: 0.08, 3: 0.13, 4: 0.15, 5: 0.15, 6: 0.14, 7: 0 };
export const INTL_DUR: Record<IntlLv, [number, number]> = { 1: [5, 40], 2: [20, 480], 3: [5, 60], 4: [20, 240], 5: [60, 720], 6: [120, 1200], 7: [240, 2400] };
/** 同じ組の再発を防ぐ期間（終了から。日） */
export const INTL_COOL: Record<IntlLv, number> = { 1: 40, 2: 240, 3: 360, 4: 720, 5: 1440, 6: 2400, 7: 7200 };
/** 年間の目標の範囲（検証用） */
export const INTL_TARGET: Record<IntlLv, [number, number]> = { 1: [10, 25], 2: [3, 8], 3: [1, 4], 4: [0.3, 1], 5: [0.1, 0.4], 6: [0.02, 0.08], 7: [0.002, 0.01] };
export const DOM_TARGET: Record<DomLv, [number, number]> = { 1: [0.3, 0.6], 2: [0.08, 0.2], 3: [0.03, 0.08], 4: [0.01, 0.04], 5: [0.003, 0.01], 6: [0.0005, 0.003] };
export function tensionLabel(t100: number): string {
  return t100 < 20 ? '非常に平和' : t100 < 40 ? '安定' : t100 < 60 ? '緊張' : t100 < 75 ? '危険' : t100 < 90 ? '国際危機' : '世界的危機';
}
export function relLabel(v: number): string {
  return v >= 80 ? '非常に友好的' : v >= 50 ? '友好的' : v >= 20 ? '協力的' : v > -20 ? '中立' : v > -50 ? '関係悪化' : v > -80 ? '深刻な対立' : '外交危機';
}
export const SANC_NAME = ['なし', '外交的制裁', '一部商品の貿易制限', '特定産業への輸出入制限', '広範な金融・貿易制限', '大規模な経済的孤立'];
export const INTL_CAUSES = ['領有権をめぐる対立', '資源の権益をめぐる対立', '通商政策の対立', '国境地帯の緊張', '水資源をめぐる対立', '少数民族をめぐる対立', '同盟関係をめぐる対立', '技術の輸出規制をめぐる対立', '漁業権をめぐる対立', '外交官の追放'];
export const PHASE_NAME: Record<string, string> = {
  tension: '関係悪化', crisis: '外交危機', active: '発生中', spread: '拡大', shrink: '縮小', protract: '長期化', talks: '外交交渉', ceasefire: '停戦', peace: '和平合意', ended: '終結', easing: '制裁の緩和', frozen: '凍結状態',
};
export const OUT_NAME: Record<Outcome, string> = {
  calm: '平和的に終了', concede: '要求が一部受け入れられ終了', resp: '政府の対応で沈静化', gov: '政権の交代で終了', fade: '自然に収束',
  early: '早期和平', compromise: '双方の妥協', winA: '一方の外交的成功', winB: '一方の外交的成功', frozen: '長期的な対立の継続', mediated: '国際仲介による終結',
  ceasefire: '停戦合意', peace: '包括的和平合意', regime: '政権交代による終結',
};
export const REC_NAME = ['', '停戦', '和平合意', '経済活動の再開', '復興投資', '経済の正常化', '長期的な成長'];
/** 復興の期間（日）[最短, 最長]（国際の段階 3〜7。国内の大規模な社会不安・内戦は 4→3・6→5 の目安） */
export const REC_DUR: Record<number, [number, number]> = { 3: [20, 120], 4: [60, 360], 5: [240, 1200], 6: [480, 2400], 7: [1200, 4800] };

// ======================= 政権危機（危機の節目・終結で1回だけ判定。直接の政権交代の確率ではない） =======================
export const DOM_CRISIS: Record<DomLv, [number, number]> = { 1: [0, 0.01], 2: [0.03, 0.1], 3: [0.05, 0.2], 4: [0.15, 0.35], 5: [0.3, 0.6], 6: [0.4, 0.8] };
/** 国際：外交的敗北（段階ごと） */
export const INTL_CRISIS: Record<IntlLv, [number, number]> = { 1: [0.02, 0.08], 2: [0.03, 0.1], 3: [0.05, 0.15], 4: [0.08, 0.25], 5: [0.2, 0.5], 6: [0.3, 0.65], 7: [0.4, 0.8] };
export function apprRiskMult(appr: number): number {
  return appr >= 60 ? 0.5 : appr >= 40 ? 1 : appr >= 25 ? 1.6 : appr >= 15 ? 2.4 : 3.5;
}

// ======================= 市場・経済への影響（イベント全体の目安。毎日かけない） =======================
/** 当事国の株価への影響の目安（イベント全体・対数）。半分は発生・悪化のときのショック、残りは継続中の業績悪化として期間に分けて効く */
export const DOM_STK: Record<DomLv, number> = { 1: 0.003, 2: 0.016, 3: 0.028, 4: 0.065, 5: 0.1, 6: 0.3 };
export const INTL_STK: Record<IntlLv, number> = { 1: 0.005, 2: 0.035, 3: 0.05, 4: 0.1, 5: 0.2, 6: 0.27, 7: 0.42 };
/** 1日あたりの景気（需給ギャップ）への影響（当事国） */
export const DOM_GAP: Record<DomLv, number> = { 1: 0, 2: 0.0008, 3: 0.004, 4: 0.006, 5: 0.008, 6: 0.022 };
export const INTL_GAP: Record<IntlLv, number> = { 1: 0, 2: 0.003, 3: 0.004, 4: 0.008, 5: 0.016, 6: 0.02, 7: 0.024 };
/** 当事国の資源の供給の減少（当事国の生産の割合） */
export const DOM_CUT: Record<DomLv, number> = { 1: 0, 2: 0, 3: 0.12, 4: 0.15, 5: 0.2, 6: 0.5 };
export const INTL_CUT: Record<IntlLv, number> = { 1: 0, 2: 0.2, 3: 0.12, 4: 0.25, 5: 0.45, 6: 0.55, 7: 0.65 };
/** 世界の緊張度への寄与（1日） */
export const INTL_TEN: Record<IntlLv, number> = { 1: 0.000005, 2: 0.000015, 3: 0.00004, 4: 0.00008, 5: 0.00016, 6: 0.00028, 7: 0.0005 };
/** 制裁の段階ごとの、対象国の輸出・景気への効き（0〜1） */
export const SANC_K = [0, 0.15, 0.35, 0.55, 0.8, 1];

/** 産業への影響（年率%の需要成長の上乗せ。当事国の経済規模で薄める） */
export const IND_CONFLICT: Record<string, number> = { oilgas: 4, mining: 1.5, aero: -4, hotel: -5, entertainment: -1.5, shipping: -2, logistics: -2, auto: -2, foundry: -1.5, semiequip: -1.5, bank: -2.5, insurance: -1.5, realestate: -2, foodmfg: -1, restaurant: -1, agri: 1.5 };
export const IND_SANCTION: Record<string, number> = { oilgas: 1.5, shipping: -1, logistics: -1, semiequip: -2, foundry: -1, auto: -1, bank: -1.5, agri: 0.5 };
export const IND_UNREST: Record<string, number> = { hotel: -3, restaurant: -1.5, retail: -1, logistics: -1.5, entertainment: -1, bank: -0.8, realestate: -1 };
export const IND_RECOVERY: Record<string, number> = { construction: 4, power: 2.5, mining: 1.5, network: 1.5, logistics: 1.5, bank: 1, realestate: 1.5, foodmfg: 0.8, retail: 0.8 };

/** 企業の利益率への感応度（産業ごと。値は当事国の企業への倍率。資源の生産者は上がることもある） */
export const IND_SENS: Record<string, number> = {
  oilgas: -0.6, mining: -0.3, agri: 0.2, aero: 1.6, hotel: 1.8, entertainment: 1.2, restaurant: 1.2, retail: 1, conv: 0.8, shipping: 1.3, logistics: 1.3,
  auto: 1.4, ev: 1.3, foundry: 1.2, semiequip: 1.2, memory: 1.1, chipdesign: 0.8, bank: 1.4, insurance: 1.1, realestate: 1.3, construction: 0.6,
  foodmfg: 1, beverage: 0.9, pharma: 0.5, biotech: 0.6, power: 0.7, nuclear: 0.5, renew: 0.8, software: 0.6, cloud: 0.5, ai: 0.6, datacenter: 0.7,
};

export const OUT_APPR: Record<string, [number, number]> = {
  // 支持率への影響の目安（ポイント）
  minor: [0, 3], talks: [2, 8], early: [3, 12], quickWin: [5, 15], defeat: [-20, -5], sanctionHit: [-10, -2], fatigue: [-20, -3], deepCrisis: [-30, -10], bigDefeat: [-40, -15],
};
