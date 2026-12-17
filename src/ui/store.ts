import { CONV_ENABLED } from '../engine/features';
import { computed, signal } from '@preact/signals';
import { newsImpact, type NewsImpact } from '../engine/newsImpact';
import { Game, newState, startBirthLifetime, type GameEvent } from '../engine/game';
import type { GameMode, GoalId } from '../engine/lifetime/types';
import { carryCopy } from '../engine/lifetime/carry';
import { RANKS } from '../engine/data';
import { slotInfos as slotInfosFn, loadGame, loadSettings, saveGame, saveLocalSync, saveSettings, clearSave, serialize, deserialize, setCloudStore, hasCloud, currentSlot, setSlot } from '../engine/save';
import { connectCloud } from './cloud';
import type { Difficulty, Settings } from '../engine/types';
import { sfx } from './sfx';
import { SCENARIOS } from '../engine/wx/scenarios';
import { START_CASH, START_OPTIONS, TICKS_PER_DAY } from '../engine/data';
import { DAYS_PER_MONTH } from '../engine/calendar';
import { classify, pushNote, shouldPopup, topicOf, type Level, type NoteTopic } from './notify';
import { actionItems, alertCount } from './actions';
import { featureOf } from './nav';
import { recordUse } from './prefs';
import { inboxUnread } from './notify';
import type { Decision } from '../engine/decide';
import { play } from '../audio/sounds';
export { inbox, inboxUnread } from './notify';

export const ready = signal(false);
export const rev = signal(0);          // 状態変化のたびに増える（描画トリガー）
export const tickRev = signal(0);      // 市場ティックごとに増える
/** ホームの「対応が必要な事項」のうち緊急・重要の数（下部ナビのバッジ。1.5秒に1回まで計算） */
export const homeAlerts = signal(0);
/** v28：機能ごとの対応が必要な件数（ランチャー・ハブのバッジ。homeAlerts と同じ間隔で計算） */
export const featureBadges = signal<Record<string, { n: number; urgent: boolean }>>({});
/** v28：横断検索を開いているか（文字は最初に入れる語） */
export const searchOpen = signal<string | null>(null);
/** アプリの中で画面を移動したことがあるか（「戻る」で前の画面へ戻れるか） */
export const backable = signal(false);
export const settings = signal<Settings>(loadSettings());
/** ルートとURLハッシュの相互変換（ハッシュはスラッシュなしの英数字とハイフンのみ） */
export function pathToHash(path: string): string {
  if (path === '/' || !path) return 'home';
  const h = path.replace(/^\//, '').replace(/\//g, '-');
  return h === 'settings' ? 'options' : h;
}
export function hashToPath(hash: string): string {
  const h = hash.replace(/^#/, '');
  if (!h || h === 'home') return '/';
  if (h.startsWith('/')) return h;
  if (h === 'options') return '/settings';
  return '/' + h.replace(/-/g, '/');
}
export const hrefOf = (path: string) => `#${pathToHash(path)}`;
export const route = signal<string>(hashToPath(location.hash));
export const rankUp = signal<number | null>(null);
export const bankrupt = signal(false);
/** コンビニ経営で選択中の店舗 */
export const convStoreId = signal<number | null>(null);
export function currentStore() {
  const list = game.s.conv.stores;
  return list.find((s) => s.id === convStoreId.value) ?? list[0] ?? null;
}

export interface Toast { id: number; text: string; tone: 'pos' | 'neg' | 'neu' | 'gold'; level?: Level; sub?: string; /** 保有銘柄に関係する通知（文字色を変える） */ mine?: boolean; /** 株価への影響（見込み） */ impact?: NewsImpact; /** タップしたときに開く画面（銘柄ニュースなら銘柄詳細） */ go?: string; goLabel?: string; /** v28：取り消しなどのボタン */ act?: { label: string; run: () => void } }
export const toasts = signal<Toast[]>([]);
let toastId = 1;
export function toast(text: string, tone: Toast['tone'] = 'neu', sub?: string, mine?: boolean, impact?: NewsImpact | null, go?: { path: string; label: string } | null, level?: Level) {
  const t: Toast = { id: toastId++, text, tone, sub, mine, impact: impact ?? undefined, go: go?.path, goLabel: go?.label, level };
  toasts.value = [...toasts.value.slice(-2), t];
  // タップできる通知・緊急の通知は長めに出す
  setTimeout(() => dismissToast(t.id), level === 'urgent' ? 10000 : go ? 7000 : 4200);
}
/** ゲームからの通知：重要度を決めて一覧に残し、設定に応じて画面にも出す。短い間に続いたときは「ほか◯件」にまとめる */
let batchN = 0, batchId = 0;
function notifyGame(text: string, tone: Toast['tone'], o: { sub?: string; mine?: boolean; impact?: NewsImpact | null; go?: { path: string; label: string } | null; level?: Level; always?: boolean; topic?: NoteTopic } = {}) {
  const level = classify(text, tone, o.level ?? (o.mine ? 'important' : undefined));
  const note = pushNote({ day: game.day, level, text, sub: o.sub, tone, go: o.go?.path });
  if (!note && !o.always) return;
  // 種類ごとに画面に出さない設定（v26.4.1）。緊急の通知と自分の操作の結果は出す。通知の一覧には残る
  const off = settings.value.popOff;
  if (off?.length && !o.always && level !== 'urgent') {
    const own = game.firm?.st.firms.some((f) => text.includes(f.name));
    const tp = topicOf(text, o.topic ?? (own ? 'firm' : o.mine && !/アドバイザー/.test(text) ? 'stock' : undefined));
    if (off.includes(tp)) return;
  }
  const how = o.always ? 'show' : shouldPopup(level, settings.value.popups ?? 'important');
  if (how === 'show') toast(text, tone, o.sub, o.mine, o.impact, o.go, level);
  else if (how === 'batch') {
    batchN++;
    dismissToast(batchId);
    const t: Toast = { id: toastId++, text: `ほか${batchN}件の通知`, tone: 'neu', sub: '通知の一覧で確認できます', go: '/inbox', goLabel: '通知の一覧を開く' };
    batchId = t.id;
    toasts.value = [...toasts.value.slice(-2), t];
    setTimeout(() => { dismissToast(t.id); if (batchId === t.id) batchN = 0; }, 6000);
  }
}
/** v28：操作の結果に「取り消す」などのボタンを付けて出す（6秒） */
export function toastAct(text: string, act: { label: string; run: () => void }, tone: Toast['tone'] = 'neu') {
  const t: Toast = { id: toastId++, text, tone, act };
  toasts.value = [...toasts.value.slice(-2), t];
  setTimeout(() => dismissToast(t.id), 6000);
}
export function dismissToast(id: number) { toasts.value = toasts.value.filter((x) => x.id !== id); }
/** ニュース・通知に関係する銘柄のうち、詳細画面を開ける最初の1社 */
function stockLink(ids: (string | undefined)[] | undefined): { path: string; label: string } | null {
  for (const id of ids ?? []) {
    const c = id ? game.company(id) : undefined;
    if (c) return { path: `/stock/${c.id}`, label: `${c.ticker}の詳細を見る` };
  }
  return null;
}

/** 通知の文面から関係する画面を推定する（会社名・コンビニ・不動産など） */
function guessLink(text: string): { path: string; label: string } | null {
  const f = game.firm?.st.firms.find((x) => text.includes(x.name));
  if (f) return { path: `/firm/${f.id}`, label: `${f.name}を開く` };
  if (CONV_ENABLED && /コンビニ|店舗|店長/.test(text)) return { path: '/conv', label: 'コンビニを開く' };
  if (/物件|家賃|不動産|ローン/.test(text)) return { path: '/estate', label: '不動産を開く' };
  if (/給与|内定|採用|昇進|講座|資格|スキル/.test(text)) return { path: '/career', label: 'キャリアを開く' };
  if (/積立|ファンド|投資信託/.test(text)) return { path: '/funds', label: 'ファンドを開く' };
  if (/アドバイザー/.test(text)) return { path: '/advisor', label: 'アドバイザーを開く' };
  return null;
}
let alertsAt = 0;
function refreshAlerts(force = false) {
  const now = performance.now();
  if (!force && now - alertsAt < 1500) return;
  alertsAt = now;
  try {
    const items = actionItems(game);
    homeAlerts.value = alertCount(items);
    // 対応が必要な事項を、移動先の機能ごとに数える（判断カードはホームに出るので数えない）
    const fb: Record<string, { n: number; urgent: boolean }> = {};
    const bump = (path: string | null, urgent: boolean, n = 1) => { if (!path || n <= 0) return; const x = (fb[path] ??= { n: 0, urgent: false }); x.n += n; x.urgent ||= urgent; };
    for (const a of items) if (!a.go.startsWith('decide:') && a.level !== 'normal') bump(featureOf(a.go), a.level === 'urgent');
    bump('/advisor', false, game.advisor.unread());
    bump('/inbox', false, inboxUnread.value);
    featureBadges.value = fb;
  } catch { /* 計算に失敗してもゲームは続ける */ }
}

export let game: Game = new Game(newState('normal'));
let unsub: (() => void) | null = null;

let raf = 0;
let stepping = false;       // ゲームループの時間進行中か（操作による変化と区別する）
let lastStepDraw = 0;
let stepDrawTimer: ReturnType<typeof setTimeout> | null = null;
/** 時間の進行で描き直す最短間隔（ms）。16倍速では1ティック約94msごとに画面全体を描き直すと遅い端末で追いつかないため */
const STEP_DRAW_GAP = 280;
function bump() {
  if (stepping && (settings.value.speed >= 5 || skipProgress.value !== null)) {
    if (raf || stepDrawTimer) return;
    const wait = STEP_DRAW_GAP - (performance.now() - lastStepDraw);
    if (wait > 0) { stepDrawTimer = setTimeout(() => { stepDrawTimer = null; bump(); }, wait); return; }
  }
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; lastStepDraw = performance.now(); if (stepDrawTimer) { clearTimeout(stepDrawTimer); stepDrawTimer = null; } rev.value++; refreshAlerts(); refreshDecisions(); });
}

function attach(g: Game) {
  unsub?.();
  game = g;
  g.decisionsOn = true;
  g.pausePolicy = pausePolicy;
  unsub = g.on(onEvent);
  rev.value++;
  refreshAlerts(true);
  refreshDecisions();
}

// ===== 重要な判断（v16） =====
export const DEFAULT_PAUSE: NonNullable<Settings['pause']> = { level: 'major', cats: { firm: true, invest: true, world: true, career: true } };
/** このカードで時間を止めるか（設定の範囲・分類による） */
export function pausePolicy(d: Decision): boolean {
  // v22.1：保有株の破綻など、すぐ対応しないとお金を失うものは設定に関係なく必ず出す
  if (d.force) return true;
  const p = settings.value.pause ?? DEFAULT_PAUSE;
  // v33：人生の判断は設定がないときは止める対象（重大なものだけ）
  if (!(p.cats[d.cat as keyof typeof p.cats] ?? d.cat === 'life')) return false;
  return d.sev === 'major' || p.level === 'all';
}
/** 判断が必要なカード（すべて）と、時間を止めているカード */
export const decisionsAll = signal<Decision[]>([]);
export const decisionsBlocking = signal<Decision[]>([]);
/** 判断の画面を開いているカード（時間を止めていないカードを一覧から開いたとき） */
export const openDecision = signal<string | null>(null);
/** 判断の画面を一時的にたたんで、資産や会社の状況を確認しているか */
export const decisionMinimized = signal(false);
let seenBlocking = new Set<string>();
export function refreshDecisions() {
  let all: Decision[] = [];
  try { all = game.decisions(); } catch { /* 計算に失敗してもゲームは続ける */ }
  const block = all.filter(pausePolicy);
  decisionsAll.value = all;
  decisionsBlocking.value = block;
  const fresh = block.filter((d) => !seenBlocking.has(d.key));
  if (fresh.length) {
    decisionMinimized.value = false;
    play(fresh.some((d) => d.sev === 'major') ? 'nt.crisis' : 'nt.news_flash');
  }
  seenBlocking = new Set(block.map((d) => d.key));
}

/** 操作のたびに少し待ってから同期保存（連続操作は1回にまとめる） */
let quickSave: ReturnType<typeof setTimeout> | null = null;
function scheduleQuickSave() {
  if (quickSave) return;
  quickSave = setTimeout(() => { quickSave = null; saveLocalSync(game.s); }, 400);
}
export const cloudReady = signal(false);

/**
 * ニュースが保有銘柄に関係するか。株を持っているか、上場廃止の精算・株式交換のように
 * 通知の時点では保有がなくなっている企業（wasHeld=true のときは関係する通知とみなす）
 */
function holdsAny(ids: string[] | undefined, wasHeld = false): boolean {
  if (!ids?.length) return false;
  if (wasHeld) return true;
  return ids.some((id) => (game.s.holdings[id]?.shares ?? 0) > 0);
}

function onEvent(e: GameEvent) {
  // 操作の直後だけすぐ保存する。時間の進行で起きた変化は5秒ごとの自動保存と、閉じる・切り替えるときの保存に任せる
  // （以前は進行中の変化でも毎回セーブ全体を圧縮しており、16倍速では1秒に2〜3回になって遅い端末で処理が追いつかなかった）
  if (!stepping && e.type !== 'tick' && e.type !== 'conv') scheduleQuickSave();
  sfx.event(e);
  switch (e.type) {
    case 'tick': tickRev.value++; bump(); bankrupt.value = game.isBankrupt(); break;
    case 'change': bump(); bankrupt.value = game.isBankrupt(); break;
    case 'trade':
      // 自分の操作の結果はいつも画面に出す
      notifyGame(`${e.ticker} ${e.qty.toLocaleString()}株を${e.side === 'buy' ? '購入' : '売却'}しました`, e.side === 'buy' ? 'neu' : (e.realized ?? 0) >= 0 ? 'pos' : 'neg', {
        sub: `${e.orderType === 'market' ? '成行' : e.orderType === 'limit' ? '指値' : '逆指値'}・約定 ${e.price.toLocaleString(undefined, { maximumFractionDigits: 1 })}円${e.realized !== undefined ? `・確定損益 ${e.realized >= 0 ? '+' : '−'}${Math.abs(Math.round(e.realized)).toLocaleString()}円` : ''}`,
        level: e.orderType === 'market' ? 'normal' : 'important', always: e.orderType === 'market', topic: 'trade', go: (() => { const c = game.s.companies.find((x) => x.ticker === e.ticker); return c ? { path: `/stock/${c.id}`, label: '銘柄を見る' } : null; })(),
      });
      break;
    case 'dividend': notifyGame(`配当金 ${e.amount.toLocaleString()}円 を受け取りました`, 'gold', { level: 'important', topic: 'stock', go: { path: '/dividend', label: '配当金管理を見る' } }); break;
    case 'rank': rankUp.value = e.index; break;
    case 'achievement': notifyGame(`実績を解除：${e.name}`, 'gold', { level: 'important', topic: 'achieve', go: { path: '/achievements', label: '実績を見る' } }); break;
    case 'news': if (e.importance >= 3) {
      const mine = holdsAny(e.companies);
      const im = e.item ? newsImpact(e.item, (id) => game.company(id)?.ticker) : null;
      notifyGame(e.title, 'neu', { sub: mine ? '保有銘柄の重要ニュース' : '重要ニュース', mine, impact: im, go: stockLink(e.companies) ?? { path: '/news', label: 'ニュースを見る' }, level: 'important', topic: mine ? 'stock' : 'news' });
    } break;
    case 'delist': notifyGame(`${e.name}の上場廃止で ${Math.round(e.loss).toLocaleString()}円 の損失`, 'neg', { mine: true, level: 'urgent' }); break;
    case 'notice': notifyGame(e.text, e.tone ?? 'neu', { mine: !!e.cid && holdsAny([e.cid], true), go: (e.go ? { path: e.go, label: '国の政治を見る' } : null) ?? stockLink([e.cid]) ?? guessLink(e.text) }); break;
  }
}

// ===== ゲームループ =====
/** 重要な確認の画面（拠点の建設など）を開いている間はゲームの時間を止める（開いている数。閉じたら減らす） */
export const timeHold = signal(0);
export function holdTime(): () => void { timeHold.value++; let done = false; return () => { if (!done) { done = true; timeHold.value = Math.max(0, timeHold.value - 1); } }; }
let timer: ReturnType<typeof setInterval> | null = null;
export const BASE_INTERVAL = 1500;
export function startLoop() {
  if (timer) clearInterval(timer);
  if (tabInactive.value) { timer = null; return; }
  const sp = settings.value.speed;
  if (sp === 0) { timer = null; return; }
  // 進行中に予約された後処理（マイクロタスク）も進行として扱うため、フラグはマイクロタスクで戻す
  timer = setInterval(() => { if (startPicker.value || timeHold.value > 0) return; stepping = true; try { game.step(); } finally { queueMicrotask(() => { stepping = false; }); } }, BASE_INTERVAL / sp);
}

/** 「翌月まで進める」の実行中か（進めた割合 0〜1。null は実行していない） */
export const skipProgress = signal<number | null>(null);
let skipCancel = false;
/** v33：早送りの行き先（翌月・次の節目・次の誕生日）。人生モードでは画面に「何日進むか・次の予定」を先に出す */
export type SkipKind = 'month' | 'milestone' | 'birthday';
export const skipLabel = signal<string>('');
export function skipTarget(kind: SkipKind, g: Game = game): { day: number; label: string } {
  const d = g.day;
  if (kind === 'month' || !g.life?.on) return { day: (Math.floor(d / DAYS_PER_MONTH) + 1) * DAYS_PER_MONTH, label: '翌月の1日' };
  if (kind === 'birthday') return { day: Math.min(g.life.nextBirthday(d), g.life.endDay()), label: `${g.life.age(d) + 1}歳の誕生日` };
  return g.life.nextMilestone(d);
}
/** 次の月の1日まで時間をまとめて進める（v26.3）。判断待ち・確認の画面・別のタブでの操作では止まる。もう一度呼ぶと中止 */
export function skipToNextMonth() { skipTo('month'); }
/**
 * 時間をまとめて進める（v33）。通常と同じ Game.step() を小分けに実行する（経済の計算を省かない・ティックを書き換えない）。
 * 判断待ち・確認の画面・別のタブ・枠の切り替え・人生の完結で止まる。人生モードの誕生日は設定で止められる。もう一度呼ぶと中止
 */
export function skipTo(kind: SkipKind) {
  if (skipProgress.value !== null) { skipCancel = true; return; }
  if (tabInactive.value || startPicker.value || game.frozen()) return;
  const g = game;
  const startTick = g.s.tick;
  const tg = skipTarget(kind, g);
  const target = tg.day * TICKS_PER_DAY;
  if (target <= startTick) return;
  const stopBday = kind !== 'birthday' && !!g.s.lt?.stopBirthday && g.life?.on;
  const bday = stopBday ? g.life.nextBirthday() * TICKS_PER_DAY : Infinity;
  const end = Math.min(target, bday);
  skipCancel = false;
  skipProgress.value = 0;
  skipLabel.value = tg.label;
  const finish = () => { skipProgress.value = null; skipCancel = false; skipLabel.value = ''; bump(); };
  const chunk = () => {
    if (game !== g || skipCancel || tabInactive.value || timeHold.value > 0 || startPicker.value) { finish(); return; }
    const t0 = performance.now();
    stepping = true;
    try {
      while (g.s.tick < end && performance.now() - t0 < 30) {
        const before = g.s.tick;
        g.step();
        if (g.s.tick === before) { skipCancel = true; break; } // 判断待ち・完結で止まった
        // 人生の重大な判断（資金不足など）が出たら止める
        if (g.life?.on && g.s.lt?.ask.some((a) => a.sev === 'major')) { skipCancel = true; break; }
      }
    } finally { queueMicrotask(() => { stepping = false; }); }
    if (skipCancel || g.s.tick >= end) { finish(); return; }
    skipProgress.value = (g.s.tick - startTick) / Math.max(1, end - startTick);
    setTimeout(chunk, 0);
  };
  setTimeout(chunk, 0);
}

export function setSettings(patch: Partial<Settings>) {
  const prev = settings.value;
  settings.value = { ...prev, ...patch };
  saveSettings(settings.value);
  if (patch.speed !== undefined && patch.speed !== prev.speed) startLoop();
  sfx.setVolume(settings.value.muted ? 0 : settings.value.volume);
  applyMotionClass();
  if (patch.theme !== undefined) applyTheme();
  if (patch.pause !== undefined) refreshDecisions();
}

/** テーマ（ライト・ダーク・端末に合わせる）を画面に反映する */
let mqDark: MediaQueryList | null = null;
export const themeNow = signal<'light' | 'dark'>('light');
export function applyTheme() {
  const pref = settings.value.theme ?? 'light';
  try { mqDark ??= matchMedia('(prefers-color-scheme: dark)'); } catch { /* 古いブラウザ */ }
  const t = pref === 'auto' ? (mqDark?.matches ? 'dark' : 'light') : pref;
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#080c14' : '#f5f7fa');
  themeNow.value = t;
}

export function applyMotionClass() {
  const s = settings.value;
  document.documentElement.classList.toggle('reduce-motion', s.reduceMotion);
  document.documentElement.classList.toggle('low-power', !!s.lowPower);
  document.documentElement.classList.toggle('no-flash', s.noFlash);
}

export function toggleFavorite(id: string) {
  const f = settings.value.favorites;
  setSettings({ favorites: f.includes(id) ? f.filter((x) => x !== id) : [...f, id] });
}

// ===== 保存 =====
let saveTimer: ReturnType<typeof setInterval> | null = null;
// v24：時間を止めて何も操作していない間は、5秒ごとの自動保存を省く（保存は1回100〜200ms以上かかり、スマホでは電池と動作の重さに響く）。
// 画面の更新番号（rev：時間の進行・操作のたびに増える）が前回の保存から変わっていなければ保存しない。念のため60秒に1回は保存する
let savedRev = -1, savedAt = 0;
export async function saveNow() {
  if (tabInactive.value) return false;
  const r = rev.peek();
  if (r === savedRev && Date.now() - savedAt < 60_000) return true;
  const ok = await saveGame(game.s);
  if (ok) { savedRev = r; savedAt = Date.now(); saveFails = 0; }
  // v30.1.1：保存できない状態が続いたら知らせる（以前は何も出さずに失敗し続けていた）
  else if (++saveFails === 3) toast('ゲームを保存できていません', 'neg', '端末の空き容量が足りない可能性があります。設定の「テキストで書き出す」で控えを取ってください');
  return ok;
}
let saveFails = 0;

// ===== 複数タブ：同じセーブを同時に進めない =====
// 以前は2つのタブがそれぞれ時間を進めて5秒ごとに保存し、後から保存した方が他方の進行（売買・購入など）を上書きしていた。
// 新しく開いたタブが「開始」を知らせると、それまでのタブは直ちに保存して停止し、「このタブで続ける」を表示する。
export const tabInactive = signal(false);
const TAB_ID = Math.random().toString(36).slice(2, 10);
const HB_KEY = 'meridian.activeTab';
let chan: BroadcastChannel | null = null;
let hbTimer: ReturnType<typeof setInterval> | null = null;
function goInactive() {
  if (tabInactive.value) return;
  try { if (ready.value) saveLocalSync(game.s); } catch { /* noop */ }
  tabInactive.value = true;
  if (timer) clearInterval(timer);
  timer = null;
  if (saveTimer) clearInterval(saveTimer);
  saveTimer = null;
  if (hbTimer) clearInterval(hbTimer);
  hbTimer = null;
}
async function claimTab() {
  try { chan = new BroadcastChannel('meridian-tab'); } catch { return; }
  let acked = false;
  chan.onmessage = (ev) => {
    const m = ev.data as { type?: string; id?: string; to?: string } | null;
    if (m?.type === 'hello' && m.id !== TAB_ID) { goInactive(); chan?.postMessage({ type: 'ack', to: m.id }); }
    else if (m?.type === 'ack' && m.to === TAB_ID) acked = true;
  };
  let other = false;
  try { const hb = JSON.parse(localStorage.getItem(HB_KEY) ?? 'null'); other = !!hb && hb.id !== TAB_ID && Date.now() - hb.t < 4000; } catch { /* noop */ }
  chan.postMessage({ type: 'hello', id: TAB_ID });
  // ほかのタブが動いていれば、そのタブが保存し終えるのを待ってから読み込む
  if (other) { const t0 = Date.now(); while (!acked && Date.now() - t0 < 1500) await new Promise((r) => setTimeout(r, 40)); }
  const beat = () => { if (!tabInactive.value) try { localStorage.setItem(HB_KEY, JSON.stringify({ id: TAB_ID, t: Date.now() })); } catch { /* noop */ } };
  beat();
  hbTimer = setInterval(beat, 1500);
}

export async function boot() {
  sfx.setVolume(settings.value.muted ? 0 : settings.value.volume);
  applyMotionClass();
  applyTheme();
  try { mqDark?.addEventListener('change', () => { if (settings.value.theme === 'auto') applyTheme(); }); } catch { /* noop */ }
  await claimTab();
  const cloud = await connectCloud();
  setCloudStore(cloud);
  cloudReady.value = !!cloud;
  const res = await loadGame();
  if (res.state) {
    attach(new Game(res.state));
    if (res.recovered) toast('セーブデータの破損を検出したため、バックアップから復元しました', 'neg', res.error);
  } else {
    attach(new Game(newState('normal')));
    if (res.error) toast('セーブデータを読み込めなかったため、新しいゲームを開始しました', 'neg', res.error);
    // はじめて遊ぶとき：開始資金を選んでもらう（自動テストのブラウザでは、指定したときだけ表示する）
    else if (!navigator.webdriver || /[?&]startpick\b/.test(location.search)) startPicker.value = { slot: currentSlot(), first: true };
  }
  slotNow.value = currentSlot();
  ready.value = true;
  startLoop();
  // v24：自動保存は15秒ごと（以前は5秒ごと。1回の保存に圧縮込みで約0.3〜0.4秒かかり、スマホの動作と電池に響いていた）。
  // 画面を閉じる・切り替える瞬間は従来どおりすぐ保存する（flushSync）ので、失われるのは最大15秒の進行だけ
  saveTimer = setInterval(saveNow, 15_000);
  // 閉じる・切り替える瞬間は同期で書き込む（非同期の保存は完了しないことがあるため）
  const flushSync = () => { if (tabInactive.value) return; void saveGame(game.s, true); }; // saveGame は先に localStorage へ同期で書く
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSync(); });
  window.addEventListener('pagehide', flushSync);
  window.addEventListener('beforeunload', () => { if (!tabInactive.value) saveLocalSync(game.s); });
  // 画面ごとのスクロール位置：リンク・ボタンで進んだときは先頭から、「戻る」で戻ったときは前の位置に戻す
  document.addEventListener('click', (e) => { const a = (e.target as Element | null)?.closest?.('a[href^="#"]'); if (a) forward = true; }, true);
  window.addEventListener('hashchange', () => {
    scrollMemo.set(route.value, window.scrollY);
    const next = hashToPath(location.hash);
    route.value = next;
    backable.value = true;
    recordUse(featureOf(next));
    const y = forward ? 0 : scrollMemo.get(next) ?? 0;
    forward = false;
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
  });
}

const scrollMemo = new Map<string, number>();
let forward = false;
export function navigate(path: string) {
  const h = pathToHash(path);
  forward = location.hash.slice(1) !== h;
  try { if (location.hash.slice(1) !== h) location.hash = h; } catch { /* noop */ }
  route.value = path;
  recordUse(featureOf(path));
}

/** 新しいゲーム。mode を省くと、いま遊んでいる枠と同じモード（再スタートで黙って切り替えない） */
export async function newGame(difficulty: Difficulty, scenario?: string, startCash = game?.s.startCash ?? START_CASH, mode: GameMode = game?.mode ?? 'endless', goal: GoalId = 'free') {
  const st = newState(difficulty, undefined, scenario, startCash);
  // v34：人生モードは0歳から（本人の所持金0円・出生家庭は専用の乱数で抽選して保存。開始資金の選択はない）
  if (mode === 'lifetime') startBirthLifetime(st);
  attach(new Game(st));
  rankUp.value = null;
  bankrupt.value = false;
  await saveNow();
  const sc = scenario && scenario !== 'standard' ? SCENARIOS.find((x) => x.id === scenario)?.name : '';
  if (mode === 'lifetime') toast(`セーブ${currentSlot()}で人生モードの新しいゲームを開始しました（0歳から・難易度：${difficulty === 'easy' ? 'やさしい' : difficulty === 'hard' ? 'むずかしい' : 'ふつう'}）`, 'gold');
  else toast(`セーブ${currentSlot()}で無限モードの新しいゲームを開始しました（開始資金 ${START_OPTIONS.find((o) => o.cash === startCash)?.name ?? `${(startCash / 1e4).toLocaleString()}万円`}・難易度：${difficulty === 'easy' ? 'やさしい' : difficulty === 'hard' ? 'むずかしい' : 'ふつう'}${sc ? `・${sc}` : ''}）`, 'gold');
  navigate('/');
}

export async function resetSave() {
  await clearSave();
  await newGame(game.s.difficulty, undefined, game.s.startCash ?? START_CASH, game.mode);
}

// ===== セーブの3枠（v17） =====
/** いま遊んでいる枠 */
export const slotNow = signal(currentSlot());
/** 開始資金を選ぶ画面（はじめての起動・空の枠・新しく始めるとき） */
export const startPicker = signal<null | { slot: number; first?: boolean }>(null);
/** 別の枠のデータで遊ぶ（いまの進行を保存してから読み込む） */
export async function switchSlot(n: number): Promise<boolean> {
  if (n === currentSlot() || tabInactive.value) return false;
  const prev = currentSlot();
  await saveGame(game.s, true);
  setSlot(n);
  const res = await loadGame();
  // v33：空き枠だった。保存先を元の枠に戻してから開始の画面を出す（やめたときに、遊んでいるゲームと保存先がずれないように）
  if (!res.state) { setSlot(prev); startPicker.value = { slot: n }; return false; }
  attach(new Game(res.state));
  rankUp.value = null; bankrupt.value = false;
  slotNow.value = n;
  toast(`セーブ${n}のデータで再開しました`, 'gold', res.recovered ? 'バックアップから復元しました' : undefined);
  navigate('/');
  return true;
}
/** 指定した枠で新しいゲームを始める（その枠の進行は上書きされる） */
export async function startInSlot(n: number, startCash: number, difficulty: Difficulty = 'normal', scenario?: string, mode: GameMode = 'endless', goal: GoalId = 'free') {
  if (tabInactive.value) return;
  if (n !== currentSlot()) { await saveGame(game.s, true); setSlot(n); }
  slotNow.value = n;
  startPicker.value = null;
  if (!settings.value.realNotice) setSettings({ realNotice: true });
  await newGame(difficulty, scenario, startCash, mode, goal);
}

/**
 * v33：完結した人生を、別の空き枠に写して無限モードで続ける（元の完結枠は残す）。
 * 写しは現金・資産・会社・注文・負債・世界の時刻・乱数をそのまま引き継ぎ、純資産が一致しないときは確定しない
 */
export async function carryToEndless(n: number): Promise<{ ok: boolean; error?: string }> {
  if (tabInactive.value || n === currentSlot()) return { ok: false, error: '別の空き枠を選んでください' };
  const infos = await slotInfosFn();
  if (infos[n - 1]) return { ok: false, error: `セーブ${n}は使われています。空き枠を選ぶか、枠の管理で空けてください（自動では上書きしません）` };
  const r = carryCopy(game);
  if (!r.ok || !r.state) return { ok: false, error: r.error };
  await saveGame(game.s, true);
  const prev = currentSlot();
  setSlot(n);
  const g2 = new Game(r.state);
  if (Math.abs(g2.totalAssets() - r.nw) > 1) { setSlot(prev); return { ok: false, error: '引継ぎ前後で純資産が一致しなかったため、写しを確定しませんでした' }; }
  attach(g2);
  slotNow.value = n;
  rankUp.value = null; bankrupt.value = false;
  await saveNow();
  toast(`セーブ${n}に写して、無限モードで続けます（元の人生の記録はセーブ${prev}に残っています）`, 'gold');
  navigate('/');
  return { ok: true };
}

export function exportSave(): string { return serialize(game.s); }

export async function importSave(text: string) {
  const st = deserialize(text);
  attach(new Game(st));
  await saveNow();
  toast('セーブデータを読み込みました', 'pos');
}

export const nextRank = () => RANKS[game.s.rankIndex + 1];
export { saveTimer, hasCloud };

// 動作確認用（URLに ?debug を付けた時のみ）
if (typeof location !== 'undefined' && location.search.includes('debug')) { Object.defineProperty(window, '__game', { get: () => game }); Object.defineProperty(window, '__rev', { get: () => rev.value }); Object.defineProperty(window, '__ready', { get: () => ready.value }); Object.defineProperty(window, '__toast', { value: toast }); }

/** 人生モードの段階（変わったときだけ画面の切り替えに知らせる）：none・kid（0〜17歳）・main・done（80歳で完結） */
export const lifePhase = computed(() => { rev.value; const l = game?.life; return !l?.on ? 'none' : l.isChild() ? 'kid' : game.s.lt?.done ? 'done' : 'main'; });
