// v22：カジノの連続プレイ時間（実時間）。カジノの画面にいる間を数え、5分以上離れたら数え直す。
// 決めた上限（自己制限の「連続プレイ時間」）に達したら game.casinoSessionOver を立てる（賭けを受け付けない）。
// あわせて game.inCasino（カジノで過ごしたゲーム内時間を数える）を更新する。
import { signal } from '@preact/signals';
import { game, route } from './store';
import { ensureCPlay } from '../engine/casinoPlay';

const BREAK_MS = 5 * 60_000;
let start = 0;
let lastIn = 0;
/** いまの連続プレイ時間（分） */
export const casinoSessionMin = signal(0);
const inCasinoRoute = (r: string) => r === '/casino' || r.startsWith('/casino/');

export function tickCasinoSession(now = Date.now()) {
  const here = inCasinoRoute(route.value);
  game.inCasino = here;
  if (here) {
    if (!start || now - lastIn > BREAK_MS) start = now;
    lastIn = now;
  } else if (start && now - lastIn > BREAK_MS) start = 0;
  const min = start ? Math.floor((now - start) / 60_000) : 0;
  casinoSessionMin.value = min;
  const lim = ensureCPlay(game.s).limit.sessionMin;
  game.casinoSessionOver = lim > 0 && !!start && min >= lim;
}

/** App から1回だけ呼ぶ。戻り値で止める */
export function startCasinoSession(): () => void {
  tickCasinoSession();
  const id = window.setInterval(() => tickCasinoSession(), 5_000);
  const unsub = route.subscribe(() => tickCasinoSession());
  return () => { window.clearInterval(id); unsub(); };
}
