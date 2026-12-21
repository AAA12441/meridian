// 画面スタイル（v43）：シンプル表示／スタンダード表示。
// ・セーブ枠ごとに game.s.ui.style に保存する（項目がない旧セーブはスタンダード）。ゲームの計算・お金・乱数には関わらない
// ・画面全体の切り替え（ホーム・ナビ・各画面の初期表示）で、「表示の詳しさ」（uiPrefs.mode：機能一覧の説明の量・端末ごと）とは別
// ・ページの読み込みし直し・ゲームの再起動なしで切り替わる（signal と <html data-disp> を変えるだけ）
import { signal } from '@preact/signals';
import type { DisplayStyle, GameState, UiState } from '../engine/types';

export type { DisplayStyle };

/** いまの画面スタイル（store の attach と setDisplayStyle だけが書く） */
export const dispStyle = signal<DisplayStyle>('standard');

/** セーブの値から画面スタイル（無い・不正ならスタンダード） */
export const styleOf = (s: Pick<GameState, 'ui'> | null | undefined): DisplayStyle => (s?.ui?.style === 'simple' ? 'simple' : 'standard');

/** シンプル表示か（描画中に呼ぶと、切り替えたときに描き直される） */
export const isSimple = () => dispStyle.value === 'simple';

/** <html data-disp="simple|standard">：CSS はこの属性で絞り込む（スタンダード表示には影響しない） */
export function applyDisp(st: DisplayStyle = dispStyle.value) {
  try { document.documentElement.dataset.disp = st; } catch { /* 画面がない環境（試験）では何もしない */ }
}

/** セーブの状態から読み込む（ゲームを読み込んだ・始めたとき） */
export function syncDisp(s: Pick<GameState, 'ui'>) {
  dispStyle.value = styleOf(s);
  applyDisp();
}

/** 画面スタイルを変える（ゲームの状態は ui 以外に触れない）。変えたら true */
export function writeStyle(s: GameState, st: DisplayStyle): boolean {
  const cur = styleOf(s);
  const ui: UiState = { ...(s.ui ?? {}), style: st };
  s.ui = ui;
  dispStyle.value = st;
  applyDisp();
  return cur !== st;
}

// ---------------------------------------------------------------- 最初にやってみよう

export type StarterKey = 'search' | 'chart' | 'buy' | 'assets' | 'time';
/** 画面を開いたことを記録する（シンプル表示で「最初にやってみよう」を出しているときだけ。お金・進行には関わらない） */
export function markTried(s: GameState, path: string) {
  const ui = s.ui;
  if (!ui || ui.style !== 'simple' || ui.starterOff) return;
  const k = path.startsWith('/stocks/search') || path.startsWith('/stocks/fav') ? 'search'
    : path.startsWith('/stock/') || path.startsWith('/lstock/') ? 'chart'
    : path === '/portfolio' || path === '/hub/assets' ? 'assets' : null;
  if (!k) return;
  const t = ui.tried ?? [];
  if (!t.includes(k)) ui.tried = [...t, k];
}
