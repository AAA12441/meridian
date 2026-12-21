// 軍事費の国別の採用・欠測の一覧（MILEX_DOC=1 のときだけ docs/MILEX_COVERAGE.md を書き出す）
import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { WORLD } from '../src/engine/wx/world/registry';
import { MIL_REF_VER } from '../src/engine/wx/geopolitics/military/ref';
import { MILEX_REF, MILEX_SRC } from '../src/engine/wx/geopolitics/military/data';
import { newMil } from '../src/engine/wx/geopolitics/military/mil';
import { geoViews } from '../src/engine/wx/geopolitics/view';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';

const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
const ST: Record<string, string> = { r: 'SIPRI 2025（表1）', e: 'SIPRI 2025（表1・推計値）', g: 'ゲーム推計（兵員と人口から）', u: '不明（推計しない）', z: '常備軍なし（0）', n: '対象外（地域）' };

describe('軍事費の採用・欠測の一覧', () => {
  it('199か国・地域を分類する', () => {
    const g = new Game(newState('normal', 1), new SeededRng(1));
    const views = geoViews(g.wx.views());
    const ms = newMil(1, 0, views);
    const rows = WORLD.map((d) => { const c = ms.c[d.iso]; return { iso: d.iso, name: d.name, s: c?.sp.s ?? 'u', pct: c?.sp.r0 ?? 0, usd: MILEX_REF[d.iso]?.usd ?? null }; });
    expect(rows.length).toBe(199);
    expect(rows.filter((r) => r.s === 'r' || r.s === 'e').length).toBe(40);
    if (!env.MILEX_DOC) return;
    const cnt: Record<string, number> = {};
    for (const r of rows) cnt[r.s] = (cnt[r.s] ?? 0) + 1;
    const md = [
      '# 軍事費（GDP比）の国別の採用・欠測（v42）',
      '',
      `照合の資料：${MILEX_SRC.title}（${MILEX_SRC.url}）。資料の40か国はその値をゲーム開始時の値として使う。それ以外は「ゲーム推計」と画面に表示する（現役兵員の人口比から。実測ではない）。`,
      'SIPRI の全データベース（' + MILEX_SRC.db + '）は、この作業環境からは取得できなかったため照合していない。再配布の条件は未確認のため、原表は組み込まず、国ごとの値だけを出典つきで持つ。',
      '',
      '| 区分 | 国・地域の数 |', '|---|---:|',
      ...Object.entries(ST).map(([k, v]) => `| ${v} | ${cnt[k] ?? 0} |`),
      '',
      '| ISO | 国・地域 | 区分 | GDP比（%） | 軍事費（十億米ドル） |', '|---|---|---|---:|---:|',
      ...rows.map((r) => `| ${r.iso} | ${r.name} | ${ST[r.s] ?? r.s} | ${r.s === 'u' || r.s === 'n' ? '—' : r.pct} | ${r.usd ?? '—'} |`),
      '',
      `生成：\`MILEX_DOC=1 npx vitest run tests/milex_doc.test.ts\`（参照表 ${MIL_REF_VER} 版から）`,
      '',
    ].join('\n');
    writeFileSync('docs/MILEX_COVERAGE.md', md);
  });
});
