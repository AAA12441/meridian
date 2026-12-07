// v22：触覚フィードバック。Android などは Vibration API、iPhone の Safari（iOS 18 以降）は
// 「スイッチ型のチェックボックスを押したときの触覚」を使う（ユーザーの操作の中で呼んだときだけ効く）。
// 対応していない端末では何もしない。設定の「触覚フィードバック」でオフにできる。
import { settings } from './store';

export type Haptic = 'tap' | 'chip' | 'stop' | 'win' | 'big' | 'error';
const PATTERN: Record<Haptic, number | number[]> = { tap: 8, chip: 12, stop: 10, win: [18, 40, 18], big: [30, 50, 30, 50, 60], error: [40, 30, 40] };
let sw: HTMLLabelElement | null = null;
let last = 0;

function iosSwitch(): HTMLLabelElement | null {
  if (sw) return sw;
  try {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.appendChild(input);
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
    document.body.appendChild(label);
    sw = label;
  } catch { sw = null; }
  return sw;
}

export function haptic(kind: Haptic) {
  if (settings.value.haptics === false) return;
  const now = performance.now();
  if (now - last < 35) return; // 連続しすぎない
  last = now;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') { navigator.vibrate(PATTERN[kind]); return; }
    // iPhone：スイッチを押したときの軽い触覚（当たりでは2回）
    const l = iosSwitch();
    if (!l) return;
    l.click();
    if (kind === 'win' || kind === 'big') window.setTimeout(() => l.click(), 90);
  } catch { /* 対応していない */ }
}
