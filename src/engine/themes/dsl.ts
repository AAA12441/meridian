// テーマ定義を短く書くための道具
import type { Ctx, Stage, StageTag, ThCase, ThDef, ThNs } from './types';

export const tid = (ns: ThNs, n: number) => `${ns}${String(n).padStart(2, '0')}`;
type DefIn = Omit<ThDef, 'id' | 'ns' | 'n' | 'name' | 'mode' | 'kind' | 'imp' | 'sev' | 'pre' | 'cool'> & Partial<Pick<ThDef, 'mode' | 'kind' | 'imp' | 'sev' | 'pre' | 'cool'>>;
export const defW = (n: number, name: string, o: DefIn): ThDef => ({ id: tid('W', n), ns: 'W', n, name, mode: 'draw', kind: o.ext?.length ? 'ext' : 'new', imp: 2, sev: 4, pre: false, cool: 960, ...o });
export const defS = (n: number, name: string, o: DefIn): ThDef => ({ id: tid('S', n), ns: 'S', n, name, mode: 'draw', kind: o.ext?.length ? 'ext' : 'new', imp: 2, sev: 3, pre: false, cool: 180, ...o });
/** 段階 */
export const st = (k: string, tag: StageTag, d: [number, number], t: string, o: Partial<Omit<Stage, 'k' | 'tag' | 'd' | 't'>> = {}): Stage => ({ k, tag, d, t, ...o });
/** 決着（結末の分類つき） */
export const fin = (k: string, d: [number, number], t: string, res: string, o: Partial<Omit<Stage, 'k' | 'tag' | 'd' | 't'>> = {}): Stage => ({ k, tag: '決着', d, t, res, ...o });
export const go = (to: string, p = 1, cond?: (x: Ctx, k: ThCase) => boolean) => ({ to, p, if: cond });
