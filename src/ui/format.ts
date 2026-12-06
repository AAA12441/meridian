/** 金額の表示を統一（v15）：12,500円／125万円／1.25億円／1.25兆円。正確な額は yen、概略は shortYen */
export const yen = (v: number, frac = 0) =>
  `${v < 0 ? '-' : ''}${Math.abs(v).toLocaleString('ja-JP', { maximumFractionDigits: frac, minimumFractionDigits: frac })}円`;

export const signedYen = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : '±'}${Math.round(Math.abs(v)).toLocaleString('ja-JP')}円`;

/** 株価表示：1000円未満は小数1桁 */
export const px = (v: number) => v.toLocaleString('ja-JP', { minimumFractionDigits: v < 1000 ? 1 : 0, maximumFractionDigits: v < 1000 ? 1 : 0 });

export const pct = (v: number, d = 2) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(d)}%`;
export const pctPlain = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

/** 大きな金額を万・億・兆で短縮 */
export function short(v: number): string {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e12) return `${s}${(a / 1e12).toFixed(a >= 1e13 ? 1 : 2)}兆`;
  if (a >= 1e8) return `${s}${(a / 1e8).toFixed(a >= 1e10 ? 0 : a >= 1e9 ? 1 : 2)}億`;
  if (a >= 1e4) return `${s}${(a / 1e4).toFixed(a >= 1e6 ? 0 : 1)}万`;
  return `${s}${Math.round(a).toLocaleString('ja-JP')}`;
}
export const shortYen = (v: number) => `${v < 0 ? '-' : ''}${short(Math.abs(v))}円`;
/** 桁が多すぎて枠に入らないときだけ「兆・億」表記にする（狭い画面の大きな数字用） */
export const fitYen = (v: number, limit: number) => (Math.abs(v) >= limit ? shortYen(v) : yen(v));

export const cls = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
export const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : 'flat');
export const qty = (v: number) => v.toLocaleString('ja-JP');
/** ゲーム内の暦：1年＝240営業日＝12か月（1か月20営業日）。年度は4月始まり（季節と一致） */
export const WEEKDAY_JA = ['月', '火', '水', '木', '金', '土', '日'];
export function gameDate(day: number) {
  const d = Math.max(0, day);
  const year = Math.floor(d / 240) + 1;
  const mi = Math.floor((d % 240) / 20);          // 0=4月 … 11=3月
  const month = ((mi + 3) % 12) + 1;
  const dom = (d % 20) + 1;
  const wd = WEEKDAY_JA[((d % 7) + 7) % 7];
  const elapsedM = Math.floor(d / 20);
  return { year, month, dom, wd, ey: Math.floor(elapsedM / 12), em: elapsedM % 12, ed: d % 20 };
}
export const dayLabel = (day: number) => { const g = gameDate(day); return `${g.year}年目 ${g.month}月${g.dom}日`; };
export const elapsedLabel = (day: number) => { const g = gameDate(day); return g.ey ? `${g.ey}年${g.em}か月` : g.em ? `${g.em}か月${g.ed}日` : `${g.ed}日`; };
