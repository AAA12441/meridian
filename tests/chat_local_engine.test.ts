// ブラウザ内AI（WebLLM）のエンジンが端末に回収された（"Object has already been disposed"）ときの立て直し
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubGlobal('navigator', { gpu: {}, onLine: true, userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', maxTouchPoints: 0 });
const ls = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); } });
// 画面の store は読み込まない（内蔵型の回答だけ差し替える）
vi.mock('../src/ui/store', () => ({ game: { advisor: { aiOn: true, chat: () => ({ blocks: [{ t: 'text', text: '内蔵型の回答' }] }) } }, saveNow: async () => true }));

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

describe('iPhone 対応（v26.4.2）', async () => {
  const E = await import('../src/ui/chat/engines');
  const req = { text: '資産は？' } as never;
  beforeEach(() => { E.dropLocal(); E.setLastCrashForTest(null); });

  it('自動ではスマホは軽量、パソコンは標準。設定で選んだものが優先', () => {
    expect(E.localSizeOf({})).toBe('std');
    expect(E.localSizeOf({ localModel: 'light' })).toBe('light');
    const nav = navigator as { userAgent: string; maxTouchPoints: number };
    const ua = nav.userAgent;
    nav.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)';
    expect(E.localSizeOf({ localModel: 'auto' })).toBe('light');
    expect(E.localSizeOf({ localModel: 'std' })).toBe('std');
    nav.userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'; nav.maxTouchPoints = 5; // iPad
    expect(E.localSizeOf(undefined)).toBe('light');
    nav.userAgent = ua; nav.maxTouchPoints = 0;
  });

  it('軽量モデルは小さく、文脈を縮める', () => {
    expect(E.LOCAL_TIERS.light.ids[0]).toMatch(/350M/);
    expect(E.LOCAL_TIERS.light.ctx).toBeLessThan(E.LOCAL_TIERS.std.ctx);
    expect(E.LOCAL_URL).toMatch(/@\d+\.\d+\.\d+$/);
  });

  it('読み込み中・回答中は「落ちた印」を残し、終わったら消す', async () => {
    let release!: () => void; const seen: (string | undefined)[] = [];
    E.setLocalFactoryForTest(async (size) => { seen.push(size); await new Promise<void>((r) => { release = r; }); return { eng: { chat: { completions: { create: async () => { seen.push(ls.get('meridian.chat.localRisk')); return { choices: [{ message: { content: '<think>x</think>答えです。' } }] }; } } }, interruptGenerate: () => undefined, unload: async () => undefined } as never, id: 'fake' }; });
    const p = E.runEngine(req, { engine: 'local', localOk: true, localModel: 'light' } as never, [], new AbortController().signal, () => undefined);
    await new Promise((r) => setTimeout(r, 5));
    expect(seen[0]).toBe('light');
    expect(JSON.parse(ls.get('meridian.chat.localRisk')!)).toMatchObject({ size: 'light', stage: 'load' });
    release();
    const out = await p;
    expect(JSON.parse(seen[1]!)).toMatchObject({ stage: 'gen' });
    expect(ls.has('meridian.chat.localRisk')).toBe(false);
    expect(out.engine).toBe('local');
    expect(E.blocksToText(out.blocks)).not.toContain('think');
  });

  it('前回ページが落ちていたら自動では読み込まず、内蔵型で理由を伝える。「もう一度読み込む」で戻る', async () => {
    let made = 0;
    E.setLocalFactoryForTest(async () => { made++; return { eng: mk(0).eng as never, id: 'fake' }; });
    E.setLastCrashForTest({ size: 'std', stage: 'load' });
    const out = await E.runEngine(req, { engine: 'local', localOk: true } as never, [], new AbortController().signal, () => undefined);
    expect(made).toBe(0);
    expect(out.engine).toBe('builtin');
    expect(out.fell).toContain('ページが落ちました');
    expect(out.fell).toContain('軽量');
    await E.loadLocal('light');
    expect(E.lastCrash).toBe(null);
    const out2 = await E.runEngine(req, { engine: 'local', localOk: true, localModel: 'light' } as never, [], new AbortController().signal, () => undefined);
    expect(out2.engine).toBe('local');
    expect(made).toBe(1);
  });

  it('モデルの大きさを変えたら読み込み直す', async () => {
    const sizes: string[] = [];
    E.setLocalFactoryForTest(async (size) => { sizes.push(size); return { eng: mk(0).eng as never, id: size }; });
    await E.loadLocal('std'); await E.loadLocal('std'); await E.loadLocal('light');
    expect(sizes).toEqual(['std', 'light']);
  });

  it('iPhone の "Load failed" は日本語で伝える', () => {
    expect(E.localErrMsg(new TypeError('Load failed'))).toContain('ダウンロードに失敗');
  });
});
