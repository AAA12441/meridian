// イベントテンプレートの一覧（カテゴリーごとのファイルをまとめる）。
// 追加するときは、該当カテゴリーのファイルに1件足すだけでよい（id は変えない。セーブに保存される）。
import { CORPORATE } from './t_corporate';
import { DISASTER } from './t_disaster';
import { ENERGY } from './t_energy';
import { FINANCE } from './t_finance';
import { INTL } from './t_intl';
import { CONSUMER, SOCIETY } from './t_society';
import { TECH } from './t_tech';
import type { Tpl } from './types';

export const TEMPLATES: Tpl[] = [...FINANCE, ...INTL, ...TECH, ...ENERGY, ...DISASTER, ...SOCIETY, ...CONSUMER, ...CORPORATE];
export const TPL_MAP: Record<string, Tpl> = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));
export { INDUSTRY_FX } from './t_corporate';
