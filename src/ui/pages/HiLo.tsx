import { useEffect, useState } from 'preact/hooks';
import { ArrowDown, ArrowUp, HandCoins } from 'lucide-preact';
import { HILO_EDGE, drawCard, hiloChance, hiloMult } from '../../casino/poker';
import { RANK_LABEL, SUITS, type Card } from '../../casino/cards';
import { game, rev, toast } from '../store';
import { GAME_LIMITS } from '../../casino/tables';
import { CasinoHeader, ChipTray, GameHistory, casinoBet } from '../components/casino';
import { cls, signedYen, yen } from '../format';
import { sfx } from '../sfx';
import { play as playSfx } from '../../audio/sounds';
import { PlayingCard } from './Blackjack';

// 進行中のゲームはページを離れても保持。リロード時は今の獲得額で確定
const ses: { bet: number; card: Card | null; value: number; steps: number; pending: number | null; trail: Card[]; last: null | { win: boolean; net: number } } =
  { bet: 1000, card: null, value: 0, steps: 0, pending: null, trail: [], last: null };

export function HiLo() {
  rev.value;
  const [, force] = useState(0);
  const redraw = () => force((x) => x + 1);
  useEffect(() => () => { if (ses.pending !== null) { game.casinoResolve(ses.pending); ses.pending = null; ses.card = null; ses.trail = []; } }, []);
  const active = ses.pending !== null && ses.card !== null;

  const start = () => {
    if (!game.guard('hilo', 250)) return;
    if (!casinoBet(ses.bet)) { return; }
    ses.card = drawCard(game.casinoRng);
    ses.value = ses.bet; ses.steps = 0; ses.trail = [ses.card]; ses.last = null;
    ses.pending = game.casinoPending('hilo', ses.bet, ses.bet, `開始カード ${RANK_LABEL[ses.card.r]}`);
    sfx.play('chip'); redraw();
  };
  const guess = (hi: boolean) => {
    if (!active) return;
    const p = hiloChance(ses.card!.r, hi);
    if (p >= 1) return;
    const m = hiloMult(p);
    const next = drawCard(game.casinoRng);
    const win = hi ? next.r >= ses.card!.r : next.r <= ses.card!.r;
    ses.trail.push(next);
    if (win) {
      ses.value = Math.floor(ses.value * m);
      ses.steps++;
      ses.card = next;
      game.casinoUpdatePending(ses.pending!, ses.bet, ses.value, `${ses.steps}連続正解（${RANK_LABEL[next.r]}）`);
      // 途中の正解は未確定なので、勝利音ではなく控えめな音にする
      playSfx('cs.step');
    } else {
      game.casinoUpdatePending(ses.pending!, ses.bet, 0, `${ses.steps}連続正解のあと不正解（${RANK_LABEL[ses.card!.r]}→${RANK_LABEL[next.r]}）`);
      game.casinoResolve(ses.pending!);
      ses.pending = null; ses.last = { win: false, net: -ses.bet }; ses.card = next;
      sfx.play('lose');
    }
    redraw();
  };
  const cashOut = () => {
    if (!active) return;
    game.casinoResolve(ses.pending!);
    ses.pending = null; ses.last = { win: ses.value > ses.bet, net: ses.value - ses.bet };
    if (ses.value > ses.bet) sfx.play('win'); else playSfx('cs.return'); redraw();
  };

  const c = ses.card;
  const pHi = c ? hiloChance(c.r, true) : 0, pLo = c ? hiloChance(c.r, false) : 0;
  const rules = (
    <div class="stack small">
      <p>表になっているカードより、次のカードが「同じか大きい（HIGH）」か「同じか小さい（LOW）」かを当てます。Aがいちばん小さく、Kがいちばん大きい数字です。</p>
      <p>当たるたびに獲得額が倍率分ふえ、いつでも「受け取る」で確定できます。外れると賭け金と獲得額はすべて失います。倍率 ＝ (1 − ハウスエッジ{(HILO_EDGE * 100).toFixed(0)}%) ÷ 当たる確率（小数第2位未満切り捨て）なので、1回ごとの理論還元率は約97%です。</p>
      <p>次のカードは毎回、52枚の山札から独立に引きます（暗号論的乱数）。</p>
    </div>
  );
  return (
    <div class="stack">
      <CasinoHeader title="HIGH & LOW" sub="次のカードは大きいか小さいか。当てるほど倍率アップ・RTP 約97%" rules={rules} />
      <div class="casino hilo" style={{ padding: 18 }}>
        <div class="hilo-trail">{ses.trail.slice(-10, -1).map((x) => <span class={cls(x.s === 1 || x.s === 2 ? 'red' : '')}>{RANK_LABEL[x.r]}{SUITS[x.s]}</span>)}</div>
        <div class="hilo-main">
          <div class="hilo-card">{c ? <PlayingCard c={c} /> : <PlayingCard c={{ r: 1, s: 0 }} hidden />}</div>
          <div class="hilo-info" aria-live="polite">
            {active ? (
              <>
                <div class="tiny sub">いまの獲得額（{ses.steps}連続正解）</div>
                <div class="num gold" style={{ fontSize: 26 }}>{yen(ses.value)}</div>
                <div class="tiny sub">賭け金 {yen(ses.bet)}・×{(ses.value / ses.bet).toFixed(2)}</div>
              </>
            ) : ses.last ? (
              <div class={cls('num', ses.last.net > 0 ? 'up' : ses.last.net < 0 ? 'down' : '')} style={{ fontSize: 22 }}>{ses.last.net < 0 && !ses.last.win ? `不正解 ${signedYen(ses.last.net)}` : `${signedYen(ses.last.net)} を受け取りました`}</div>
            ) : <div class="sub small">ベット額を選んで「始める」を押してください</div>}
          </div>
        </div>
        {active ? (
          <div class="hilo-btns">
            <button class="btn lg buy" onClick={() => guess(true)} disabled={pHi >= 1}><ArrowUp />HIGH<span class="tiny">{(pHi * 100).toFixed(1)}%・×{pHi < 1 ? hiloMult(pHi).toFixed(2) : '—'}</span></button>
            <button class="btn lg sell" onClick={() => guess(false)} disabled={pLo >= 1}><ArrowDown />LOW<span class="tiny">{(pLo * 100).toFixed(1)}%・×{pLo < 1 ? hiloMult(pLo).toFixed(2) : '—'}</span></button>
            <button class="btn lg gold" onClick={cashOut}><HandCoins />{yen(ses.value)}を受け取る</button>
          </div>
        ) : (
          <div class="stack" style={{ alignItems: 'center', gap: 12 }}>
            <ChipTray value={ses.bet} onChange={(v) => { ses.bet = v; redraw(); }} max={game.s.cash} limit={GAME_LIMITS.hilo.max} />
            <button class="btn gold lg" onClick={start} disabled={ses.bet > game.s.cash}>{yen(ses.bet)}で始める</button>
          </div>
        )}
      </div>
      <section class="panel"><div class="panel-head"><h2>プレイ履歴</h2></div><GameHistory game="hilo" /></section>
    </div>
  );
}
