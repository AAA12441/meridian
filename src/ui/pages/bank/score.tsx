// 信用スコア（v27）：300〜850。内訳・変化の理由・推移・改善のしかた
import { ShieldCheck } from 'lucide-preact';
import { game, rev } from '../../store';
import { cls, dayLabel } from '../../format';
import { SeriesChart } from '../../components/charts';
import { BASE_SCORE, evNow, minScoreOf, scoreBand, scoreRateAdj } from '../../../engine/bank';
import { Hint } from './ui';

export function ScoreGauge({ v }: { v: number }) {
  const band = scoreBand(v);
  const p = (v - 300) / 550;
  return (
    <div class="bk-gauge">
      <div class="bk-gauge-num"><b class={cls('num', band.tone)}>{v}</b><span class="small">{band.label}</span></div>
      <div class="bk-gauge-bar" role="img" aria-label={`信用スコア ${v}（300〜850）`}><i style={{ left: `${p * 100}%` }} /></div>
      <div class="bk-gauge-scale tiny sub"><span>300</span><span>580</span><span>660</span><span>720</span><span>850</span></div>
    </div>
  );
}

export function ScorePage() {
  rev.value;
  const bk = game.bank, cr = bk.st.credit;
  const fs = bk.factorsNow();
  const why = cr.why;
  const evs = [...cr.ev].reverse().slice(0, 12);
  return (
    <>
      <Hint>信用スコアは、銀行があなたにお金を貸すときの目安です（ゲーム独自の計算）。高いほど金利が下がり、借りられる額が増えます。ただし銀行はスコアだけでなく、年収に対する返済の割合・担保・延滞の有無も見て審査します。</Hint>
      <section class="panel">
        <div class="panel-head"><h2><ShieldCheck />あなたの信用スコア</h2></div>
        <div class="panel-body">
          <ScoreGauge v={bk.score} />
          <p class="small sub">個人ローンの金利の調整：{scoreRateAdj(bk.score) > 0 ? '+' : ''}{scoreRateAdj(bk.score).toFixed(2)}%（無担保はこの2倍）。審査の目安：大手 {minScoreOf('teito')}・ネット {minScoreOf('lumina')}・地方 {minScoreOf('asagiri')}以上</p>
          {why && <div class="bk-why"><b class="small">前回の変化（{dayLabel(why.d)}）：{why.diff > 0 ? '+' : ''}{why.diff}点</b><ul>{why.items.map((i) => <li class="small"><span>{i.label}</span><b class={i.diff > 0 ? 'up' : 'down'}>{i.diff > 0 ? '+' : ''}{i.diff}</b></li>)}</ul></div>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>内訳（基準 {BASE_SCORE}点に加点・減点）</h2></div>
        <div class="panel-body">
          <ul class="bk-factors">
            {fs.map((f) => {
              const span = Math.max(1, f.max - f.min);
              const zero = (-f.min / span) * 100;
              const at = ((f.pts - f.min) / span) * 100;
              return (
                <li>
                  <div class="row between"><b class="small">{f.label}</b><b class={cls('num small', f.pts > 0 ? 'up' : f.pts < 0 ? 'down' : '')}>{f.pts > 0 ? '+' : ''}{f.pts}</b></div>
                  <div class="bk-fbar"><i class={f.pts >= 0 ? 'pos' : 'neg'} style={{ left: `${Math.min(zero, at)}%`, width: `${Math.abs(at - zero)}%` }} /><s style={{ left: `${zero}%` }} /></div>
                  <span class="tiny sub">{f.note}</span>
                  {f.pts < f.max && f.tip && <span class="tiny">改善：{f.tip}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>推移</h2></div>
        <div class="panel-body">{cr.hist.length > 1 ? <SeriesChart height={180} fmt={(v) => String(Math.round(v))} series={[{ name: '信用スコア', color: '#d1a954', area: true, data: cr.hist.map((h) => ({ d: h.d, v: h.v })) }]} /> : <p class="small sub" style={{ margin: 0 }}>月が変わるごとに記録します。</p>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>記録された出来事</h2></div>
        <div class="panel-body">{evs.length ? <ul class="bk-news">{evs.map((e) => <li><span class="tiny sub">{dayLabel(e.d)}</span><span class="small">{e.t}</span><b class={cls('num small', e.pts > 0 ? 'up' : 'down')}>{e.pts > 0 ? '+' : ''}{Math.round(evNow(e, game.day))}（当初 {e.pts}）</b></li>)}</ul> : <p class="small sub" style={{ margin: 0 }}>延滞・完済などの記録はまだありません。</p>}</div>
      </section>
    </>
  );
}
