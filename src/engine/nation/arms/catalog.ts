// 国家運営モード：兵器カタログ（v37）。モデルの定義はここだけ（図鑑・編成・生産・戦闘計算が同じ定義を参照する）
// 数値はすべてゲーム専用の仮想値（ゲーム内評価）。実測の性能・実際の調達価格・現実の優劣を示さない。
// 国別の表は「ゲームの収録候補」で、現実の現役保有・生産能力・引渡しを保証しない
import { ARM_MODEL_ROWS, ARM_NATION_ROWS } from './catalog_gen';

export type Dom = 'inf' | 'land' | 'air' | 'sea';
export const DOMS: Dom[] = ['inf', 'land', 'air', 'sea'];
export const DOM_NAME: Record<Dom, string> = { inf: '歩兵', land: '車両・火砲', air: '航空', sea: '海上' };
export type RoleId = 'inf' | 'grd' | 'tank' | 'mob' | 'ifv' | 'art' | 'util' | 'ftr' | 'tpt' | 'rec' | 'hel' | 'cas' | 'esc' | 'aaw' | 'sub' | 'cv' | 'lift' | 'pat';

export interface RoleDef {
  id: RoleId; name: string; dom: Dom; unit: string;
  /** 指数100のときの調達費（円／1単位）・年間の維持費（調達費に対する割合）・生産の準備期間（月） */
  cost: number; upk: number; lead: number;
  /** 1単位を動かす人員 */
  crew: number;
  /** 任務100点・稼働1単位あたりの戦力点（同じ領域の中での重み。0 は戦闘に数えない＝警備・救難・輸送は攻撃力に変換しない） */
  pw: number;
  /** 任務の説明（この役割の任務点が何への貢献か） */
  task: string;
  /** 支援の効果（戦闘の点ではなく、補給・情報・輸送として効く。force.ts が読む） */
  sup?: 'lift' | 'intel';
}
const R = (id: RoleId, name: string, dom: Dom, unit: string, cost: number, upk: number, lead: number, crew: number, pw: number, task: string, sup?: 'lift' | 'intel'): RoleDef => ({ id, name, dom, unit, cost, upk, lead, crew, pw, task, sup });
const OKU = 1e8;
/** 役割ごとの基準（費用はゲームの単位。現実の価格ではない） */
export const ROLES: Record<RoleId, RoleDef> = Object.fromEntries([
  R('inf', '歩兵', 'inf', '千人分', 4 * OKU, 0.07, 2, 1000, 1, '歩兵戦闘'),
  R('grd', '警備', 'inf', '千人分', 2 * OKU, 0.07, 1, 1000, 0, '警備・儀礼（戦力に数えない）'),
  R('tank', '地上戦', 'land', '両', 12 * OKU, 0.07, 6, 4, 1, '地上戦'),
  R('mob', '機動支援', 'land', '両', 5 * OKU, 0.07, 4, 6, 0.35, '機動支援'),
  R('ifv', '歩兵支援', 'land', '両', 7 * OKU, 0.07, 5, 9, 0.45, '歩兵支援'),
  R('art', '火力支援', 'land', '両', 9 * OKU, 0.07, 5, 5, 0.7, '火力支援'),
  R('util', '輸送救難', 'land', '両', 0.6 * OKU, 0.07, 1, 2, 0, '輸送・救難（戦力に数えない）', 'lift'),
  R('ftr', '制空', 'air', '機', 120 * OKU, 0.07, 10, 12, 1, '制空'),
  R('tpt', '航空輸送', 'air', '機', 150 * OKU, 0.06, 9, 20, 0, '航空輸送（補給に効く）', 'lift'),
  R('rec', '偵察哨戒', 'air', '機', 160 * OKU, 0.06, 9, 18, 0.15, '偵察・哨戒（情報に効く）', 'intel'),
  R('hel', '回転翼', 'air', '機', 40 * OKU, 0.07, 6, 8, 0.3, '回転翼の支援'),
  R('cas', '航空支援', 'air', '機', 60 * OKU, 0.07, 8, 10, 0.55, '航空支援'),
  R('esc', '海上護衛', 'sea', '隻', 900 * OKU, 0.05, 24, 150, 1, '海上護衛'),
  R('aaw', '艦隊防空', 'sea', '隻', 1800 * OKU, 0.05, 30, 300, 1.8, '艦隊防空'),
  R('sub', '水中任務', 'sea', '隻', 900 * OKU, 0.05, 28, 70, 1.3, '水中任務'),
  R('cv', '航空運用', 'sea', '隻', 6000 * OKU, 0.05, 48, 1500, 4, '艦上の航空運用'),
  R('lift', '海上輸送', 'sea', '隻', 500 * OKU, 0.05, 20, 120, 0, '海上輸送（補給に効く）', 'lift'),
  R('pat', '沿岸警備', 'sea', '隻', 50 * OKU, 0.05, 8, 25, 0, '沿岸警備・救難（戦力に数えない）'),
].map((r) => [r.id, r])) as Record<RoleId, RoleDef>;
export const ROLE_IDS = Object.keys(ROLES) as RoleId[];

export interface ArmModel {
  id: string; name: string; role: RoleId; dom: Dom;
  /** 任務・防護・機動・稼働（同じ役割の中の100点尺度） */
  mis: number; prot: number; mob: number; avail: number;
  /** 調達・維持・燃料（負担の指数。低いほど負担が小さい。燃料0は直接の消費なし） */
  buy: number; upk: number; fuel: number;
  /** 世代（1〜5。同じ役割の中の任務点から決めたゲーム内の区分） */
  gen: number;
  /** 一般的な装備名（国を問わず使える。特定の型式ではない） */
  generic: boolean;
  /** 独自設計の元（設計した国の id と基本型） */
  base?: string; by?: string;
}
const GENERIC = /^(警備用|儀礼用|軽輸送車|警備車|救難車|山岳救難車|装甲警備車|巡視艇|沿岸警備艇|河川警備艇|湖上警備艇|港湾警備艇|救難艇|海上救難艇)/;
const genOf = (mis: number) => (mis >= 90 ? 5 : mis >= 80 ? 4 : mis >= 70 ? 3 : mis >= 58 ? 2 : 1);

export const ARM_MODELS: ArmModel[] = ARM_MODEL_ROWS.split('\n').map((l) => {
  const f = l.split('|'), role = f[2] as RoleId;
  const [mis, prot, mob, avail, buy, upk, fuel] = f.slice(3).map(Number);
  return { id: f[0], name: f[1], role, dom: ROLES[role].dom, mis, prot, mob, avail, buy, upk, fuel, gen: genOf(mis), generic: GENERIC.test(f[1]) };
});
/** カタログの静的な定義（付録B）。独自設計は状態の s.des にあり、armOf で合わせて引く */
export const ARM: Record<string, ArmModel> = Object.fromEntries(ARM_MODELS.map((m) => [m.id, m]));
export const ARM_BY_NAME: Record<string, ArmModel> = Object.fromEntries(ARM_MODELS.map((m) => [m.name, m]));

export interface NationArms { iso: string; guard: boolean; cols: [string[], string[], string[], string[]]; all: string[] }
export const NATION_ARMS: Record<string, NationArms> = Object.fromEntries(ARM_NATION_ROWS.split('\n').map((l) => {
  const f = l.split('|');
  const cols = f.slice(2, 6).map((c) => (c ? c.split(',') : [])) as NationArms['cols'];
  return [f[0], { iso: f[0], guard: f[1] === 'g', cols, all: cols.flat() }];
}));
export const ARM_COL_NAME = ['歩兵・警備', '車両・火砲', '航空', '海上・水上'];

/** そのモデルを収録候補に持つ国（逆引き。静的） */
export const ARM_USERS: Record<string, string[]> = (() => {
  const o: Record<string, string[]> = {};
  for (const n of Object.values(NATION_ARMS)) for (const id of n.all) (o[id] ??= []).push(n.iso);
  return o;
})();
/** 部品の共通性（収録候補に持つ国の数から。多いほど整備が安く、調達が早い。ゲームの設定） */
export const commonality = (m: ArmModel) => (m.base ? 1 : ARM_USERS[m.id]?.length ?? 0);
const hash01 = (id: string, k: number) => { let h = 2166136261 ^ k; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; };
/** 整備の係数（共通性が高いほど安い。1〜0.88） */
export const upkeepAdj = (m: ArmModel) => 1 - Math.min(0.12, Math.max(0, commonality(m) - 1) * 0.012);
/** 改修の余地（0〜3段階。新しい世代ほど大きい。同じ世代の中ではモデルごとに決まった差。ゲームの設定） */
export const upgradeRoom = (m: ArmModel) => (m.generic || ROLES[m.role].pw === 0 ? 0 : Math.max(0, Math.min(3, Math.round((m.gen - 1) * 0.6 + hash01(m.id, 7) * 1.4))));
/** 生産の準備期間（月）。調達の指数が高いほど長く、共通性が高いほど短い */
export const leadMonths = (m: ArmModel) => Math.max(1, Math.round(ROLES[m.role].lead * (0.6 + m.buy / 180) * (1 - Math.min(0.2, commonality(m) * 0.012)) + hash01(m.id, 3) * 2 - 1));
export const unitCost = (m: ArmModel) => ROLES[m.role].cost * Math.max(4, m.buy) / 100;
/** 1単位の年間の維持費 */
export const unitUpkeep = (m: ArmModel) => ROLES[m.role].cost * ROLES[m.role].upk * Math.max(4, m.upk) / 100 * upkeepAdj(m);
/** 戦力に数えるか（警備・儀礼・救難・輸送は攻撃力に変換しない） */
export const isCombat = (m: ArmModel) => ROLES[m.role].pw > 0;

/** 同じ役割で基礎値がすべて同じモデルどうしを比べるときの「選ぶ理由」（比較の画面に出す。ゲームの設定） */
export function pickReasons(m: ArmModel): string[] {
  const out: string[] = [];
  const c = commonality(m);
  out.push(c >= 6 ? `部品の共通性が高い（収録 ${c}か国）：整備費 −${Math.round((1 - upkeepAdj(m)) * 100)}%` : c >= 2 ? `部品の共通性は中くらい（収録 ${c}か国）：整備費 −${Math.round((1 - upkeepAdj(m)) * 100)}%` : '専用の部品が多い：整備費の割引なし');
  out.push(`調達の準備 ${leadMonths(m)}か月`);
  const u = upgradeRoom(m);
  out.push(u ? `改修の余地 ${u}段階` : '改修の余地なし');
  return out;
}
/** 各性能がゲームで何に効くか（使わない数値を並べない） */
export const STAT_NOTE: [keyof ArmModel, string, string][] = [
  ['mis', '任務', 'その役割での戦力点の元。同じ役割どうしでだけ比べる'],
  ['prot', '防護', '高いほど戦闘での損耗が少ない'],
  ['mob', '機動', '攻める方針のときの効果と、増援が届く早さ'],
  ['avail', '稼働', '標準の条件で動かせる割合（整備・燃料が足りないとさらに下がる）'],
  ['buy', '調達', '調達費の指数（低いほど安い）'],
  ['upk', '維持', '毎月の維持費の指数（低いほど安い）'],
  ['fuel', '燃料', '燃料の備蓄の減り方（0は直接の消費なし）'],
];
export const GEN_NAME = ['', '第1世代（旧式）', '第2世代', '第3世代', '第4世代', '第5世代（最新）'];
export const ARMS_NOTE = '兵器の数値はすべて「ゲーム内評価」です。実測の性能・実際の価格・現実の優劣ではありません。国別の一覧はゲームの収録候補で、現実の保有・配備を示すものではありません。';
