// 常駐のAIチャットアドバイザー（v25）：会話の状態・保存・送信・自動アドバイスの取り込み。
// ・会話は画面を移動しても残る（メモリ上の signal ＋ 端末内の保存。セーブデータには入れない）
// ・パネルを閉じている間は、回答の生成もブラウザ内AIの処理もしない（通知の件数を数えるだけ）
// ・お金や会社を動かす操作はここでは行わない（Panel の確認ダイアログが、既存のゲームの処理を呼ぶ）
import { effect, signal } from '@preact/signals';
import { DEFAULT_CHAT, type ChatSettings } from '../../engine/types';
import type { ChatAction, ChatBlock, ChatMem } from '../../engine/advisor/chat/types';
import { game, ready, rev, route, settings, setSettings, slotNow, tabInactive } from '../store';
import { runEngine, type EngineId } from './engines';

export interface ChatMsg {
  id: number; role: 'user' | 'ai'; day: number;
  text?: string; blocks?: ChatBlock[]; actions?: ChatAction[]; chips?: string[];
  /** 回答したエンジン */
  engine?: EngineId;
  /** 別のエンジンに切り替えて答えたときの説明 */
  fell?: string;
  /** 自動アドバイス（重要度 1〜3・開く画面） */
  pro?: { sev: 1 | 2 | 3; route?: string };
  /** 実行済みの操作（ボタンの位置 → 結果の文）。同じボタンで二重に実行しない */
  done?: Record<number, string>;
  err?: boolean;
}

const MAX_MSGS = 60;      // 画面とメモリに残す件数
const FULL_MSGS = 16;     // これより古い回答は、表・グラフを落として要点の1文だけ残す
const KEY = (slot: number) => `meridian.chat.v1.${slot}`;

export const chatCfg = (): ChatSettings => ({ ...DEFAULT_CHAT, ...(settings.value.chat ?? {}) });
export function setChatCfg(patch: Partial<ChatSettings>) { setSettings({ chat: { ...chatCfg(), ...patch } }); }

export const chatOpen = signal(false);
export const msgs = signal<ChatMsg[]>([]);
export const busy = signal(false);
/** 生成中の状態の説明（「データを確認中」「モデルを読み込み中 40%」など） */
export const status = signal('');
/** パネルを閉じている間に届いた重要な助言の数（常駐アイコンのバッジ） */
export const unseen = signal(0);
let mem: ChatMem = { turns: 0 };
let nextId = 1, lastNotice = 0, owner = '', abort: AbortController | null = null, saveT = 0;

const ownerKey = () => `${slotNow.value}:${game.s.seed}:${game.s.startCash ?? 0}`;
function compact(list: ChatMsg[]): ChatMsg[] {
  const xs = list.slice(-MAX_MSGS), cut = xs.length - FULL_MSGS;
  return xs.map((m, i) => {
    if (i >= cut || m.role === 'user' || !m.blocks) return m;
    const head = m.blocks.find((b) => b.t === 'text');
    return { id: m.id, role: m.role, day: m.day, engine: m.engine, pro: m.pro, text: head && head.t === 'text' ? head.text : m.text, done: m.done };
  });
}
function persist() {
  clearTimeout(saveT);
  saveT = window.setTimeout(() => {
    if (tabInactive.value) return;
    try {
      if (!chatCfg().keep) { localStorage.removeItem(KEY(slotNow.value)); return; }
      localStorage.setItem(KEY(slotNow.value), JSON.stringify({ owner, msgs: compact(msgs.value), mem, lastNotice, nextId }));
    } catch { /* 容量不足などは無視（会話はメモリに残る） */ }
  }, 400);
}
function load() {
  owner = ownerKey();
  msgs.value = []; mem = { turns: 0 }; nextId = 1; unseen.value = 0;
  lastNotice = game.advisor.st.notices.reduce((a, n) => Math.max(a, n.id), 0);
  try {
    const raw = chatCfg().keep ? localStorage.getItem(KEY(slotNow.value)) : null;
    if (!raw) return;
    const d = JSON.parse(raw);
    // 別のゲーム（ニューゲーム・別のセーブの読み込み）の会話は引き継がない
    if (d.owner !== owner || !Array.isArray(d.msgs)) return;
    msgs.value = d.msgs.filter((m: ChatMsg) => m && typeof m.id === 'number' && (m.role === 'user' || m.role === 'ai')).slice(-MAX_MSGS);
    mem = d.mem && typeof d.mem === 'object' ? d.mem : { turns: 0 };
    nextId = Math.max(1, Number(d.nextId) || 1, ...msgs.value.map((m) => m.id + 1));
    if (typeof d.lastNotice === 'number') lastNotice = Math.min(d.lastNotice, lastNotice);
  } catch { /* 壊れた履歴は捨てる（ゲームには影響しない） */ }
}
function push(m: Omit<ChatMsg, 'id' | 'day'>): ChatMsg {
  const x: ChatMsg = { ...m, id: nextId++, day: game.day };
  msgs.value = [...msgs.value, x].slice(-MAX_MSGS);
  persist();
  return x;
}
export function patchMsg(id: number, patch: Partial<ChatMsg>) { msgs.value = msgs.value.map((m) => (m.id === id ? { ...m, ...patch } : m)); persist(); }

export function openChat() { chatOpen.value = true; unseen.value = 0; try { sessionStorage.setItem('meridian.chat.open', '1'); } catch { /* noop */ } }
export function closeChat() { chatOpen.value = false; cancel(); try { sessionStorage.removeItem('meridian.chat.open'); } catch { /* noop */ } }
export function toggleChat() { if (chatOpen.value) closeChat(); else openChat(); }

/** 生成を止める（パネルを閉じたとき・停止ボタン） */
export function cancel() { if (abort) { abort.abort(); abort = null; } busy.value = false; status.value = ''; }

/** 質問を送る。回答はエンジン（内蔵・ブラウザ内AI・外部AI）が作り、失敗したら内蔵型に切り替える */
export async function send(text: string) {
  const q = text.trim().slice(0, 300);
  if (!q || busy.value || tabInactive.value) return;
  push({ role: 'user', text: q });
  busy.value = true; status.value = 'データを確認しています';
  const ac = new AbortController(); abort = ac;
  const cfg = chatCfg(), started = owner;
  try {
    const history = msgs.value.slice(-9, -1).map((m) => ({ role: m.role, text: m.text ?? (m.blocks?.find((b) => b.t === 'text') as { text: string } | undefined)?.text ?? '' })).filter((m) => m.text);
    const r = await runEngine({ text: q, route: route.value, mem, level: cfg.level, detail: cfg.detail }, cfg, history, ac.signal, (s) => { if (abort === ac) status.value = s; });
    if (ac.signal.aborted || started !== owner) return;
    mem = r.mem;
    push({ role: 'ai', blocks: r.blocks, actions: r.actions, chips: r.chips, engine: r.engine, fell: r.fell });
  } catch (e) {
    if (ac.signal.aborted || started !== owner) return;
    push({ role: 'ai', err: true, text: `回答を作れませんでした（${(e as Error)?.message || '不明なエラー'}）。ゲームのデータには影響していません。` });
  } finally {
    if (abort === ac) { abort = null; busy.value = false; status.value = ''; }
  }
}
/** 直前の質問をもう一度送る（通信エラーの後など） */
export function retry() {
  const last = [...msgs.value].reverse().find((m) => m.role === 'user');
  if (!last?.text || busy.value) return;
  const i = msgs.value.lastIndexOf(last);
  msgs.value = msgs.value.slice(0, i);
  void send(last.text);
}
export function clearChat() {
  cancel();
  msgs.value = []; mem = { turns: 0 }; unseen.value = 0;
  try { localStorage.removeItem(KEY(slotNow.value)); } catch { /* noop */ }
}

/** アドバイザーの新しい通知を、自動アドバイスとして会話に入れる（1回の取り込みは3件まで。同じ通知は二度入れない） */
function pullNotices() {
  const st = game.advisor.st, top = st.notices[0];
  if (!top || top.id <= lastNotice) return;
  const fresh = st.notices.filter((n) => n.id > lastNotice).sort((a, b) => b.sev - a.sev || b.id - a.id);
  lastNotice = st.notices.reduce((a, n) => Math.max(a, n.id), lastNotice);
  const cfg = chatCfg();
  if (!cfg.on || !cfg.auto) { persist(); return; }
  const take = fresh.slice(0, 3).reverse();
  for (const n of take) {
    push({ role: 'ai', pro: { sev: n.sev, route: n.route }, blocks: [{ t: 'text', text: n.title, em: true }, { t: 'text', text: n.body }, ...(fresh.length > take.length && n === take[take.length - 1] ? [{ t: 'note' as const, text: `ほかに${fresh.length - take.length}件の通知があります（アドバイザーの通知の一覧で確認できます）。` }] : [])], actions: n.route ? [{ k: 'nav', label: '関係する画面を開く', path: n.route }] : [], chips: ['今一番優先すべきことは？'] });
  }
  if (!chatOpen.value) unseen.value += take.filter((n) => n.sev >= 2).length;
}

let started = false;
/** アプリの起動時に1回だけ呼ぶ */
export function initChat() {
  if (started) return;
  started = true;
  let lastDay = -1;
  effect(() => {
    if (!ready.value) return;
    rev.value; slotNow.value;
    if (ownerKey() !== owner) { cancel(); load(); lastDay = game.day; try { if (sessionStorage.getItem('meridian.chat.open') === '1' && chatCfg().on && !window.matchMedia('(max-width: 900px)').matches) chatOpen.value = true; /* 読み込み直後に画面を覆わないよう、スマホでは閉じた状態から始める */ } catch { /* noop */ } return; }
    // 通知は1日1回の点検で増えるので、日付が変わったときと、通知の先頭が変わったときだけ見る
    const top = game.advisor.st.notices[0]?.id ?? 0;
    if (game.day !== lastDay || top > lastNotice) { lastDay = game.day; pullNotices(); }
  });
}
