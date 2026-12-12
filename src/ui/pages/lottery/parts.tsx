// 宝くじ画面の共通部品（券・絵柄・ボール・数字ドラム）
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { LOTTERY_MAP, TICK_CLOCK, DRAW_TICK, CLOSE_TICK, fmtGroup, fmtNumber, type LotteryDef, type LotteryId } from '../../../engine/lottery';
import { dayLabel, gameDate } from '../../format';
import { game, hrefOf, settings } from '../../store';
import { cls } from '../../format';
import { art } from '../../casinoArt';

/** 金額を「7億円」「1億5,000万円」「3,000円」の形で */
export function jpYen(v: number): string {
  v = Math.round(v);
  if (v >= 1e8) {
    const oku = Math.floor(v / 1e8), man = Math.floor((v % 1e8) / 1e4);
    return `${oku.toLocaleString()}億${man ? `${man.toLocaleString()}万` : ''}円`;
  }
  if (v >= 1e4 && v % 1e4 === 0) return `${(v / 1e4).toLocaleString()}万円`;
  if (v >= 1e5) { const man = Math.floor(v / 1e4), rest = v % 1e4; return `${man.toLocaleString()}万${rest.toLocaleString()}円`; }
  return `${v.toLocaleString()}円`;
}
/** 確率を「1/1,000万」の形で */
export function odds(p: number): string {
  if (!(p > 0)) return '—';
  const x = 1 / p;
  if (x < 10) return `1/${x.toFixed(1)}`;
  if (x >= 1e8) return `1/${(x / 1e8).toLocaleString(undefined, { maximumFractionDigits: 2 })}億`;
  if (x >= 1e5) return `1/${Math.round(x / 1e4).toLocaleString()}万`;
  return `1/${Math.round(x).toLocaleString()}`;
}
export const pct1 = (r: number) => `${(r * 100).toFixed(1)}%`;
export const dayTime = (tick: number) => `${dayLabel(Math.floor(tick / 8))} ${TICK_CLOCK[((tick % 8) + 8) % 8]}`;
export const drawWhen = (day: number) => `${dayLabel(day)} ${TICK_CLOCK[DRAW_TICK]}`;
/** 短い日付（カード用） */
export const shortWhen = (day: number, tick = DRAW_TICK) => { const g = gameDate(day); return `${g.month}/${g.dom}（${g.wd}）${TICK_CLOCK[tick]}`; };
export const closeWhen = (day: number) => `${dayLabel(day)} ${TICK_CLOCK[CLOSE_TICK]}`;
/** 残り時間（ゲーム内） */
export function untilLabel(tick: number): string {
  const d = tick - game.s.tick;
  if (d <= 0) return 'まもなく';
  const days = Math.floor(d / 8);
  return days >= 1 ? `あと${days}日` : `あと約${Math.max(1, Math.round(d * 1.5))}時間`;
}
export const motion = () => { const s = settings.value; return s.skipAnimations ? 'skip' : s.reduceMotion ? 'reduce' : 'full'; };

// ===== 宝くじ券 =====
export function TicketArt({ d, n, day, group, number, note, highlight, small }: {
  d: LotteryDef; n: number; day: number; group?: string; number?: string; note?: string;
  /** 一致を強調する番号の桁（右から何桁）。組も強調する場合は group=true */
  highlight?: { digits: number; group: boolean; tier: string } | null;
  small?: boolean;
}) {
  const num = number ?? '------';
  const hl = highlight?.digits ?? 0;
  const id = `g${d.id}${n}`;
  return (
    <svg class={`lt-ticket-svg${small ? ' small' : ''}`} viewBox="0 0 320 150" role="img" aria-label={`${d.name} 第${n + 1}回 ${group ?? ''} ${num}番`}>
      <defs>
        <pattern id={`${id}-w`} width="24" height="10" patternUnits="userSpaceOnUse">
          <path d="M0 5 Q6 0 12 5 T24 5" fill="none" stroke={d.accent} stroke-opacity="0.16" stroke-width="1" />
        </pattern>
        <linearGradient id={`${id}-b`} x1="0" x2="1">
          <stop offset="0" stop-color={d.accent} />
          <stop offset="1" stop-color={d.accent} stop-opacity="0.75" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="318" height="148" rx="10" fill={d.color} stroke={d.accent} stroke-width="2" />
      <rect x="1" y="1" width="318" height="148" rx="10" fill={`url(#${id}-w)`} />
      {/* 左の半券（ミシン目） */}
      <rect x="1" y="1" width="58" height="148" rx="10" fill={`url(#${id}-b)`} />
      <rect x="40" y="1" width="19" height="148" fill={`url(#${id}-b)`} />
      {Array.from({ length: 14 }, (_, i) => <circle cx="60" cy={8 + i * 10.4} r="2.2" fill="#fff" />)}
      <g transform="translate(30 75) rotate(-90)">
        <text text-anchor="middle" y="5" font-family="var(--lt-display)" font-size="15" fill="#fff" letter-spacing="2">{d.type}</text>
      </g>
      {/* 紋章 */}
      <g transform="translate(290 30)" opacity={highlight ? 0 : 1}>
        <circle r="17" fill="none" stroke={d.accent} stroke-width="1.6" />
        <circle r="12.5" fill={d.accent} fill-opacity="0.12" />
        <path d="M0 -9 L2.6 -2.6 L9 -2.6 L3.8 1.4 L5.6 8 L0 4.2 L-5.6 8 L-3.8 1.4 L-9 -2.6 L-2.6 -2.6 Z" fill={d.accent} />
      </g>
      <text x="74" y="30" font-family="var(--lt-display)" font-size="17" fill="#2a1d0e">{d.name}</text>
      <text x="74" y="48" font-family="var(--lt-sans)" font-size="11" fill="#5b4a33">第{n + 1}回・抽選日 {dayLabel(day)}・{d.price}円</text>
      {group !== undefined && (
        <g>
          <rect x="72" y="62" width="84" height="40" rx="6" fill="#fff" fill-opacity="0.78" stroke={highlight?.group ? '#e0a400' : d.accent} stroke-opacity={highlight?.group ? 1 : 0.4} stroke-width={highlight?.group ? 3 : 1} />
          <text x="114" y="90" text-anchor="middle" font-family="var(--mono)" font-size="21" font-weight="700" fill="#2a1d0e">{group}</text>
        </g>
      )}
      <rect x="164" y="62" width="146" height="40" rx="6" fill="#fff" fill-opacity="0.78" stroke={d.accent} stroke-opacity="0.4" />
      {num.split('').map((ch, i) => {
        const fromRight = num.length - i;
        const on = hl >= fromRight;
        return (
          <g>
            {on && <rect x={171 + i * 22.5} y="66" width="21" height="32" rx="4" fill="#ffd54a" stroke="#c98a00" />}
            <text x={181.5 + i * 22.5} y="90" text-anchor="middle" font-family="var(--mono)" font-size="23" font-weight="700" fill="#2a1d0e">{ch}</text>
          </g>
        );
      })}
      <text x="114" y="118" text-anchor="middle" font-family="var(--lt-sans)" font-size="10" fill="#5b4a33">組</text>
      <text x="237" y="118" text-anchor="middle" font-family="var(--lt-sans)" font-size="10" fill="#5b4a33">番号</text>
      <text x="74" y="139" font-family="var(--lt-sans)" font-size="10" fill="#5b4a33">{note ?? 'MERIDIAN 宝くじ売り場・ゲーム内専用（換金不可）'}</text>
      {highlight && (
        <g transform="translate(268 28)">
          <rect x="-44" y="-14" width="88" height="24" rx="12" fill="#d2283c" />
          <text text-anchor="middle" y="2" font-family="var(--lt-display)" font-size="12" fill="#fff">{highlight.tier} 当選</text>
        </g>
      )}
    </svg>
  );
}

/** 券番号（組×100000＋番号）から券を描く */
export function CodeTicket({ id, n, day, code, tierName, highlight, small }: { id: LotteryId; n: number; day: number; code?: number; tierName?: string; highlight?: { digits: number; group: boolean } | null; small?: boolean }) {
  const d = LOTTERY_MAP[id];
  return (
    <TicketArt d={d} n={n} day={day} small={small}
      group={code !== undefined ? fmtGroup(d, Math.floor(code / 100000)).replace('組', '') : '--'}
      number={code !== undefined ? fmtNumber(code % 100000) : undefined}
      highlight={highlight && tierName ? { ...highlight, tier: tierName } : null} />
  );
}

// ===== スクラッチの絵柄 =====
const SYM_COLORS = ['#e0a400', '#2aa6d9', '#d9822b', '#2f9e55', '#f0b400', '#ec6f9a', '#c49a2c', '#d84a5a'];
const SC_ART = ['crown', 'diamond', 'bell', 'clover', 'star', 'sakura', 'coin', 'heart'];
export function ScratchSymbol({ s, size = 56 }: { s: number; size?: number }) {
  // v26.6：絵柄の画像（金のメダル）
  const img = size >= 40 ? art(`sc_${SC_ART[s]}`) : undefined; // 小さい表示は見分けやすい図形のまま
  if (img) return <img src={img} width={size} height={size} alt="" aria-hidden="true" draggable={false} style={{ objectFit: 'contain' }} />;
  const c = SYM_COLORS[s] ?? '#888';
  const shapes = [
    // 王冠
    <g><path d="M10 40 L14 18 L24 30 L32 12 L40 30 L50 18 L54 40 Z" fill={c} stroke="#7a5600" stroke-width="2" stroke-linejoin="round" /><rect x="10" y="40" width="44" height="8" rx="2" fill={c} stroke="#7a5600" stroke-width="2" /><circle cx="32" cy="12" r="3" fill="#fff4c0" /></g>,
    // ダイヤ
    <g><path d="M16 14 H48 L56 26 L32 54 L8 26 Z" fill={c} stroke="#0b5f80" stroke-width="2" stroke-linejoin="round" /><path d="M8 26 H56 M24 14 L20 26 L32 54 L44 26 L40 14" fill="none" stroke="#e6f8ff" stroke-width="1.5" /></g>,
    // 金の鐘
    <g><path d="M32 8 C20 8 18 20 18 30 C18 38 12 42 12 46 H52 C52 42 46 38 46 30 C46 20 44 8 32 8 Z" fill={c} stroke="#7a4300" stroke-width="2" /><circle cx="32" cy="51" r="5" fill={c} stroke="#7a4300" stroke-width="2" /><path d="M24 20 C24 16 27 14 30 14" stroke="#fff4c0" stroke-width="2.5" fill="none" stroke-linecap="round" /></g>,
    // 四つ葉
    <g>{[0, 90, 180, 270].map((a) => <circle cx="32" cy="19" r="11" fill={c} stroke="#16602f" stroke-width="2" transform={`rotate(${a} 32 31)`} />)}<path d="M32 31 Q36 46 44 56" stroke="#16602f" stroke-width="3" fill="none" stroke-linecap="round" /></g>,
    // 星
    <g><path d="M32 6 L39.5 23 L58 24.5 L44 36.5 L48.5 55 L32 45 L15.5 55 L20 36.5 L6 24.5 L24.5 23 Z" fill={c} stroke="#8a6300" stroke-width="2" stroke-linejoin="round" /></g>,
    // さくら
    <g>{[0, 72, 144, 216, 288].map((a) => <path d="M32 31 C25 22 25 12 30 9 L32 12 L34 9 C39 12 39 22 32 31 Z" fill={c} stroke="#a3345c" stroke-width="1.6" transform={`rotate(${a} 32 31)`} />)}<circle cx="32" cy="31" r="4" fill="#ffe27a" /></g>,
    // コイン
    <g><circle cx="32" cy="32" r="22" fill={c} stroke="#6d5000" stroke-width="2.5" /><circle cx="32" cy="32" r="16" fill="none" stroke="#fff1b8" stroke-width="1.5" /><text x="32" y="40" text-anchor="middle" font-family="var(--mono)" font-weight="700" font-size="20" fill="#6d5000">M</text></g>,
    // ハート
    <g><path d="M32 54 C14 40 8 32 8 22 C8 14 14 9 21 9 C26 9 30 12 32 16 C34 12 38 9 43 9 C50 9 56 14 56 22 C56 32 50 40 32 54 Z" fill={c} stroke="#8a1f2c" stroke-width="2" /></g>,
  ];
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">{shapes[s]}</svg>;
}

// ===== ロトのボール =====
const BALL_COLORS = ['#e23a3a', '#f08a24', '#d9a400', '#2f9e55', '#2a86d9', '#7a4fd0'];
export const ballColor = (n: number) => BALL_COLORS[Math.floor((n - 1) / 10) % BALL_COLORS.length];
export function Ball({ n, kind = 'plain', size = 36, label }: { n: number; kind?: 'plain' | 'main' | 'bonus' | 'hit' | 'hitb' | 'pick'; size?: number; label?: string }) {
  return (
    <span class={`lt-ball ${kind}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.42), ['--bc' as any]: ballColor(n) }} aria-label={label ?? `${n}${kind === 'bonus' ? '（ボーナス）' : ''}`}>
      {String(n).padStart(2, '0')}
    </span>
  );
}

// ===== 回転する数字ドラム（円形の0〜9。止まると下に数字を大きく表示） =====
export function DigitDrum({ value, spinKey, delay = 0, onStop, color = '#d2283c', label, size = 64, digits = 10, instant }: {
  value: number | null; spinKey: number; delay?: number; onStop?: () => void; color?: string; label?: string; size?: number; digits?: number; instant?: boolean;
}) {
  const ref = useRef<SVGGElement>(null);
  const [stopped, setStopped] = useState(!!instant);
  const seg = 360 / digits;
  useEffect(() => {
    const el = ref.current;
    if (!el || value === null) return;
    const m = motion();
    const target = -(value * seg);
    if (instant) { el.style.transform = `rotate(${target}deg)`; setStopped(true); return; }
    setStopped(false);
    if (m === 'skip') { el.style.transform = `rotate(${target}deg)`; setStopped(true); onStop?.(); return; }
    const turns = m === 'reduce' ? 0 : 3 + Math.floor(delay / 250);
    const dur = m === 'reduce' ? 250 : 900 + delay;
    const a = el.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${target - 360 * turns}deg)` }], { duration: dur, easing: 'cubic-bezier(.15,.7,.2,1)', fill: 'forwards' });
    a.onfinish = () => { setStopped(true); onStop?.(); };
    return () => a.cancel();
  }, [spinKey, value]);
  const r = 46;
  return (
    <div class="lt-drum" style={{ width: size }} aria-label={label && stopped ? `${label} ${value ?? ''}` : undefined}>
      <svg viewBox="-50 -58 100 108" width={size} height={size * 1.08}>
        <path d="M0 -57 L-8 -45 L8 -45 Z" fill={color} />
        <g ref={ref} style={{ transformOrigin: '0 0', transformBox: 'view-box' } as any}>
          <circle r={r} fill="#fffaf0" stroke={color} stroke-width="4" />
          {Array.from({ length: digits }, (_, i) => {
            const a = ((i * seg - 90) * Math.PI) / 180;
            const b = (((i + 0.5) * seg - 90) * Math.PI) / 180;
            return (
              <g>
                <line x1={Math.cos(b) * 14} y1={Math.sin(b) * 14} x2={Math.cos(b) * r} y2={Math.sin(b) * r} stroke={color} stroke-opacity="0.3" />
                <text x={Math.cos(a) * 31} y={Math.sin(a) * 31 + 6.5} text-anchor="middle" font-family="var(--mono)" font-weight="700" font-size="19" fill="#2a1d0e" transform={`rotate(${i * seg} ${Math.cos(a) * 31} ${Math.sin(a) * 31})`}>{i}</text>
              </g>
            );
          })}
          <circle r="11" fill={color} />
          <circle r="4" fill="#fff" />
        </g>
      </svg>
      <div class={cls('lt-drum-val', stopped && 'on')} style={{ borderColor: color }}>{stopped && value !== null ? value : ''}</div>
    </div>
  );
}

export function Note({ children }: { children: ComponentChildren }) {
  return <div class="lt-note">{children}</div>;
}

/** くじの切り替えタブ */
export function GamePicker({ ids, cur, base }: { ids: string[]; cur: string; base: string }) {
  return (
    <div class="lt-picker" role="tablist">
      {ids.map((id) => {
        const d = LOTTERY_MAP[id as keyof typeof LOTTERY_MAP];
        return <a role="tab" aria-selected={id === cur} class={cls('lt-pick', id === cur && 'on')} style={{ ['--a' as any]: d.accent, ['--c' as any]: d.color }} href={hrefOf(`${base}/${id}`)}><b>{d.name}</b><span>{d.type}・{d.price}円</span></a>;
      })}
    </div>
  );
}
