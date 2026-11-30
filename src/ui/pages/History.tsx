import { useState } from 'preact/hooks';
import { game, navigate, rev } from '../store';
import { Empty } from '../components/common';
import { cls, dayLabel, px, qty, signedYen, tone, yen } from '../format';
import { LEDGER_CAT_NAME, type LedgerCat } from '../../engine/ledger';

const GAME_NAME: Record<string, string> = { roulette: 'ルーレット', blackjack: 'ブラックジャック', baccarat: 'バカラ', dice: 'ダイス', videopoker: 'ビデオポーカー', hilo: 'ハイ＆ロー' };

export function HistoryPage() {
  rev.value;
  const [tab, setTab] = useState<'wallet' | 'stock' | 'casino'>('wallet');
  const [cat, setCat] = useState<'all' | LedgerCat>('all');
  const [side, setSide] = useState<'all' | 'buy' | 'sell'>('all');
  const [g, setG] = useState('all');
  const s = game.s;
  const trades = s.trades.filter((t) => side === 'all' || t.side === side);
  const casino = s.casino.filter((c) => g === 'all' || (g === 'slot' ? c.game.startsWith('slot:') : c.game === g));
  const sum = casino.reduce((a, c) => a + c.payout - c.bet, 0);
  const ledger = (s.ledger ?? []).filter((e) => cat === 'all' || e.cat === cat);
  const inSum = ledger.reduce((a, e) => a + Math.max(0, e.amount), 0), outSum = ledger.reduce((a, e) => a + Math.min(0, e.amount), 0);
  const cats = [...new Set((s.ledger ?? []).map((e) => e.cat))];
  return (
    <div class="stack">
      <div class="page-head"><div><h1>取引履歴</h1><p>共通ウォレットのすべての入出金と、株式・カジノの詳細記録</p></div></div>
      <section class="panel">
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'wallet'} class={cls(tab === 'wallet' && 'on')} onClick={() => setTab('wallet')}>入出金（すべて）</button>
          <button role="tab" aria-selected={tab === 'stock'} class={cls(tab === 'stock' && 'on')} onClick={() => setTab('stock')}>株式取引（{s.trades.length}）</button>
          <button role="tab" aria-selected={tab === 'casino'} class={cls(tab === 'casino' && 'on')} onClick={() => setTab('casino')}>カジノ（{s.casino.length}）</button>
        </div>
        <div class="panel-body" style={{ borderBottom: '1px solid var(--line)' }}>
          {tab === 'wallet' ? (
            <div class="row between wrap">
              <div class="chips">{(['all', ...cats] as ('all' | LedgerCat)[]).map((k) => <button class={cls('chip', cat === k && 'on')} onClick={() => setCat(k)}>{k === 'all' ? 'すべて' : LEDGER_CAT_NAME[k]}</button>)}</div>
              <span class="small">入金 <b class="num up">{yen(inSum)}</b>・出金 <b class="num down">{yen(-outSum)}</b></span>
            </div>
          ) : tab === 'stock' ? (
            <div class="chips">{([['all', 'すべて'], ['buy', '購入'], ['sell', '売却']] as const).map(([k, l]) => <button class={cls('chip', side === k && 'on')} onClick={() => setSide(k)}>{l}</button>)}</div>
          ) : (
            <div class="row between wrap">
              <div class="chips">{([['all', 'すべて'], ['slot', 'スロット'], ['roulette', 'ルーレット'], ['blackjack', 'ブラックジャック'], ['baccarat', 'バカラ'], ['dice', 'ダイス'], ['videopoker', 'ポーカー'], ['hilo', 'ハイ＆ロー']]).map(([k, l]) => <button class={cls('chip', g === k && 'on')} onClick={() => setG(k)}>{l}</button>)}</div>
              <span class="small">表示中の収支 <b class={cls('num', tone(sum))}>{signedYen(sum)}</b></span>
            </div>
          )}
        </div>
        <div class="table-wrap">
          {tab === 'wallet' ? (ledger.length === 0 ? <Empty>入出金の記録はまだありません。株の売買や事業の収支がここにまとめて記録されます。</Empty> : (
            <table class="t">
              <thead><tr><th>日付</th><th>区分</th><th>内容</th><th class="num">金額</th><th class="num">残高</th></tr></thead>
              <tbody>
                {ledger.slice(0, 300).map((e) => (
                  <tr>
                    <td class="small sub nowrap">{dayLabel(e.day)}</td>
                    <td><span class="tag">{LEDGER_CAT_NAME[e.cat]}</span></td>
                    <td class="small">{e.label}</td>
                    <td class={cls('num', tone(e.amount))}>{signedYen(e.amount)}</td>
                    <td class="num sub">{yen(e.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )) : tab === 'stock' ? (trades.length === 0 ? <Empty>株式の取引はまだありません。</Empty> : (
            <table class="t">
              <thead><tr><th>日</th><th>銘柄</th><th>売買</th><th>注文</th><th class="num">数量</th><th class="num">約定単価</th><th class="num">約定金額</th><th class="num">手数料</th><th class="num">確定損益</th></tr></thead>
              <tbody>
                {trades.map((t) => (
                  <tr class="click" onClick={() => game.company(t.companyId) && navigate(`/stock/${t.companyId}`)}>
                    <td class="num sub">{t.day + 1}</td>
                    <td class="mono">{t.ticker}</td>
                    <td><span class={cls('tag', t.side === 'buy' ? 'pos' : 'neg')}>{t.side === 'buy' ? '買' : '売'}</span></td>
                    <td class="small sub">{t.orderType === 'delist' || t.price === 0 ? '上場廃止' : t.orderType === 'ipo' ? 'IPO当選' : t.orderType === 'market' ? '成行' : t.orderType === 'limit' ? '指値' : '逆指値'}</td>
                    <td class="num">{qty(t.qty)}</td>
                    <td class="num">{px(t.price)}</td>
                    <td class="num">{yen(t.price * t.qty)}</td>
                    <td class="num sub">{yen(t.fee)}</td>
                    <td class={cls('num', t.realized !== undefined ? tone(t.realized) : '')}>{t.realized !== undefined ? signedYen(t.realized) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )) : (casino.length === 0 ? <Empty>カジノのプレイ記録はまだありません。</Empty> : (
            <table class="t">
              <thead><tr><th>日</th><th>ゲーム</th><th>内容</th><th class="num">ベット</th><th class="num">払い戻し</th><th class="num">収支</th></tr></thead>
              <tbody>
                {casino.map((c) => (
                  <tr>
                    <td class="num sub">{c.day + 1}</td>
                    <td>{c.game.startsWith('slot:') ? c.game.slice(5) : GAME_NAME[c.game] ?? c.game}</td>
                    <td class="small sub ellipsis" style={{ maxWidth: 380 }}>{c.detail}</td>
                    <td class="num">{yen(c.bet)}</td>
                    <td class="num">{yen(c.payout)}</td>
                    <td class={cls('num', tone(c.payout - c.bet))}>{signedYen(c.payout - c.bet)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </section>
    </div>
  );
}
