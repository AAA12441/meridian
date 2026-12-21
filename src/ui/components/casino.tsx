import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { TABLES, TABLE_MAP, tableDenied, type TableDef, type TableId } from '../../casino/tables';
import {
  ArrowLeft, Atom, Banknote, Bell, BellRing, BrainCircuit, CircuitBoard, Coins, Cpu, Crown, Diamond, Disc3, Fan, Flame, Gem, Info,
  Landmark, Moon, Orbit, Rocket, Sparkles, Sun, TrendingUp, Vault, Zap,
} from 'lucide-preact';
import type { Sym, ThemeDef } from '../../casino/slots';
import { game, navigate, rev, toast } from '../store';
import { Modal } from './common';
import { cls, signedYen, tone, yen, short } from '../format';
import { sfx } from '../sfx';
import { haptic } from '../haptics';
import { useRolling } from './Jackpot';
import { artRev, markArtFailed, slotArt } from '../casinoArt';

export const CHIPS = [100, 500, 1000, 5000, 10000, 50000, 100000, 1000000, 5000000, 10000000];
const CHIP_COLORS: Record<number, string> = {
  100: '#3a6fd8', 500: '#7b3fd1', 1000: '#1d8f5b', 5000: '#c2382f', 10000: '#c9952f', 50000: '#1f2733', 100000: '#d1477a', 1000000: '#8a6b2a', 5000000: '#5a1f2e', 10000000: '#b48b2a',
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

export function ChipTray({ value, onChange, max, min = 100, limit }: { value: number; onChange: (v: number) => void; max: number; min?: number; limit?: number }) {
  // テーブルの範囲外のチップは出さない（現金が足りないチップは押せない）
  const list = CHIPS.filter((c) => c >= min && c <= (limit ?? Infinity));
  return (
    <div class="chip-tray" role="group" aria-label="チップの額">
      {list.map((c) => <Chip value={c} on={value === c} disabled={c > max} onClick={() => { sfx.play('chip'); haptic('chip'); onChange(c); }} />)}
    </div>
  );
}

/** v22：テーブルの選択（一般・ハイリミット・VIP）。端末に保存する */
export function useTable(gameKey: string): [TableDef, (t: TableId) => void] {
  const key = `casino.table.${gameKey}`;
  const [id, setId] = useState<TableId>(() => { try { return (localStorage.getItem(key) as TableId) || 'standard'; } catch { return 'standard'; } });
  let t = TABLE_MAP[id] ?? TABLE_MAP.standard;
  // 入れなくなったテーブル（純資産が減った）は一般テーブルに戻す
  if (tableDenied(t, game.totalAssets())) t = TABLE_MAP.standard;
  const set = (x: TableId) => {
    const d = tableDenied(TABLE_MAP[x], game.totalAssets());
    if (d) { toast(d, 'neu'); sfx.play('error'); return; }
    setId(x); try { localStorage.setItem(key, x); } catch { /* noop */ }
    sfx.play('click'); haptic('tap');
  };
  return [t, set];
}

export function TableSelect({ table, onChange, disabled }: { table: TableDef; onChange: (t: TableId) => void; disabled?: boolean }) {
  rev.value;
  const net = game.totalAssets();
  return (
    <div class="table-select" role="radiogroup" aria-label="テーブル">
      {TABLES.map((t) => {
        const deny = tableDenied(t, net);
        return (
          <button role="radio" aria-checked={table.id === t.id} class={cls('ts-opt', table.id === t.id && 'on', t.id, deny && 'locked')} disabled={disabled} onClick={() => onChange(t.id)} title={deny ?? t.sub}>
            <b>{t.name}</b><span>{shortYenR(t.min)}〜{shortYenR(t.max)}円</span>{deny && <span class="ts-lock">純資産1億円から</span>}
          </button>
        );
      })}
    </div>
  );
}
const shortYenR = (v: number) => (v >= 10_000 ? `${(v / 10_000).toLocaleString('ja-JP')}万` : `${v.toLocaleString('ja-JP')}`);

/** v22：賭け金を引き落とす（自己制限・現金不足のときは理由を出して false） */
export function casinoBet(amount: number): boolean {
  if (game.casinoDebit(amount)) return true;
  sfx.play('error'); haptic('error');
  toast(game.casinoDenied || '賭けられません', 'neg');
  return false;
}

/** v22：増減がなめらかに動く金額 */
export function RollingYen({ value, signed }: { value: number; signed?: boolean }) {
  const v = Math.round(useRolling(value));
  return <>{signed ? signedYen(v) : yen(v)}</>;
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
          <div class="right"><div class="tiny sub">使える現金</div><div class="num" style={{ fontSize: 18 }}><RollingYen value={game.s.cash} /></div></div>
          <div class="right"><div class="tiny sub">カジノ損益</div><div class={cls('num', tone(st.casinoNet))} style={{ fontSize: 18 }}><RollingYen value={st.casinoNet} signed /></div></div>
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
  artRev.value; // 読み込みに失敗した絵柄は従来の図で描き直す
  const img = slotArt(t.id, s);
  if (img) {
    // v26.6：機種ごとの絵柄（画像）。ワイルド・スキャッター・ボーナスは文字を重ねる
    // v43.1：読み込みに失敗したら空白のマスにせず、下の図（SVG）に切り替える
    const tag = s === 'W' ? 'WILD' : s === 'S' ? 'SCATTER' : s === 'B' ? 'BONUS' : '';
    return (
      <span class={cls('symbol', 'symbol-img', tag && 'tagged')} role="img" aria-label={t.symbolNames[s]} data-art={`slot_${t.id}_${s}`}>
        <img src={img} alt="" draggable={false} decoding="sync" onError={() => markArtFailed(`slot_${t.id}_${s}`)} />
        {tag && <b style={{ color: pal.glow, borderColor: pal.accent }}>{tag}</b>}
      </span>
    );
  }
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
