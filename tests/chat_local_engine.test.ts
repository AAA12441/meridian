// ブラウザ内AI（WebLLM）のエンジンが端末に回収された（"Object has already been disposed"）ときの立て直し
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubGlobal('navigator', { gpu: {}, onLine: true });
// 画面の store は読み込まない（内蔵型の回答だけ差し替える）
vi.mock('../src/ui/store', () => ({ game: { advisor: { chat: () => ({ blocks: [{ t: 'text', text: '内蔵型の回答' }] }) } } }));

const mk = (fail: number) => {
  let calls = 0;
  return {
    eng: {
      chat: { completions: { create: async () => { calls++; if (calls <= fail) throw new Error('Object has already been disposed'); return { choices: [{ message: { content: 'テストの回答です。' } }] }; } } },
      interruptGenerate: () => undefined, unload: async () => undefined,
    },
    calls: () => calls,
  };
};

describe('ブラウザ内AIの読み込み直し', async () => {
  const E = await import('../src/ui/chat/engines');
  const cfg = { engine: 'local', localOk: true } as never;
  const req = { text: '資産は？' } as never;
  beforeEach(() => E.dropLocal());

  it('回収されたエンジンを1回だけ読み込み直して答える', async () => {
    let made = 0; const engs = [mk(1), mk(0)];
    E.setLocalFactoryForTest(async () => ({ eng: engs[made++].eng as never, id: 'fake' }));
    const out = await E.runEngine(req, cfg, [], new AbortController().signal, () => undefined);
    expect(made).toBe(2);
    expect(out.engine).toBe('local');
    expect(E.localState.v).toBe('ready');
  });

  it('読み込み直しても使えないときは内蔵型で答え、「いま読み込む」を押せる状態にする', async () => {
    let made = 0;
    E.setLocalFactoryForTest(async () => { made++; return { eng: mk(9).eng as never, id: 'fake' }; });
    const out = await E.runEngine(req, cfg, [], new AbortController().signal, () => undefined);
    expect(made).toBe(2);
    expect(out.engine).toBe('builtin');
    expect(out.fell).toContain('メモリ');
    expect(E.localState.v).toBe('error');
  });

  it('ほかのエラーでは読み込み直さない', async () => {
    let made = 0;
    E.setLocalFactoryForTest(async () => { made++; return { eng: { ...mk(0).eng, chat: { completions: { create: async () => { throw new Error('bad request'); } } } } as never, id: 'fake' }; });
    const out = await E.runEngine(req, cfg, [], new AbortController().signal, () => undefined);
    expect(made).toBe(1);
    expect(out.engine).toBe('builtin');
    expect(out.fell).toContain('bad request');
  });

  it('読み込み直しでGPUが見つからないときは、日本語で再読み込みを案内する', async () => {
    let made = 0;
    E.setLocalFactoryForTest(async () => { made++; if (made > 1) throw new Error('Unable to find a compatible GPU. This issue might be because your computer doesn\'t have a GPU'); return { eng: mk(9).eng as never, id: 'fake' }; });
    const out = await E.runEngine(req, cfg, [], new AbortController().signal, () => undefined);
    expect(made).toBe(2);
    expect(out.engine).toBe('builtin');
    expect(out.fell).toContain('再読み込み');
    expect(out.fell).not.toContain('Unable');
    expect(E.localState.v).toBe('error');
    expect(E.localState.msg).toBe(E.NO_GPU_MSG);
  });
});
