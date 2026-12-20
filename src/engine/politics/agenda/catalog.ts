// 政策カタログ（P01〜P31）：公約・連立合意・施策で使う政策。既存の39種の法案（dims.ts の LAWS）とは別の id で LAW_MAP にだけ登録し、
// 既存の法案の審議・施行・終了の流れ（sim.ts の stepLaws・enact・unregister・applyEffects）にそのまま乗せる（LAWS の並びと乱数の使い方は変えない）。
// ・規模・単位・財源・対象・遅れ・終了は施策ごと。値はゲームのための設定（現実の制度の値・研究の係数ではない）。
// ・効果は「最初に変わるもの」（税負担・支出・規制）を法案の効果で、「遅れて現れる効果・反作用」を agenda/sim.ts の日々の効果で出す。
import type { IndustryId } from '../../wx/types';
import type { SectorId } from '../../types';
import { LAW_MAP, type LawDef, type LawEff } from '../dims';
import type { DimKey } from '../types';
import type { Fund, Tool } from './types';

/** 争点 */
export type Issue = 'price' | 'tax' | 'jobs' | 'housing' | 'welfare' | 'growth' | 'energy' | 'trade' | 'security' | 'debt' | 'tech' | 'env';
export const ISSUE_NAME: Record<Issue, string> = {
  price: '物価・生活費', tax: '税負担', jobs: '雇用・賃金', housing: '住宅', welfare: '社会保障・医療', growth: '成長・産業', energy: 'エネルギー',
  trade: '貿易', security: '安全保障', debt: '財政', tech: '技術・産業政策', env: '環境',
};

/** 有権者の集団（順番は voters.ts の GROUPS と同じ） */
export const G_N = 8;

export interface PolicyDef {
  id: string; name: string; short: string;
  /** 党の政策（36分野）の中で、どの分野のどちら向きか */
  dim: DimKey; dir: 1 | -1;
  unit: string;
  /** 制度の水準の鍵（税率など。施行中の差を lv で管理）と、その基準値（ゲーム内の設定） */
  lvl?: string; base?: number;
  /** 目標値の幅（現行からの変化の大きさ）[最小, 標準, 最大] と刻み */
  val: [number, number, number]; step: number;
  /** 標準の期間（年。0 は恒久） */
  years: number;
  /** 標準の規模での年間の財政への影響（GDP比%。＋＝支出増・税収減、−＝増収・歳出減） */
  cost: number;
  tool: Tool;
  issue: Issue;
  /** 集団ごとの受益（−1〜1。低所得・中所得・高所得・年金・自営業・農林漁業・公務・若年） */
  ben: number[];
  /** 公共工事・調達のように複数年の契約を伴う */
  contract?: boolean;
  /** 需要を動かす支出・減税（遊休の生産能力があるかで生産・輸入・物価の内訳が変わる） */
  demand?: boolean;
  /** 価格水準への一回の効果（標準の規模で %。施行時に下がり、終了時に戻る。転嫁率をかける） */
  px?: number;
  /** 市場の受け止め（予想の変化1あたり：株価・為替の対数、業種の需要%） */
  mk: { stk: number; fx: number; ind?: Partial<Record<IndustryId, number>>; sec?: Partial<Record<SectorId, number>> };
  /** 法案の効果（既存の効果の受け皿へ）・既存の政府の政策への登録 */
  law: Pick<LawDef, 'wx' | 'wxInd' | 'lite' | 'lag'> & { eff: LawEff };
  /** 最初に変わるもの・遅れて現れる効果 */
  first: string; later: string;
  /** その国に制度があるか（ない国では公約にしない）。省略はすべての国 */
  need?: 'market' | 'nuclear' | 'pension' | 'notOne';
}

const B = (...x: number[]) => x;
export const POLICIES: PolicyDef[] = [
  { id: 'P01', name: '食料品の間接税の軽減', short: '食料品の減税', dim: 'vat', dir: -1, unit: 'ポイント', lvl: 'foodVat', base: 8, val: [1, 3, 5], step: 1, years: 2, cost: 0.35, tool: 'law', issue: 'price', ben: B(1, 0.6, 0.15, 0.8, 0.3, 0.4, 0.4, 0.7), demand: true, px: -0.9, mk: { stk: 0.004, fx: -0.002, sec: { food: 0.01, consumer: 0.008 } }, law: { wx: 'taxcut', lite: 'taxcut', lag: [40, 120], eff: { senti: 0.04 } }, first: '対象品の税負担と税収', later: '価格への転嫁率に応じて家計の負担が変わる。終了時に反動' },
  { id: 'P02', name: '所得税の控除の拡大', short: '所得税の控除', dim: 'incTax', dir: -1, unit: '万円相当', val: [5, 15, 30], step: 5, years: 0, cost: 0.3, tool: 'law', issue: 'tax', ben: B(0.2, 0.8, 0.6, 0.2, 0.5, 0.3, 0.6, 0.5), demand: true, mk: { stk: 0.003, fx: -0.001 }, law: { wx: 'taxcut', lite: 'taxcut', lag: [60, 200], eff: { senti: 0.03 } }, first: '納税額と手取り', later: '非課税の世帯には直接の効果が小さく、貯蓄と消費に分かれる' },
  { id: 'P03', name: '法人税率の引き下げ', short: '法人税の減税', dim: 'corpTax', dir: -1, unit: 'ポイント', lvl: 'corpTax', base: 25, val: [1, 3, 6], step: 1, years: 0, cost: 0.25, tool: 'law', issue: 'growth', ben: B(-0.1, 0.1, 0.5, -0.1, 0.6, 0.2, -0.2, 0.1), mk: { stk: 0.012, fx: 0.001 }, law: { wx: 'taxcut', lite: 'taxcut', lag: [120, 240], eff: { margin: 0.006 } }, first: '課税所得のある企業の税額', later: '投資・配当・現金の積み増しへの配分は企業が決める' },
  { id: 'P04', name: '設備投資減税', short: '投資減税', dim: 'subsidy', dir: 1, unit: '%（税額控除）', val: [5, 10, 20], step: 5, years: 3, cost: 0.15, tool: 'law', issue: 'growth', ben: B(0, 0.2, 0.4, 0, 0.5, 0.3, 0, 0.2), demand: true, mk: { stk: 0.006, fx: 0, ind: { semiequip: 1, robotics: 1.2, construction: 0.4 } }, law: { wx: 'subsidy', wxInd: 'robotics', lite: 'subsidy', lag: [60, 160], eff: { margin: 0.002 } }, first: '対象の設備の投資費用', later: '更新の前倒し、失効後の反動、稼働後の生産性' },
  { id: 'P05', name: '金融所得課税の強化', short: '金融所得課税', dim: 'fin', dir: -1, unit: 'ポイント', lvl: 'capTax', base: 20, val: [2, 5, 10], step: 1, years: 0, cost: -0.1, tool: 'law', issue: 'tax', ben: B(0.2, 0, -0.7, -0.2, -0.2, 0, 0.1, 0.1), mk: { stk: -0.01, fx: -0.001, sec: { finance: -0.01 } }, law: { wx: 'taxhike', lite: 'taxhike', lag: [120, 240], eff: {} }, first: '施行後の課税対象の収益', later: '税引後の利回りが変わり資産配分が変わる。確定した税額はそのまま' },
  { id: 'P06', name: '低所得世帯への給付', short: '低所得世帯への給付', dim: 'welfare', dir: 1, unit: '万円/世帯', val: [3, 7, 15], step: 1, years: 1, cost: 0.4, tool: 'budget', issue: 'price', ben: B(1, 0.2, -0.2, 0.5, 0.1, 0.3, 0, 0.6), demand: true, mk: { stk: 0.002, fx: -0.002, sec: { consumer: 0.006, food: 0.004 } }, law: { wx: 'stimulus', lite: 'stimulus', lag: [20, 60], eff: { senti: 0.04 } }, first: '対象の家計の現金と財政支出', later: '消費と返済に分かれ、供給の制約が強いと物価を押し上げる' },
  { id: 'P07', name: '社会保険料の引き下げ', short: '社会保険料', dim: 'welfare', dir: -1, unit: 'ポイント', lvl: 'socIns', base: 15, val: [0.5, 1, 2], step: 0.5, years: 0, cost: 0.3, tool: 'law', issue: 'tax', ben: B(0.5, 0.7, 0.4, -0.4, 0.5, 0.2, 0.2, 0.7), demand: true, mk: { stk: 0.004, fx: -0.001 }, law: { lite: 'jobs', lag: [80, 240], eff: { margin: 0.001, senti: 0.02 } }, first: '手取りと企業の雇用の費用', later: '採用の余力・保険の財政・家計の需要に違う影響' },
  { id: 'P08', name: '最低賃金の引き上げ', short: '最低賃金', dim: 'minWage', dir: 1, unit: '%', val: [3, 6, 12], step: 1, years: 0, cost: 0, tool: 'law', issue: 'jobs', ben: B(0.9, 0.2, -0.1, 0, -0.5, -0.2, 0.1, 0.7), px: 0.15, mk: { stk: -0.004, fx: 0, ind: { retail: -0.8, restaurant: -1.2, hotel: -0.6 } }, law: { lag: [60, 200], eff: { senti: 0.03, margin: -0.002, ind: { retail: -0.6, restaurant: -1, hotel: -0.6 } } }, first: '対象の労働者の賃金と人件費', later: '価格への転嫁・労働時間の短縮・自動化・需要の増加に状況で分かれる' },
  { id: 'P09', name: '失業給付の延長', short: '失業給付', dim: 'welfare', dir: 1, unit: 'か月', val: [2, 3, 6], step: 1, years: 2, cost: 0.12, tool: 'law', issue: 'jobs', ben: B(0.7, 0.3, 0, 0, 0.1, 0.1, 0, 0.6), demand: true, mk: { stk: 0.001, fx: -0.001 }, law: { lite: 'jobs', lag: [40, 120], eff: { senti: 0.02 } }, first: '失業した世帯の所得の下支え', later: '消費の落ち込みを和らげ、給付の期間と再就職で支出額が変わる' },
  { id: 'P10', name: '年金の受給開始年齢の引き上げ', short: '年金の開始年齢', dim: 'fiscal', dir: 1, unit: '歳', lvl: 'pensionAge', base: 65, val: [1, 2, 3], step: 1, years: 0, cost: -0.25, tool: 'law', issue: 'welfare', ben: B(-0.2, -0.3, -0.1, -0.2, -0.2, -0.2, -0.3, -0.5), need: 'pension', mk: { stk: 0.002, fx: 0.002 }, law: { lite: 'austerity', lag: [240, 480], eff: { senti: -0.02 } }, first: '対象の世代ごとの受給の時期', later: '働き続ける人が増え、家計の所得と給付費に段階的に影響' },
  { id: 'P11', name: '保育・教育への投資', short: '保育・教育', dim: 'welfare', dir: 1, unit: '%（GDP比0.1単位）', val: [1, 3, 6], step: 1, years: 5, cost: 0.3, tool: 'budget', issue: 'welfare', ben: B(0.4, 0.6, 0.2, -0.1, 0.1, 0.2, 0.5, 0.9), demand: true, mk: { stk: 0.002, fx: -0.001, ind: { construction: 0.3 } }, law: { wx: 'stimulus', lite: 'jobs', lag: [60, 200], eff: { senti: 0.02 } }, first: '施設の発注・雇用と運営費', later: '人員が確保されてから働く人が増え、長期では人材の供給に波及' },
  { id: 'P12', name: '医療費の自己負担の軽減', short: '医療の自己負担', dim: 'health', dir: 1, unit: 'ポイント', lvl: 'copay', base: 30, val: [5, 10, 20], step: 5, years: 0, cost: 0.25, tool: 'law', issue: 'welfare', ben: B(0.6, 0.3, 0, 1, 0.2, 0.4, 0.2, 0.2), demand: true, mk: { stk: 0.002, fx: -0.001, ind: { pharma: 1, biotech: 0.4 } }, law: { wx: 'subsidy', wxInd: 'pharma', lite: 'subsidy', lag: [80, 240], eff: { ind: { pharma: 0.6 } } }, first: '自己負担と公費', later: '受診・医薬品の需要・混雑・保険の収支が変わる' },
  { id: 'P13', name: '住宅購入の支援', short: '住宅購入の支援', dim: 'estate', dir: 1, unit: '万円/件', val: [50, 100, 300], step: 50, years: 3, cost: 0.15, tool: 'law', issue: 'housing', ben: B(0.2, 0.7, 0.3, 0, 0.3, 0.2, 0.4, 0.6), demand: true, mk: { stk: 0.003, fx: 0, ind: { construction: 1, realestate: 1.2 } }, law: { wx: 'housing', lite: 'stimulus', lag: [40, 160], eff: { hpi: 0.0003 } }, first: '購入できる額と借入の需要', later: '供給が足りないと価格が上がり、余力があれば着工が増える' },
  { id: 'P14', name: '家賃の上限規制', short: '家賃の上限', dim: 'estate', dir: -1, unit: '%（更新時の上限）', val: [2, 3, 5], step: 1, years: 0, cost: 0, tool: 'law', issue: 'housing', ben: B(0.8, 0.3, -0.4, 0.2, -0.3, 0, 0.2, 0.9), mk: { stk: -0.003, fx: 0, ind: { realestate: -1.5, construction: -0.6 } }, law: { lag: [60, 200], eff: { hpi: -0.0002, ind: { realestate: -1, construction: -0.4 } } }, first: '対象の契約の更新時の家賃', later: '入居者の負担と家主の収益、修繕・新しい供給に影響' },
  { id: 'P15', name: '公共住宅の建設', short: '公共住宅', dim: 'works', dir: 1, unit: '万戸', val: [2, 5, 15], step: 1, years: 4, cost: 0.25, tool: 'budget', issue: 'housing', ben: B(0.8, 0.3, -0.2, 0.2, 0.1, 0.1, 0.2, 0.8), contract: true, demand: true, mk: { stk: 0.002, fx: -0.001, ind: { construction: 2, realestate: -0.3 } }, law: { wx: 'infra', lite: 'infra', lag: [60, 200], eff: { ind: { construction: 1.5 } } }, first: '用地・建設の発注・政府支出', later: '完成してから供給が増える。資材・人手が足りないと工期が延びる' },
  { id: 'P16', name: '交通インフラの整備', short: '交通インフラ', dim: 'infra', dir: 1, unit: '兆円相当', val: [1, 3, 8], step: 1, years: 5, cost: 0.3, tool: 'budget', issue: 'growth', ben: B(0.2, 0.3, 0.2, 0.1, 0.4, 0.5, 0.3, 0.2), contract: true, demand: true, mk: { stk: 0.004, fx: -0.001, ind: { construction: 2.2, logistics: 0.6, power: 0.4 } }, law: { wx: 'infra', lite: 'infra', lag: [80, 240], eff: { ind: { construction: 1.5, logistics: 0.5 } } }, first: '工事の契約・資材の需要', later: '開通後に輸送費や地域の地価が変わる。維持費も残る' },
  { id: 'P17', name: '燃料への補助金', short: '燃料の補助', dim: 'energy', dir: 1, unit: '円/L相当', val: [5, 15, 30], step: 5, years: 1, cost: 0.2, tool: 'budget', issue: 'energy', ben: B(0.6, 0.6, 0.1, 0.5, 0.8, 0.9, 0.2, 0.5), demand: true, px: -0.5, mk: { stk: 0.003, fx: -0.003, ind: { logistics: 0.8, shipping: 0.6, oilgas: 0.2 } }, law: { wx: 'subsidy', wxInd: 'oilgas', lite: 'subsidy', lag: [10, 40], eff: { senti: 0.02 } }, first: '対象の燃料の実際の購入費', later: '運輸の原価が下がる。輸入量と財政の負担が増えることがある' },
  { id: 'P18', name: '炭素税の導入・引き上げ', short: '炭素税', dim: 'renew', dir: 1, unit: 'ドル/トン', lvl: 'carbon', base: 0, val: [10, 30, 80], step: 10, years: 0, cost: -0.2, tool: 'law', issue: 'env', ben: B(-0.4, -0.2, 0.1, -0.2, -0.4, -0.5, 0, 0.3), px: 0.3, mk: { stk: -0.003, fx: 0.001, ind: { renew: 2, oilgas: -1.5, power: -0.5, mining: -0.8 } }, law: { wx: 'green', wxInd: 'renew', lite: 'taxhike', lag: [120, 360], eff: { ind: { renew: 1.2, oilgas: -1 } } }, first: '排出量に応じた負担と税収', later: '電気料金・省エネ投資・税収の還元で家計への影響が変わる' },
  { id: 'P19', name: '発電所の認可・再稼働', short: '原発の再稼働', dim: 'nuclear', dir: 1, unit: '基', val: [1, 3, 6], step: 1, years: 0, cost: 0.05, tool: 'reg', issue: 'energy', ben: B(0.2, 0.3, 0.3, 0.1, 0.4, 0.3, 0, 0), need: 'nuclear', mk: { stk: 0.003, fx: 0.002, ind: { nuclear: 3, power: 1, oilgas: -0.5 } }, law: { wx: 'subsidy', wxInd: 'nuclear', lite: 'subsidy', lag: [240, 720], eff: { ind: { nuclear: 1.5, power: 0.5 } } }, first: '審査・設備の費用・供給の見込み', later: '稼働に成功すれば供給の余力が増え、燃料の輸入が変わる' },
  { id: 'P20', name: '半導体の国内生産の支援', short: '半導体の支援', dim: 'semi', dir: 1, unit: '兆円相当', val: [0.5, 2, 5], step: 0.5, years: 5, cost: 0.15, tool: 'budget', issue: 'tech', ben: B(0.1, 0.3, 0.3, 0, 0.2, 0, 0, 0.4), contract: true, demand: true, mk: { stk: 0.004, fx: 0, ind: { foundry: 2.5, semiequip: 2, memory: 1 } }, law: { wx: 'chips', wxInd: 'foundry', lite: 'subsidy', lag: [60, 240], eff: { ind: { foundry: 1.5, semiequip: 1 } } }, first: '補助の申請と設備の発注', later: '建設後に雇用・供給が増える。電力や人材が足りないと延期' },
  { id: 'P21', name: '研究開発の助成', short: '研究開発', dim: 'it', dir: 1, unit: '%（GDP比0.1単位）', val: [1, 2, 5], step: 1, years: 5, cost: 0.15, tool: 'budget', issue: 'tech', ben: B(0, 0.3, 0.5, 0, 0.2, 0.1, 0.2, 0.5), mk: { stk: 0.003, fx: 0, ind: { software: 0.6, biotech: 0.6, ai: 0.8 } }, law: { wx: 'subsidy', wxInd: 'software', lite: 'subsidy', lag: [60, 200], eff: { ind: { ai: 0.6, biotech: 0.4 } } }, first: '研究の予算と採用', later: '成功・失敗・商用化・普及に応じて将来の競争力が変わる' },
  { id: 'P22', name: '関税の引き上げ', short: '関税', dim: 'tariff', dir: 1, unit: '%', lvl: 'tariff', base: 4, val: [5, 10, 25], step: 5, years: 0, cost: -0.05, tool: 'law', issue: 'trade', ben: B(-0.3, -0.2, -0.2, -0.3, 0.1, 0.6, 0, -0.3), px: 0.3, mk: { stk: -0.006, fx: 0.001, ind: { mining: 0.6, auto: -0.8, retail: -0.6 } }, law: { wx: 'tariff', lite: 'tariff', lag: [20, 120], eff: { partner: -0.003, tension: 0.0006 } }, first: '指定した相手国・品目の輸入原価', later: '国内での代替・報復・消費者の価格・輸出の受注に波及' },
  { id: 'P23', name: '先端品目の輸出規制', short: '輸出規制', dim: 'expCtl', dir: 1, unit: '品目群', val: [1, 2, 4], step: 1, years: 0, cost: 0, tool: 'reg', issue: 'security', ben: B(0, 0, -0.1, 0.1, -0.2, 0, 0, 0), mk: { stk: -0.003, fx: 0, ind: { semiequip: -1.5, chipdesign: -0.6 } }, law: { wx: 'exportban', wxInd: 'chipdesign', lite: 'exportban', lag: [20, 100], eff: { tension: 0.001 } }, first: '対象品目の販売できる量', later: '販路の転換・代わりの調達・技術の内製化' },
  { id: 'P24', name: '外資の出資規制の緩和', short: '外資規制の緩和', dim: 'fdiReg', dir: -1, unit: '業種', val: [1, 3, 6], step: 1, years: 0, cost: 0, tool: 'reg', issue: 'growth', ben: B(0.1, 0.2, 0.4, 0, -0.2, -0.3, 0, 0.3), mk: { stk: 0.005, fx: 0.004 }, law: { lite: 'fdi', lag: [60, 240], eff: { g: 0.0015, stk: 0.0001 } }, first: '海外からの出資・買収の審査', later: '設備投資・資本の流入・競争と技術移転が変わる' },
  { id: 'P25', name: '就労資格の拡大', short: '就労資格の拡大', dim: 'forReg', dir: -1, unit: '万人/年', val: [2, 5, 15], step: 1, years: 0, cost: 0.02, tool: 'law', issue: 'jobs', ben: B(-0.3, 0, 0.3, 0.1, 0.5, 0.4, -0.1, -0.2), mk: { stk: 0.003, fx: 0, ind: { restaurant: 0.6, construction: 0.5, hotel: 0.4 } }, law: { lag: [120, 360], eff: { g: 0.001, inf: -0.0002, hpi: 0.0001 } }, first: '採用できる労働の供給', later: '労働の需給・住宅の需要・公共サービスの負荷に波及' },
  { id: 'P26', name: '銀行の自己資本規制の強化', short: '銀行の資本規制', dim: 'fin', dir: -1, unit: 'ポイント', lvl: 'bankCap', base: 10.5, val: [0.5, 1, 2.5], step: 0.5, years: 0, cost: 0, tool: 'reg', issue: 'growth', ben: B(0, 0, -0.1, 0.1, -0.3, -0.1, 0, -0.1), mk: { stk: -0.004, fx: 0.001, ind: { bank: -1.5 } }, law: { lag: [240, 480], eff: { ind: { bank: -1 } } }, first: '銀行の資本の余力と貸出の条件', later: '増資か融資の抑制。将来の損失への耐性に影響' },
  { id: 'P27', name: '住宅ローンの規制の強化', short: '住宅ローン規制', dim: 'estate', dir: -1, unit: 'ポイント（返済比率の上限の引き下げ）', lvl: 'dti', base: 40, val: [2, 5, 10], step: 1, years: 0, cost: 0, tool: 'reg', issue: 'housing', ben: B(0.1, -0.3, -0.2, 0, -0.1, 0, 0, -0.4), mk: { stk: -0.003, fx: 0.001, ind: { realestate: -1.2, bank: -0.4 } }, law: { lag: [60, 200], eff: { hpi: -0.0003, ind: { realestate: -0.8 } } }, first: '借りられる額と審査', later: '売買の件数・建設・延滞のリスクに遅れて影響' },
  { id: 'P28', name: '企業結合の審査の強化', short: '合併審査の強化', dim: 'dereg', dir: -1, unit: '段階', val: [1, 2, 3], step: 1, years: 0, cost: 0, tool: 'reg', issue: 'growth', ben: B(0.2, 0.1, -0.2, 0.1, 0.3, 0.1, 0, 0.1), mk: { stk: -0.003, fx: 0 }, law: { lag: [60, 200], eff: { margin: -0.001 } }, first: '買収の審査の期間と承認の条件', later: '一部の売却・競争の維持・統合の効果の遅れ' },
  { id: 'P29', name: '防衛調達の増額', short: '防衛調達', dim: 'defense', dir: 1, unit: '%（GDP比0.1単位）', val: [1, 3, 6], step: 1, years: 5, cost: 0.3, tool: 'budget', issue: 'security', ben: B(-0.1, 0, 0.1, 0.2, 0, 0.1, 0.1, -0.1), contract: true, demand: true, mk: { stk: 0.003, fx: -0.001, ind: { defense: 3, aero: 1, space: 0.5 } }, law: { wx: 'subsidy', wxInd: 'defense', lite: 'subsidy', lag: [80, 240], eff: { ind: { defense: 2, aero: 0.6 } } }, first: '予算の配分と国内外の契約先', later: '長期の受注・輸入の支払い・ほかの予算との競合' },
  { id: 'P30', name: '財政再建・歳出の上限', short: '歳出の上限', dim: 'fiscal', dir: 1, unit: '%（GDP比の削減）', val: [0.5, 1, 2], step: 0.5, years: 3, cost: -0.6, tool: 'budget', issue: 'debt', ben: B(-0.3, -0.1, 0.3, -0.3, 0.1, -0.1, -0.6, -0.2), demand: true, mk: { stk: -0.002, fx: 0.004 }, law: { wx: 'austerity', lite: 'austerity', lag: [120, 240], eff: { senti: -0.02 } }, first: '新しい支出の枠と国債の発行計画', later: '需要が減り信用が改善することがある。景気が悪いと税収が減り目標に届かない' },
  { id: 'P31', name: '政策金利の引き下げの要求', short: '利下げの要求', dim: 'fin', dir: 1, unit: 'ポイント', val: [0.25, 0.5, 1], step: 0.25, years: 0, cost: 0, tool: 'cb', issue: 'growth', ben: B(0.2, 0.3, 0.2, -0.2, 0.4, 0.2, 0, 0.4), need: 'notOne', mk: { stk: 0.004, fx: -0.004 }, law: { lite: 'ease', lag: [20, 60], eff: {} }, first: '中央銀行が独立していれば、政府の表明だけでは金利は動かない', later: '独立性の低い国では政府の圧力が金融政策に及ぶことがある' },
];
export const POLICY_MAP: Record<string, PolicyDef> = Object.fromEntries(POLICIES.map((p) => [p.id, p]));

// 既存の法案の流れに乗せる（LAWS には足さない：既存の法案の提出の抽選の並びを変えないため）
for (const p of POLICIES) {
  const def: LawDef = { id: p.id, name: p.name, dim: p.dim, dir: p.dir, wx: p.law.wx, wxInd: p.law.wxInd, lite: p.law.lite, eff: p.law.eff, lag: p.law.lag, years: p.years || 20, desc: `${p.first}が変わる。${p.later}` };
  LAW_MAP[p.id] = def;
  // 改廃の法案（前政権の施策の廃止・縮小。効果は持たず、施行で対象の法律を終わらせる）
  LAW_MAP[`rp${p.id}`] = { id: `rp${p.id}`, name: `${p.short}の見直し`, dim: p.dim, dir: (-p.dir) as 1 | -1, eff: {}, lag: [20, 60], years: 0, desc: '前の政権の施策を廃止・縮小する（施行で対象の制度が改まる）' };
}
/** 既存の39種の法案の改廃 */
export function repealDefFor(k: string): LawDef | null {
  const id = `rp${k}`;
  if (LAW_MAP[id]) return LAW_MAP[id];
  const d = LAW_MAP[k];
  if (!d) return null;
  LAW_MAP[id] = { id, name: `${d.name}の見直し`, dim: d.dim, dir: (-d.dir) as 1 | -1, eff: {}, lag: [20, 60], years: 0, desc: '前の政権の施策を廃止・縮小する（施行で対象の制度が改まる）' };
  return LAW_MAP[id];
}
/** 既存の法案のうち、複数年の契約を伴うもの（政権交代で縮小しても既存の契約は残る） */
export const CONTRACT_LAWS = new Set(['works', 'infraBig', 'logi', 'defense', 'semi', 'space', 'P15', 'P16', 'P20', 'P29']);
export const isContract = (k: string) => CONTRACT_LAWS.has(k);

/** 指導者の8つの優先分野（一党制・指導者の交代で使う。値は −1〜1） */
export const AX8: { name: string; plus: string; minus: string; w: Partial<Record<DimKey, number>>; pk: [string, 1 | -1][] }[] = [
  { name: '市場と国家の役割', plus: '市場を重視', minus: '国家の主導', w: { dereg: 1, nation: -1, subsidy: -0.5 }, pk: [['P24', 1], ['P28', -1]] },
  { name: '外資への開放', plus: '開放', minus: '慎重', w: { fdiReg: -1, forReg: -1, fta: 0.6 }, pk: [['P24', 1], ['P22', -1]] },
  { name: '内需と輸出', plus: '内需を重視', minus: '輸出を重視', w: { welfare: 0.6, spend: 0.5, subsidy: -0.4, tariff: -0.2 }, pk: [['P06', 1], ['P04', -1]] },
  { name: '成長と債務の抑制', plus: '債務の抑制', minus: '投資による成長', w: { fiscal: 1, works: -0.6, spend: -0.5 }, pk: [['P30', 1], ['P16', -1]] },
  { name: '福祉', plus: '拡充', minus: '抑制', w: { welfare: 1, health: 0.6, minWage: 0.4 }, pk: [['P11', 1], ['P12', 1]] },
  { name: '技術の自立', plus: '自立を重視', minus: '国際分業', w: { semi: 1, it: 0.6, expCtl: 0.5, space: 0.3 }, pk: [['P20', 1], ['P21', 1]] },
  { name: '環境', plus: '重視', minus: '後回し', w: { renew: 1, energy: -0.7 }, pk: [['P18', 1], ['P17', -1]] },
  { name: '安全保障', plus: '強化', minus: '抑制', w: { defense: 1, arms: 0.7 }, pk: [['P29', 1], ['P29', -1]] },
];

export const FUND_NAME: Record<Fund, string> = { tax: '増税', cut: 'ほかの歳出の削減', bond: '国債', fund: '基金の取り崩し', none: '財源は示されていない', rev: '増収・歳出減（財源は不要）' };
export const TOOL_NAME: Record<Tool, string> = { law: '法律', budget: '予算', exec: '行政措置', reg: '規制当局の決定', cb: '中央銀行の判断' };
