import { useEffect, useState } from 'preact/hooks';
import { Lightbulb } from 'lucide-preact';
import {
  RANK_LABEL, SUITS, Shoe, basicStrategy, bjStandOutcome, bjDealerPlay, bjDeal, bjDouble, bjHit, bjSplit, bjStand, bjValue, canDouble, canSplit, isBlackjack,
  type BjRound, type Card,
} from '../../casino/cards';
import { game, rev, settings, toast } from '../store';
import { CasinoHeader, ChipTray, GameHistory, TableSelect, casinoBet, useTable } from '../components/casino';
import { Toggle } from '../components/common';
import { cls, signedYen, yen } from '../format';
import { art } from '../casinoArt';
import { sfx } from '../sfx';
import { play as playSfx } from '../../audio/sounds';

export function PlayingCard({ c, hidden }: { c: Card; hidden?: boolean }) {
  if (hidden) {
    const b = art('back_red');
    return <div class={cls('pcard back', b && 'img')} style={b ? { backgroundImage: `url(${b})` } : undefined} aria-label="伏せられたカード" />;
  }
  const red = c.s === 1 || c.s === 2;
  const label = `${RANK_LABEL[c.r]}${SUITS[c.s]}`;
  // v26.6：絵札（J・Q・K）は人物の絵
  const face = c.r >= 11 ? art(`face_${'JQK'[c.r - 11]}${'SHDC'[c.s]}`) : undefined;
  return (
    <div class={cls('pcard', red && 'red', face && 'face')} aria-label={label}>
      <div class="corner">{RANK_LABEL[c.r]}<br />{SUITS[c.s]}</div>
      {face ? <img class="face-art" src={face} alt="" draggable={false} /> : <div class="big">{SUITS[c.s]}</div>}
      <div class="corner b">{RANK_LABEL[c.r]}<br />{SUITS[c.s]}</div>
    </div>
  );
}

// ページ移動してもハンドが失われないようモジュールで保持。
// リロードなどでハンドが中断した場合は「その時点で残りのハンドをすべてスタンドした」結果で精算する。
// （以前は賭け金を全額返していたため、不利な手札を見てからリロードすれば賭けを取り消せた）
const session: { shoe: Shoe | null; round: BjRound | null; pending: number | null; bet: number; wager: number } = { shoe: null, round: null, pending: null, bet: 1000, wager: 0 };

export function Blackjack() {
  rev.value;
  const [, force] = useState(0);
  const [hint, setHint] = useState(false);
  const [rawBet, setBet] = useState(session.bet);
  // v22：テーブルの最低・最高賭け金の範囲に収める
  const [table, setTable] = useTable('blackjack');
  const bet = Math.min(table.max, Math.max(table.min, rawBet));
  const rerender = () => force((x) => x + 1);
  if (!session.shoe) session.shoe = new Shoe(6, game.casinoRng);
  const shoe = session.shoe;
  const r = session.round;

  // 古いゲームの保留が既に解消されていたらセッションを破棄（ニューゲーム等）
  useEffect(() => {
    if (session.pending !== null && !game.s.pendingCasino.some((p) => p.id === session.pending)) { session.round = null; session.pending = null; rerender(); }
  }, []);

  const settle = () => {
    const rd = session.round!;
    bjDealerPlay(rd, shoe);
    const payout = rd.results.reduce((a, x) => a + x.payout, 0);
    const outcomes = rd.results.map((x) => ({ win: '勝ち', lose: '負け', push: '引き分け', blackjack: 'ブラックジャック' }[x.outcome])).join('・');
    const detail = `${rd.hands.map((h) => bjValue(h.cards).total).join('/')} 対 ディーラー${bjValue(rd.dealer).total}・${outcomes}`;
    if (session.pending !== null) {
      game.casinoUpdatePending(session.pending, session.wager, payout, detail);
      game.casinoResolve(session.pending);
      session.pending = null;
    }
    if (payout > session.wager) sfx.play('win'); else if (payout > 0) playSfx('cs.return'); else sfx.play('lose');
  };

  /** 中断に備えて、今スタンドした場合の払い戻しを保留記録に反映 */
  const lockIn = () => {
    const rd = session.round;
    if (!rd || session.pending === null || rd.phase === 'done') return;
    game.casinoUpdatePending(session.pending, session.wager, bjStandOutcome(rd, shoe));
  };
  const after = () => { if (session.round!.phase === 'dealer') settle(); else lockIn(); rerender(); };

  const deal = () => {
    if (session.round && session.round.phase !== 'done') return;
    if (!game.guard('bj', 300)) return;
    if (!casinoBet(bet)) { return; }
    session.bet = bet;
    session.wager = bet;
    session.pending = game.casinoPending('blackjack', bet, 0, 'ハンド中断（スタンドした扱いで精算）');
    session.round = bjDeal(shoe, bet);
    lockIn();
    sfx.play('card');
    after();
  };
  const extra = (amount: number) => {
    if (!casinoBet(amount)) { return false; }
    session.wager += amount;
    if (session.pending !== null) game.casinoUpdatePending(session.pending, session.wager, 0);
    return true;
  };
  const act = (a: 'hit' | 'stand' | 'double' | 'split') => {
    const rd = session.round;
    if (!rd || rd.phase !== 'player') return;
    if (!game.guard('bj-act', 150)) return;
    sfx.play('card');
    if (a === 'hit') bjHit(rd, shoe);
    else if (a === 'stand') bjStand(rd);
    else if (a === 'double') { if (!canDouble(rd) || !extra(rd.hands[rd.active].bet)) return; bjDouble(rd, shoe); }
    else { if (!canSplit(rd) || !extra(rd.hands[0].bet)) return; bjSplit(rd, shoe); }
    after();
  };

  const playing = r?.phase === 'player';
  const done = r?.phase === 'done';
  const tip = playing && r ? basicStrategy(r) : null;
  const tipLabel = { hit: 'ヒット', stand: 'スタンド', double: 'ダブルダウン', split: 'スプリット' };
  const rules = (
    <div class="stack small">
      <p>6デッキ使用。カードの残りが25%を切るとシャッフルします。ディーラーはソフト17でスタンドします。</p>
      <table class="t"><tbody>
        <tr><td>ブラックジャック（最初の2枚で21）</td><td class="num">3:2（賭け金×2.5を払い戻し）</td></tr>
        <tr><td>通常の勝ち</td><td class="num">1:1</td></tr>
        <tr><td>引き分け</td><td class="num">賭け金を返却</td></tr>
        <tr><td>ダブルダウン</td><td class="sub">最初の2枚で賭け金を倍にし、1枚だけ引く</td></tr>
        <tr><td>スプリット</td><td class="sub">同じ点数の2枚を分けて2ハンドに（1回まで。エースは1枚ずつ）</td></tr>
      </tbody></table>
      <p>基本戦略どおりにプレイした場合の理論RTPは約99.5%です（20万ハンドのシミュレーションで99.7%を確認）。「ヒント」をオンにすると基本戦略の推奨手を表示します。</p>
    </div>
  );

  const dealerHidden = playing;
  const dv = r ? (dealerHidden ? bjValue([r.dealer[0]]).total : bjValue(r.dealer).total) : 0;
  const payout = r?.results.reduce((a, x) => a + x.payout, 0) ?? 0;

  return (
    <div class="stack">
      <CasinoHeader title="BLACKJACK" sub="6デッキ・ディーラーはソフト17でスタンド・BJは3:2" rules={rules}
        right={<label class="row small sub" style={{ gap: 8 }}><Lightbulb size={14} />ヒント<Toggle checked={hint} onChange={setHint} label="基本戦略のヒント" /></label>} />
      <div class="casino felt-table">
        <div class="hand-row">
          <div class="lab">ディーラー{r ? `　${dv}${dealerHidden ? '+?' : ''}` : ''}</div>
          <div class="cards">{r ? r.dealer.map((c, i) => <PlayingCard c={c} hidden={dealerHidden && i === 1} />) : <span class="sub small" style={{ alignSelf: 'center' }}>ベット額を選んで「配る」を押してください</span>}</div>
        </div>
        <div class="row" style={{ justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
          {r?.hands.map((h, i) => {
            const v = bjValue(h.cards);
            const res = r.results[i];
            return (
              <div class={cls('hand-box hand-row', playing && r.active === i && 'active')}>
                <div class="cards">{h.cards.map((c) => <PlayingCard c={c} />)}</div>
                <div class="lab">{isBlackjack(h.cards) && !h.fromSplit ? 'ブラックジャック' : `${v.soft && v.total < 21 ? 'ソフト' : ''}${v.total}${v.total > 21 ? ' バースト' : ''}`}・{yen(h.bet)}</div>
                {res && <span class={cls('result-pill', res.outcome === 'win' || res.outcome === 'blackjack' ? 'win' : res.outcome === 'lose' ? 'lose' : '')}>{{ win: '勝ち', lose: '負け', push: '引き分け', blackjack: 'ブラックジャック！' }[res.outcome]}</span>}
              </div>
            );
          })}
        </div>
        <div class="stack" style={{ alignItems: 'center', marginTop: 'auto' }}>
          {done && <div class={cls('num', payout > session.wager ? 'up' : payout < session.wager ? 'down' : '')} style={{ fontSize: 20 }} aria-live="polite">{signedYen(payout - session.wager)}</div>}
          {hint && tip && <div class="tag gold">推奨：{tipLabel[tip]}</div>}
          {playing ? (
            <div class="row wrap" style={{ justifyContent: 'center' }}>
              <button class="btn lg" onClick={() => act('hit')}>ヒット</button>
              <button class="btn lg" onClick={() => act('stand')}>スタンド</button>
              <button class="btn lg" onClick={() => act('double')} disabled={!canDouble(r!) || game.s.cash < r!.hands[r!.active].bet}>ダブル</button>
              <button class="btn lg" onClick={() => act('split')} disabled={!canSplit(r!) || game.s.cash < r!.hands[0].bet}>スプリット</button>
            </div>
          ) : (
            <>
              <TableSelect table={table} onChange={setTable} />
              <ChipTray value={bet} onChange={setBet} max={game.s.cash} min={table.min} limit={table.max} />
              <button class="btn gold lg" onClick={deal} disabled={bet > game.s.cash}>{yen(bet)}を賭けて配る</button>
            </>
          )}
          <div class="tiny mute">シューの残り {shoe.remaining}枚{settings.value.skipAnimations ? '' : ''}</div>
        </div>
      </div>
      <section class="panel"><div class="panel-head"><h2>プレイ履歴</h2></div><GameHistory game="blackjack" /></section>
    </div>
  );
}
