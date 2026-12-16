// 世界情勢（v32）が有効な間、同じ出来事を文章だけで出していた既存のイベントの型を止める（二重に効かせない）。
// 既に発生中のものは消さずに期限まで残す。乱数の引き方は変えない（重みが0になるだけ）。
export const GEO_REPLACED = new Set<string>([
  // flow（t_intl・t_society）
  'int_s_friction', 'int_s_sanction_hint', 'int_m_sanction', 'int_m_conflict', 'int_m_ceasefire', 'int_l_war', 'int_s_strike_port', 'soc_s_strike', 'soc_l_unrest',
  // 追加の国の出来事（world/events.ts）・国際組織（world/run.ts）
  's_protest', 's_conflict', 's_peace', 'o_sanction',
]);
let ON = false;
export function setGeoOn(on: boolean) { ON = on; }
export const geoOn = () => ON;
export const geoReplaces = (id: string) => ON && GEO_REPLACED.has(id);

/** 追加の国への効果（lite.ts の effects が読む。毎日作り直す） */
export type LiteGeo = Record<string, { g: number; inf: number; fx: number; stk: number; tour: number; exp: number; fdi: number }>;
let LITE: LiteGeo = {};
export function setGeoLite(m: LiteGeo | undefined) { LITE = m ?? {}; }
export const geoLite = (iso: string) => LITE[iso];
