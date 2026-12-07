// v22：カジノの統計ダッシュボード（自分の成績・損益の推移・自己制限・カジノの世界・ジャックポット）
import { useState } from 'preact/hooks';
import { ArrowLeft } from 'lucide-preact';
import { game, navigate, rev, toast } from '../store';
import { cls, short, signedYen, tone, yen, dayLabel } from '../format';
import { Empty } from '../components/common';
import { SeriesChart } from '../components/charts';
import { JackpotBoard, CasinoToggles } from '../components/Jackpot';
import { JP_TIERS, JP_MAP, jpRtp } from '../../engine/jackpot';
import { ensureCPlay, setLimit, DAYS_PER_MONTH, type CLimit } from '../../engine/casinoPlay';
import { CW_GAMES, ensureCw } from '../../engine/casinoWorld';
import { THEMES, computeRtp } from '../../casino/slots';
import { CLASSICS, computeClassic } from '../../casino/classic';
import { ROULETTE_RTP } from '../../casino/roulette';
import { HILO_EDGE, VP_RTP } from '../../casino/poker';
import { casinoSessionMin } from '../casinoSession';
import { sfx } from '../sfx';

const GAME_NAME: Record<string, string> = {
  roulette: 'ルーレット', slot: 'ビデオスロット', classic: 'クラシックスロット', blackjack: 'ブラックジャック', baccarat: 'バカラ', dice: 'ダイス', videopoker: 'ビデオポーカー', hilo: 'ハイ＆ロー',
};
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
/** ゲームごとの理論還元率（スロットは機種の平均・目安） */
function theo(k: string): number | null {
  switch (k) {
    case 'roulette': return ROULETTE_RTP;
    case 'blackjack': return 0.995;
    case 'baccarat': return 0.9894;
    case 'dice': return 0.99;
    case 'videopoker': return VP_RTP;
    case 'hilo': return 1 - HILO_EDGE;
    case 'slot': return avg(THEMES.map((t) => { const r = computeRtp(t); return r.total - r.jackpot + jpRtp(); }));
    case 'classic': return avg(CLASSICS.map((m) => computeClassic(m).rtp));
    default: return null;
  }
}
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const hours = (ticks: number) => { const h = ticks * 3; const d = Math.floor(h / 24); return d ? `${d}日${h % 24}時間` : `${h}時間`; };
const LIMIT_PRESETS = { dayBet: [0, 10_000, 50_000, 100_000, 500_000, 1_000_000, 10_000_000], dayLoss: [0, 5_000, 20_000, 50_000, 100_000, 500_000, 5_000_000], sessionMin: [0, 15, 30, 60, 120] };
const man = (v: number) => (v >= 10_000 ? `${(v / 10_000).toLocaleString('ja-JP')}万円` : `${v.toLocaleString('ja-JP')}円`);
const lbl = (k: keyof CLimit, v: number) => (v === 0 ? 'なし' : k === 'sessionMin' ? `${v}分` : man(v));

export function CasinoStats() {
  rev.value;
  const s = game.s;
  const cp = ensureCPlay(s);
  const cw = ensureCw(s);
  const [tab, setTab] = useState<'all' | 'player' | 'npc'>('all');
  const [span, setSpan] = useState<'day' | 'month'>('day');
  const [draft, setDraft] = useState<CLimit>({ ...(cp.next ?? cp.limit) });
  const cs = s.cstats ?? {};
  const rows = Object.entries(cs).sort((a, b) => b[1].bet - a[1].bet);
  const tot = rows.reduce((a, [, x]) => ({ bet: a.bet + x.bet, pay: a.pay + x.pay, n: a.n + x.n, max: Math.max(a.max, x.max) }), { bet: 0, pay: 0, n: 0, max: 0 });
  const theoAll = tot.bet ? rows.reduce((a, [k, x]) => a + (theo(k) ?? 0.97) * x.bet, 0) / tot.bet : null;
  const jp = s.jp;
  const wins = (jp?.wins ?? []).filter((w) => tab === 'all' || w.who === tab);
  const hist = jp?.hist ?? [];
  const jpSeries = JP_TIERS.map((t, i) => ({ name: t.name, color: ['#7fd0ff', '#d1a954', '#ff8fb1'][i], data: hist.map((h) => ({ d: h.d, v: h[t.id] / 10_000 })), scale: (t.id === 'grand' ? 'left' : 'right') as 'left' | 'right' }));
  const mine = (jp?.wins ?? []).filter((w) => w.who === 'player');
  const peak = (t: 'mini' | 'major' | 'grand') => Math.max(cw.peak[t], ...(jp?.wins ?? []).filter((w) => w.tier === t).map((w) => w.amount), 0);
  // 損益の推移（日別・月別）
  const recs = span === 'day' ? cp.days.map((d) => ({ d: d.d, bet: d.bet, pay: d.pay })) : cp.months.map((m) => ({ d: m.m * DAYS_PER_MONTH, bet: m.bet, pay: m.pay }));
  let cum = 0;
  const pnlSeries = [
    { name: span === 'day' ? '日ごとの損益' : '月ごとの損益', color: '#d1a954', area: true, data: recs.map((r) => ({ d: r.d, v: r.pay - r.bet })) },
    { name: '累計', color: '#7fd0ff', data: recs.map((r) => { cum += r.pay - r.bet; return { d: r.d, v: cum }; }) },
  ];
  const cwSeries = [
    { name: '売上（賭け金）', color: '#d1a954', area: true, data: cw.days.map((d) => ({ d: d.d, v: d.sales / 10_000 })) },
    { name: '営業利益', color: '#3fd39a', data: cw.days.map((d) => ({ d: d.d, v: (d.sales - d.payout) / 10_000 })) },
  ];
  const tProfit = cw.total.sales - cw.total.payout;
  const saveLimit = () => {
    const r = setLimit(cp, game.day, draft);
    game.afterChange();
    sfx.play('click');
    toast(r.later ? '厳しくする変更はすぐに、緩める変更は明日（ゲーム内）から有効です' : '上限を設定しました', 'pos');
  };

  return (
    <div class="stack casino-stats">
      <div><button class="link" onClick={() => navigate('/casino')}><ArrowLeft />カジノロビー</button></div>
      <div class="casino-head"><div><h1>CASINO STATS</h1><p>カジノの統計・履歴・自分で決める上限（ゲーム内の仮想のお金だけ）</p></div><CasinoToggles /></div>

      <div class="kpis">
        <div class="kpi"><div class="label">累計の賭け金</div><div class="value">{yen(tot.bet)}</div></div>
        <div class="kpi"><div class="label">累計の配当金</div><div class="value">{yen(tot.pay)}</div></div>
        <div class="kpi"><div class="label">純損益</div><div class={cls('value', tone(tot.pay - tot.bet))}>{signedYen(tot.pay - tot.bet)}</div></div>
        <div class="kpi"><div class="label">実績の還元率</div><div class="value">{tot.bet ? pct(tot.pay / tot.bet) : '―'}</div></div>
        <div class="kpi"><div class="label">理論の還元率（遊んだ配分）</div><div class="value">{theoAll ? pct(theoAll) : '―'}</div></div>
        <div class="kpi"><div class="label">最大の当選（1回・差し引き）</div><div class="value up">{yen(Math.max(0, tot.max))}</div></div>
        <div class="kpi"><div class="label">最大の損失（1回）</div><div class="value down">{cp.maxLoss ? yen(cp.maxLoss) : '―'}</div></div>
        <div class="kpi"><div class="label">プレイ回数</div><div class="value">{tot.n.toLocaleString('ja-JP')}回</div></div>
        <div class="kpi"><div class="label">ジャックポット獲得</div><div class="value">{mine.length}回</div></div>
        <div class="kpi"><div class="label">カジノで過ごした時間（ゲーム内）</div><div class="value">{hours(cp.ticks)}</div></div>
      </div>
      {tot.bet > 0 && theoAll && <p class="tiny sub" style={{ margin: 0 }}>実績の還元率は運で上下します。回数が増えるほど理論の還元率（{pct(theoAll)}）に近づき、平均すると賭け金の約{pct(1 - theoAll)}が減っていきます。</p>}

      <section class="panel"><div class="panel-head"><h2>損益の推移</h2>
        <div class="chips">{([['day', '日別'], ['month', '月別']] as const).map(([k, l]) => <button class={cls('chip', span === k && 'on')} aria-pressed={span === k} onClick={() => setSpan(k)}>{l}</button>)}</div></div>
        <div class="panel-body">{recs.length > 1 ? <SeriesChart series={pnlSeries} height={200} fmt={(v) => signedYen(Math.round(v))} /> : <p class="small sub">2日（月）分以上遊ぶとグラフが出ます（v22 からの記録）。</p>}</div>
      </section>

      <section class="panel"><div class="panel-head"><h2>ゲーム別の損益</h2><span class="tiny sub">理論はルール上の還元率（スロットは機種の平均）</span></div>
        {rows.length ? <div class="table-wrap"><table class="t"><thead><tr><th>ゲーム</th><th class="num">回数</th><th class="num hide-sm">賭け金</th><th class="num">損益</th><th class="num">実績</th><th class="num">理論</th><th class="num hide-sm">最大の当選</th></tr></thead><tbody>
          {rows.map(([k, x]) => { const th = theo(k); return <tr><td>{GAME_NAME[k] ?? k}</td><td class="num">{x.n.toLocaleString('ja-JP')}</td><td class="num hide-sm">{short(x.bet)}</td><td class={cls('num', tone(x.pay - x.bet))}>{signedYen(x.pay - x.bet)}</td><td class="num">{x.bet ? pct(x.pay / x.bet) : '―'}</td><td class="num">{th ? pct(th) : '―'}</td><td class="num hide-sm">{x.max > 0 ? yen(x.max) : '―'}</td></tr>; })}
        </tbody></table></div> : <Empty>まだプレイしていません。</Empty>}
      </section>

      <section class="panel" id="limits"><div class="panel-head"><h2>自分で決める上限</h2><span class="tiny sub">上限に達すると、すべてのカジノゲームで賭けを受け付けません</span></div>
        <div class="panel-body stack">
          <div class="limit-now">
            <span>今日の賭け金 <b class="num">{yen(cp.today.d === game.day ? cp.today.bet : 0)}</b>{cp.limit.dayBet ? ` / ${yen(cp.limit.dayBet)}` : ''}</span>
            <span>今日の損益 <b class={cls('num', tone(cp.today.d === game.day ? cp.today.net : 0))}>{signedYen(cp.today.d === game.day ? cp.today.net : 0)}</b>{cp.limit.dayLoss ? `（負けの上限 ${yen(cp.limit.dayLoss)}）` : ''}</span>
            <span>連続プレイ <b class="num">{casinoSessionMin.value}分</b>{cp.limit.sessionMin ? ` / ${cp.limit.sessionMin}分` : ''}</span>
          </div>
          {(['dayBet', 'dayLoss', 'sessionMin'] as const).map((k) => (
            <div class="limit-row">
              <div class="small"><b>{k === 'dayBet' ? '1日の賭け金' : k === 'dayLoss' ? '1日の負け額' : '連続プレイ時間（実時間）'}</b>{cp.limit[k] !== draft[k] && <span class="tiny sub">　いま：{lbl(k, cp.limit[k])}</span>}</div>
              <div class="chips">{LIMIT_PRESETS[k].map((v) => <button class={cls('chip', draft[k] === v && 'on')} aria-pressed={draft[k] === v} onClick={() => setDraft({ ...draft, [k]: v })}>{lbl(k, v)}</button>)}</div>
            </div>
          ))}
          <div class="row wrap between">
            <p class="tiny sub" style={{ margin: 0 }}>厳しくする（下げる・新しく決める）変更はすぐ有効、緩める（上げる・外す）変更は翌日（ゲーム内）から有効です。連続プレイ時間はカジノの画面を5分以上離れると数え直します。{cp.next && <b>　明日から：1日の賭け金 {lbl('dayBet', cp.next.dayBet)}・負け額 {lbl('dayLoss', cp.next.dayLoss)}・時間 {lbl('sessionMin', cp.next.sessionMin)}</b>}</p>
            <button class="btn gold" onClick={saveLimit}>上限を保存</button>
          </div>
        </div>
      </section>

      <section class="panel"><div class="panel-head"><h2>カジノの世界</h2><span class="tiny sub">ほかの利用者はゲーム内の架空の人物です</span></div>
        <div class="panel-body stack">
          <div class="kpis">
            <div class="kpi"><div class="label">今日の来場者（ここまで）</div><div class="value">{Math.round(cw.today.visitors).toLocaleString('ja-JP')}人</div></div>
            <div class="kpi"><div class="label">今日の売上</div><div class="value">{short(cw.today.sales)}円</div></div>
            <div class="kpi"><div class="label">今日の営業利益</div><div class={cls('value', tone(cw.today.sales - cw.today.payout))}>{signedYen(cw.today.sales - cw.today.payout)}</div></div>
            <div class="kpi"><div class="label">累計の売上</div><div class="value">{short(cw.total.sales)}円</div></div>
            <div class="kpi"><div class="label">累計の営業利益</div><div class={cls('value', tone(tProfit))}>{short(tProfit)}円</div></div>
            <div class="kpi"><div class="label">累計の高額当選（100万円〜）</div><div class="value">{(cw.total.big ?? 0).toLocaleString('ja-JP')}件</div></div>
          </div>
          {cw.days.length > 1 ? <SeriesChart series={cwSeries} height={190} fmt={(v) => `${Math.round(v).toLocaleString('ja-JP')}万円`} /> : <p class="small sub">数日たつと売上と営業利益のグラフが出ます。</p>}
          <div class="table-wrap"><table class="t"><thead><tr><th>ゲーム</th><th class="num">いまの利用者</th><th class="num">今日の売上</th><th class="num hide-sm">今日の払い戻し</th></tr></thead><tbody>
            {CW_GAMES.map((g) => <tr><td>{g.name}</td><td class="num">{cw.now[g.id].toLocaleString('ja-JP')}人</td><td class="num">{short(cw.today.byGame[g.id].sales)}円</td><td class="num hide-sm">{short(cw.today.byGame[g.id].payout)}円</td></tr>)}
          </tbody></table></div>
          <h3 class="h3">高額当選ランキング（歴代）</h3>
          {cw.top.length ? <div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>当選者</th><th class="hide-sm">資産規模・来店</th><th>ゲーム</th><th class="num">金額</th></tr></thead><tbody>
            {cw.top.slice(0, 15).map((w, i) => <tr><td class="num">{i + 1}</td><td class="small">{w.npc.flag} {w.npc.name}<div class="tiny sub">{w.npc.nat}・{dayLabel(w.day)}</div></td><td class="small hide-sm">{w.npc.wealth}・{w.npc.freq}</td><td class="small">{w.label}{w.mult ? `（${w.mult}倍）` : ''}</td><td class="num">{yen(w.amount)}</td></tr>)}
          </tbody></table></div> : <Empty>まだ高額当選はありません。</Empty>}
        </div>
      </section>

      <section class="panel"><div class="panel-head"><h2>ジャックポット</h2><span class="tiny sub">ゲームの時間が進むと、ほかの利用者の賭け金でも増えます</span></div>
        <div class="panel-body stack">
          <JackpotBoard />
          <div class="kpis">{JP_TIERS.map((t) => <div class="kpi"><div class="label">{t.name} の過去最高</div><div class="value">{peak(t.id) ? yen(peak(t.id)) : '―'}</div></div>)}</div>
          {hist.length > 1 ? <SeriesChart series={jpSeries} height={200} fmt={(v) => `${v.toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円`} /> : <p class="small sub">推移のグラフは、ゲーム内で数日たつと表示されます。</p>}
          <p class="tiny sub">左の目盛りは GRAND、右の目盛りは MINI・MAJOR（万円）。いまの利用者の賭け金：3時間あたり約{short(jp?.turnover ?? 0)}円。</p>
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
