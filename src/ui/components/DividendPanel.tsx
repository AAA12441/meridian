// 銘柄詳細の「配当」パネル：方針・年間DPS・利回り・安全性・連続増配・支払予定・過去の推移・変更の履歴
import { Coins } from 'lucide-preact';
import { DOM, EV_NAME, whyText, FREQ_NAME, POLICY_NAME, divMetrics, streakClass, upcoming } from '../../engine/dividends';
import { monthName } from '../../engine/divview';
import type { Company } from '../../engine/types';
import { game, hrefOf } from '../store';
import { cls, dayLabel, pctPlain, yen } from '../format';
import { SafetyBadge } from '../pages/dividend/shared';

export function DividendPanel({ c }: { c: Company }) {
  const g = game;
  const dv = c.dv;
  if (!dv) return null;
  const fx = g.fxOf(c);
  const m = divMetrics(c, fx);
  const local = c.cty && c.cty !== 'mizuho';
  const held = g.s.holdings[c.id]?.shares ?? 0;
  const next = upcoming(dv, g.day, 240).filter((u) => u.ex > g.day).slice(0, 4);
  const ent = (g.s.divEnt ?? []).filter((e) => e.cid === c.id);
  const hist = dv.hist.slice(-20);
  const maxH = Math.max(1e-9, ...hist.map((h) => h[1]));
  const sc = streakClass(dv.streak);
  const y0 = Math.floor(g.day / 240);
  return (
    <section class="panel span-6" aria-label="配当">
      <div class="panel-head"><h2><Coins />配当</h2><span class="tiny sub">{POLICY_NAME[dv.pol]}</span></div>
      <div class="panel-body">
        {dv.dps <= 0 ? (
          <p class="small">現在は無配です{dv.cuts + dv.cuts0 > 0 ? '（過去に減配・無配転落あり）' : ''}。黒字が続き手元資金に余裕ができると、配当を始めることがあります。</p>
        ) : (
          <dl class="dl" style={{ margin: 0 }}>
            <div><dt>年間の1株配当</dt><dd class="num">{local ? `${dv.dps.toFixed(2)}（現地通貨）≒ ` : ''}{m.dpsY.toFixed(1)}円</dd></div>
            <div><dt>配当利回り</dt><dd class="num">{pctPlain(m.yld, 2)}</dd></div>
            <div><dt>配当性向</dt><dd class={cls('num', m.payout !== null && m.payout > 1 && 'down')}>{m.payout === null ? '赤字のため算出できません' : pctPlain(m.payout, 0)}</dd></div>
            <div><dt>支払回数</dt><dd>{FREQ_NAME[dv.freq]}（{dv.freq === 12 ? '毎月' : payMonthsLabel(dv)}）</dd></div>
            <div><dt>連続増配</dt><dd><b class="num">{dv.streak}</b>年{sc && <span class="tag gold dv-sc">{sc}</span>}</dd></div>
            <div><dt>配当の安全性</dt><dd><SafetyBadge v={m.safety} /></dd></div>
            <div><dt>1株あたりフリーキャッシュフロー（推定）</dt><dd class={cls('num', m.fcfY < 0 && 'down')}>{m.fcfY.toFixed(1)}円</dd></div>
            <div><dt>過去の減配・無配転落</dt><dd class="num">{dv.cuts + dv.cuts0}回</dd></div>
          </dl>
        )}
        {(ent.length > 0 || next.length > 0) && (
          <div style={{ marginTop: 12 }}>
            <h3 style={{ marginBottom: 4 }}>今後の予定{held > 0 && <span class="sub small">（保有 {held.toLocaleString()}株）</span>}</h3>
            <div class="table-wrap"><table class="t">
              <thead><tr><th>権利落ち日</th><th>支払日</th><th class="num">1株</th><th class="num">{held > 0 ? '受取予定' : '100株あたり'}</th><th class="hide-sm">状態</th></tr></thead>
              <tbody>
                {ent.map((e) => <tr><td class="small">{dayLabel(e.ex)}</td><td class="small">{dayLabel(e.pay)}</td><td class="num">{e.per.toFixed(2)}円</td><td class="num">{yen(e.amt)}</td><td class="hide-sm"><span class="tag pos">権利確定</span></td></tr>)}
                {next.map((u) => { const per = u.perL * fx; return <tr><td class="small">{dayLabel(u.ex)}</td><td class="small">{dayLabel(u.pay)}</td><td class="num">{per.toFixed(2)}円</td><td class="num">{yen(Math.floor(per * (held || 100)))}</td><td class="hide-sm"><span class={cls('tag', u.declared && 'gold')}>{u.declared ? '発表済み' : '予想'}</span></td></tr>; })}
              </tbody>
            </table></div>
            <p class="tiny sub" style={{ marginTop: 6 }}>権利付き最終日（権利落ち日の前日、各月{DOM.lastWith}日）の取引終了時に保有している株数に対して支払われます。権利落ち日には株価が1株配当の分だけ下がって始まります。</p>
          </div>
        )}
        {hist.some((h) => h[1] > 0) && (
          <div style={{ marginTop: 12 }}>
            <h3>年間1株配当の推移<span class="tiny sub">（灰色はゲーム開始前の架空の記録）</span></h3>
            <div class="dv-stock-hist" role="img" aria-label="年間1株配当の推移">
              {hist.map(([hy, hd, pre], i) => <span class={cls(pre && 'pre', i > 0 && hd < hist[i - 1][1] * 0.9995 && 'cut')} style={{ height: `${(hd / maxH) * 100}%` }} title={`${hy < y0 ? `${y0 - hy}年前` : '今年'}：${hd.toFixed(2)}${local ? '（現地通貨）' : '円'}`} />)}
            </div>
          </div>
        )}
        {dv.ev.length > 0 && (
          <ul class="dv-events" style={{ padding: '8px 0 0' }}>
            {[...dv.ev].reverse().slice(0, 5).map((e) => <li class={e.k === 'cut' || e.k === 'stop' ? 'neg' : 'pos'}><span class="small sub num">{dayLabel(e.d)}</span><span class={cls('tag', e.k === 'cut' || e.k === 'stop' ? 'neg' : 'pos')}>{EV_NAME[e.k]}</span><span class="small num">{e.k === 'special' ? `${e.dps.toFixed(2)}` : `${e.prev.toFixed(2)} → ${e.dps.toFixed(2)}`}</span><span class="small sub">{whyText(e)}</span></li>)}
          </ul>
        )}
        <p class="tiny sub" style={{ marginTop: 8 }}><a class="link" href={hrefOf('/dividend/stocks')}>ほかの高配当株と比べる</a></p>
      </div>
    </section>
  );
}

function payMonthsLabel(dv: NonNullable<Company['dv']>) {
  const step = 12 / dv.freq;
  const out: string[] = [];
  for (let k = 0; k < dv.freq; k++) out.push(monthName(dv.m0 + k * step));
  return out.join('・');
}
