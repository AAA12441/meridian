import { useEffect, useRef, useState } from 'preact/hooks';
import { BAC_PAYOUT, Shoe, bacPayout, bacPlay, bacValue, type BacRound, type BacSide } from '../../casino/cards';
import { game, rev, settings, toast } from '../store';
import { CasinoHeader, ChipTray, GameHistory, TableSelect, casinoBet, useTable } from '../components/casino';
import { PlayingCard } from './Blackjack';
import { cls, signedYen, yen } from '../format';
import { sfx } from '../sfx';
import { play as playSfx } from '../../audio/sounds';

let shoe: Shoe | null = null;
const road: BacSide[] = [];
const NAME: Record<BacSide, string> = { player: 'プレイヤー', banker: 'バンカー', tie: 'タイ' };

export function Baccarat() {
  rev.value;
  if (!shoe) shoe = new Shoe(8, game.casinoRng);
  const [side, setSide] = useState<BacSide>('banker');
  const [rawBet, setBet] = useState(1000);
  // v22：テーブルの最低・最高賭け金の範囲に収める
  const [table, setTable] = useTable('baccarat');
  const bet = Math.min(table.max, Math.max(table.min, rawBet));
  const [round, setRound] = useState<BacRound | null>(null);
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ bet: number; payout: number } | null>(null);
  const pending = useRef<number | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); if (pending.current !== null) { game.casinoResolve(pending.current); pending.current = null; } }, []);

  const play = () => {
    if (busy || !game.guard('bac', 300)) return;
    if (!casinoBet(bet)) { return; }
    const r = bacPlay(shoe!);
    const payout = bacPayout(side, bet, r);
    pending.current = game.casinoPending('baccarat', bet, payout, `${NAME[side]}に賭け・${NAME[r.winner]}の勝ち（${r.pv}対${r.bv}）`);
    setRound(r); setBusy(true); setLast(null); setShown(0);
    const order = r.player.length + r.banker.length;
    const fast = settings.value.skipAnimations;
    const step = settings.value.reduceMotion ? 220 : 520;
    for (let i = 1; i <= order; i++) timers.current.push(window.setTimeout(() => { setShown(i); sfx.play('card'); }, fast ? 0 : i * step));
    timers.current.push(window.setTimeout(() => {
      if (pending.current !== null) { game.casinoResolve(pending.current); pending.current = null; }
      road.unshift(r.winner); if (road.length > 48) road.length = 48;
      setBusy(false); setLast({ bet, payout });
      if (payout > bet) sfx.play('win'); else if (payout > 0) playSfx('cs.return'); else sfx.play('lose');
    }, fast ? 10 : (order + 1) * step));
  };

  // カードは P1, B1, P2, B2, (P3), (B3) の順で表示
  const seq: { who: 'p' | 'b'; i: number }[] = [{ who: 'p', i: 0 }, { who: 'b', i: 0 }, { who: 'p', i: 1 }, { who: 'b', i: 1 }];
  if (round?.player[2]) seq.push({ who: 'p', i: 2 });
  if (round?.banker[2]) seq.push({ who: 'b', i: 2 });
  const vis = seq.slice(0, shown);
  const pCards = round ? round.player.filter((_, i) => vis.some((v) => v.who === 'p' && v.i === i)) : [];
  const bCards = round ? round.banker.filter((_, i) => vis.some((v) => v.who === 'b' && v.i === i)) : [];

  const rules = (
    <div class="stack small">
      <p>プレイヤーとバンカーのどちらの手が9に近いかを予想します。10・絵札は0点、Aは1点、合計の一の位が点数です。3枚目のルールは標準のプント・バンコ方式です。</p>
      <table class="t"><thead><tr><th>賭け先</th><th class="num">払い戻し（元本込み）</th><th class="num">理論RTP</th></tr></thead><tbody>
        <tr><td>プレイヤー</td><td class="num">×{BAC_PAYOUT.player}</td><td class="num">98.76%</td></tr>
        <tr><td>バンカー（5%手数料）</td><td class="num">×{BAC_PAYOUT.banker}</td><td class="num">98.94%</td></tr>
        <tr><td>タイ</td><td class="num">×{BAC_PAYOUT.tie}</td><td class="num">85.64%</td></tr>
      </tbody></table>
      <p>タイの場合、プレイヤー・バンカーへの賭けは返金されます。8デッキ使用。</p>
    </div>
  );

  return (
    <div class="stack">
      <CasinoHeader title="BACCARAT" sub="プント・バンコ・8デッキ" rules={rules} />
      <div class="casino felt-table">
        <div class="row" style={{ justifyContent: 'space-around', flexWrap: 'wrap', gap: 20 }}>
          {(['player', 'banker'] as const).map((w) => {
            const cards = w === 'player' ? pCards : bCards;
            return (
              <div class="hand-row">
                <div class="lab">{NAME[w]}{cards.length ? `　${bacValue(cards)}` : ''}</div>
                <div class="cards">{cards.map((c) => <PlayingCard c={c} />)}</div>
                {round && !busy && round.winner === w && <span class="result-pill win">勝ち</span>}
              </div>
            );
          })}
        </div>
        {round && !busy && round.winner === 'tie' && <div class="row" style={{ justifyContent: 'center' }}><span class="result-pill win">タイ</span></div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {(['player', 'tie', 'banker'] as BacSide[]).map((s) => (
            <button class={cls('bet-spot', side === s && 'on')} onClick={() => { if (!busy) { setSide(s); sfx.play('chip'); } }} aria-pressed={side === s} disabled={busy}>
              <div class="name" style={{ color: s === 'player' ? '#7fb0ff' : s === 'banker' ? '#ff8f8f' : 'var(--gold-2)' }}>{s.toUpperCase()}</div>
              <div class="small">{NAME[s]}</div>
              <div class="odds">{s === 'tie' ? '8:1' : s === 'banker' ? '1:0.95' : '1:1'}</div>
            </button>
          ))}
        </div>
        <div class="stack" style={{ alignItems: 'center' }}>
          {last && <div class={cls('num', last.payout > last.bet ? 'up' : last.payout < last.bet ? 'down' : '')} style={{ fontSize: 20 }} aria-live="polite">{signedYen(last.payout - last.bet)}</div>}
          <TableSelect table={table} onChange={setTable} disabled={busy} />
          <ChipTray value={bet} onChange={setBet} max={game.s.cash} min={table.min} limit={table.max} />
          <button class="btn gold lg" onClick={play} disabled={busy || bet > game.s.cash}>{busy ? '配布中…' : `${NAME[side]}に${yen(bet)}賭ける`}</button>
        </div>
      </div>
      <div class="grid g-12">
        <section class="panel span-5">
          <div class="panel-head"><h2>出目の記録</h2></div>
          <div class="panel-body">
            {road.length === 0 ? <p class="sub small">まだ記録はありません。</p> : (
              <div class="rl-hist">{road.map((w) => <span style={{ background: w === 'player' ? '#2d4f9a' : w === 'banker' ? '#9a2d36' : '#7a6326' }} title={NAME[w]}>{w === 'player' ? 'P' : w === 'banker' ? 'B' : 'T'}</span>)}</div>
            )}
          </div>
        </section>
        <section class="panel span-7"><div class="panel-head"><h2>プレイ履歴</h2></div><GameHistory game="baccarat" /></section>
      </div>
    </div>
  );
}
