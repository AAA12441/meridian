import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import {
  ArrowLeft, Atom, Banknote, Bell, BellRing, BrainCircuit, CircuitBoard, Coins, Cpu, Crown, Diamond, Disc3, Fan, Flame, Gem, Info,
  Landmark, Moon, Orbit, Rocket, Sparkles, Sun, TrendingUp, Vault, Zap,
} from 'lucide-preact';
import type { Sym, ThemeDef } from '../../casino/slots';
import { game, navigate, rev } from '../store';
import { Modal } from './common';
import { cls, signedYen, tone, yen, short } from '../format';
import { sfx } from '../sfx';

export const CHIPS = [100, 500, 1000, 5000, 10000, 50000, 100000, 1000000];
const CHIP_COLORS: Record<number, string> = {
  100: '#3a6fd8', 500: '#7b3fd1', 1000: '#1d8f5b', 5000: '#c2382f', 10000: '#c9952f', 50000: '#1f2733', 100000: '#d1477a', 1000000: '#8a6b2a',
};
export const chipLabel = (v: number) => (v >= 1_000_000 ? `${v / 1_000_000}M` : v >= 1000 ? `${v / 1000}K` : String(v));

export function Chip({ value, on, onClick, disabled, mini }: { value: number; on?: boolean; onClick?: () => void; disabled?: boolean; mini?: boolean }) {
  const near = CHIPS.reduce((a, c) => (value >= c ? c : a), 100);
  return (
    <button class={cls('cchip', on && 'on', mini && 'mini')} style={{ background: CHIP_COLORS[near] ?? '#555' }} onClick={onClick} disabled={disabled}
      aria-label={`${value.toLocaleString()}円チップ`} aria-pressed={on} tabIndex={mini ? -1 : 0}>
      {chipLabel(value)}
    </button>
  );
}

export function ChipTray({ value, onChange, max }: { value: number; onChange: (v: number) => void; max: number }) {
  return (
    <div class="chip-tray" role="group" aria-label="チップの額">
      {CHIPS.map((c) => <Chip value={c} on={value === c} disabled={c > max} onClick={() => { sfx.play('chip'); onChange(c); }} />)}
    </div>
  );
}

/** カジノ画面共通の見出し（戻る・ルール・現金・カジノ損益） */
export function CasinoHeader({ title, sub, rules, right }: { title: string; sub: string; rules?: ComponentChildren; right?: ComponentChildren }) {
  rev.value;
  const [open, setOpen] = useState(false);
  const st = game.s.stats;
  return (
    <>
      <div><button class="link" onClick={() => navigate('/casino')}><ArrowLeft />カジノロビー</button></div>
      <div class="casino-head">
        <div><h1>{title}</h1><p>{sub}</p></div>
        <div class="row wrap" style={{ gap: 16 }}>
          {right}
          <div class="right"><div class="tiny sub">使える現金</div><div class="num" style={{ fontSize: 18 }}>{yen(game.s.cash)}</div></div>
          <div class="right"><div class="tiny sub">カジノ損益</div><div class={cls('num', tone(st.casinoNet))} style={{ fontSize: 18 }}>{signedYen(st.casinoNet)}</div></div>
          {rules && <button class="btn sm" onClick={() => setOpen(true)}><Info />ルールと配当</button>}
        </div>
      </div>
      {open && <Modal title={`${title}のルールと配当`} onClose={() => setOpen(false)} wide>{rules}</Modal>}
    </>
  );
}

export function GameHistory({ game: name, render }: { game: string; render?: (d: string) => ComponentChildren }) {
  rev.value;
  const rows = game.s.casino.filter((c) => c.game === name || (name === 'slot' && c.game.startsWith('slot:'))).slice(0, 12);
  if (!rows.length) return <div class="empty">まだプレイしていません。</div>;
  return (
    <table class="t"><thead><tr><th>日</th><th>内容</th><th class="num">ベット</th><th class="num">払戻</th><th class="num">収支</th></tr></thead><tbody>
      {rows.map((r) => (
        <tr>
          <td class="num sub">{r.day + 1}</td>
          <td class="small ellipsis" style={{ maxWidth: 260 }}>{render ? render(r.detail) : r.detail}</td>
          <td class="num">{short(r.bet)}</td>
          <td class="num">{short(r.payout)}</td>
          <td class={cls('num', tone(r.payout - r.bet))}>{signedYen(r.payout - r.bet)}</td>
        </tr>
      ))}
    </tbody></table>
  );
}

// ===== スロットのシンボル =====
const ICONS: Record<string, Partial<Record<Sym, any>>> = {
  golden: { H3: Gem, H2: Diamond, H1: Crown, S: Coins, B: Vault },
  cyber: { H3: Cpu, H2: CircuitBoard, H1: BrainCircuit, S: Zap, B: Atom },
  galaxy: { H3: Moon, H2: Orbit, H1: Rocket, S: Sparkles, B: Disc3 },
  dragon: { H3: Gem, H2: Fan, H1: Flame, S: Bell, B: Sun },
  wallst: { H3: TrendingUp, H2: Banknote, H1: Landmark, S: BellRing, B: Vault },
};

export function SlotSymbol({ t, s }: { t: ThemeDef; s: Sym }) {
  const pal = t.palette;
  if (s === 'W') {
    return (
      <svg class="symbol" viewBox="0 0 100 100" aria-label="ワイルド">
        <rect x="8" y="22" width="84" height="56" rx="6" fill={pal.panel} stroke={pal.accent} stroke-width="3" />
        <rect x="14" y="28" width="72" height="44" rx="3" fill="none" stroke={pal.glow} stroke-opacity="0.35" stroke-width="1" />
        <text x="50" y="60" text-anchor="middle" font-family="Cinzel, serif" font-weight="700" font-size="24" fill={pal.glow} letter-spacing="2">WILD</text>
      </svg>
    );
  }
  const Icon = ICONS[t.id]?.[s];
  if (Icon) {
    const color = s === 'S' ? pal.glow : s === 'B' ? pal.accent : pal.high[['H3', 'H2', 'H1'].indexOf(s)];
    const ring = s === 'S' || s === 'B';
    return (
      <svg class="symbol" viewBox="0 0 100 100" aria-label={t.symbolNames[s]}>
        {ring && <circle cx="50" cy="50" r="42" fill="none" stroke={color} stroke-width="2.5" stroke-dasharray={s === 'S' ? '6 5' : undefined} />}
        <circle cx="50" cy="50" r="34" fill={color} fill-opacity="0.1" />
        <g transform="translate(22 22) scale(2.333)"><Icon color={color} stroke-width={1.6} width={24} height={24} /></g>
        {s === 'S' && <text x="50" y="96" text-anchor="middle" font-family="Cinzel, serif" font-size="11" font-weight="700" fill={color}>SCATTER</text>}
        {s === 'B' && <text x="50" y="96" text-anchor="middle" font-family="Cinzel, serif" font-size="11" font-weight="700" fill={color}>BONUS</text>}
      </svg>
    );
  }
  const label = t.symbolNames[s];
  return (
    <svg class="symbol" viewBox="0 0 100 100" aria-label={label}>
      <text x="50" y="66" text-anchor="middle" font-family="Cinzel, serif" font-weight="700" font-size={label.length > 1 ? 40 : 50} fill={pal.low} stroke={pal.bg} stroke-width="1">{label}</text>
    </svg>
  );
}
