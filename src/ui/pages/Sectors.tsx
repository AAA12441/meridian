import { useState } from 'preact/hooks';
import { yieldNow } from '../../engine/dividends';
import { Grid3x3, Layers } from 'lucide-preact';
import { CYCLES, SECTORS } from '../../engine/data';
import { dayChange, marketCap, per } from '../../engine/market';
import type { Company, SectorId } from '../../engine/types';
import { game, navigate, rev } from '../store';
import { Dots, Logo } from '../components/common';
import { cls, pct, short, tone } from '../format';

function change(c: Company, days: number) {
  const cs = c.candles;
  const ref = cs[Math.max(0, cs.length - 1 - days)];
  return ref ? c.price / ref.c - 1 : 0;
}

function heatColor(v: number) {
  const a = Math.min(1, Math.abs(v) / 0.06);
  return v >= 0 ? `rgba(30, 201, 143, ${0.12 + a * 0.55})` : `rgba(240, 74, 93, ${0.12 + a * 0.55})`;
}

export function Sectors() {
  rev.value;
  const [range, setRange] = useState<0 | 20 | 60>(0);
  const cyc = CYCLES[game.s.economy.state];
  const listed = game.s.companies.filter((c) => c.status === 'listed');
  const ch = (c: Company) => (range === 0 ? dayChange(c) : change(c, range));
  const rows = SECTORS.map((sec) => {
    const cs = listed.filter((c) => c.sector === sec.id);
    const cap = cs.reduce((a, c) => a + marketCap(c), 0);
    const w = (f: (c: Company) => number) => (cap ? cs.reduce((a, c) => a + f(c) * marketCap(c), 0) / cap : 0);
    const pes = cs.map(per).filter((x): x is number => x !== null);
    return {
      sec, cs, cap, chg: w(ch), d1: w(dayChange), m1: w((c) => change(c, 20)), m3: w((c) => change(c, 60)),
      pe: pes.length ? pes.reduce((a, b) => a + b, 0) / pes.length : null,
      div: cs.reduce((a, c) => a + yieldNow(c, game.fxOf(c)), 0) / Math.max(1, cs.length),
      bias: cyc.bias[sec.id as SectorId] ?? 0,
    };
  });
  return (
    <div class="stack">
      <div class="page-head">
        <div><h1>セクター分析</h1><p>現在の景気は「{cyc.name}」。景気局面によって有利なセクターが入れ替わります</p></div>
        <div class="seg" role="group" aria-label="期間">
          {([[0, '前日比'], [20, '1か月'], [60, '3か月']] as [0 | 20 | 60, string][]).map(([v, l]) => <button class={cls(range === v && 'on')} onClick={() => setRange(v)} aria-pressed={range === v}>{l}</button>)}
        </div>
      </div>
      <section class="panel">
        <div class="panel-head"><h2><Grid3x3 />ヒートマップ</h2><span class="tiny sub">色の濃さ＝騰落率</span></div>
        <div class="panel-body">
          {rows.map((r) => (
            <div style={{ marginBottom: 12 }}>
              <div class="row between small" style={{ marginBottom: 4 }}><span>{r.sec.name}</span><span class={cls('num', tone(r.chg))}>{pct(r.chg)}</span></div>
              <div class="heat">
                {r.cs.map((c) => (
                  <div class="heat-tile" style={{ background: heatColor(ch(c)) }} onClick={() => navigate(`/stock/${c.id}`)} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate(`/stock/${c.id}`)}>
                    <div class="row"><Logo c={c} size={18} /><span class="tk">{c.ticker}</span></div>
                    <div class="tiny ellipsis" style={{ opacity: 0.8 }}>{c.name}</div>
                    <div class="pc">{pct(ch(c))}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2><Layers />セクター比較</h2></div>
        <div class="table-wrap">
          <table class="t">
            <thead><tr><th>セクター</th><th>特徴</th><th class="num">リスク</th><th class="num">銘柄数</th><th class="num">時価総額</th><th class="num">前日比</th><th class="num">1か月</th><th class="num">3か月</th><th class="num">平均PER</th><th class="num">平均配当</th><th>現在の景気での見通し</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr>
                  <td>{r.sec.name}</td>
                  <td class="sub small">{r.sec.feature}</td>
                  <td class="num"><Dots n={r.sec.risk} risk /></td>
                  <td class="num">{r.cs.length}</td>
                  <td class="num">{short(r.cap)}</td>
                  <td class={cls('num', tone(r.d1))}>{pct(r.d1)}</td>
                  <td class={cls('num', tone(r.m1))}>{pct(r.m1)}</td>
                  <td class={cls('num', tone(r.m3))}>{pct(r.m3)}</td>
                  <td class="num">{r.pe ? r.pe.toFixed(1) : '—'}</td>
                  <td class="num">{(r.div * 100).toFixed(2)}%</td>
                  <td>{r.bias > 0.0004 ? <span class="tag pos">追い風</span> : r.bias < -0.0004 ? <span class="tag neg">逆風</span> : <span class="tag">中立</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p class="panel-body tiny mute">見通しは景気局面とセクターの一般的な関係に基づく目安です。個別企業の業績やニュースで結果は変わります。</p>
      </section>
    </div>
  );
}
