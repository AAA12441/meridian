// 画面の使い方の設定（v28）：お気に入りの機能・最近使った機能・よく使う機能・表示の詳しさ・最近の検索。
// ゲームのセーブ（進行）とは別に、端末に保存する（設定 kabu-casino:settings と同じ扱い。セーブ枠を切り替えても変わらない）。
// 時間の進行には関わらない。画面を移るたびに1回だけ書き込む。
import { signal } from '@preact/signals';

export type UiMode = 'basic' | 'detail';
export interface UiPrefs {
  /** お気に入りの機能（path・並び順のまま表示） */
  favs: string[];
  /** 最近使った機能（新しい順・最大10） */
  recent: string[];
  /** 機能ごとの利用回数（よく使う機能の提案。古い利用は少しずつ軽くする） */
  use: Record<string, number>;
  /** basic＝初心者向け（説明つき・専門的な機能は折りたたむ） detail＝詳細表示（すべて表示・説明を省く） */
  mode: UiMode;
  /** 最近の検索（最大6） */
  searches: string[];
  /** 提案を閉じた機能（よく使う機能の「お気に入りに追加」の提案を出さない） */
  dismissed?: string[];
  /** v41.1：PCの左のメニュー（full＝広げる、rail＝アイコンだけの細い帯） */
  side?: 'full' | 'rail';
}

const KEY = 'kabu-casino:ui';
const DEFAULT: UiPrefs = { favs: ['/stocks/search', '/portfolio', '/bank', '/funds/plans', '/firm', '/career', '/advisor', '/news'], recent: [], use: {}, mode: 'basic', searches: [] };

function load(): UiPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<UiPrefs>;
      return {
        favs: Array.isArray(p.favs) ? p.favs.filter((x) => typeof x === 'string') : DEFAULT.favs,
        recent: Array.isArray(p.recent) ? p.recent.filter((x) => typeof x === 'string').slice(0, 10) : [],
        use: p.use && typeof p.use === 'object' ? p.use : {},
        mode: p.mode === 'detail' ? 'detail' : 'basic',
        searches: Array.isArray(p.searches) ? p.searches.filter((x) => typeof x === 'string').slice(0, 6) : [],
        dismissed: Array.isArray(p.dismissed) ? p.dismissed : [],
        side: p.side === 'rail' ? 'rail' : 'full',
      };
    }
  } catch { /* 壊れた設定は初期値で続ける */ }
  return { ...DEFAULT, favs: [...DEFAULT.favs] };
}

export const uiPrefs = signal<UiPrefs>(load());
function save(p: UiPrefs) {
  uiPrefs.value = p;
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* 容量不足などは無視（表示の設定だけ） */ }
}
export function setUi(patch: Partial<UiPrefs>) { save({ ...uiPrefs.value, ...patch }); }

export const isFav = (path: string) => uiPrefs.value.favs.includes(path);
export function toggleFav(path: string): boolean {
  const f = uiPrefs.value.favs;
  const on = !f.includes(path);
  save({ ...uiPrefs.value, favs: on ? [...f, path] : f.filter((x) => x !== path) });
  return on;
}
export function moveFav(path: string, d: -1 | 1) {
  const f = [...uiPrefs.value.favs];
  const i = f.indexOf(path), j = i + d;
  if (i < 0 || j < 0 || j >= f.length) return;
  [f[i], f[j]] = [f[j], f[i]];
  save({ ...uiPrefs.value, favs: f });
}
/** 取り消し用：お気に入りを元の位置に戻す */
export function restoreFav(path: string, index: number) {
  const f = uiPrefs.value.favs.filter((x) => x !== path);
  f.splice(Math.max(0, Math.min(index, f.length)), 0, path);
  save({ ...uiPrefs.value, favs: f });
}

/** 機能を使った記録（同じ機能の中の移動は数えない） */
let lastFeature = '';
export function recordUse(feature: string | null) {
  if (!feature || feature === '/' || feature === lastFeature) return;
  lastFeature = feature;
  const p = uiPrefs.value;
  const use: Record<string, number> = {};
  // 古い利用を少しずつ軽くして、最近よく使う機能が上に来るようにする
  for (const [k, v] of Object.entries(p.use)) { const w = v * 0.97; if (w >= 0.05) use[k] = Math.round(w * 100) / 100; }
  use[feature] = (use[feature] ?? 0) + 1;
  save({ ...p, use, recent: [feature, ...p.recent.filter((x) => x !== feature)].slice(0, 10) });
}

/** よく使う機能（利用回数の多い順） */
export function frequent(n = 8): string[] {
  return Object.entries(uiPrefs.value.use).filter(([, v]) => v >= 1.5).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
}
/** お気に入りへの追加を提案する機能（よく使うのにお気に入りにない） */
export function favSuggestions(n = 3): string[] {
  const p = uiPrefs.value;
  return frequent(12).filter((x) => !p.favs.includes(x) && !(p.dismissed ?? []).includes(x) && (p.use[x] ?? 0) >= 3).slice(0, n);
}
export function dismissSuggestion(path: string) { const p = uiPrefs.value; save({ ...p, dismissed: [...(p.dismissed ?? []), path] }); }
export function rememberSearch(q: string) {
  const t = q.trim(); if (!t) return;
  const p = uiPrefs.value;
  save({ ...p, searches: [t, ...p.searches.filter((x) => x !== t)].slice(0, 6) });
}
export function resetUiPrefs() { save({ ...DEFAULT, favs: [...DEFAULT.favs] }); }
