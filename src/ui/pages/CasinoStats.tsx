// v21：カジノの統計・履歴（累計・ゲーム別の損益・ジャックポットの当選履歴と金額の推移）
import { useState } from 'preact/hooks';
import { game, navigate, rev } from '../store';
import { cls, short, signedYen, tone, yen, dayLabel } from '../format';
import { Empty } from '../components/common';
import { SeriesChart } from '../components/charts';
import { JackpotBoard, CasinoToggles } from '../components/Jackpot';
import { JP_TIERS, JP_MAP } from '../../engine/jackpot';
import { ArrowLeft } from 'lucide-preact';

const GAME_NAME: Record<string, string> = {
  roulette: 'ルーレット', slot: 'スロット', blackjack: 'ブラックジャック', baccarat: 'バカラ', dice: 'ダイス', videopoker: 'ビデオポーカー', hilo: 'ハイ＆ロー',
};

export function CasinoStats() {
  rev.value;
  const s = game.s;
  const [tab, setTab] = useState<'all' | 'player' | 'npc'>('all');
  const cs = s.cstats ?? {};
  const rows = Object.entries(cs).sort((a, b) => b[1].bet - a[1].bet);
  const tot = rows.reduce((a, [, x]) => ({ bet: a.bet + x.bet, pay: a.pay + x.pay, n: a.n + x.n, max: Math.max(a.max, x.max) }), { bet: 0, pay: 0, n: 0, max: 0 });
  const jp = s.jp;
  const wins = (jp?.wins ?? []).filter((w) => tab === 'all' || w.who === tab);
  const hist = jp?.hist ?? [];
  const series = JP_TIERS.map((t, i) => ({ name: t.name, color: ['#7fd0ff', '#d1a954', '#ff8fb1'][i], data: hist.map((h) => ({ d: h.d, v: h[t.id] / 10_000 })), scale: (t.id === 'grand' ? 'left' : 'right') as 'left' | 'right' }));
  const mine = (jp?.wins ?? []).filter((w) => w.who === 'player');
  return (
    <div class="stack">
      <div><button class="link" onClick={() => navigate('/casino')}><ArrowLeft />カジノロビー</button></div>
      <div class="casino-head"><div><h1>CASINO STATS</h1><p>カジノの統計・履歴（ゲーム内の架空のお金だけ）</p></div><CasinoToggles /></div>
      <div class="kpis">
        <div class="kpi"><div class="label">累計の賭け金</div><div class="value">{yen(tot.bet)}</div></div>
        <div class="kpi"><div class="label">累計の獲得金額</div><div class="value">{yen(tot.pay)}</div></div>
        <div class="kpi"><div class="label">純損益</div><div class={cls('value', tone(tot.pay - tot.bet))}>{signedYen(tot.pay - tot.bet)}</div></div>
        <div class="kpi"><div class="label">最大の獲得（1回・差し引き）</div><div class="value up">{yen(Math.max(0, tot.max))}</div></div>
        <div class="kpi"><div class="label">プレイ回数</div><div class="value">{tot.n.toLocaleString('ja-JP')}回</div></div>
        <div class="kpi"><div class="label">ジャックポット獲得</div><div class="value">{mine.length}回</div></div>
      </div>
      <section class="panel"><div class="panel-head"><h2>ゲーム別の損益</h2><span class="tiny sub">v21以前の分は残っている履歴（最大500回）から集計</span></div>
        {rows.length ? <div class="table-wrap"><table class="t"><thead><tr><th>ゲーム</th><th class="num">回数</th><th class="num">賭け金</th><th class="num">獲得</th><th class="num">損益</th><th class="num hide-sm">還元率</th><th class="num hide-sm">最大の獲得</th></tr></thead><tbody>
          {rows.map(([k, x]) => <tr><td>{GAME_NAME[k] ?? k}</td><td class="num">{x.n.toLocaleString('ja-JP')}</td><td class="num">{short(x.bet)}</td><td class="num">{short(x.pay)}</td><td class={cls('num', tone(x.pay - x.bet))}>{signedYen(x.pay - x.bet)}</td><td class="num hide-sm">{x.bet ? `${((x.pay / x.bet) * 100).toFixed(1)}%` : '―'}</td><td class="num hide-sm">{x.max > 0 ? yen(x.max) : '―'}</td></tr>)}
        </tbody></table></div> : <Empty>まだプレイしていません。</Empty>}
      </section>
      <section class="panel"><div class="panel-head"><h2>ジャックポットの金額</h2><span class="tiny sub">ゲームの時間が進むと、ほかの利用者の賭け金でも増えます</span></div>
        <div class="panel-body stack">
          <JackpotBoard />
          {hist.length > 1 ? <SeriesChart series={series} height={220} fmt={(v) => `${v.toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円`} /> : <p class="small sub">推移のグラフは、ゲーム内で数日たつと表示されます。</p>}
          <p class="tiny sub">左の目盛りは GRAND、右の目盛りは MINI・MAJOR（万円）。ほかの利用者の数は、景気・失業率・所得・観光客・時間帯で変わります（当選確率は変わりません）。いまの利用者の賭け金：3時間あたり約{short(jp?.turnover ?? 0)}円。</p>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>ジャックポットの当選履歴</h2>
        <div class="chips">{([['all', 'すべて'], ['player', 'あなた'], ['npc', 'ほかの利用者']] as const).map(([k, l]) => <button class={cls('chip', tab === k && 'on')} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div></div>
        {wins.length ? <div class="table-wrap"><table class="t"><thead><tr><th>日時</th><th>種類</th><th>当選者</th><th class="num">金額</th></tr></thead><tbody>
          {wins.slice(0, 100).map((w) => <tr class={w.who === 'player' ? 'hl' : undefined}><td class="small">{dayLabel(w.day)} {String((w.tick % 8) * 3).padStart(2, '0')}時</td><td><span class={cls('tag', w.tier === 'grand' ? 'gold' : w.tier === 'major' ? 'pos' : '')}>{JP_MAP[w.tier].name}</span></td><td class="small">{w.name}</td><td class="num">{yen(w.amount)}</td></tr>)}
        </tbody></table></div> : <Empty>まだ当選はありません。</Empty>}
      </section>
    </div>
  );
}
