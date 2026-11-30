// ゲームと音響の接続：画面遷移→BGM・環境音、ゲームイベント→効果音、操作→UI音、表示状態→再生制御。
import { effect } from '@preact/signals';
import { audio } from './engine';
import { music } from './music';
import { ambience, type Scene } from './ambience';
import { play, preload } from './sounds';
import { voice } from './voice';
import { audioSettings } from './settings';
import { THEME_MAP } from '../casino/slots';
import { marketIndex } from '../engine/market';
import type { GameEvent } from '../engine/game';
import { game, route, toasts, settings } from '../ui/store';
import { sfx, setEventHandler } from '../ui/sfx';

/** 画面 → BGM のプール・環境音の場面。undefined は「変えない」 */
export function screenOf(path: string): { pool: string | null; scene: Scene } | undefined {
  const p = path.split('/').filter(Boolean);
  const a = p[0] ?? '';
  if (path === '/settings') return undefined;
  if (path === '/') return { pool: 'dashboard', scene: null };
  if (['market', 'stock', 'sectors', 'bonds', 'news', 'calendar'].includes(a)) return { pool: 'market', scene: 'office' };
  if (a === 'portfolio' || a === 'history') return { pool: 'portfolio', scene: null };
  if (a === 'conv') {
    if (p[1] === 'stores' || p[1] === 'analytics') return { pool: 'convHq', scene: 'office' };
    const slot = game.s.tick % 8;
    return { pool: slot <= 1 || slot === 7 ? 'convNight' : 'conv', scene: 'store' };
  }
  if (a === 'estate') return { pool: 'estate', scene: null };
  if (a === 'casino') {
    if (!p[1]) return { pool: 'casino', scene: 'casino' };
    if (p[1] === 'roulette') return { pool: 'roulette', scene: 'casino' };
    if (p[1] === 'slots') { const t = THEME_MAP[p[2] ?? ''] ?? THEME_MAP[Object.keys(THEME_MAP)[0]]; return { pool: `slot:${t?.sound ?? 'bell'}`, scene: 'casino' }; }
    return { pool: 'table', scene: 'casino' };
  }
  if (a === 'lottery') return { pool: 'lottery', scene: 'lottery' };
  if (a === 'racing') return p[1] === 'watch' ? { pool: null, scene: 'raceWatch' } : { pool: 'racing', scene: 'race' };
  if (a === 'achievements') return { pool: 'achievements', scene: null };
  if (a === 'world') return { pool: 'world', scene: 'office' };
  if (a === 'career') return { pool: 'career', scene: null };
  if (a === 'learn') return { pool: 'study', scene: null };
  return { pool: 'dashboard', scene: null };
}

export const titleActive = { value: false };

function applyScreen() {
  if (titleActive.value) return;
  const sc = screenOf(route.value);
  if (!sc) return;
  music.setPool(sc.pool);
  ambience.set(sc.scene);
}

// ===== 相場の状態（BGM の強さ・急騰急落の知らせ） =====
let dayOpenIdx = 0, dayKey = -1, flagged = 0;
function marketState() {
  const s = game.s;
  const idx = marketIndex(s);
  const day = Math.floor(s.tick / 8);
  if (day !== dayKey) { dayKey = day; dayOpenIdx = idx; flagged = 0; }
  const chg = dayOpenIdx ? idx / dayOpenIdx - 1 : 0;
  return { chg, day, slot: s.tick % 8 };
}

/** 表示中の店舗から、混雑・時間帯・天気を求める */
function storeParams() {
  const s = game.s;
  const slot = s.tick % 8;
  const PROFILE = [0.12, 0.06, 0.45, 0.75, 1, 0.8, 0.95, 0.55];
  const night = slot <= 1 ? 1 : slot === 7 ? 0.6 : slot === 2 ? 0.3 : 0;
  const w = s.conv?.weather;
  const rain = w === 'rain' ? 0.8 : w === 'typhoon' ? 1 : w === 'snow' ? 0.3 : 0;
  const st = s.conv?.stores?.find((x: any) => x.open !== false) as any;
  const cust = st ? (st.history?.[st.history.length - 1]?.cust ?? st.today?.cust ?? 600) : 400;
  const size = Math.max(0.3, Math.min(1.2, cust / 900));
  return { crowd: Math.min(1, PROFILE[slot] * size * (rain ? 0.8 : 1)), night, rain };
}

function onTick() {
  const r = route.value;
  const sc = screenOf(r);
  if (!sc) return;
  if (sc.pool === 'market') {
    const m = marketState();
    music.setIntensity(0.3 + Math.min(0.7, Math.abs(m.chg) / 0.025));
    // 急騰・急落：その日のうちに市場全体が ±2% を超えたとき1回だけ
    if (m.chg >= 0.02 && !(flagged & 1)) { flagged |= 1; play('st.surge'); }
    if (m.chg <= -0.02 && !(flagged & 2)) { flagged |= 2; play('st.plunge'); }
    // 週の取引開始（月曜の朝）と終了（金曜の引け）
    const wd = m.day % 7;
    if (m.slot === 0 && wd === 0 && settings.value.speed <= 2) play('st.open');
    if (m.slot === 7 && wd === 4 && settings.value.speed <= 2) play('st.close');
  } else if (sc.scene === 'store') {
    const p = storeParams();
    ambience.param('crowd', p.crowd); ambience.param('night', p.night); ambience.param('rain', p.rain);
    music.setIntensity(0.25 + p.crowd * 0.75);
    // 時間帯で曲調を切り替え（深夜は落ち着いた曲）
    if (sc.pool !== music.pool) music.setPool(sc.pool);
  } else {
    music.setIntensity(0.65);
  }
}

// ===== ゲームイベント =====
function onGameEvent(e: GameEvent) {
  switch (e.type) {
    case 'tick': onTick(); break;
    case 'trade':
      play(e.orderType === 'limit' ? 'st.limit_fill' : e.orderType === 'stop' ? 'st.stop_fill' : e.side === 'buy' ? 'st.buy' : 'st.sell');
      break;
    case 'dividend': play('st.dividend'); break;
    case 'rank': play('nt.rank'); break;
    case 'achievement': play('nt.achieve'); break;
    case 'news': {
      const onMarket = screenOf(route.value)?.pool === 'market' || screenOf(route.value)?.pool === 'world';
      // 世界経済ニュースは種類ごとの音。大量に届いても通知音は2.5秒に1回まで
      if (!audio.cooldown('wx-news', 2500)) break;
      if (e.cat === 'crisis') play('nt.crisis');
      else if (e.cat === 'policy') play('nt.cb');
      else if (e.cat === 'tech' && e.importance >= 2) play('nt.tech');
      else if (e.cat === 'govt') play('nt.govt');
      else if (/新規上場/.test(e.title)) play('nt.ipo');
      else if (/決算/.test(e.title) && onMarket) play('st.earnings');
      else if (e.importance >= 3) play('nt.news_flash');
      else if (onMarket) play('nt.news');
      break;
    }
    case 'delist': play('nt.bad'); break;
    // 投資信託・積立：控えめな音。積立・分配は同じ日にまとめて届くので1.5秒に1回まで
    // 仕事・キャリア・学習：給与・スキル上昇は日次でまとめて届くことがあるので間隔をあける
    case 'career':
      if (e.kind === 'level' && !audio.cooldown('cr-level', 2500)) break;
      if (e.kind === 'pay' && !audio.cooldown('cr-pay', 2000)) break;
      play(`cr.${e.kind}`);
      break;
    case 'fund':
      if (e.kind === 'buy') play('st.buy');
      else if (e.kind === 'sell') play('st.sell');
      else if (e.kind === 'plan') play('ui.save');
      else if (e.kind === 'goal') play('nt.achieve');
      else if (audio.cooldown(`fund-${e.kind}`, 1500)) play(e.kind === 'dist' ? 'st.dividend' : 'st.order');
      break;
  }
}

// ===== トースト（通知）=====
let lastToast = 0, lastToastAt = 0;
let rentTimer: ReturnType<typeof setTimeout> | null = null, rentCount = 0;
function onToasts() {
  const list = toasts.value;
  const fresh = list.filter((t) => t.id > lastToast);
  if (!fresh.length) return;
  lastToast = Math.max(...list.map((t) => t.id));
  lastToastAt = performance.now();
  setTimeout(() => {
    // 同じ操作で専用の効果音が鳴っていれば、通知音は重ねない
    if (performance.now() - audio.lastSpecific < 300) return;
    const t = fresh[fresh.length - 1];
    if (/家賃|賃料/.test(t.text)) {
      // 家賃の入金は1.5秒ぶんまとめて1回だけ鳴らす
      rentCount += fresh.length;
      if (!rentTimer) rentTimer = setTimeout(() => { rentTimer = null; play('es.rent', { gain: Math.min(1, 0.7 + rentCount * 0.05) }); rentCount = 0; }, 400);
      return;
    }
    play(t.tone === 'pos' ? 'nt.good' : t.tone === 'neg' ? 'nt.bad' : t.tone === 'gold' ? 'nt.gold' : 'nt.info');
  }, 0);
}

// ===== 操作音（ボタン・タブ・トグル）=====
function onClick(e: MouseEvent) {
  const el = (e.target as Element | null)?.closest?.('button, a[href], [role=tab], [role=switch], input[type=checkbox], input[type=radio], select, summary, .pick, .chip-btn');
  if (!el || el.closest('[data-sfx="none"]')) return;
  const stamp = audio.lastSpecific;
  setTimeout(() => {
    if (audio.lastSpecific !== stamp) return; // 画面側で専用の音を鳴らした
    if (performance.now() - lastToastAt < 60) return; // 通知音を優先
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
    const custom = el.getAttribute('data-sfx');
    if (custom) { play(custom); return; }
    const href = el.getAttribute('href');
    if (href && href.startsWith('#')) return; // 画面遷移の音は遷移側で鳴らす
    const role = el.getAttribute('role');
    if (role === 'switch' || (el as HTMLInputElement).type === 'checkbox') { play((el as HTMLInputElement).checked ? 'ui.toggle_on' : 'ui.toggle_off'); return; }
    if (role === 'tab' || el.closest('[role=tablist], .tabs, .seg, .segmented')) { play('ui.tab'); return; }
    const exp = el.getAttribute('aria-expanded');
    if (exp !== null) { play(exp === 'true' ? 'ui.menu_open' : 'ui.menu_close'); return; }
    const label = (el.getAttribute('aria-label') ?? '') + ' ' + (el.textContent ?? '').trim().slice(0, 12);
    if (/閉じる|キャンセル|やめる|戻る/.test(label)) { play('ui.cancel'); return; }
    if (el.classList.contains('gold') || el.classList.contains('primary')) { play('ui.confirm'); return; }
    play('ui.click');
  }, 0);
}

let started = false;
let prevRoute = '';
export function startAudio() {
  if (started || typeof window === 'undefined') return;
  started = true;
  // 自動テスト・不具合調査用の窓口（ゲーム進行には影響しない）
  void import('./debug').then((m) => { (window as any).__mrdAudio = m.debugApi; });
  setEventHandler(onGameEvent);

  // 自動再生制限の解除：最初の操作で AudioContext を開く。以後も止まっていれば操作のたびに再開を試みる（iOS の中断対策）
  const kick = () => {
    if (audio.running) return;
    audio.unlock();
  };
  window.addEventListener('pointerdown', kick, { capture: true, passive: true });
  window.addEventListener('keydown', kick, { capture: true });
  window.addEventListener('touchend', kick, { capture: true, passive: true });
  document.addEventListener('click', onClick, true);

  let preloaded = false;
  audio.onState(() => {
    if (audio.running) {
      if (!preloaded) { preloaded = true; preload(); }
      music.resume();
      ambience.refresh();
    }
  });

  // 画面の表示状態（別タブ・ロック画面・アプリ切替）
  const vis = () => {
    const hidden = document.visibilityState === 'hidden';
    audio.setHidden(hidden);
    if (hidden && !audioSettings.value.background) voice.stop();
    if (!hidden) setTimeout(() => { music.resume(); ambience.refresh(); }, 300);
  };
  document.addEventListener('visibilitychange', vis);
  window.addEventListener('pagehide', () => audio.setHidden(true));
  window.addEventListener('pageshow', () => audio.setHidden(document.visibilityState === 'hidden'));

  // 設定の変更を反映
  effect(() => {
    const s = audioSettings.value;
    audio.apply();
    if (!s.commentary || s.muteAll) voice.stop();
    setTimeout(() => { music.resume(); ambience.refresh(); }, 0);
  });

  // 画面遷移
  effect(() => {
    const r = route.value;
    if (prevRoute && r !== prevRoute) play('ui.page');
    prevRoute = r;
    if (!r.startsWith('/casino/slots')) sfx.theme = 'bell';
    if (!r.startsWith('/racing/watch')) voice.stop();
    applyScreen();
  });

  effect(() => { toasts.value; onToasts(); });
}

/** タイトル画面の開始・終了 */
export function setTitle(on: boolean) {
  titleActive.value = on;
  if (on) { music.setPool('title'); ambience.set(null); }
  else applyScreen();
}
