// 役職・任期・後継の仕組み（v30.1）
// ・役職は国の制度（data_inst の特徴と元首・首脳の名称）から国ごとに決める。すべての国に同じ役職を置かない
// ・制度上の任期・任期制限（formal）と、ゲームのバランスのための設定（game）を分ける。
//   formal は開発時（2026年12月）の資料による概要で、確認できなかった国は「不明」または「推定」と表示する
// ・game の値は国別に変えられる参考値で、現実の各国の制度を示すものではない
import { instOf } from '../data_inst';
import { DIM_IDX } from '../dims';
import type { DimKey } from '../types';
import { WORLD } from '../../wx/world/registry';
import type { FacKind, OfficeKey } from './types';

const YEAR = 240;

// ========================= 役職 =========================
/** 副大統領がいる国（開発時の資料による） */
const VP_SET = new Set(['US', 'BR', 'AR', 'ID', 'PH', 'CO', 'PE', 'EC', 'BO', 'PY', 'UY', 'PA', 'CR', 'DO', 'GT', 'HN', 'SV', 'NI', 'VE', 'CU', 'VN', 'CN', 'LA', 'NG', 'KE', 'GH', 'ZM', 'ZW', 'MW', 'TZ', 'UG', 'AO', 'NA', 'SL', 'LR', 'GM', 'BW', 'SC', 'KI', 'PW', 'FM', 'MV', 'IR', 'SS', 'GQ', 'CI', 'ZA', 'TR', 'SR', 'GY', 'MU', 'TT', 'IN']);
/** 党の最高職がある一党支配の国 */
const SEC_TITLE: Record<string, string> = { CN: '中国共産党総書記', VN: '共産党書記長', LA: '人民革命党書記長', KP: '朝鮮労働党総書記', CU: '共産党第一書記' };
/** 王位継承者の呼び方 */
const HEIR_TITLE: Record<string, string> = { JP: '皇嗣', GB: '王位継承者（プリンス・オブ・ウェールズ）', ES: '王位継承者（アストゥリアス公）', SA: '皇太子', BH: '皇太子', KW: '皇太子', QA: '副首長（後継者）', OM: '皇太子', BN: '皇太子', LU: '大公位継承者', MC: '大公位継承者', LI: '侯位継承者' };
/** 英連邦王国（元首は英国の国王と同じ人物。独自の継承は持たない） */
export const REALM = new Set(['CA', 'AU', 'NZ', 'JM', 'BS', 'BZ', 'LC', 'GD', 'VC', 'AG', 'KN', 'PG', 'SB', 'TV']);
/** 独自の中央銀行の総裁を置かない国（自国通貨がない・地域の中央銀行に参加） */
const NO_CB = new Set(['PA', 'KI', 'TV', 'NR', 'MH', 'FM', 'PW', 'MC', 'SM', 'VA', 'LI', 'AD', 'BJ', 'BF', 'CI', 'GW', 'ML', 'NE', 'SN', 'TG', 'CM', 'CF', 'TD', 'CG', 'GQ', 'GA', 'AG', 'DM', 'GD', 'KN', 'LC', 'VC']);
/** 選挙で選ばれない元首（君主・宗教指導者） */
export function isMonarchy(iso: string): boolean {
  const d = instOf(iso);
  if (!d) return false;
  if (REALM.has(iso)) return true;
  if (/国王|天皇|首長|大公|侯|スルタン/.test(d.hos)) return true;
  return iso === 'SA' || iso === 'OM' || iso === 'BN' || iso === 'SZ' || iso === 'LS' || iso === 'TO' || iso === 'MA' || iso === 'JO' || iso === 'BT' || iso === 'KH';
}
const GDP_RANK = new Map([...WORLD].sort((a, b) => b.gdpUsd - a.gdpUsd).map((d, i) => [d.iso, i]));
export const gdpRank = (iso: string) => GDP_RANK.get(iso) ?? 999;

/** 国の役職の一覧（固定。経済規模の上位40か国は主な閣僚も、上位20か国は経済担当の大臣も管理する） */
export function officeSet(iso: string): OfficeKey[] {
  const d = instOf(iso);
  if (!d) return ['hos'];
  const out: OfficeKey[] = ['hos'];
  if (d.hog !== d.hos) out.push('hog');
  if (VP_SET.has(iso) && !isMonarchy(iso)) out.push('vp');
  if (SEC_TITLE[iso]) out.push('sec');
  if (isMonarchy(iso) && !REALM.has(iso) && iso !== 'VA') out.push('heir');
  const rk = gdpRank(iso);
  if (rk < 40) out.push('fin', 'for', 'def');
  if (rk < 20) out.push('econ');
  if (!NO_CB.has(iso)) out.push('cb');
  return out;
}

const US_T: Partial<Record<OfficeKey, string>> = { fin: '財務長官', for: '国務長官', def: '国防長官', econ: '商務長官', cb: 'FRB議長' };
const JP_T: Partial<Record<OfficeKey, string>> = { fin: '財務大臣', for: '外務大臣', def: '防衛大臣', econ: '経済産業大臣', cb: '日本銀行総裁' };
const CB_T: Record<string, string> = { GB: 'イングランド銀行総裁', CN: '中国人民銀行総裁', DE: 'ドイツ連邦銀行総裁', FR: 'フランス銀行総裁', IT: 'イタリア銀行総裁', CA: 'カナダ銀行総裁', IN: 'インド準備銀行総裁', KR: '韓国銀行総裁', BR: 'ブラジル中央銀行総裁', AU: 'オーストラリア準備銀行総裁', RU: 'ロシア中央銀行総裁', CH: 'スイス国立銀行総裁', MX: 'メキシコ銀行総裁' };
export function officeTitle(iso: string, o: OfficeKey | 'pl'): string {
  const d = instOf(iso);
  if (o === 'pl') return '党首';
  if (iso === 'US' && US_T[o]) return US_T[o]!;
  if (iso === 'JP' && JP_T[o]) return JP_T[o]!;
  switch (o) {
    case 'hos': return d?.hos ?? '国家元首';
    case 'hog': return d?.hog ?? '政府首脳';
    case 'vp': return iso === 'CN' ? '国家副主席' : iso === 'VN' || iso === 'LA' ? '国家副主席' : iso === 'ZA' ? '副大統領' : iso === 'IN' ? '副大統領' : '副大統領';
    case 'sec': return SEC_TITLE[iso] ?? '党の最高職';
    case 'heir': return HEIR_TITLE[iso] ?? '王位継承者';
    case 'fin': return '財務大臣';
    case 'for': return '外務大臣';
    case 'def': return '国防大臣';
    case 'econ': return '経済担当大臣';
    case 'cb': return CB_T[iso] ?? '中央銀行総裁';
  }
}
export const OFFICE_SHORT: Record<OfficeKey | 'pl', string> = { hos: '国家元首', hog: '政府首脳', vp: '副大統領', sec: '党の最高職', heir: '王位継承者', fin: '財務', econ: '経済', for: '外務', def: '国防', cb: '中央銀行', pl: '党首' };
/** 大臣の役職 */
export const MINISTERS: OfficeKey[] = ['fin', 'econ', 'for', 'def'];

/** 政策を主導する役職（政府の方針を決める人） */
export function execOffice(iso: string, feat: string[], presIsLead: boolean): OfficeKey {
  const d = instOf(iso);
  if (SEC_TITLE[iso]) return 'sec';
  if (!d || d.hog === d.hos) return 'hos';
  const f = new Set(feat);
  if (f.has('R')) return 'hos';
  if (f.has('S') && presIsLead) return 'hos';
  if (f.has('J') || f.has('T')) return 'hos';
  if (f.has('A') && !f.has('C') && iso !== 'SA' && iso !== 'KW' && iso !== 'QA' && iso !== 'BH' && iso !== 'AE') return 'hos';
  return 'hog';
}

// ========================= 任期（大統領・儀礼的な元首） =========================
/** 制度上の任期（年）と任期制限。iso:任期:制限（数字＝通算の回数、cN＝連続N回まで、-＝制限なし、?＝不明）。開発時の資料による概要（品質 B 相当） */
const TERM_ROWS = `US:4:2 KR:5:1 TW:4:c2 MN:6:1 ID:5:2 PH:6:1 TL:5:c2 LK:5:2 MV:5:2 KZ:7:1 UZ:7:2 KG:5:2 MX:6:1 BR:4:c2 AR:4:c2 CL:4:c1 PE:5:c1 CO:4:1 EC:4:2 BO:5:2 PY:5:1 UY:5:c1 PA:5:c1 CR:4:c1 DO:4:2 GT:4:1 HN:4:1 FR:5:c2 PT:5:c2 PL:5:2 RO:5:2 LT:5:c2 RS:5:2 UA:5:c2 RU:6:2 IR:4:c2 TR:5:2 EG:6:2 NG:4:2 KE:5:2 DZ:5:2 TN:5:2 GH:4:2 SN:5:c2 TZ:5:2 AO:5:2 ZM:5:2 ZW:5:2 MZ:5:2 NA:5:2 SL:5:2 LR:6:2 MR:5:2 MW:5:2 SC:5:2 KI:4:3 PW:4:c2 BJ:5:2 CD:5:2 GA:7:2 GN:7:2 TD:5:2 RW:5:2
DE:5:c2 IT:7:- IN:5:- AT:6:c2 IE:7:2 FI:6:c2 IS:4:- CZ:5:c2 SK:5:c2 HU:5:2 BG:5:2 GR:5:2 HR:5:2 SI:5:2 EE:5:c2 LV:4:c2 MT:5:1 IL:7:1 LB:6:c1 IQ:4:2 ZA:5:2 BW:5:2 SG:6:- BD:5:2 PK:5:2 NP:5:2 CH:1:c1 SM:0.5:c1 BA:4:c2 AL:5:2 ME:5:2 MK:5:2 XK:5:2 MD:4:2 GE:5:2 AM:7:1 CY:5:? TT:5:- BB:4:? DM:5:2 MU:5:? VU:5:? FJ:3:2 CV:5:2 ET:6:2`;
export interface TermRule { years: number; limit: number | null; consec: boolean; known: boolean }
const TERMS = new Map<string, TermRule>();
for (const tok of TERM_ROWS.split(/\s+/)) {
  const [iso, y, l] = tok.split(':');
  if (!iso) continue;
  TERMS.set(iso, { years: +y, limit: l === '-' || l === '?' ? null : +l.replace('c', ''), consec: l.startsWith('c'), known: l !== '?' });
}
/** 元首（大統領など）の任期。資料にない国は推定（ゲーム用の設定） */
export function hosTerm(iso: string, presTerm: number | null): TermRule & { est: boolean } {
  const t = TERMS.get(iso);
  if (t) return { ...t, est: false };
  return { years: presTerm ?? 5, limit: null, consec: false, known: false, est: true };
}

/** 中央銀行総裁の任期（年）・独立性（0〜1、ゲーム用の目安）・再任の上限（連続の回数。null は制限なし） */
const CB_ROWS = `US:4:0.9:- JP:5:0.85:- GB:8:0.9:1 CA:7:0.85:- CH:6:0.9:- SE:6:0.9:- NO:6:0.85:2 KR:4:0.75:2 IN:3:0.6:- BR:4:0.8:2 MX:6:0.8:- ES:6:0.85:1 IT:6:0.85:2 DE:8:0.9:- FR:6:0.85:2 CN:0:0.3:- RU:5:0.45:- TR:4:0.3:- ID:5:0.65:2 ZA:5:0.8:- AU:5:0.85:-`;
const CBS = new Map<string, { years: number; indep: number; max: number | null }>();
for (const tok of CB_ROWS.split(/\s+/)) { const [iso, y, i, m] = tok.split(':'); CBS.set(iso, { years: +y, indep: +i, max: m === '-' ? null : +m }); }
export function cbRule(iso: string, feat: string[]): { years: number; indep: number; max: number | null; est: boolean } {
  const c = CBS.get(iso);
  if (c) return { ...c, est: false };
  const f = new Set(feat);
  const indep = f.has('O') || (f.has('A') && !f.has('C')) || f.has('J') ? 0.25 : f.has('D') || f.has('T') || f.has('H') ? 0.45 : 0.7;
  return { years: 5, indep, max: null, est: true };
}

// ========================= 一党支配・君主制などの後継の仕組み =========================
export interface Regime {
  /** 党大会など、指導部を選ぶ会議の周期（現実の制度・慣行。年。null は定期的な会議がない・不明） */
  cong: number | null;
  /** 制度の概要（開発時の資料による。断定できない点は「慣行」「とされる」と書く） */
  formal: string;
  /** 慣行（引退の年齢・再任など） */
  norm: string;
  /** 後継者の選び方 */
  sel: string;
  /** 集団指導体制か */
  coll: boolean;
  /** ゲームのバランスのための設定（国別に調整できる参考値。現実の制度ではない）：党大会の周期（年）・平均の在任（年）・党内人事の周期（年） */
  game: { cong: number; tenure: number; reshuffle: [number, number] };
  /** 資料の確かさ */
  q: 'B' | 'E';
}
const R = (cong: number | null, formal: string, norm: string, sel: string, coll: boolean, game: Regime['game'], q: Regime['q'] = 'B'): Regime => ({ cong, formal, norm, sel, coll, game, q });
export const REGIMES: Record<string, Regime> = {
  CN: R(5, '党大会は5年ごと。国家主席の任期制限は2018年の憲法改正で撤廃。国務院総理は憲法上、連続2期（10年）まで', '政治局常務委員の年齢について非公式の慣行があるとされる（明文の規則ではない）', '党大会で選ばれた中央委員会が総書記を選び、全国人民代表大会が国家主席・国務院総理を選出', true, { cong: 5, tenure: 10, reshuffle: [2, 5] }),
  VN: R(5, '党大会は5年ごと。書記長・国家主席・首相・国会議長が主要な役職（「四柱」と呼ばれる）', '党規約で再任の回数や年齢の目安が定められているが、例外が認められることがある', '党大会で中央委員会と書記長を選び、国会が国家主席・首相を選出', true, { cong: 5, tenure: 8, reshuffle: [1, 5] }),
  LA: R(5, '党大会は5年ごと。党書記長が国家主席を兼ねることが多い', '世代交代は党大会で行われる', '党大会で書記長を選び、国民議会が国家主席・首相を選出', true, { cong: 5, tenure: 8, reshuffle: [2, 5] }),
  KP: R(null, '党大会は不定期（近年は5年ごとと定めた）。最高指導者の任期制限はない', '指導者は長期にわたり在任する', '後継の手続きは公表されていない（ゲーム内では党の最高指導部から後継者を選ぶ架空の出来事として扱う）', false, { cong: 5, tenure: 20, reshuffle: [1, 4] }, 'E'),
  CU: R(5, '党大会はおおむね5年ごと。2019年憲法で国家主席（大統領）は5年・連続2期まで、初就任は60歳未満', '党の第一書記にも2期までの規則がある', '党大会で第一書記を選び、人民権力全国会議が大統領・首相を選出', true, { cong: 5, tenure: 10, reshuffle: [2, 5] }),
  ER: R(null, '1993年の独立後、国政選挙は行われていない（資料が乏しい）', '不明', '不明（ゲーム内では与党の指導部から後継者を選ぶ）', false, { cong: 5, tenure: 18, reshuffle: [2, 5] }, 'E'),
  SA: R(null, '国王が元首・首相を兼ねるか、皇太子を首相に任命する。王位は建国者の子孫が継承する', '皇太子は国王が指名し、忠誠委員会が承認する仕組みがある', '皇太子が王位を継承し、新国王が新しい皇太子を指名', false, { cong: 4, tenure: 15, reshuffle: [1, 4] }),
  AE: R(5, '大統領は連邦最高評議会（7首長国の首長）が5年ごとに選出。再選に制限はない', 'アブダビの首長が大統領に選ばれる慣行がある', '連邦最高評議会による選出', true, { cong: 5, tenure: 15, reshuffle: [2, 5] }),
  QA: R(null, '首長位は世襲。後継者（副首長）を首長が指名する', '存命中の譲位の例がある', '後継者が首長位を継承', false, { cong: 4, tenure: 15, reshuffle: [1, 4] }),
  KW: R(null, '首長位は世襲。皇太子は首長が指名し、議会の承認を経る（議会は2024年から一部停止）', '首長家の中で年長者が継承することが多い', '皇太子が首長位を継承', false, { cong: 4, tenure: 8, reshuffle: [1, 3] }),
  OM: R(null, '国王（スルタン）が元首・首相。2021年の基本法で皇太子の制度を設けた', '—', '皇太子が王位を継承', false, { cong: 4, tenure: 18, reshuffle: [2, 5] }),
  BH: R(null, '国王が元首。皇太子が首相を務める', '—', '皇太子が王位を継承', false, { cong: 4, tenure: 15, reshuffle: [2, 5] }),
  BN: R(null, '国王（スルタン）が元首・首相を兼ねる', '長期の在位', '皇太子が王位を継承', false, { cong: 4, tenure: 20, reshuffle: [2, 5] }),
  SZ: R(null, '国王が強い権限を持つ。政党は選挙に参加できない', '—', '王族の会議が後継者を選ぶ慣行', false, { cong: 4, tenure: 18, reshuffle: [2, 5] }, 'E'),
  VA: R(null, '教皇は枢機卿団の選挙（コンクラーベ）で選ばれ、終身', '生前の退位の例がある', 'コンクラーベによる選出', false, { cong: 5, tenure: 10, reshuffle: [2, 5] }),
  IR: R(null, '最高指導者は専門家会議が選出し、任期はない。大統領は4年・連続2期まで', '—', '専門家会議による選出', false, { cong: 5, tenure: 15, reshuffle: [1, 4] }),
  AF: R(null, '最高指導者の選び方は公表されていない（資料が乏しい）', '不明', '不明（ゲーム内では指導部から後継者を選ぶ）', false, { cong: 5, tenure: 12, reshuffle: [1, 4] }, 'E'),
};
/** 国の後継の仕組み（表にない国は体制の特徴から作るゲーム用の設定） */
export function regimeOf(iso: string, feat: string[]): Regime & { est: boolean } {
  const r = REGIMES[iso];
  if (r) return { ...r, est: false };
  const f = new Set(feat);
  if (f.has('J') || f.has('T')) return { ...R(null, '暫定・軍事政権。移行の工程は国ごとに異なる', '—', '暫定の評議会・軍の指導部が選ぶ（ゲーム内の設定）', true, { cong: 3, tenure: 6, reshuffle: [1, 3] }, 'E'), est: true };
  if (f.has('A') && !f.has('C')) return { ...R(null, '君主が統治する体制', '—', '王位継承者が継承（ゲーム内の設定）', false, { cong: 4, tenure: 15, reshuffle: [1, 4] }, 'E'), est: true };
  if (f.has('D')) return { ...R(null, '選挙はあるが競争が限られる体制', '—', '与党の指導部が後継者を選ぶことが多い（ゲーム内の設定）', false, { cong: 5, tenure: 12, reshuffle: [1, 4] }, 'E'), est: true };
  return { ...R(null, '競争的な選挙で指導者を選ぶ', '—', '選挙・党首選挙・議会による選出', false, { cong: 5, tenure: 7, reshuffle: [1, 4] }, 'E'), est: true };
}

// ========================= 派閥（ゲーム内で設定した架空の政策グループ） =========================
export const FAC_DEFS: { k: FacKind; name: string; short: string; v: Partial<Record<DimKey, number>> }[] = [
  { k: 0, name: '経済成長重視', short: '成長派', v: { spend: 18, works: 15, corpTax: -15, dereg: 15, subsidy: 10, fiscal: -12 } },
  { k: 1, name: '財政健全化重視', short: '財政規律派', v: { fiscal: 30, spend: -20, vat: 12, works: -10, welfare: -8 } },
  { k: 2, name: '社会保障重視', short: '社会保障派', v: { welfare: 30, health: 20, minWage: 12, incTax: 8 } },
  { k: 3, name: '自由貿易重視', short: '自由貿易派', v: { fta: 30, tariff: -25, impCtl: -12, fdiReg: -12 } },
  { k: 4, name: '国内産業保護重視', short: '産業保護派', v: { tariff: 25, protect: 25, subsidy: 15, agri: 15, forReg: 12 } },
  { k: 5, name: '外交協調重視', short: '協調派', v: { coop: 25, diplo: 25, sanction: -15, fta: 8 } },
  { k: 6, name: '安全保障重視', short: '安全保障派', v: { defense: 30, arms: 25, expCtl: 15, fdiReg: 10 } },
  { k: 7, name: '技術革新重視', short: '技術派', v: { semi: 25, it: 20, space: 15, dereg: 8 } },
  { k: 8, name: '環境政策重視', short: '環境派', v: { renew: 30, energy: -18, nuclear: -6, infra: 8 } },
];
/** 派閥の政策の傾き（DIMS の並び） */
const FV = FAC_DEFS.map((f) => { const v = new Array(36).fill(0); for (const [k, x] of Object.entries(f.v)) v[DIM_IDX[k as DimKey]] = x ?? 0; return v; });
export const facVec = (k: number) => FV[k] ?? FV[0];
/** 政党の位置から、生まれやすい派閥の種類（向きの近いもの） */
export function facKindsFor(p: readonly number[]): FacKind[] {
  const [e, , n, g, d] = p;
  const sc: [FacKind, number][] = [
    [0, 0.6 + e * 0.2], [1, 0.4 + e * 0.35], [2, 0.6 - e * 0.4], [3, 0.5 - n * 0.4 + e * 0.1], [4, 0.4 + n * 0.45], [5, 0.5 - n * 0.3 - d * 0.2], [6, 0.4 + d * 0.4], [7, 0.55], [8, 0.2 + g * 0.45],
  ];
  return sc.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
}

export { YEAR };
