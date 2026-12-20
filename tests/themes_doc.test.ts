// テーマの対応表（docs/THEMES_200.md の表）。THEMES_DOC=1 で書き直し、ふだんは全IDが表にあるかを確かめる
import { expect, test } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { THEMES } from '../src/engine/themes/registry';
import { MODE_NAME, type Stage } from '../src/engine/themes/types';

const fx = (s: Stage[]) => {
  const w = new Set<string>(), c = new Set<string>();
  for (const x of s) {
    for (const k of Object.keys(x.wfx ?? {})) if (k !== 'at') w.add(k);
    for (const f of [x.cfx ?? []].flat()) for (const k of Object.keys(f)) if (k !== 'to') c.add(k);
  }
  const W: Record<string, string> = { gap: '景気', infl: '物価', stk: '株価', fx: '為替', senti: '心理', stress: '金融不安', hpi: '住宅', tour: '観光', prod: '生産性', ws: '世界心理', gold: '金', yld: '長期金利', ind: '業界', comS: '資源の供給', comD: '資源の需要' };
  const C: Record<string, string> = { flow: '需給', shock: '株価', rev: '売上', margin: '利益率', growth: '成長', cash: '現金', debt: '負債', eq: '純資産' };
  const out = [...w].map((k) => W[k] ?? k).concat([...c].map((k) => `企業の${C[k] ?? k}`));
  const acts = s.some((x) => x.on) ? ['企業行動・権利の処理'] : [];
  const asks = s.some((x) => x.ask) ? ['判断カード'] : [];
  return [...out, ...acts, ...asks].join('・') || '—';
};
const file = (id: string, n: number) => (id[0] === 'W' ? (n <= 50 ? 'defs_w1.ts' : 'defs_w2.ts') : n <= 50 ? 'defs_s1.ts' : 'defs_s2.ts');
const ends = (s: Stage[]) => s.filter((x) => x.tag === '決着').map((x) => x.res).filter(Boolean).join('／');
const chain = (s: Stage[]) => [...new Set(s.flatMap((x) => (x.sp ?? []).map((p) => p.th)))].join('・');

export function table(): string {
  const rows = THEMES.map((d) => `| ${d.id} | ${d.name} | ${d.kind === 'ext' ? '拡張' : '新規'} | ${(d.ext ?? []).join(', ') || '—'} | ${MODE_NAME[d.mode]} | ${d.bg.replace(/\|/g, '｜')} | ${fx(d.st)} | ${ends(d.st) || '—'} | ${chain(d.st) || '—'} | src/engine/themes/${file(d.id, d.n)} | ${d.test} |`);
  return ['| ID | テーマ | 区分 | 既存のID | 発生方式 | 発生条件・背景 | 効果 | 結末 | 連鎖先 | 実装 | 試験 |', '|---|---|---|---|---|---|---|---|---|---|---|', ...rows].join('\n');
}

test('対応表に W01〜W100・S01〜S100 がそろっている', () => {
  const p = 'docs/THEMES_200.md';
  const doc = readFileSync(p, 'utf8');
  const s = doc.indexOf('<!-- table -->'), e = doc.indexOf('<!-- /table -->');
  if ((globalThis as any).process.env.THEMES_DOC) writeFileSync(p, `${doc.slice(0, s)}<!-- table -->\n${table()}\n${doc.slice(e)}`);
  const now = readFileSync(p, 'utf8');
  for (const d of THEMES) expect(now, d.id).toContain(`| ${d.id} | ${d.name} |`);
});
