import { useEffect, useState } from 'preact/hooks';
import { Lightbulb } from 'lucide-preact';
import { VP_PAY, VP_RTP, evaluate, freshDeck, hint, nameOf, payOf, type HandRank } from '../../casino/poker';
import type { Card } from '../../casino/cards';
import { game, rev, toast } from '../store';
import { GAME_LIMITS } from '../../casino/tables';
import { CasinoHeader, ChipTray, GameHistory, casinoBet } from '../components/casino';
import { Toggle } from '../components/common';
import { cls, signedYen, yen } from '../format';
import { sfx } from '../sfx';
import { play as playSfx } from '../../audio/sounds';
import { PlayingCard } from './Blackjack';

// ページを移動しても手札を保持（リロード時は保留記録の払い戻しで確定）
const ses: { deck: Card[]; hand: Card[]; held: boolean[]; phase: 'idle' | 'draw' | 'done'; bet: number; pending: number | null; result: HandRank | null; payout: number } =
  { deck: [], hand: [], held: [false, false, false, false, false], phase: 'idle', bet: 1000, pending: null, result: null, payout: 0 };

export function VideoPoker() {
  rev.value;
  const [, force] = useState(0);
  const [showHint, setShowHint] = useState(true);
  const redraw = () => force((x) => x + 1);
  useEffect(() => () => { /* 画面を離れても保留は残す（引き直し前なら今の手札の役で確定） */
    if (ses.pending !== null && ses.phase === 'draw') { game.casinoResolve(ses.pending); ses.pending = null; ses.phase = 'idle'; }
  }, []);

  const deal = () => {
    if (!game.guard('vp', 250)) return;
    if (!casinoBet(ses.bet)) { return; }
    ses.deck = freshDeck(game.casinoRng);
    ses.hand = ses.deck.splice(0, 5);
    ses.held = [false, false, false, false, false];
    const r = evaluate(ses.hand);
    // 引き直さなかった場合の払い戻しで保留（離脱しても損をしない）
    ses.pending = game.casinoPending('videopoker', ses.bet, ses.bet * payOf(r), `配札：${nameOf(r)}`);
    ses.phase = 'draw'; ses.result = null; ses.payout = 0;
    sfx.play('chip');
    redraw();
  };
  const toggle = (i: number) => { if (ses.phase !== 'draw') return; ses.held[i] = !ses.held[i]; sfx.play('click'); redraw(); };
  const draw = () => {
    if (ses.phase !== 'draw' || ses.pending === null) return;
    ses.hand = ses.hand.map((c, i) => (ses.held[i] ? c : ses.deck.shift()!));
    const r = evaluate(ses.hand);
    const payout = ses.bet * payOf(r);
    game.casinoUpdatePending(ses.pending, ses.bet, payout, `${nameOf(r)}（${ses.held.filter(Boolean).length}枚キープ）`);
    game.casinoResolve(ses.pending);
    ses.pending = null; ses.phase = 'done'; ses.result = r; ses.payout = payout;
    if (payout > ses.bet) sfx.play(payout >= ses.bet * 25 ? 'bigwin' : 'win'); else if (payout > 0) playSfx('cs.return'); else sfx.play('lose');
    redraw();
  };

  const hintHold = ses.phase === 'draw' ? hint(ses.hand) : null;
  const now = ses.phase === 'draw' ? evaluate(ses.hand) : ses.result;
  const rules = (
    <div class="stack small">
      <p>5枚のカードが配られます。残したいカードを選んで「引き直す」と、残さなかったカードが山札から入れ替わります。最終的な役に応じて配当表の倍率で払い戻されます。</p>
      <p>ジャックス・オア・ベター（9/6 フルペイ）。J以上のワンペアから払い戻しがあります。最適な戦略で遊んだ場合の理論還元率は<b class="num">{(VP_RTP * 100).toFixed(2)}%</b>です。ヒントは主要な定石に基づく目安です。</p>
      <p>カードは1回ごとに新しい52枚の山札を暗号論的乱数でシャッフルして配ります。</p>
    </div>
  );
  return (
    <div class="stack">
      <CasinoHeader title="VIDEO POKER" sub={`ジャックス・オア・ベター 9/6・理論RTP ${(VP_RTP * 100).toFixed(2)}%`} rules={rules} />
      <div class="casino vp" style={{ padding: 18 }}>
        <table class="vp-pay">
          <tbody>{VP_PAY.map((p) => (
            <tr class={cls(now === p.id && 'hit')}><td>{p.name}</td><td class="num">×{p.pay}</td><td class="num sub">{yen(ses.bet * p.pay)}</td></tr>
          ))}</tbody>
        </table>
        <div class="vp-hand">
          {ses.hand.length ? ses.hand.map((c, i) => (
            <button class={cls('vp-card', ses.held[i] && 'held', showHint && hintHold?.[i] && 'hint')} onClick={() => toggle(i)} disabled={ses.phase !== 'draw'} aria-pressed={ses.held[i]} aria-label={`${i + 1}枚目${ses.held[i] ? '（キープ中）' : ''}`}>
              <PlayingCard c={c} />
              <span class="vp-hold">{ses.held[i] ? 'キープ' : ses.phase === 'draw' ? 'タップで残す' : ''}</span>
            </button>
          )) : <p class="sub small">ベット額を選んで「配る」を押してください</p>}
        </div>
        <div class="vp-status" aria-live="polite">
          {ses.phase === 'draw' && <span>現在の役：<b>{nameOf(now!)}</b>。残すカードを選んで「引き直す」</span>}
          {ses.phase === 'done' && ses.result && <span class={ses.payout > ses.bet ? 'up' : ses.payout === ses.bet ? '' : 'down'}><b>{nameOf(ses.result)}</b>　{signedYen(ses.payout - ses.bet)}</span>}
        </div>
        <div class="stack" style={{ alignItems: 'center', gap: 12 }}>
          {ses.phase === 'draw' ? (
            <div class="row wrap" style={{ justifyContent: 'center' }}>
              {showHint && <button class="btn" onClick={() => { ses.held = [...hintHold!]; redraw(); }}><Lightbulb />ヒントどおりに残す</button>}
              <button class="btn gold lg" onClick={draw}>引き直す</button>
            </div>
          ) : (
            <>
              <ChipTray value={ses.bet} onChange={(v) => { ses.bet = v; redraw(); }} max={game.s.cash} limit={GAME_LIMITS.poker.max} />
              <button class="btn gold lg" onClick={deal} disabled={ses.bet > game.s.cash}>{yen(ses.bet)}で配る</button>
            </>
          )}
          <label class="row small sub" style={{ gap: 8 }}><Toggle checked={showHint} onChange={setShowHint} label="ヒントを表示" />戦略ヒントを表示（青枠）</label>
        </div>
      </div>
      <section class="panel"><div class="panel-head"><h2>プレイ履歴</h2></div><GameHistory game="videopoker" /></section>
    </div>
  );
}
