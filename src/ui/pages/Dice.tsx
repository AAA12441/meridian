import { useEffect, useRef, useState } from 'preact/hooks';
import { DICE_EDGE, diceChance, diceMult, diceRoll } from '../../casino/cards';
import { game, rev, settings, toast } from '../store';
import { GAME_LIMITS } from '../../casino/tables';
import { CasinoHeader, ChipTray, GameHistory, casinoBet } from '../components/casino';
import { cls, signedYen, yen } from '../format';
import { art } from '../casinoArt';
import { sfx } from '../sfx';

export function Dice() {
  rev.value;
  const [target, setTarget] = useState(50);
  const [over, setOver] = useState(true);
  const [bet, setBet] = useState(1000);
  const [shownRoll, setShown] = useState<number | null>(null);
  const [last, setLast] = useState<{ win: boolean; payout: number; bet: number; roll: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<number | null>(null);
  const raf = useRef(0);
  useEffect(() => () => { cancelAnimationFrame(raf.current); if (pending.current !== null) { game.casinoResolve(pending.current); pending.current = null; } }, []);

  const chance = diceChance(target, over);
  const mult = diceMult(chance);
  const roll = () => {
    if (busy || !game.guard('dice', 250)) return;
    if (!casinoBet(bet)) { return; }
    const r = diceRoll(game.casinoRng, bet, target, over);
    pending.current = game.casinoPending('dice', bet, r.payout, `${r.roll.toFixed(2)}（${over ? `${target}超` : `${target}未満`}・×${r.mult}）`);
    setBusy(true); setLast(null);
    sfx.play('spin');
    const end = () => {
      setShown(r.roll);
      if (pending.current !== null) { game.casinoResolve(pending.current); pending.current = null; }
      setBusy(false); setLast({ win: r.win, payout: r.payout, bet, roll: r.roll });
      sfx.play(r.payout > bet ? 'win' : 'lose');
    };
    if (settings.value.skipAnimations || settings.value.reduceMotion) { end(); return; }
    const start = performance.now();
    const tick = (t: number) => {
      if (t - start > 700) { end(); return; }
      setShown(Math.random() * 100);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  const win = 'var(--up)', lose = 'var(--down)';
  const rules = (
    <div class="stack small">
      <p>0.00〜99.99 の数がランダムに出ます。「より大きい」または「より小さい」と目標値を選び、当たれば賭け金×配当倍率を受け取ります。</p>
      <p>配当倍率 ＝ (1 − ハウスエッジ{(DICE_EDGE * 100).toFixed(0)}%) ÷ 当選確率。どの目標値を選んでも理論RTPは約<b class="num">99%</b>です（端数は切り捨て）。</p>
    </div>
  );
  return (
    <div class="stack">
      <CasinoHeader title="DICE" sub="当選確率と配当を自分で決めるシンプルなゲーム・RTP 約99%" rules={rules} />
      <div class="casino" style={{ padding: 22 }}>
        <div class="dice-hero">
          {art('die_tumble_a') && <img class={cls('dice-deco', busy && 'roll')} src={art('die_tumble_a')} alt="" />}
          <div class={cls('dice-big', last ? (last.win ? 'up' : 'down') : '')} aria-live="polite">{shownRoll === null ? '--.--' : shownRoll.toFixed(2)}</div>
          {art('die_tumble_b') && <img class={cls('dice-deco', busy && 'roll')} src={art('die_tumble_b')} alt="" />}
        </div>
        <div class="dice-track" style={{ background: over ? `linear-gradient(90deg, ${lose} ${target}%, ${win} ${target}%)` : `linear-gradient(90deg, ${win} ${target}%, ${lose} ${target}%)` }}>
          {shownRoll !== null && <div class="marker" style={{ left: `${shownRoll}%` }} />}
        </div>
        <input class="range" type="range" min={2} max={98} step={1} value={target} disabled={busy} onInput={(e) => setTarget(Number((e.target as HTMLInputElement).value))} aria-label="目標値" />
        <div class="row between wrap" style={{ marginTop: 14, gap: 16 }}>
          <div class="seg" role="group" aria-label="予想">
            <button class={cls(!over && 'on')} onClick={() => setOver(false)} aria-pressed={!over} disabled={busy}>{target}より小さい</button>
            <button class={cls(over && 'on')} onClick={() => setOver(true)} aria-pressed={over} disabled={busy}>{target}より大きい</button>
          </div>
          <div class="row" style={{ gap: 22 }}>
            <div class="right"><div class="tiny sub">当選確率</div><div class="num">{(chance * 100).toFixed(2)}%</div></div>
            <div class="right"><div class="tiny sub">配当倍率</div><div class="num">×{mult.toFixed(4)}</div></div>
            <div class="right"><div class="tiny sub">当たった時の払い戻し</div><div class="num">{yen(Math.floor(bet * mult))}</div></div>
          </div>
        </div>
        <div class="stack" style={{ alignItems: 'center', marginTop: 20 }}>
          {last && <div class={cls('num', last.win ? 'up' : 'down')} style={{ fontSize: 18 }}>{signedYen(last.payout - last.bet)}</div>}
          <ChipTray value={bet} onChange={setBet} max={game.s.cash} limit={GAME_LIMITS.dice.max} />
          <button class="btn gold lg" onClick={roll} disabled={busy || bet > game.s.cash}>{yen(bet)}を賭けて振る</button>
        </div>
      </div>
      <section class="panel"><div class="panel-head"><h2>プレイ履歴</h2></div><GameHistory game="dice" /></section>
    </div>
  );
}
