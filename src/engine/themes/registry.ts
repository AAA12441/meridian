// テーマの一覧（W01〜W100・S01〜S100）。ID の重複・欠番・遷移先の誤りを読み込み時に点検する
import { W_DEFS_1 } from './defs_w1';
import { W_DEFS_2 } from './defs_w2';
import { S_DEFS_1 } from './defs_s1';
import { S_DEFS_2 } from './defs_s2';
import type { ThDef } from './types';

export const THEMES: ThDef[] = [...W_DEFS_1, ...W_DEFS_2, ...S_DEFS_1, ...S_DEFS_2];
export const THEME_MAP: Record<string, ThDef> = Object.fromEntries(THEMES.map((d) => [d.id, d]));

/** 定義の点検（試験と開発時）。問題の一覧を返す */
export function validateThemes(): string[] {
  const out: string[] = [];
  for (const ns of ['W', 'S'] as const) {
    const xs = THEMES.filter((d) => d.ns === ns);
    if (xs.length !== 100) out.push(`${ns} の件数が ${xs.length}`);
    xs.forEach((d, i) => { if (d.n !== i + 1) out.push(`${ns} の順番が違う：${d.id}`); });
  }
  if (Object.keys(THEME_MAP).length !== THEMES.length) out.push('ID の重複');
  for (const d of THEMES) {
    if (!d.st.length) out.push(`${d.id}：段階がない`);
    const keys = new Set(d.st.map((s) => s.k));
    if (keys.size !== d.st.length) out.push(`${d.id}：段階のキーの重複`);
    for (const s of d.st) {
      for (const b of s.nx ?? []) if (!keys.has(b.to)) out.push(`${d.id}.${s.k}：遷移先 ${b.to} がない`);
      for (const p of s.sp ?? []) if (!THEME_MAP[p.th]) out.push(`${d.id}.${s.k}：連鎖先 ${p.th} がない`);
      if (s.d[0] > s.d[1] || s.d[0] < 1) out.push(`${d.id}.${s.k}：期間が不正`);
    }
    // 決着に届かない段階（行き先なしで決着でない）
    for (const s of d.st) if (!(s.nx?.length) && s.tag !== '決着' && s.tag !== '中止' && s.tag !== '撤回') out.push(`${d.id}.${s.k}：決着しない終わり方`);
  }
  return out;
}
