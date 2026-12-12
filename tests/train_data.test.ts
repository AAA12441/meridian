// ゲーム専用モデルの学習データ（scripts/train/gen_data.ts）。
// 小さく作って形と数字を検査する。全部を作るとき：TRAIN_DATA=1 OUT=train/meridian_sft.jsonl npx vitest run tests/train_data.test.ts
import { describe, expect, test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
const env: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};
import { generate, numbersGrounded } from '../scripts/train/gen_data';
import { LOCAL_SYS_GAME } from '../src/ui/chat/localPrompt';

describe('学習データ', () => {
  test('軽量モデルの設定と同じ形で、答えの数字は資料の中にある', () => {
    const xs = generate({ seeds: [3], perState: 12, checkpoints: [5, 30] });
    expect(xs.length).toBeGreaterThan(15);
    for (const s of xs) {
      expect(s.messages[0]).toEqual({ role: 'system', content: LOCAL_SYS_GAME });
      expect(s.messages.slice(-1)[0].role).toBe('assistant');
      expect(s.messages.slice(-2)[0].content).toMatch(/^資料：\n[\s\S]+\n\n質問：/);
    }
    const bad = xs.filter((s) => !numbersGrounded(s));
    expect(bad.map((s) => s.messages.slice(-1)[0].content)).toEqual([]);
  }, 120_000);

  test.runIf(env.TRAIN_DATA === '1')('全部を作って書き出す', () => {
    const n = Number(env.SEEDS ?? 40);
    const xs = generate({ seeds: Array.from({ length: n }, (_, i) => 100 + i), perState: 14, checkpoints: [3, 20, 60, 120, 200] });
    const ok = xs.filter(numbersGrounded);
    const out = env.OUT ?? 'train/meridian_sft.jsonl';
    mkdirSync(out.replace(/[\\/][^\\/]*$/, '') || '.', { recursive: true });
    writeFileSync(out, ok.map((s) => JSON.stringify(s)).join('\n') + '\n');
    console.log(`学習データ ${ok.length}件（除外 ${xs.length - ok.length}件）→ ${out}`);
  }, 3_600_000);
});
