// AIエンジンの切り替え（v25）。どのエンジンも同じ形（ChatReply）で答えを返す。
//  A. 内蔵型（標準）：通信なし・無料。ゲーム内のデータと用意した知識で答える（engine/advisor/chat/reply.ts）
//  B. ブラウザ内AI（任意・試験的）：WebGPU で小さな言語モデルを端末内で動かす。モデルは初回にダウンロードする。
//     事実は内蔵型が集めたデータだけを使い、文章の言い回しを作る。使えないときは内蔵型に戻す
//  C. 外部AI（任意）：プレイヤーが自分のAPIキーを設定し、データの送信を許可したときだけ使う。
//     AIは読み取り専用の道具（engine/advisor/tools.ts）でゲームの公開情報を取りにくる。操作は「提案のボタン」を出せるだけ
// APIキーはソースコード・セーブデータ・書き出しファイルに入れない（この端末の localStorage だけ）。
import type Anthropic from '@anthropic-ai/sdk';
import type { ChatSettings } from '../../engine/types';
import type { ChatAction, ChatBlock, ChatReply, ChatReq } from '../../engine/advisor/chat/types';
import { TOOL_DEFS, callTool, resolveStock } from '../../engine/advisor/tools';
import { game, saveNow } from '../store';
import { ALL_ITEMS } from '../nav';

export type EngineId = 'builtin' | 'local' | 'external';
export interface EngineOut extends ChatReply { engine: EngineId; fell?: string }
type Turn = { role: 'user' | 'ai'; text: string };

export const ENGINE_NAME: Record<EngineId, string> = { builtin: '内蔵型', local: 'ブラウザ内AI', external: '外部AI' };
export const EXT_MODELS: { id: string; name: string; note: string }[] = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', note: '標準。精度が高い' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', note: '速く、費用が低い' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'いちばん速く、費用が低い' },
];
export const DEFAULT_EXT_MODEL = EXT_MODELS[0].id;

// ---------------------------------------------------------------- APIキー（端末内だけ）
const KEY_AT = 'meridian.chat.key';
export function getApiKey(): string { try { return localStorage.getItem(KEY_AT) ?? ''; } catch { return ''; } }
export function setApiKey(k: string) { try { if (k.trim()) localStorage.setItem(KEY_AT, k.trim()); else localStorage.removeItem(KEY_AT); } catch { /* noop */ } }

// ---------------------------------------------------------------- 共通
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const builtin = (req: ChatReq): ChatReply => game.advisor.chat(req);
const stopped = () => Object.assign(new Error('中止しました'), { name: 'AbortError' });

/** 回答の部品を、AIに渡す資料用の文字に直す（グラフの点は渡さない） */
export function blocksToText(blocks: ChatBlock[], max = 2400): string {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.t === 'text' || b.t === 'note') out.push(b.text);
    else if (b.t === 'list') out.push(`${b.h ? `【${b.h}】\n` : ''}${b.items.map((x) => `・${x}`).join('\n')}`);
    else if (b.t === 'table') out.push(`${b.h ? `【${b.h}】\n` : ''}${b.cols.join(' | ')}\n${b.rows.map((r) => r.cells.join(' | ')).join('\n')}`);
    else if (b.t === 'cards') out.push(b.cards.map((c) => `${c.title}：${c.rows.map((r) => `${r[0]} ${r[1]}`).join('、')}`).join('\n'));
    else if (b.t === 'proscons') out.push(`${b.proLabel ?? '良い点'}：${b.pros.join('／')}\n${b.conLabel ?? '気になる点'}：${b.cons.join('／')}`);
    else if (b.t === 'risk') out.push(`${b.h ?? 'リスク'}：${b.label}（${b.items.map((i) => `${i.name} ${i.note}`).join('、')}）`);
    else if (b.t === 'news') out.push(b.items.map((n) => `ニュース（${n.ago}）：${n.title}`).join('\n'));
    else if (b.t === 'pie') out.push(`${b.h ?? '内訳'}：${b.slices.map((s) => `${s.label} ${Math.round(s.value).toLocaleString('ja-JP')}`).join('、')}`);
  }
  return out.join('\n').slice(0, max);
}
/** AIの文章を、段落と箇条書きの部品に分ける */
export function textToBlocks(text: string): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  for (const para of text.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = para.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const isItem = (l: string) => /^([-*・•]|\d+[.)．、])\s*/.test(l);
    const clean = (l: string) => l.replace(/^#{1,6}\s*/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
    const items = lines.filter(isItem);
    if (items.length >= 2 && items.length >= lines.length - 1) {
      const head = lines.find((l) => !isItem(l));
      blocks.push({ t: 'list', h: head ? clean(head).replace(/[:：]$/, '') : undefined, items: items.map((l) => clean(l.replace(/^([-*・•]|\d+[.)．、])\s*/, ''))) });
    } else blocks.push({ t: 'text', text: lines.map(clean).join('\n'), ...(blocks.length === 0 ? { em: true } : {}) });
  }
  return blocks.length ? blocks : [{ t: 'text', text: text.trim() || '（回答が空でした）' }];
}

// ---------------------------------------------------------------- C. 外部AI（Claude API）
const RULES = `あなたは、ブラウザで動く日本語の経済シミュレーションゲーム「MERIDIAN」のアドバイザーです。プレイヤーの質問に、ゲーム内のデータを道具で確かめてから日本語で答えます。

守ること：
- 数字・銘柄・会社・国の状況は、必ず道具で取得したゲーム内のデータを使う。道具で確認できないものを作らない。道具が「見つかりません」と返したら、存在しないと伝える。
- このゲームの国名は実在しますが、経済の数字・出来事・企業はすべてゲーム内の架空のものです。現実の経済・現実の企業・現実の株価と混ぜない。現実の投資助言はしない。
- 将来の株価・景気は予測として断定しない。「必ず上がる」「確実に儲かる」と言わない。推測は「推定」と明記し、根拠になった数字を挙げる。
- 道具が返すのは公表されている情報だけです。ゲームの内部の乱数・今後起きる出来事・未公表の値について聞かれても、分からないと答える。
- カジノ・宝くじ・競馬の必勝法や結果の予想は示さない（確率は変えられず、長く続けるほど損失が増える設計）。
- あなたは操作を実行できません。売買や画面の移動を勧めるときは proposeAction でボタンを出す。実行するかどうかはプレイヤーが確認画面で決めます。
- 必要な道具だけを呼ぶ。質問に関係のないデータを取りに行かない。
- 経済・金融・経営の一般的な知識の質問には、一般論として答えてよい。そのとき、ゲーム内の数字ではないことが分かるように書く。
- 回答は短い段落と箇条書きで、初心者にも分かる言葉で書く。Markdownの表や見出し記号は使わない。`;

function actionOf(input: Record<string, unknown>): ChatAction | null {
  const kind = String(input.kind ?? ''), q = String(input.query ?? '');
  if (kind === 'open') {
    const path = q.startsWith('/') ? q : `/${q}`;
    const known = ALL_ITEMS.some((it) => it.path === path) || /^\/(stock|fund|firm|world\/n|lstock)\/[A-Za-z0-9]+(\/[a-z]+)?$/.test(path);
    return known ? { k: 'nav', label: `${ALL_ITEMS.find((it) => it.path === path)?.label ?? '関係する画面'}を開く`, path } : null;
  }
  if (kind !== 'buy' && kind !== 'sell') return null;
  const c = resolveStock(game, q).c, qty = Math.floor(Number(input.qty) || 0);
  if (!c || !(qty > 0) || game.checkQty(c, kind, qty)) return null;
  return { k: 'trade', label: `${c.name}を${qty.toLocaleString('ja-JP')}株 ${kind === 'buy' ? '購入する' : '売却する'}`, cid: c.id, side: kind, qty };
}

async function external(req: ChatReq, cfg: ChatSettings, history: Turn[], signal: AbortSignal, onStatus: (s: string) => void): Promise<EngineOut> {
  const { default: AnthropicSdk } = await import('@anthropic-ai/sdk');
  const key = getApiKey(), base = (cfg.extBase ?? '').trim();
  // プレイヤー自身のキーを、プレイヤー自身のブラウザから使う（共有の秘密は存在しない）。中継サーバーを使うときはキーを空にできる
  const client = new AnthropicSdk({ apiKey: key || 'unused', ...(base ? { baseURL: base } : {}), dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 120_000 });
  const level = req.level === 'beginner' ? '初心者向けに、用語を言い換えて説明する。' : req.level === 'expert' ? '経験者向けに、指標を省かずに答える。' : '';
  const detail = req.detail === 'short' ? '回答は3〜4文に収める。' : req.detail === 'long' ? '根拠を省かずに詳しく答える。' : '回答は要点を先に、全体で10文程度まで。';
  const tools = TOOL_DEFS.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema })) as Anthropic.Beta.BetaTool[];
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const h of history) messages.push({ role: h.role === 'user' ? 'user' : 'assistant', content: h.text.slice(0, 600) });
  messages.push({ role: 'user', content: req.text });
  if (messages[0].role !== 'user') messages.shift();
  const actions: ChatAction[] = [];
  let text = '';
  for (let i = 0; i < 6; i++) {
    if (signal.aborted) throw stopped();
    onStatus(i === 0 ? '外部AIに問い合わせています' : '外部AIが回答をまとめています');
    const res = await client.beta.messages.create({
      model: cfg.extModel || DEFAULT_EXT_MODEL, max_tokens: 16000,
      system: [{ type: 'text', text: `${RULES}\n${level}${detail}`, cache_control: { type: 'ephemeral' } }],
      output_config: { effort: 'medium' },
      // 安全上の理由で回答を止められたとき、別のモデルで答え直す（APIの標準の仕組み）
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      tools, messages,
    }, { signal });
    if (res.stop_reason === 'refusal') return { ...builtin(req), engine: 'builtin', fell: '外部AIがこの質問への回答を控えたため、内蔵型で答えました。' };
    text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('\n').trim() || text;
    if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
    if (res.stop_reason !== 'tool_use' || !uses.length) break;
    messages.push({ role: 'assistant', content: res.content });
    onStatus('ゲームのデータを確認しています');
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = uses.map((u) => {
      const input = (u.input && typeof u.input === 'object' ? u.input : {}) as Record<string, unknown>;
      let out: unknown;
      try {
        if (u.name === 'proposeAction') { const a = actionOf(input); if (a && actions.length < 4) actions.push(a); out = a ? { ok: true, note: 'ボタンを表示しました。実行はプレイヤーが確認画面で確定したときだけです' } : { error: 'その操作のボタンは出せません（銘柄・数量・画面を確かめてください）' }; }
        else out = callTool(game, u.name, input, { route: req.route });
      } catch { out = { error: '道具の実行に失敗しました' }; }
      return { type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out).slice(0, 12000), ...(out && typeof out === 'object' && 'error' in (out as object) ? { is_error: true } : {}) };
    });
    messages.push({ role: 'user', content: results });
  }
  if (!text) throw new Error('外部AIから回答が返りませんでした');
  return { blocks: [...textToBlocks(text), { t: 'note', text: '外部AIの回答です。ゲーム内のデータを参照していますが、内容に誤りが含まれることがあります。' }], actions, chips: [], topic: 'ext', mem: { ...(req.mem ?? { turns: 0 }), route: req.route, turns: (req.mem?.turns ?? 0) + 1 }, engine: 'external' };
}
async function extError(e: unknown): Promise<string> {
  const { default: A } = await import('@anthropic-ai/sdk');
  if (e instanceof A.AuthenticationError) return 'APIキーが正しくありません';
  if (e instanceof A.PermissionDeniedError) return 'このAPIキーでは利用できません';
  if (e instanceof A.NotFoundError) return '指定したモデルまたは接続先が見つかりません';
  if (e instanceof A.RateLimitError) return '利用の上限に達しました。しばらくしてからもう一度お試しください';
  if (e instanceof A.APIConnectionError) return '通信できませんでした（オフライン、または接続先に届きません）';
  if (e instanceof A.APIError) return `外部AIのエラー（${e.status ?? '不明'}）`;
  return '外部AIを利用できませんでした';
}

// ---------------------------------------------------------------- B. ブラウザ内AI（WebLLM・試験的）
// v26.4.2：iPhone 対応。iPhone のブラウザは1タブ約2GBを超えると、エラーを出さずにページごと落とす。
// 1〜1.5B のモデル（約1GB・GPUメモリ1.6GB）はほぼ動かないため、スマホでは約250MBの軽量モデル（LFM2.5-350M。日本語に対応）を使う。
// 版を固定する（モデルの id が版によって変わるため）
export const LOCAL_URL = 'https://esm.run/@mlc-ai/web-llm@0.2.89';
export type LocalSize = 'light' | 'std';
export interface LocalTier { name: string; size: string; note: string; ids: [f16: string, f32: string]; ctx: number; facts: number; maxTok: number }
export const LOCAL_TIERS: Record<LocalSize, LocalTier> = {
  light: { name: '軽量（スマホ向け）', size: '約250MB', note: 'iPhone 15 Pro 以降・多くの Android・パソコン。回答の文章はやや単純です', ids: ['LFM2.5-350M-q4f16_1-MLC', 'LFM2.5-350M-q4f32_1-MLC'], ctx: 2048, facts: 1000, maxTok: 300 },
  std: { name: '標準（パソコン向け）', size: '約1GB', note: 'パソコン・メモリの多いタブレット向け。スマホではページが落ちることがあります', ids: ['Qwen2.5-1.5B-Instruct-q4f16_1-MLC', 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC'], ctx: 4096, facts: 1800, maxTok: 400 },
};
/** 画面の表示用：選ばれる大きさの説明 */
export const LOCAL_SIZE = `${LOCAL_TIERS.light.size}（軽量）／${LOCAL_TIERS.std.size}（標準）`;
/** スマホ・タブレット・メモリの少ない端末か（iPad は Mac と名乗るので、タッチ操作で見分ける） */
export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent ?? '';
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return true;
  if (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1) return true;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return typeof mem === 'number' && mem <= 4;
}
/** 設定から使うモデルの大きさを決める（自動：スマホは軽量、パソコンは標準） */
export const localSizeOf = (cfg: Pick<ChatSettings, 'localModel'> | undefined): LocalSize =>
  cfg?.localModel === 'light' || cfg?.localModel === 'std' ? cfg.localModel : isMobileDevice() ? 'light' : 'std';

interface LocalEngine { chat: { completions: { create(o: object): Promise<{ choices: { message: { content: string | null } }[] }> } }; interruptGenerate(): void; unload(): Promise<void> }
let localEngine: LocalEngine | null = null, localLoading: Promise<LocalEngine> | null = null, loadedSize: LocalSize | null = null;
export type LocalState = 'idle' | 'loading' | 'ready' | 'error' | 'unsupported';
export const localState: { v: LocalState; msg: string; listeners: Set<() => void> } = { v: 'idle', msg: '', listeners: new Set() };
const setLocal = (v: LocalState, msg = '') => { localState.v = v; localState.msg = msg; localState.listeners.forEach((f) => f()); };
export const webgpuOk = () => typeof navigator !== 'undefined' && 'gpu' in navigator;

// ---- ページが落ちたことの記録
// iPhone はメモリが足りないとページごと落とすので、例外では分からない。読み込み・回答の前に印を付け、終わったら消す。
// 次に開いたとき印が残っていれば「前回落ちた」と分かるので、自動では読み込まず内蔵型で答える（何度も落ちるのを防ぐ）
const RISK_AT = 'meridian.chat.localRisk';
export interface LocalCrash { size: LocalSize; stage: 'load' | 'gen' }
const readRisk = (): LocalCrash | null => { try { const r = JSON.parse(localStorage.getItem(RISK_AT) ?? 'null'); return r && (r.size === 'light' || r.size === 'std') ? { size: r.size, stage: r.stage === 'gen' ? 'gen' : 'load' } : null; } catch { return null; } };
const markRisk = (size: LocalSize, stage: LocalCrash['stage']) => { try { localStorage.setItem(RISK_AT, JSON.stringify({ size, stage, t: Date.now() })); } catch { /* noop */ } };
const clearRisk = () => { try { localStorage.removeItem(RISK_AT); } catch { /* noop */ } };
/** 前回ページが落ちた記録（このページを開いたときに読み、プレイヤーが「いま読み込む」を押すまで保つ） */
export let lastCrash: LocalCrash | null = readRisk();
clearRisk();
export function crashMsg(c: LocalCrash): string {
  return `前回、ブラウザ内AIの${c.stage === 'load' ? '読み込み' : '回答'}中にページが落ちました（端末のメモリが足りなかったと思われます）。${c.size === 'std' ? '設定で「軽量（スマホ向け）」を選ぶと動くことがあります。' : 'ほかのアプリやタブを閉じてから、設定の「もう一度読み込む」で試せます。'}`;
}
/** 試験用：前回落ちた記録を入れ直す */
export function setLastCrashForTest(c: LocalCrash | null) { lastCrash = c; }
if (lastCrash) setLocal('error', crashMsg(lastCrash));

/** GPU が半精度（shader-f16）に対応していれば f16 版、なければ f32 版のモデルを使う */
async function hasF16(): Promise<boolean> {
  try { const a = await (navigator as Navigator & { gpu: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu.requestAdapter(); return !!a?.features.has('shader-f16'); } catch { return false; }
}
/** WebLLM でモデルを作る（試験では差し替える） */
let createLocal = async (size: LocalSize, status: (s: string) => void): Promise<{ eng: LocalEngine; id: string }> => {
  const tier = LOCAL_TIERS[size];
  const mod = await import(/* @vite-ignore */ LOCAL_URL);
  const list: { model_id: string }[] = mod.prebuiltAppConfig?.model_list ?? [];
  const want = (await hasF16()) ? tier.ids : [tier.ids[1]];
  const id = want.find((m) => list.some((x) => x.model_id === m));
  if (!id) throw new Error('使えるモデルが見つかりません');
  // 文脈の長さを縮めて、GPUのメモリ（会話の記憶の分）を減らす
  const eng: LocalEngine = await mod.CreateMLCEngine(id, { initProgressCallback: (p: { progress?: number }) => status(`モデルを読み込み中 ${Math.round((p.progress ?? 0) * 100)}%`) }, { context_window_size: tier.ctx });
  return { eng, id };
};
/** 試験用：モデルの作り方を差し替える */
export function setLocalFactoryForTest(f: typeof createLocal) { createLocal = f; localEngine = null; localLoading = null; loadedSize = null; }
/** モデルを読み込む（初回はダウンロード）。プレイヤーが許可したときだけ呼ぶ。大きさが変わったら読み込み直す */
export function loadLocal(size: LocalSize, onStatus?: (s: string) => void): Promise<LocalEngine> {
  if (localEngine && loadedSize === size) return Promise.resolve(localEngine);
  if (localLoading && loadedSize === size) return localLoading;
  if (localEngine || localLoading) unloadLocal();
  if (!webgpuOk()) { setLocal('unsupported', 'このブラウザは WebGPU に対応していません'); return Promise.reject(new Error('このブラウザは WebGPU に対応していません')); }
  lastCrash = null;
  loadedSize = size;
  setLocal('loading', '準備中');
  localLoading = (async () => {
    // ページが落ちてもゲームの進行が消えないように、先に保存する
    await saveNow().catch(() => false);
    markRisk(size, 'load');
    const { eng, id } = await createLocal(size, (s) => { setLocal('loading', s); onStatus?.(s); });
    clearRisk();
    localEngine = eng; setLocal('ready', id);
    return eng;
  })().catch((e) => { clearRisk(); localLoading = null; loadedSize = null; setLocal('error', localErrMsg(e)); throw e; });
  return localLoading;
}
/** GPU が見つからない（iPhone では、一度モデルが回収された後、ページを読み込み直すまでGPUを使えないことがある） */
export const isNoGpu = (e: unknown) => /compatible GPU|requestAdapter|no adapter|adapter.*null|WebGPU is not/i.test(String((e as Error)?.message ?? e));
export const NO_GPU_MSG = 'いまはこの端末のGPUを使えません。ページを再読み込みすると使えることがあります（iPhone・iPad では、モデルがメモリから外れた後に起きやすい）';
/** ブラウザ内AIのエラーを画面に出す文にする（英語の長い文をそのまま出さない） */
export function localErrMsg(e: unknown): string {
  if (isNoGpu(e)) return NO_GPU_MSG;
  if (isLostEngine(e)) return '端末のメモリが足りず、モデルを保てませんでした。ほかのアプリやタブを閉じてから「いま読み込む」を押してください';
  if (isLoadFailed(e)) return 'モデルのダウンロードに失敗しました（通信が切れたか、端末の空き容量が足りない可能性があります）';
  const m = String((e as Error)?.message ?? e ?? '');
  return m && m.length <= 80 && !/[A-Za-z]{4,}.*[A-Za-z]{4,}.*[A-Za-z]{4,}/.test(m) ? m : '読み込みに失敗しました';
}
/** ダウンロード・読み込みの失敗（iPhone の Safari は "TypeError: Load failed" とだけ返す） */
export const isLoadFailed = (e: unknown) => /load failed|failed to fetch|networkerror|quota/i.test(String((e as Error)?.message ?? e));
/** GPU のメモリが端末に回収された（アプリを裏に回した・メモリ不足など）ときのエラーか。iPhone の Safari で起きやすい */
export const isLostEngine = (e: unknown) => /disposed|device (was )?lost|devicelost|destroyed|GPUDevice|instance reference|out of memory|memory/i.test(String((e as Error)?.message ?? e));
/** 使えなくなったエンジンを手放す（次に使うときに読み込み直す。モデルのファイルは端末に残っているので再ダウンロードはしない） */
export function dropLocal(msg = '') { const e = localEngine; localEngine = null; localLoading = null; loadedSize = null; if (e) void Promise.resolve().then(() => e.unload()).catch(() => undefined); setLocal(msg ? 'error' : 'idle', msg); }
/** モデルをメモリから外す（エンジンを切り替えたとき） */
export function unloadLocal() { const e = localEngine; localEngine = null; localLoading = null; loadedSize = null; if (e) void e.unload().catch(() => undefined); if (localState.v !== 'unsupported') setLocal('idle'); }

async function local(req: ChatReq, size: LocalSize, history: Turn[], signal: AbortSignal, onStatus: (s: string) => void): Promise<EngineOut> {
  // 事実は内蔵型が集める。ブラウザ内AIは、その資料の範囲で文章を作るだけ（小さなモデルに数字を作らせない）
  const base = builtin(req);
  const tier = LOCAL_TIERS[size];
  let eng = await loadLocal(size, onStatus);
  if (signal.aborted) throw stopped();
  onStatus('ブラウザ内AIが文章を作っています');
  const facts = blocksToText(base.blocks, tier.facts);
  const sys = base.unknown
    ? 'あなたは経済・金融・経営の一般的な質問に答える日本語のアシスタントです。3〜5文で、分かりやすく答えてください。分からないことは「分かりません」と答え、作り話をしないでください。現実の投資を勧めないでください。'
    : 'あなたは経済ゲームのアドバイザーです。下の「資料」に書かれていることだけを使って、質問に日本語で3〜5文で答えてください。資料にない数字・銘柄・出来事を足してはいけません。将来を断定せず、利益を保証しないでください。';
  const onAbort = () => { try { eng.interruptGenerate(); } catch { /* 手放したエンジン */ } };
  signal.addEventListener('abort', onAbort);
  const ask = () => eng.chat.completions.create({
    messages: [{ role: 'system', content: sys }, ...history.slice(size === 'light' ? -1 : -2).map((h) => ({ role: h.role === 'user' ? 'user' : 'assistant', content: h.text.slice(0, 200) })), { role: 'user', content: base.unknown ? req.text : `資料：\n${facts}\n\n質問：${req.text}` }],
    temperature: 0.3, max_tokens: tier.maxTok,
  });
  try {
    let r: Awaited<ReturnType<typeof ask>>;
    try { markRisk(size, 'gen'); r = await ask(); }
    catch (e) {
      // 端末がGPUのメモリを回収してモデルが使えなくなった：1回だけ読み込み直して答え直す
      if (signal.aborted || !isLostEngine(e)) throw e;
      dropLocal();
      onStatus('ブラウザ内AIを読み込み直しています');
      eng = await loadLocal(size, onStatus);
      if (signal.aborted) throw stopped();
      onStatus('ブラウザ内AIが文章を作っています');
      try { markRisk(size, 'gen'); r = await ask(); }
      catch (e2) { if (isLostEngine(e2)) dropLocal(localErrMsg(e2)); throw e2; }
    }
    if (signal.aborted) throw stopped();
    // 考える過程（<think>…</think>）を出すモデルもあるので取り除く
    const text = (r.choices[0]?.message.content ?? '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
    if (!text) return { ...base, engine: 'builtin', fell: 'ブラウザ内AIから回答が返らなかったため、内蔵型で答えました。' };
    if (base.unknown) return { ...base, unknown: undefined, blocks: [...textToBlocks(text), { t: 'note', text: 'ブラウザ内AIによる一般的な説明です。ゲーム内の数字にもとづく回答ではなく、誤りを含むことがあります。' }], engine: 'local' };
    // 表・グラフ・注意書きは内蔵型のものをそのまま出す（数字の出どころを保つ）
    return { ...base, blocks: [...textToBlocks(text), ...base.blocks.filter((b) => b.t !== 'text'), { t: 'note', text: '文章はブラウザ内AIが作りました。数字は下の表・グラフ（ゲーム内のデータ）で確かめてください。' }], engine: 'local' };
  } finally { clearRisk(); signal.removeEventListener('abort', onAbort); }
}

// ---------------------------------------------------------------- 入口
/** 設定されたエンジンで答える。使えない・失敗したときは内蔵型に切り替える（ゲームは止めない） */
export async function runEngine(req: ChatReq, cfg: ChatSettings, history: Turn[], signal: AbortSignal, onStatus: (s: string) => void): Promise<EngineOut> {
  await tick();
  if (signal.aborted) throw stopped();
  if (cfg.engine === 'external') {
    if (!cfg.extOk) return { ...builtin(req), engine: 'builtin', fell: '外部AIへのデータ送信が許可されていないため、内蔵型で答えました。' };
    if (!getApiKey() && !(cfg.extBase ?? '').trim()) return { ...builtin(req), engine: 'builtin', fell: '外部AIのAPIキーが設定されていないため、内蔵型で答えました。' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ...builtin(req), engine: 'builtin', fell: 'オフラインのため、内蔵型で答えました。' };
    try { return await external(req, cfg, history, signal, onStatus); }
    catch (e) {
      if (signal.aborted || (e as Error)?.name === 'AbortError') throw stopped();
      return { ...builtin(req), engine: 'builtin', fell: `${await extError(e).catch(() => '外部AIを利用できませんでした')}。内蔵型で答えました。` };
    }
  }
  if (cfg.engine === 'local') {
    if (!cfg.localOk) return { ...builtin(req), engine: 'builtin', fell: 'ブラウザ内AIのモデルのダウンロードが許可されていないため、内蔵型で答えました。' };
    // 前回ページが落ちていたら、自動では読み込まない（プレイヤーが設定で「いま読み込む」を押すまで内蔵型）
    if (lastCrash) return { ...builtin(req), engine: 'builtin', fell: `${crashMsg(lastCrash)}内蔵型で答えました。` };
    try { return await local(req, localSizeOf(cfg), history, signal, onStatus); }
    catch (e) {
      if (signal.aborted || (e as Error)?.name === 'AbortError') throw stopped();
      return { ...builtin(req), engine: 'builtin', fell: isNoGpu(e) ? `ブラウザ内AIを使えませんでした。${NO_GPU_MSG}。内蔵型で答えました。` : isLostEngine(e) ? '端末のメモリが足りず、ブラウザ内AIを使えませんでした（ほかのアプリやタブを閉じると使えることがあります）。内蔵型で答えました。' : `ブラウザ内AIを利用できませんでした（${localErrMsg(e)}）。内蔵型で答えました。` };
    }
  }
  return { ...builtin(req), engine: 'builtin' };
}
